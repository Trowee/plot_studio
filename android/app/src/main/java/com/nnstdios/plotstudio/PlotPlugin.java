package com.nnstdios.plotstudio;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "Plot")
public class PlotPlugin extends Plugin {
    private final ExecutorService pool = Executors.newCachedThreadPool();

    @Override public void load() {
        getActivity().runOnUiThread(() -> getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (hasListeners("back")) notifyListeners("back", new JSObject()); else getActivity().moveTaskToBack(true);
            }
        }));
    }

    @PluginMethod public void http(PluginCall c) {
        String m = c.getString("method", "GET"), u = c.getString("url", ""), b = c.getString("body");
        int ms = c.getInt("ms", 10000);
        pool.execute(() -> {
            try {
                Http.Res r = Http.call(m, u, b, ms);
                c.resolve(new JSObject().put("status", r.status).put("body", r.body));
            } catch (Exception e) { c.reject("Offline"); }
        });
    }

    @PluginMethod public void ips(PluginCall c) {
        JSArray a = new JSArray();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                for (InetAddress i : Collections.list(n.getInetAddresses())) if (i instanceof Inet4Address) a.put(i.getHostAddress());
            }
        } catch (Exception ignored) { }
        c.resolve(new JSObject().put("ips", a));
    }

    @PluginMethod public void start(PluginCall c) {
        if (Build.VERSION.SDK_INT >= 33 && getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 77); // drawing works without the permission too
        try { JobService.begin(getContext(), c.getString("job", "")); c.resolve(); } catch (Exception e) { c.reject(e.getMessage()); }
    }

    @PluginMethod public void want(PluginCall c) {
        JobRunner r = JobService.job;
        if (r != null) r.want(c.getString("want", ""));
        c.resolve();
    }

    @PluginMethod public void update(PluginCall c) {
        JobRunner r = JobService.job;
        if (r != null) r.update(JobRunner.list(c.getArray("g", new JSArray())), JobRunner.list(c.getArray("re", new JSArray())), c.getString("lift", ""));
        c.resolve();
    }

    @PluginMethod public void status(PluginCall c) {
        JobRunner r = JobService.job;
        try { c.resolve(new JSObject().put("status", r == null ? null : r.status())); } catch (Exception e) { c.reject(e.getMessage()); }
    }

    @PluginMethod public void install(PluginCall c) {
        String u = c.getString("url", "");
        pool.execute(() -> {
            try { Updater.install(getContext(), u, p -> notifyListeners("progress", new JSObject().put("pct", p)), c::reject); }
            catch (Exception e) { c.reject(e.getMessage()); }
        });
    }

    @PluginMethod public void lang(PluginCall c) { Tx.set(getContext(), c.getString("lang", "en")); c.resolve(); }
    @PluginMethod public void back(PluginCall c) { getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true)); c.resolve(); }
}
