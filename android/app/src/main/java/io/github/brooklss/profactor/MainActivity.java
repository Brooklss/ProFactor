package io.github.brooklss.profactor;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.util.Base64;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.core.content.FileProvider;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * The website in a window of its own. The page talks to the app through `pfApp` (see public/js/native.js), which exists only on our own
 * address; every other address opens in the browser.
 */
public class MainActivity extends Activity {
    private static final String TAG = "ProFactor", SITE = BuildConfig.SITE;
    private static final int PICK = 1, LISTEN = 2, SAVE = 3, STEPS = 4;
    @SuppressLint("StaticFieldLeak") private static MainActivity live;

    private final Handler main = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private WebView web;
    private View wait, trouble;
    private JavaScriptReplyProxy page;
    private boolean ready, failed, wantGps;
    private String link; // to open once the page is up
    private int listenId, saveId, pushId, stepsId;
    private byte[] saveBytes;
    private ValueCallback<Uri[]> picking;
    private Uri photo;
    private final ArrayDeque<String[]> askFor = new ArrayDeque<>();
    private final ArrayDeque<Runnable> askThen = new ArrayDeque<>();

    // ---------- the window ----------
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        live = this;
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) { // draw behind the bars, and keep the page clear of them and of the keyboard
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setStatusBarColor(Color.TRANSPARENT);
            getWindow().setNavigationBarColor(Color.TRANSPARENT);
            root.setOnApplyWindowInsetsListener((v, in) -> {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        // reopened from the recent apps, Android hands over the old link again
        link = saved == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0 ? linkOf(getIntent()) : null;
        try { makePage(); } catch (RuntimeException e) { Log.e(TAG, "no WebView", e); web = null; }
        if (web == null) { trouble("Update Android System WebView in the Play Store, then open ProFactor again.", null); return; }
        ProgressBar p = new ProgressBar(this);
        root.addView(p, new FrameLayout.LayoutParams(dp(36), dp(36), Gravity.CENTER));
        wait = p;
        web.loadUrl(SITE + "/");
    }
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    @SuppressLint("SetJavaScriptEnabled") private void makePage() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false); // it goes on counting while the phone is locked
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setGeolocationEnabled(false); // the page gets it from us, see gps()
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " ProFactorApp/" + BuildConfig.VERSION_CODE);
        WebViewCompat.addWebMessageListener(web, "pfApp", Collections.singleton(SITE), (v, message, from, top, reply) -> {
            if (!top) return;
            page = reply;
            try { does(new JSONObject(String.valueOf(message.getData()))); } catch (JSONException | RuntimeException e) { Log.e(TAG, "message", e); }
        });
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
    }

    private final class Pages extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if ((u.getScheme() + "://" + u.getEncodedAuthority()).equals(SITE)) return false;
            browse(u.toString());
            return true;
        }
        @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) { ready = false; failed = false; }
        @Override public void onPageFinished(WebView v, String url) { if (!failed) shown(); }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) offline(); }
        @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) { if (r.isForMainFrame() && e.getStatusCode() >= 500) offline(); }
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { // Android took the page's memory: start it again
            root.removeView(v); v.destroy(); web = null; page = null; ready = false;
            recreate();
            return true;
        }
    }
    private void shown() { if (wait != null) { root.removeView(wait); wait = null; } if (trouble != null) { root.removeView(trouble); trouble = null; } }
    private void offline() { failed = true; trouble("ProFactor can’t be reached. Check your connection.", () -> { shown(); web.reload(); }); }
    private void trouble(String text, Runnable again) {
        shown();
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.BLACK);
        box.setPadding(dp(32), 0, dp(32), 0);
        TextView t = new TextView(this);
        t.setText(text); t.setTextColor(Color.WHITE); t.setTextSize(17); t.setGravity(Gravity.CENTER);
        box.addView(t);
        if (again != null) {
            Button b = new Button(this);
            b.setText("Try again"); b.setAllCaps(false);
            b.setOnClickListener(v -> again.run());
            LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(-2, -2);
            at.topMargin = dp(20);
            box.addView(b, at);
        }
        root.addView(trouble = box, new FrameLayout.LayoutParams(-1, -1));
    }

    @Override protected void onStop() { super.onStop(); if (!KeepService.running()) Gps.it.stop(); }
    @Override protected void onDestroy() {
        if (live == this) live = null;
        if (web != null) { root.removeView(web); web.destroy(); web = null; }
        page = null;
        super.onDestroy();
    }
    @SuppressWarnings("deprecation") @Override public void onBackPressed() { if (ready && page != null) send("{\"on\":\"back\"}"); else moveTaskToBack(true); }
    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        String l = linkOf(i);
        if (l == null) return;
        if (ready) send(json("on", "link", "url", l)); else link = l;
    }
    /** From a notification: '/#train'. From the browser after signing in with Google: '#gauth=…'. */
    private static String linkOf(Intent i) {
        Uri u = i.getData();
        if (u != null && "profactor".equals(u.getScheme()) && u.getEncodedQuery() != null && u.getEncodedQuery().startsWith("gauth")) return "#" + u.getEncodedQuery();
        String url = i.getStringExtra("url");
        return url != null && url.matches("/#[a-z]+") ? url : null;
    }
    private void theme(boolean dark) {
        root.setBackgroundColor(dark ? Color.BLACK : Color.WHITE);
        if (web != null) web.setBackgroundColor(dark ? Color.BLACK : Color.WHITE);
        if (Build.VERSION.SDK_INT >= 30) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) c.setSystemBarsAppearance(dark ? 0 : light, light);
        } else {
            getWindow().setStatusBarColor(dark ? Color.BLACK : Color.WHITE);
            getWindow().setNavigationBarColor(dark ? Color.BLACK : Color.WHITE);
            getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
    }

    // ---------- talking with the page ----------
    private void send(String json) { if (page != null) try { page.postMessage(json); } catch (RuntimeException e) { Log.w(TAG, "page is gone", e); } }
    /** For the services: goes to the page if there is one. */
    static void tell(String json) { if (live != null) live.send(json); }
    private static String json(Object... pairs) {
        JSONObject j = new JSONObject();
        try { for (int i = 0; i < pairs.length; i += 2) j.put((String) pairs[i], pairs[i + 1]); } catch (JSONException ignored) { /* the names are ours */ }
        return j.toString();
    }

    private void does(JSONObject m) throws JSONException {
        int id = m.optInt("id");
        switch (m.getString("do")) {
            case "hello": hello(id); break;
            case "theme": theme(m.optBoolean("dark")); break;
            case "leave": moveTaskToBack(true); break;
            case "screen": screen(m.optBoolean("on")); break;
            case "open": browse(m.getString("url")); break;
            case "gps": gps(m.optBoolean("on"), m.optLong("since"), m.optBoolean("quiet")); break;
            case "track":
                KeepService.track(this, m.optBoolean("on"), m.optString("title"), m.optString("text"));
                if (m.optBoolean("on") && !asked()) askNotify(() -> KeepService.update(this)); // so the run can show on the lock screen
                break;
            case "cues": cues(m.getJSONArray("list")); break;
            case "allowNotify": askNotify(() -> send(json("id", id, "notify", Notes.allowed(this)))); break;
            case "pushOn": askNotify(() -> pushOn(id, m.optString("key"))); break;
            case "pushOff": Push.forget(this); break;
            case "steps": steps(id); break;
            case "stepsOn": stepsOn(id, m.getString("way")); break;
            case "stepsOff": Steps.off(this); steps(id); break;
            case "settings": settings(m.optString("page")); break;
            case "share": share(m); break;
            case "save": save(id, m); break;
            case "listen": listen(id, m.optString("lang")); break;
            default: Log.w(TAG, "unknown: " + m.getString("do"));
        }
    }
    private void hello(int id) {
        ready = true;
        send(json("id", id, "notify", Notes.allowed(this), "blocked", blocked(), "push", Push.endpoint(this), "link", link == null ? "" : link, "died", KeepService.died()));
        link = null;
    }
    private void screen(boolean on) { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }
    private void browse(String url) {
        Uri u = Uri.parse(url);
        if (!"https".equals(u.getScheme()) && !"http".equals(u.getScheme()) && !"mailto".equals(u.getScheme())) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException e) { toast("No browser found"); }
    }
    private void toast(String text) { android.widget.Toast.makeText(this, text, android.widget.Toast.LENGTH_LONG).show(); }
    private void settings(String which) {
        Intent health = "steps".equals(which) ? Steps.settings(this) : null;
        if (health != null) try { startActivity(health); return; } catch (ActivityNotFoundException | SecurityException e) { Log.w(TAG, "settings", e); }
        startActivity("location".equals(which) ? new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS) : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
    }

    // ---------- permissions: Android shows one question at a time, so they queue ----------
    private void permit(String[] what, Runnable then) {
        askFor.add(what); askThen.add(then);
        if (askFor.size() == 1) requestPermissions(what, 1);
    }
    @Override public void onRequestPermissionsResult(int code, String[] what, int[] how) {
        super.onRequestPermissionsResult(code, what, how);
        if (askFor.isEmpty()) return;
        askFor.remove();
        askThen.remove().run();
        if (!askFor.isEmpty()) requestPermissions(askFor.peek(), 1);
    }
    private SharedPreferences memory() { return getSharedPreferences("app", MODE_PRIVATE); }
    private boolean asked() { return Notes.allowed(this) || memory().getBoolean("askedNotify", false); }
    private boolean blocked() {
        return !Notes.allowed(this) && (Build.VERSION.SDK_INT < 33 || (asked() && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)));
    }
    private void askNotify(Runnable then) {
        if (Notes.allowed(this) || Build.VERSION.SDK_INT < 33) { then.run(); return; }
        memory().edit().putBoolean("askedNotify", true).apply();
        permit(new String[]{Manifest.permission.POST_NOTIFICATIONS}, then);
    }

    // ---------- GPS ----------
    /** since: also send what was kept after this time. quiet: don't ask for permission, only say what is wrong. */
    private void gps(boolean on, long since, boolean quiet) {
        wantGps = on;
        if (!on) { if (!KeepService.running()) Gps.it.stop(); return; }
        if (Gps.precise(this) || quiet) { gpsNow(since); return; }
        permit(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, () -> { if (wantGps) gpsNow(since); });
    }
    private void gpsNow(long since) {
        if (!Gps.precise(this)) { send(json("on", "gps", "problem", Gps.rough(this) ? "vague" : "blocked")); return; }
        send("{\"on\":\"gps\",\"problem\":\"" + (Gps.enabled(this) ? "" : "off") + "\"}");
        send("{\"on\":\"fixes\",\"list\":" + Gps.it.since(since) + "}");
        Gps.it.start(this);
        KeepService.update(this); // a run may have been waiting for the permission
    }

    // ---------- timers and notifications ----------
    private void cues(JSONArray list) throws JSONException {
        ArrayList<KeepService.Cue> out = new ArrayList<>();
        for (int i = 0; i < list.length(); i++) {
            JSONObject j = list.getJSONObject(i);
            KeepService.Cue c = new KeepService.Cue();
            c.at = j.getLong("at"); c.title = j.optString("title"); c.body = j.optString("body"); c.url = j.optString("url", "/#train");
            c.now = j.optString("now", "ProFactor"); c.next = j.optString("next", c.body);
            out.add(c);
        }
        KeepService.setCues(this, out);
    }
    private void pushOn(int id, String key) {
        if (!Notes.allowed(this)) { send(json("id", id, "notify", false)); return; }
        pushId = id; pushKey = key; pushTries = 0;
        boolean can = Push.register(this, key);
        if (!can || Push.endpoint(this).length() > 0) { pushAnswer(can); return; }
        main.postDelayed(() -> { if (pushId == id) pushAnswer(false); }, 25000);
    }
    private String pushKey = "";
    private int pushTries;
    /** Google can be busy for a moment, such as while it updates itself. Then ask again a few times before giving up. */
    static void pushFailed(boolean busy) {
        MainActivity a = live;
        if (a == null) return;
        a.main.post(() -> {
            int id = a.pushId;
            if (id == 0) return;
            if (!busy || a.pushTries >= 3) { pushAnswer(false); return; }
            a.main.postDelayed(() -> { if (a.pushId == id) Push.register(a, a.pushKey); }, 3000L * ++a.pushTries);
        });
    }
    /** Google answered, or didn't. */
    static void pushAnswer(boolean ok) {
        MainActivity a = live;
        if (a == null) return;
        a.main.post(() -> {
            if (a.pushId == 0) return;
            try {
                JSONObject j = ok ? Push.address(a, a.pushKey) : null;
                if (j == null) j = new JSONObject().put("error", Push.possible(a) ? "Google didn’t answer. Try again in a few minutes. Workout alerts still work." : "Reminders need Google Play services, which this phone doesn’t have. Workout alerts still work.");
                a.send(j.put("id", a.pushId).put("notify", true).toString());
                a.pushId = 0;
            } catch (JSONException e) { Log.w(TAG, "push", e); }
        });
    }

    // ---------- steps ----------
    private void steps(int id) {
        Steps.read(this, j -> { try { send(j.put("id", id).toString()); } catch (JSONException ignored) { /* the name is ours */ } });
    }
    private void stepsOn(int id, String way) {
        Steps.want(this, way);
        boolean connect = "connect".equals(way);
        if (connect && Build.VERSION.SDK_INT < 34) {
            stepsId = id;
            try { startActivityForResult(Steps.question(this), STEPS); } catch (ActivityNotFoundException e) { steps(id); }
        } else if (!connect && Build.VERSION.SDK_INT < 29) steps(id);
        else permit(new String[]{connect ? Steps.READ : Manifest.permission.ACTIVITY_RECOGNITION}, () -> steps(id));
    }

    // ---------- files ----------
    private File out(String name) {
        File dir = new File(getCacheDir(), "out");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return new File(dir, new File(name).getName().replaceAll("[^\\w. ()-]", "_"));
    }
    private Uri uriOf(File f) { return FileProvider.getUriForFile(this, getPackageName() + ".files", f); }
    private void share(JSONObject m) throws JSONException {
        JSONArray files = m.optJSONArray("files");
        ArrayList<Uri> uris = new ArrayList<>();
        String type = "text/plain";
        for (int i = 0; files != null && i < files.length(); i++) {
            JSONObject f = files.getJSONObject(i);
            File to = out(f.getString("name"));
            try (FileOutputStream o = new FileOutputStream(to)) { o.write(Base64.decode(f.getString("data"), Base64.DEFAULT)); } catch (IOException e) { Log.w(TAG, "share", e); continue; }
            uris.add(uriOf(to)); type = f.optString("type", "*/*");
        }
        Intent s = new Intent(uris.size() > 1 ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND).setType(type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (m.optString("text").length() > 0) s.putExtra(Intent.EXTRA_TEXT, m.getString("text"));
        if (m.optString("title").length() > 0) s.putExtra(Intent.EXTRA_SUBJECT, m.getString("title")).putExtra(Intent.EXTRA_TITLE, m.getString("title"));
        if (uris.size() > 1) s.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris); else if (uris.size() == 1) s.putExtra(Intent.EXTRA_STREAM, uris.get(0));
        if (!uris.isEmpty()) {
            ClipData clip = ClipData.newRawUri("", uris.get(0));
            for (int i = 1; i < uris.size(); i++) clip.addItem(new ClipData.Item(uris.get(i)));
            s.setClipData(clip);
        }
        startActivity(Intent.createChooser(s, null));
    }
    private void save(int id, JSONObject m) throws JSONException {
        byte[] data = Base64.decode(m.getString("data"), Base64.DEFAULT);
        String name = m.getString("name"), type = m.optString("type", "application/octet-stream").split(";")[0];
        if (Build.VERSION.SDK_INT < 29) { // older Android: the person picks where
            saveBytes = data; saveId = id;
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE);
            return;
        }
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, type);
        Uri to = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        send(json("id", id, "where", write(to, data) ? "Downloads" : ""));
    }
    private boolean write(Uri to, byte[] data) {
        if (to == null) return false;
        try (OutputStream o = getContentResolver().openOutputStream(to)) { if (o == null) return false; o.write(data); return true; } catch (IOException e) { Log.w(TAG, "save", e); return false; }
    }
    private void listen(int id, String lang) {
        listenId = id;
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        if (lang.length() > 0) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        try { startActivityForResult(i, LISTEN); } catch (ActivityNotFoundException e) { send(json("id", id, "error", "service-not-allowed")); }
    }

    // ---------- photos, files and the barcode camera ----------
    private final class Chrome extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest r) {
            boolean camera = SITE.equals(r.getOrigin().toString().replaceAll("/$", "")) && List.of(r.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
            if (!camera) { r.deny(); return; }
            withCamera(ok -> { if (ok) r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else r.deny(); });
        }
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = cb; photo = null;
            boolean image = p.getAcceptTypes().length > 0;
            for (String t : p.getAcceptTypes()) if (!t.startsWith("image/") && !t.matches("(?i)\\.(jpe?g|png|webp|heic|heif|gif|avif)")) image = false;
            boolean images = image;
            // several types can't be told to the picker reliably, so for files it shows everything
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(images ? "image/*" : "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            if (!images) { start(pick); return true; }
            withCamera(ok -> {
                Intent snap = ok ? snap() : null;
                if (snap != null && p.isCaptureEnabled()) start(snap);
                else start(snap == null || p.isCaptureEnabled() ? pick : Intent.createChooser(pick, null).putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{snap}));
            });
            return true;
        }
        private Intent snap() {
            photo = uriOf(out("photo-" + System.currentTimeMillis() + ".jpg"));
            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newRawUri("", photo));
            return i.resolveActivity(getPackageManager()) == null ? null : i;
        }
        private void start(Intent i) { try { startActivityForResult(i, PICK); } catch (ActivityNotFoundException e) { picked(null); toast("No app found for that"); } }
    }
    private interface Answer { void got(boolean ok); }
    private boolean hasCamera() { return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; }
    private void withCamera(Answer a) { if (hasCamera()) a.got(true); else permit(new String[]{Manifest.permission.CAMERA}, () -> a.got(hasCamera())); }
    private void picked(Uri[] what) { if (picking != null) picking.onReceiveValue(what); picking = null; }

    @Override protected void onActivityResult(int code, int result, Intent d) {
        super.onActivityResult(code, result, d);
        boolean ok = result == RESULT_OK;
        if (code == PICK) {
            if (!ok) { picked(null); return; }
            if (d != null && d.getClipData() != null && d.getData() == null && d.getClipData().getItemCount() > 0 && d.getClipData().getItemAt(0).getUri() != null) {
                Uri[] all = new Uri[d.getClipData().getItemCount()];
                for (int i = 0; i < all.length; i++) all[i] = d.getClipData().getItemAt(i).getUri();
                picked(all);
            } else if (d != null && d.getData() != null) picked(new Uri[]{d.getData()});
            else picked(photo == null ? null : new Uri[]{photo});
        } else if (code == LISTEN) {
            ArrayList<String> said = ok && d != null ? d.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
            send(json("id", listenId, "text", said == null || said.isEmpty() ? "" : said.get(0)));
        } else if (code == STEPS) {
            steps(stepsId);
        } else if (code == SAVE) {
            boolean done = ok && d != null && write(d.getData(), saveBytes);
            saveBytes = null;
            send(json("id", saveId, "where", done ? "your phone" : ""));
        }
    }
}
