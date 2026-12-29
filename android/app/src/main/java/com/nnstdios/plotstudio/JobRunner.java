package com.nnstdios.plotstudio;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Vodi crtanje paket po paket. Isto što i JsRunner u src/core/runner.ts; izmene unositi na oba mesta. */
final class JobRunner implements Runnable {
    static final String Q = "/printer/objects/query?webhooks&stepper_enable&print_stats&gcode_move&toolhead";
    static final String REQ = "/server/database/item?namespace=plot_studio&key=req";

    interface Listener { void changed(JobRunner r); }

    private static final class Halt extends Exception {
        final int status;
        Halt(String m, int status) { super(m); this.status = status; }
    }

    final String id, base;
    final int total;
    private final String pre, park;
    private final long gap;
    private final Listener on;
    private volatile String[][] steps; // {g, re} zajedno, da se nikad ne pomešaju stari i novi
    private volatile String lift, want, state = "running", err = "";
    private volatile int i;
    private volatile long ms;

    JobRunner(JSONObject j, long gap, Listener on) throws JSONException {
        id = j.getString("id"); base = j.getString("base"); pre = j.getString("pre"); park = j.getString("park");
        lift = j.getString("lift"); i = j.getInt("start");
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
    void update(String[] g, String[] re, String l) { if (g.length == total && re.length == total) { steps = new String[][] { g, re }; lift = l; } }
    String status() throws JSONException {
        return new JSONObject().put("id", id).put("state", state).put("i", i).put("err", err).put("ms", ms).toString();
    }

    private String msg(Http.Res r) {
        try {
            Object e = new JSONObject(r.body).get("error");
            String m = e instanceof JSONObject ? ((JSONObject) e).optString("message") : String.valueOf(e);
            try { m = new JSONObject(m.replace('\'', '"')).optString("message", m); } catch (JSONException ignored) { }
            if (!m.isEmpty()) return m;
        } catch (JSONException ignored) { }
        return "Štampač je vratio grešku " + r.status;
    }

    private void send(String g, int timeout) throws Halt {
        try {
            Http.Res r = Http.call("POST", base + "/printer/gcode/script", new JSONObject().put("script", g).toString(), timeout);
            if (r.status != 200) throw new Halt(msg(r), r.status);
        } catch (java.io.IOException | JSONException e) { throw new Halt("Izgubljena je veza sa štampačem", 0); }
    }

    private JSONObject get(String path) throws Halt {
        try {
            Http.Res r = Http.call("GET", base + path, null, 10000);
            if (r.status != 200) throw new Halt(msg(r), r.status);
            return new JSONObject(r.body).getJSONObject("result");
        } catch (java.io.IOException | JSONException e) { throw new Halt("Izgubljena je veza sa štampačem", 0); }
    }

    static String blocked(JSONObject s) throws JSONException {
        if (!s.getJSONObject("webhooks").getString("state").equals("ready")) return "Štampač se zaustavio";
        String p = s.getJSONObject("print_stats").getString("state");
        if (p.equals("printing") || p.equals("paused")) return "Obična štampa je u toku";
        JSONObject e = s.getJSONObject("stepper_enable").getJSONObject("steppers");
        if (!(e.optBoolean("stepper_x") && e.optBoolean("stepper_y") && e.optBoolean("stepper_z"))) return "Motori su se ugasili. Treba novi Home";
        JSONArray o = s.getJSONObject("gcode_move").getJSONArray("homing_origin");
        for (int k = 0; k < 3; k++) if (Math.abs(o.getDouble(k)) > .001) return "U Fluidd-u je uključen offset. Vrati ga na 0";
        return "";
    }

    private void check() throws Halt {
        String b;
        try { b = blocked(get(Q).getJSONObject("status")); } catch (JSONException e) { throw new Halt("Štampač je poslao nepoznat odgovor", 0); }
        if (!b.isEmpty()) throw new Halt(b, 0);
        try {
            JSONObject v = get(REQ).optJSONObject("value");
            if (v != null && id.equals(v.optString("job"))) want(v.optString("want"));
        } catch (Halt ignored) { }
    }

    @Override public void run() {
        long t0 = System.nanoTime(), chk = 0;
        String end;
        try {
            boolean up = true;
            send(pre, 400000);
            while (i < total) {
                long now = System.nanoTime();
                if (chk == 0 || now - chk > gap * 1000000L) { check(); chk = System.nanoTime(); }
                if (want != null) break;
                String[][] s = steps;
                String re = s[1][i];
                send((up && !re.isEmpty() ? re + "\n" : "") + s[0][i], 400000);
                up = false; i++; ms = (System.nanoTime() - t0) / 1000000;
                on.changed(this);
            }
            send(lift, 400000); send(park, 300000);
            end = i >= total ? "done" : "stop".equals(want) ? "stopped" : "paused";
        } catch (Exception e) {
            // ako je pukla mreža, uporno pokušavaj da podigneš olovku sa papira
            for (int n = 0; n < 60; n++) {
                try { send(lift, 10000); break; }
                catch (Halt h) { if (h.status != 0) break; }
                try { Thread.sleep(1500); } catch (InterruptedException x) { break; }
            }
            err = e.getMessage() == null ? e.toString() : e.getMessage(); end = "error";
        }
        ms = (System.nanoTime() - t0) / 1000000;
        state = end;
        on.changed(this);
    }
}
