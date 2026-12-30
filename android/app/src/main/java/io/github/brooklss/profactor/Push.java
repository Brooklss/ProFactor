package io.github.brooklss.profactor;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;
import org.unifiedpush.android.connector.ConstantsKt;
import org.unifiedpush.android.connector.FailedReason;
import org.unifiedpush.android.connector.PushService;
import org.unifiedpush.android.connector.UnifiedPush;
import org.unifiedpush.android.connector.data.PushEndpoint;
import org.unifiedpush.android.connector.data.PushMessage;

import java.nio.charset.StandardCharsets;

/**
 * Reminders and friends' news from the ProFactor server. This is ordinary Web Push (encrypted, signed with the server's own key), which
 * Google Play services also deliver to apps, so there is no Firebase project behind it.
 */
public class Push extends PushService {
    private static SharedPreferences store(Context c) { return c.getSharedPreferences("push", Context.MODE_PRIVATE); }
    static String endpoint(Context c) { return store(c).getString("endpoint", ""); }

    /** This phone's address for messages signed with that key, or null if there is none yet. */
    static JSONObject address(Context c, String key) throws JSONException {
        SharedPreferences s = store(c);
        if (!s.contains("endpoint") || !key.equals(s.getString("key", ""))) return null;
        return new JSONObject().put("endpoint", s.getString("endpoint", "")).put("p256dh", s.getString("p256dh", "")).put("auth", s.getString("auth", ""));
    }
    static boolean possible(Context c) { return UnifiedPush.getDistributors(c).contains(c.getPackageName()); }
    /** Asks for an address; it arrives in onNewEndpoint. False if this phone can't have one. */
    static boolean register(Context c, String key) {
        try {
            if (!possible(c)) return false;
            if (!key.equals(store(c).getString("key", ""))) store(c).edit().clear().putString("key", key).apply();
            UnifiedPush.saveDistributor(c, c.getPackageName());
            UnifiedPush.register(c, ConstantsKt.INSTANCE_DEFAULT, null, key);
            return true;
        } catch (Exception e) { Log.w("ProFactor", "push", e); return false; }
    }
    static void forget(Context c) {
        store(c).edit().clear().apply();
        try { UnifiedPush.unregister(c, ConstantsKt.INSTANCE_DEFAULT); } catch (Exception e) { Log.w("ProFactor", "push", e); }
    }

    @Override public void onNewEndpoint(PushEndpoint e, String instance) {
        if (e.getPubKeySet() == null) return;
        store(this).edit().putString("endpoint", e.getUrl()).putString("p256dh", e.getPubKeySet().getPubKey()).putString("auth", e.getPubKeySet().getAuth()).apply();
        MainActivity.pushAnswer(true);
    }
    @Override public void onRegistrationFailed(FailedReason why, String instance) { Log.w("ProFactor", "push: " + why); MainActivity.pushFailed(why == FailedReason.NETWORK || why == FailedReason.INTERNAL_ERROR); }
    @Override public void onUnregistered(String instance) { store(this).edit().clear().apply(); }
    @Override public void onMessage(PushMessage m, String instance) {
        if (!m.getDecrypted()) { Log.w("ProFactor", "push: could not decrypt"); return; }
        try {
            JSONObject j = new JSONObject(new String(m.getContent(), StandardCharsets.UTF_8));
            Notes.news(this, j.optString("title", "ProFactor"), j.optString("body"), j.optString("url", "/#today"), j.optString("tag", "news"));
        } catch (JSONException e) { Log.w("ProFactor", "push message", e); }
    }
}
