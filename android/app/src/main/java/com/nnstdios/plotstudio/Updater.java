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

/** Downloads the new version and hands it to Android to install. Android only accepts an APK signed with the same key. */
public class Updater extends BroadcastReceiver {
    static final String FROM = "https://git.nnstdios.com/Trowe/plot_studio/releases/download/";
    interface Progress { void at(int pct); }
    interface Failed { void why(String m); }
    private static volatile Failed failed;

    static void install(Context c, String url, Progress p, Failed f) throws IOException {
        if (!url.startsWith(FROM) || url.contains("..")) throw new IOException("The update address is not valid");
        failed = f;
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(15000); h.setReadTimeout(30000);
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        sp.setAppPackageName(c.getPackageName());
        if (Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = -1;
        try {
            if (h.getResponseCode() != 200) throw new IOException("Server error: " + h.getResponseCode());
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
                    if (len > 0 && got != len) throw new IOException("The download was interrupted. Try again");
                    s.fsync(out);
                }
                PendingIntent r = PendingIntent.getBroadcast(c, 9, new Intent(c, Updater.class).setAction("install"),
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
            if (Build.VERSION.SDK_INT < 29) c.startActivity(o); // newer Android does not let an app open itself
            else JobService.say(c, 3, Tx.t(c, "Plot Studio is updated"), Tx.t(c, "Tap to open the new version."));
            return;
        }
        int s = in.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent ask = in.getParcelableExtra(Intent.EXTRA_INTENT);
            if (ask != null) c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else if (s != PackageInstaller.STATUS_SUCCESS && failed != null) {
            String m = in.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            failed.why(s == PackageInstaller.STATUS_FAILURE_ABORTED ? "Installation cancelled" : s == PackageInstaller.STATUS_FAILURE_CONFLICT ? "The new version has a different signature. Uninstall the app and install it again" : "Installation failed: " + m);
        }
    }
}
