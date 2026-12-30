package io.github.brooklss.profactor;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

/**
 * The phone's GPS. Every fix goes to the page as [time, lat, lon, accuracy, altitude, altitude accuracy]. During a run they are also
 * kept in a file, so a page that was closed meanwhile can catch up. The file is deleted when the run ends.
 */
final class Gps implements LocationListener {
    static final Gps it = new Gps();
    private static final String TAG = "ProFactor";

    private Context app;
    private boolean on, keeping;
    private long satellite; // when the last good fix straight from the satellites came
    private final ArrayList<String> kept = new ArrayList<>();
    private final ArrayList<Long> keptAt = new ArrayList<>();
    private FileWriter file;

    static boolean precise(Context c) { return c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }
    static boolean rough(Context c) { return c.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED; }
    static boolean enabled(Context c) {
        LocationManager m = c.getSystemService(LocationManager.class);
        return Build.VERSION.SDK_INT >= 28 ? m.isLocationEnabled() : m.isProviderEnabled(LocationManager.GPS_PROVIDER);
    }

    /** Starts it, or starts it afresh: phones sometimes stop sending. */
    @SuppressLint("MissingPermission")
    void start(Context c) {
        app = c.getApplicationContext();
        if (!precise(app)) return;
        LocationManager m = app.getSystemService(LocationManager.class);
        if (on) m.removeUpdates(this);
        on = true;
        List<String> all = m.getAllProviders();
        // the satellites, plus the phone's own mix of satellites, Wi-Fi and masts for indoors and the first seconds
        String mix = Build.VERSION.SDK_INT >= 31 && all.contains(LocationManager.FUSED_PROVIDER) ? LocationManager.FUSED_PROVIDER : LocationManager.NETWORK_PROVIDER;
        for (String p : new String[]{LocationManager.GPS_PROVIDER, mix}) {
            try { if (all.contains(p)) m.requestLocationUpdates(p, 1000, 0, this, Looper.getMainLooper()); } catch (RuntimeException e) { Log.w(TAG, "no " + p, e); }
        }
    }
    void stop() {
        if (!on) return;
        on = false;
        app.getSystemService(LocationManager.class).removeUpdates(this);
    }

    /** Keep every fix from now on (a run began), or stop and forget them (it ended). */
    void keep(Context c, boolean keep) {
        if (keep && keeping) return;
        app = c.getApplicationContext();
        keeping = keep;
        File f = path();
        kept.clear(); keptAt.clear();
        try {
            if (file != null) file.close();
            file = null;
            if (!keep) { Files.deleteIfExists(f.toPath()); return; }
            // the phone may have closed the whole app in the middle of a run: go on in the same file
            if (f.exists()) for (String line : Files.readAllLines(f.toPath())) remember(line);
            file = new FileWriter(f, true);
        } catch (IOException e) { Log.w(TAG, "run file", e); }
    }
    private File path() { return new File(app.getFilesDir(), "run.txt"); }
    private void remember(String fix) {
        try { keptAt.add(Long.parseLong(fix.substring(1, fix.indexOf(',')))); kept.add(fix); } catch (RuntimeException ignored) { /* half a line */ }
    }
    /** What was kept after this time, as a JSON list. */
    String since(long t) {
        if (t <= 0) return "[]";
        ArrayList<String> out = new ArrayList<>();
        for (int i = 0; i < kept.size(); i++) if (keptAt.get(i) > t) out.add(kept.get(i));
        return "[" + String.join(",", out) + "]";
    }

    @Override public void onLocationChanged(Location l) {
        long now = SystemClock.elapsedRealtime();
        if (LocationManager.GPS_PROVIDER.equals(l.getProvider())) { if (l.getAccuracy() <= 30) satellite = now; }
        else if (satellite > 0 && now - satellite < 10000) return; // two sources at once would make the route jump between them
        // The time on a fix comes from the satellites or the phone, and either can be wrong. How long ago it was made is better, if it
        // makes sense: some phones fill in nonsense there too, and then it is from just now.
        long age = (SystemClock.elapsedRealtimeNanos() - l.getElapsedRealtimeNanos()) / 1000000;
        long t = System.currentTimeMillis() - (age >= 0 && age < 600000 ? age : 0);
        String fix = "[" + t + "," + l.getLatitude() + "," + l.getLongitude() + "," + Math.round(l.getAccuracy() * 10) / 10.0 + ","
                + (l.hasAltitude() ? Math.round(l.getAltitude() * 10) / 10.0 : "null") + "," + (l.hasVerticalAccuracy() ? Math.round(l.getVerticalAccuracyMeters() * 10) / 10.0 : "null") + "]";
        if (keeping) {
            remember(fix);
            try { if (file != null) { file.write(fix + "\n"); file.flush(); } } catch (IOException e) { Log.w(TAG, "run file", e); }
        }
        MainActivity.tell("{\"on\":\"fixes\",\"list\":[" + fix + "]}");
    }
    @Override public void onProviderEnabled(String p) { MainActivity.tell("{\"on\":\"gps\",\"problem\":\"\"}"); }
    @Override public void onProviderDisabled(String p) { if (app != null && !enabled(app)) MainActivity.tell("{\"on\":\"gps\",\"problem\":\"off\"}"); }
    @SuppressWarnings("deprecation") @Override public void onStatusChanged(String p, int status, Bundle extras) { /* older phones insist on having it */ }
}
