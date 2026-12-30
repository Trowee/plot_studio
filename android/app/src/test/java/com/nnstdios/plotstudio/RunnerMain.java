package com.nnstdios.plotstudio;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;

import org.json.JSONObject;

/** The same JobRunner as on the phone, but on a computer. The first line is the job, the next ones are commands; driven by test/flow-java.test.ts. */
public class RunnerMain {
    public static void main(String[] a) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        PrintStream out = new PrintStream(System.out, true, "UTF-8");
        JobRunner r = new JobRunner(new JSONObject(in.readLine()), Long.parseLong(a[0]), x -> { try { out.println(x.status()); } catch (Exception e) { throw new RuntimeException(e); } });
        Thread t = new Thread(() -> {
            try {
                for (String l; (l = in.readLine()) != null; ) {
                    JSONObject o = new JSONObject(l);
                    if (o.has("want")) r.want(o.getString("want"));
                    else r.update(JobRunner.list(o.getJSONArray("g")), JobRunner.list(o.getJSONArray("re")), o.getString("lift"));
                }
            } catch (Exception e) { throw new RuntimeException(e); }
        });
        t.setDaemon(true); t.start();
        r.run();
    }
}
