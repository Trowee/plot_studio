package com.nnstdios.plotstudio;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Preuzima novu verziju i daje je Androidu na instalaciju. Android prihvata samo APK potpisan istim ključem. */
public class Updater extends BroadcastReceiver {
    static final String FROM = "https://git.nnstdios.com/Trowe/plot_studio/releases/download/";
    interface Progress { void at(int pct); }
    interface Failed { void why(String m); }
    private static volatile Failed failed;

    static void install(Context c, String url, Progress p, Failed f) throws IOException {
        if (!url.startsWith(FROM) || url.contains("..")) throw new IOException("Adresa ažuriranja nije ispravna");
        failed = f;
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(15000); h.setReadTimeout(30000);
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        sp.setAppPackageName(c.getPackageName());
        if (Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = -1;
        try {
            if (h.getResponseCode() != 200) throw new IOException("Server je vratio grešku " + h.getResponseCode());
            long len = h.getContentLength(), got = 0;
            id = pi.createSession(sp);
            try (PackageInstaller.Session s = pi.openSession(id)) {
                try (InputStream in = h.getInputStream(); OutputStream out = s.openWrite("app", 0, len > 0 ? len : -1)) {
                    byte[] b = new byte[65536];
                    int last = -1;
                    for (int n; (n = in.read(b)) > 0; ) {
                        out.write(b, 0, n); got += n;
                        int pct = len > 0 ? (int) (100 * got / len) : 0;
                        if (pct != last) p.at(last = pct);
                    }
                    if (len > 0 && got != len) throw new IOException("Preuzimanje je prekinuto. Probaj ponovo");
                    s.fsync(out);
                }
                PendingIntent r = PendingIntent.getBroadcast(c, 9, new Intent(c, Updater.class).setAction("instalacija"),
                    PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
                s.commit(r.getIntentSender());
            }
        } catch (IOException | RuntimeException e) {
            if (id >= 0) try { pi.abandonSession(id); } catch (RuntimeException ignored) { }
            throw e;
        } finally { h.disconnect(); }
    }

    @Override public void onReceive(Context c, Intent in) {
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(in.getAction())) {
            Intent o = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (Build.VERSION.SDK_INT < 29) c.startActivity(o); // noviji Android ne da aplikaciji da se sama otvori
            else JobService.say(c, 3, "Plot Studio je ažuriran", "Dodirni da otvoriš novu verziju.");
            return;
        }
        int s = in.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent ask = in.getParcelableExtra(Intent.EXTRA_INTENT);
            if (ask != null) c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else if (s != PackageInstaller.STATUS_SUCCESS && failed != null) {
            String m = in.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            failed.why(s == PackageInstaller.STATUS_FAILURE_ABORTED ? "Instalacija je otkazana" : s == PackageInstaller.STATUS_FAILURE_CONFLICT ? "Nova verzija ima drugi potpis. Obriši aplikaciju pa je instaliraj ponovo" : "Instalacija nije uspela: " + m);
        }
    }
}
