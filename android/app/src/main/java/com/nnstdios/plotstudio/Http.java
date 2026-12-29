package com.nnstdios.plotstudio;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Mali HTTP klijent, bez Androida, da može da se testira i na računaru. */
final class Http {
    static final class Res {
        final int status; final String body;
        Res(int s, String b) { status = s; body = b; }
    }

    static Res call(String method, String url, String body, int ms) throws IOException {
        URL u = new URL(url);
        if (!u.getProtocol().equals("http") && !u.getProtocol().equals("https")) throw new IOException("Adresa nije ispravna");
        HttpURLConnection c = (HttpURLConnection) u.openConnection();
        try {
            c.setRequestMethod(method);
            c.setConnectTimeout(Math.min(ms, 8000));
            c.setReadTimeout(ms);
            c.setUseCaches(false);
            if (body != null) {
                byte[] b = body.getBytes(StandardCharsets.UTF_8);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.setFixedLengthStreamingMode(b.length); // bez ovoga sistem ume sam da ponovi POST, pa bi se potez nacrtao dvaput
                try (OutputStream o = c.getOutputStream()) { o.write(b); }
            }
            int s = c.getResponseCode();
            InputStream in = s >= 400 ? c.getErrorStream() : c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (in != null) {
                byte[] buf = new byte[16384];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                in.close();
            }
            return new Res(s, new String(out.toByteArray(), StandardCharsets.UTF_8));
        } finally { c.disconnect(); }
    }
}
