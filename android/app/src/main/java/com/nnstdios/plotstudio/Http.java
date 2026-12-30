package com.nnstdios.plotstudio;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** A small HTTP client without Android, so it can also be tested on a computer. */
final class Http {
    static final class Res {
        final int status; final String body;
        Res(int s, String b) { status = s; body = b; }
    }

    static Res call(String method, String url, String body, int ms) throws IOException {
        URL u = new URL(url);
        if (!u.getProtocol().equals("http") && !u.getProtocol().equals("https")) throw new IOException("The address is not valid");
        HttpURLConnection c = (HttpURLConnection) u.openConnection();
        try {
            c.setRequestMethod(method);
            c.setConnectTimeout(Math.min(ms, 8000));
            c.setReadTimeout(ms);
            c.setUseCaches(false);
            if (body != null) {
                byte[] b = body.getBytes(StandardCharsets.UTF_8);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", body.startsWith("--") ? "multipart/form-data; boundary=" + body.substring(2, body.indexOf("\r\n")) : "application/json");
                c.setFixedLengthStreamingMode(b.length); // without this the system may repeat a POST on its own and draw a stroke twice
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
