package io.github.brooklss.profactor;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;

/** Every notification the app shows. */
final class Notes {
    static final int GOING = 1;
    private static final int CUE = 2, NEWS = 3;

    private static NotificationManager manager(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        if (m.getNotificationChannel("cues") == null) {
            NotificationChannel going = new NotificationChannel("going", "Run or timer in progress", NotificationManager.IMPORTANCE_LOW);
            going.setShowBadge(false);
            // the same sound the app makes when rest is over
            NotificationChannel cues = new NotificationChannel("cues", "Rest and interval alerts", NotificationManager.IMPORTANCE_HIGH);
            cues.setSound(Uri.parse("android.resource://" + c.getPackageName() + "/raw/rest"), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            cues.enableVibration(true);
            cues.setVibrationPattern(new long[]{0, 250, 120, 250});
            NotificationChannel news = new NotificationChannel("news", "Reminders and friends", NotificationManager.IMPORTANCE_DEFAULT);
            m.createNotificationChannel(going); m.createNotificationChannel(cues); m.createNotificationChannel(news);
        }
        return m;
    }
    static boolean allowed(Context c) { return c.getSystemService(NotificationManager.class).areNotificationsEnabled(); }

    private static Notification.Builder make(Context c, String channel, String title, String text, String url) {
        manager(c);
        Intent open = new Intent(c, MainActivity.class).setAction("open" + url).putExtra("url", url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return new Notification.Builder(c, channel).setSmallIcon(R.drawable.ic_note).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
                .setVisibility(Notification.VISIBILITY_PUBLIC).setContentIntent(PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    }

    /** The one that stays: the run's distance, or a countdown to the next cue. */
    static Notification going(Context c, String run, String runText, KeepService.Cue cue) {
        Notification.Builder b = run != null ? make(c, "going", run, runText, "/#run")
                : cue != null ? make(c, "going", cue.now, cue.next, cue.url).setUsesChronometer(true).setChronometerCountDown(true).setWhen(cue.at).setShowWhen(true)
                : make(c, "going", "ProFactor", "", "/#train");
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.setOngoing(true).setOnlyAlertOnce(true).setCategory(run != null ? Notification.CATEGORY_WORKOUT : Notification.CATEGORY_STOPWATCH).build();
    }
    static void cue(Context c, KeepService.Cue q) {
        manager(c).notify(CUE, make(c, "cues", q.title, q.body, q.url).setAutoCancel(true).setCategory(Notification.CATEGORY_ALARM).setTimeoutAfter(20 * 60000).build());
    }
    static void update(Context c, Notification going) { manager(c).notify(GOING, going); }
    static void clearCue(Context c) { manager(c).cancel(CUE); }
    static void news(Context c, String title, String body, String url, String tag) {
        manager(c).notify(tag, NEWS, make(c, "news", title, body, url).setAutoCancel(true).build());
    }
}
