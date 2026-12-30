package io.github.brooklss.profactor;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

import java.util.ArrayList;

/**
 * Keeps ProFactor going while the phone is locked or another app is open: during a run (GPS), and while a rest, an interval session or
 * another timer still has something to say. Android shows a notification for as long as it runs.
 */
public class KeepService extends Service {
    static final class Cue {
        long at; String title, body, url, now, next;
    }
    private static final long HOURS_6 = 6 * 3600 * 1000L;
    private static KeepService live;
    private static boolean starting, run, died;
    private static String runTitle = "", runText = "";
    private static final ArrayList<Cue> cues = new ArrayList<>();

    private final Handler clock = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock awake;
    private int shown = -1; // what Android was told this is for

    static boolean running() { return run; }
    static void track(Context c, boolean on, String title, String text) {
        SharedPreferences s = c.getSharedPreferences("app", MODE_PRIVATE);
        if (on && !run && s.contains("run")) died = true;
        boolean news = on != run || !title.equals(runTitle);
        run = on; runTitle = title; runText = text;
        if (news) s.edit().putString("run", on ? title : null).apply();
        Gps.it.keep(c, on);
        update(c);
    }
    /** Did the phone close the app in the middle of the run? Says so once. */
    static boolean died() { boolean d = died && run; died = false; return d; }
    /** Everything the timers still have to say while the app is away, in order. An empty list when it is back. */
    static void setCues(Context c, ArrayList<Cue> list) {
        cues.clear(); cues.addAll(list);
        if (list.isEmpty()) Notes.clearCue(c);
        update(c);
    }
    private static boolean tracking(Context c) { return run && Gps.precise(c); }

    static void update(Context c) {
        if (live != null) { live.refresh(); return; }
        if (starting || (!tracking(c) && cues.isEmpty())) return;
        try { starting = true; c.startForegroundService(new Intent(c, KeepService.class)); }
        catch (RuntimeException e) { starting = false; Log.w("ProFactor", "could not keep going", e); }
    }

    @Override public void onCreate() {
        live = this; starting = false;
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ProFactor:keep");
        awake.setReferenceCounted(false);
        awake.acquire(HOURS_6);
    }
    @Override public int onStartCommand(Intent i, int flags, int id) {
        if (i == null && !run) { // Android closed the whole app to free memory, and started this again: carry on with the run
            String title = getSharedPreferences("app", MODE_PRIVATE).getString("run", null);
            if (title != null) { run = died = true; runTitle = title; runText = ""; Gps.it.keep(this, true); Gps.it.start(this); }
        }
        show(); // Android wants the notification within seconds, also if it is over already
        refresh();
        return START_STICKY;
    }
    @Override public void onDestroy() { live = null; clock.removeCallbacksAndMessages(null); awake.release(); }
    @Override public IBinder onBind(Intent i) { return null; }

    private void refresh() {
        clock.removeCallbacksAndMessages(null);
        if (!tracking(this) && cues.isEmpty()) { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); return; }
        show();
        if (!cues.isEmpty()) clock.postDelayed(this::ring, Math.max(0, cues.get(0).at - System.currentTimeMillis()));
    }
    private void ring() {
        while (!cues.isEmpty() && cues.get(0).at <= System.currentTimeMillis() + 60) Notes.cue(this, cues.remove(0));
        refresh();
    }
    private void show() {
        Cue c = cues.isEmpty() ? null : cues.get(0);
        Notification n = Notes.going(this, tracking(this) ? runTitle : null, runText, c);
        int kind = Build.VERSION.SDK_INT < 29 ? 0 : (tracking(this) ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0)
                | (Build.VERSION.SDK_INT >= 34 && (c != null || !tracking(this)) ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0);
        if (kind == shown) { Notes.update(this, n); return; }
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(Notes.GOING, n, kind); else startForeground(Notes.GOING, n);
            shown = kind;
        } catch (RuntimeException e) { Log.w("ProFactor", "not allowed to keep going", e); }
    }
}
