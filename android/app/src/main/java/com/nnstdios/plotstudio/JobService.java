package com.nnstdios.plotstudio;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

/** Keeps the drawing going while the screen is off or another app is open. */
public class JobService extends Service {
    static volatile JobRunner job;
    private static final String RUN = "drawing", END = "done";
    private PowerManager.WakeLock wake;
    private WifiManager.WifiLock wifi;
    private JobRunner ran;
    private int shown = -1, last;

    static synchronized void begin(Context c, String json) throws Exception {
        if (job != null && job.running()) throw new Exception("A drawing is already running");
        channels(c);
        final Context app = c.getApplicationContext();
        JobRunner r = new JobRunner(new JSONObject(json), 2000, x -> { JobService s = live; if (s != null) s.changed(x); });
        job = r;
        try { ContextCompat.startForegroundService(app, new Intent(app, JobService.class)); }
        catch (RuntimeException e) { job = null; throw new Exception("The phone does not allow background work. Open the app and try again"); }
    }
    private static volatile JobService live;

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.deleteNotificationChannel("crtanje"); m.deleteNotificationChannel("gotovo"); // names used up to 1.1.0
        m.createNotificationChannel(new NotificationChannel(RUN, Tx.t(c, "Drawing in progress"), NotificationManager.IMPORTANCE_LOW));
        m.createNotificationChannel(new NotificationChannel(END, Tx.t(c, "Finished and updates"), NotificationManager.IMPORTANCE_HIGH));
    }
    static PendingIntent open(Context c) {
        return PendingIntent.getActivity(c, 1, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
    static void say(Context c, int id, String title, String text) {
        channels(c);
        Notification n = new NotificationCompat.Builder(c, END).setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text)).setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true).setContentIntent(open(c)).build();
        c.getSystemService(NotificationManager.class).notify(id, n);
    }

    private PendingIntent act(String w, int id) {
        return PendingIntent.getService(this, id, new Intent(this, JobService.class).setAction(w), PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification note(int pct) {
        return new NotificationCompat.Builder(this, RUN).setSmallIcon(R.drawable.ic_stat).setContentTitle(Tx.t(this, "Drawing") + " " + pct + "%").setProgress(100, pct, false)
            .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(open(this)).setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .addAction(0, Tx.t(this, "Pause"), act("pause", 2)).addAction(0, Tx.t(this, "Stop"), act("stop", 3)).build();
    }

    @Override public int onStartCommand(Intent in, int flags, int id) {
        JobRunner r = job;
        last = id;
        ServiceCompat.startForeground(this, 1, note(r == null ? 0 : r.percent()), Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE : 0);
        if (r != null && in != null && in.getAction() != null) r.want(in.getAction());
        if (r == null || !r.running()) { finish(); return START_NOT_STICKY; }
        if (ran != r) {
            ran = r; live = this; shown = -1; release();
            wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "plotstudio:drawing");
            wake.acquire(12 * 3600 * 1000L);
            wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "plotstudio:drawing");
            wifi.acquire();
            new Thread(r, "drawing").start();
        }
        return START_NOT_STICKY;
    }

    private void changed(JobRunner r) {
        if (r.running()) {
            int p = r.percent();
            if (p != shown) { shown = p; getSystemService(NotificationManager.class).notify(1, note(p)); }
            return;
        }
        if (r.state().equals("done")) say(this, 2, Tx.t(this, "Drawing finished"), Tx.t(this, "Take the paper off and enjoy."));
        else if (r.state().equals("error")) say(this, 2, Tx.t(this, "Drawing stopped"), Tx.t(this, r.err()));
        else if (r.state().equals("paused")) say(this, 2, Tx.t(this, "Paused"), Tx.t(this, "The pen is up. Resume from the app."));
        new Handler(Looper.getMainLooper()).post(() -> { if (job == r) finish(); });
    }
    private void finish() {
        release();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf(last); // if a new drawing started in the meantime, the service stays
    }
    private void release() {
        if (wake != null && wake.isHeld()) wake.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
    }
    @Override public IBinder onBind(Intent i) { return null; }
}
