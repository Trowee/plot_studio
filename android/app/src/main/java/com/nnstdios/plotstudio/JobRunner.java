package com.nnstdios.plotstudio;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Runs a drawing packet by packet. Same as JsRunner in src/core/runner.ts; keep both in step. Messages stay English, the app translates them. */
final class JobRunner implements Runnable {
    static final String Q = "/printer/objects/query?webhooks&stepper_enable&print_stats&gcode_move&toolhead&gcode_macro%20_PLOT_STUDIO=v,job,run,i,n,a,b";
    static final String REQ = "/server/database/item?namespace=plot_studio&key=req";

    interface Listener { void changed(JobRunner r); }

    private static final class Halt extends Exception {
        final int status;
        Halt(String m, int status) { super(m); this.status = status; }
    }

    final String id, base;
    final int total;
    private final int start;
    private final boolean solo, join; // see src/core/solo.ts
    private volatile boolean fresh, off;
    private volatile int sent = -1;
    private final String pre, park;
    private final long gap;
    private final Listener on;
    private volatile String[][] steps; // {g, re} together, so old and new never mix
    private volatile String lift, want, state = "running", err = "";
    private volatile int i;
    private volatile long ms;

    JobRunner(JSONObject j, long gap, Listener on) throws JSONException {
        id = j.getString("id"); base = j.getString("base"); pre = j.getString("pre"); park = j.getString("park");
        lift = j.getString("lift"); i = start = j.getInt("start"); solo = j.optBoolean("solo"); join = j.optBoolean("join");
        steps = new String[][] { list(j.getJSONArray("g")), list(j.getJSONArray("re")) };
        total = steps[0].length; this.gap = gap; this.on = on;
    }

    static String[] list(JSONArray a) {
        String[] r = new String[a.length()];
        for (int k = 0; k < r.length; k++) r[k] = a.optString(k, "");
        return r;
    }

    boolean running() { return state.equals("running"); }
    String state() { return state; }
    String err() { return err; }
    int percent() { return total == 0 ? 100 : (int) (100L * i / total); }
    void want(String w) { if (running() && (w.equals("pause") || w.equals("stop"))) want = w; }
    void update(String[] g, String[] re, String l) { if (g.length == total && re.length == total) { steps = new String[][] { g, re }; lift = l; fresh = true; } }
    String status() throws JSONException {
        return new JSONObject().put("id", id).put("state", state).put("i", i).put("err", err).put("ms", ms).put("off", off).put("sent", sent < 0 ? JSONObject.NULL : (Object) sent).toString();
    }

    private String msg(Http.Res r) {
        try {
            Object e = new JSONObject(r.body).get("error");
            String m = e instanceof JSONObject ? ((JSONObject) e).optString("message") : String.valueOf(e);
            try { m = new JSONObject(m.replace('\'', '"')).optString("message", m); } catch (JSONException ignored) { }
            if (!m.isEmpty()) return m;
        } catch (JSONException ignored) { }
        return "Printer error: " + r.status;
    }

    private void send(String g, int timeout) throws Halt {
        try {
            Http.Res r = Http.call("POST", base + "/printer/gcode/script", new JSONObject().put("script", g).toString(), timeout);
            if (r.status != 200) throw new Halt(msg(r), r.status);
        } catch (java.io.IOException | JSONException e) { throw new Halt("Lost connection to the printer", 0); }
    }

    private JSONObject get(String path) throws Halt {
        try {
            Http.Res r = Http.call("GET", base + path, null, 10000);
            if (r.status != 200) throw new Halt(msg(r), r.status);
            return new JSONObject(r.body).getJSONObject("result");
        } catch (java.io.IOException | JSONException e) { throw new Halt("Lost connection to the printer", 0); }
    }

    static String blocked(JSONObject s) throws JSONException {
        if (!s.getJSONObject("webhooks").getString("state").equals("ready")) return "The printer stopped";
        String p = s.getJSONObject("print_stats").getString("state");
        if (p.equals("printing") || p.equals("paused")) return "A normal print is running";
        JSONObject e = s.getJSONObject("stepper_enable").getJSONObject("steppers");
        if (!(e.optBoolean("stepper_x") && e.optBoolean("stepper_y") && e.optBoolean("stepper_z"))) return "The motors turned off. Home again";
        JSONArray o = s.getJSONObject("gcode_move").getJSONArray("homing_origin");
        for (int k = 0; k < 3; k++) if (Math.abs(o.getDouble(k)) > .001) return "A Z offset is set in Fluidd. Set it back to 0";
        return "";
    }

    private void check() throws Halt {
        String b;
        try { b = blocked(get(Q).getJSONObject("status")); } catch (JSONException e) { throw new Halt("The printer sent an unknown answer", 0); }
        if (!b.isEmpty()) throw new Halt(b, 0);
        try {
            JSONObject v = get(REQ).optJSONObject("value");
            if (v != null && id.equals(v.optString("job"))) want(v.optString("want"));
        } catch (Halt ignored) { }
    }

    private interface Job { void go() throws Halt; }
    /** Repeats while there is no network. An answer from Klipper itself is final. */
    private void again(Job f, boolean any) throws Halt, InterruptedException {
        for (;;) {
            try { f.go(); if (off) { off = false; on.changed(this); } return; }
            catch (Halt h) { if (!any && h.status != 0 && h.status < 500) throw h; }
            if (!off) { off = true; on.changed(this); }
            Thread.sleep(gap / 2);
        }
    }
    private String halt(String w) { return "_PLOT_STUDIO HALT=" + ("stop".equals(w) ? 4 : 3) + " ID=" + id + "\n"; }
    private String packet(int k) {
        int n = start + k - 1;
        String[][] s = steps;
        return k == 0 ? pre : n >= total ? lift + "\n" + park : (k == 1 && !s[1][n].isEmpty() ? s[1][n] + "\n" : "") + s[0][n];
    }
    private void upload(int k) throws Halt, InterruptedException {
        int n = total - start + 2;
        while (k < n && want == null) {
            StringBuilder b = new StringBuilder();
            for (; k < n && b.length() < 40000; k++) b.append("_PLOT_STUDIO K=").append(k).append(" ID=").append(id).append(" G=\"").append(packet(k).replace('\n', '|')).append("\"\n");
            String g = b.toString().trim();
            again(() -> send(g, 60000), false);
            if (sent >= 0) { sent = Math.round(100f * k / n); on.changed(this); }
        }
    }

    /** Hands the whole drawing to the printer and then only watches. A lost network is waited out, the printer does not notice it. */
    private String solo() throws Halt, InterruptedException, JSONException {
        if (!join) {
            sent = 0;
            again(() -> send("_PLOT_STUDIO JOB=" + id, 60000), false);
            upload(0);
            if (want == null) again(() -> send("_PLOT_STUDIO START=" + (total - start + 2) + " ID=" + id, 60000), false);
            sent = -1;
        }
        JSONObject[] got = new JSONObject[1];
        for (int still = 0, at = -1; ; ) {
            again(() -> got[0] = get(Q), true);
            JSONObject s = got[0].getJSONObject("status"), h = s.optJSONObject("gcode_macro _PLOT_STUDIO"), th = s.getJSONObject("toolhead");
            if (!s.getJSONObject("webhooks").getString("state").equals("ready")) throw new Halt("The printer stopped", 0);
            if (h == null || !id.equals(h.optString("job"))) throw new Halt("The printer no longer has this drawing", 0);
            int k = h.getInt("i"), run = h.getInt("run");
            i = Math.min(total, start + Math.max(0, k - 1)); ms = Math.max(0, Math.round((h.getDouble("b") - h.getDouble("a")) * 1000));
            if (run > 1) return run == 2 ? "done" : run == 4 ? "stopped" : "paused";
            on.changed(this);
            if (want != null) { String g = halt(want) + lift + "\n" + park; again(() -> send(g, 300000), false); continue; }
            String b = blocked(s);
            if (!b.isEmpty()) throw new Halt(b, 0);
            if (fresh) { fresh = false; upload(k); continue; }
            still = k == at && th.getDouble("print_time") <= th.getDouble("estimated_print_time") ? still + 1 : 0; at = k;
            if (still > 5) throw new Halt("The printer stopped in the middle of the drawing", 0);
            Thread.sleep(gap / 2);
        }
    }

    @Override public void run() {
        long t0 = System.nanoTime(), chk = 0;
        String end;
        try {
            boolean up = true;
            if (!solo) send(pre, 400000);
            while (!solo && i < total) {
                long now = System.nanoTime();
                if (chk == 0 || now - chk > gap * 1000000L) { check(); chk = System.nanoTime(); }
                if (want != null) break;
                String[][] s = steps;
                String re = s[1][i];
                send((up && !re.isEmpty() ? re + "\n" : "") + s[0][i], 400000);
                up = false; i++; ms = (System.nanoTime() - t0) / 1000000;
                on.changed(this);
            }
            if (!solo) { send(lift, 400000); send(park, 300000); }
            end = solo ? solo() : i >= total ? "done" : "stop".equals(want) ? "stopped" : "paused";
        } catch (Exception e) {
            // if the network dropped, keep trying to raise the pen from the paper
            for (int n = 0; n < 60; n++) {
                try { send((solo ? halt("pause") : "") + lift, 10000); break; }
                catch (Halt h) { if (h.status != 0) break; }
                try { Thread.sleep(1500); } catch (InterruptedException x) { break; }
            }
            err = e.getMessage() == null ? e.toString() : e.getMessage(); end = "error";
        }
        if (!solo) ms = (System.nanoTime() - t0) / 1000000;
        off = false; sent = -1; state = end;
        on.changed(this);
    }
}
