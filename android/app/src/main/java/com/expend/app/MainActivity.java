package com.expend.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {

    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + ASSET_HOST + "/index.html";
    private static final String PREFS_NAME = "expend_native_prefs";
    private static final String LEGACY_PREFS_NAME = "tab_native_prefs";
    private static final String AUTH_PREFS_NAME = "expend_auth_prefs";
    private static final String KEY_SURFACE_HEX = "surface_hex";
    private static final String KEY_IS_LIGHT = "is_light";
    private static final String KEY_LAST_NOTIFIED_TAG = "last_notified_release_tag";
    private static final String KEY_LAST_LAUNCHED_VERSION_CODE = "last_launched_version_code";

    private static final String OAUTH_REDIRECT_URI = "com.expend.app:/oauth2redirect";
    private static final String DRIVE_BACKUP_NAME = "expend-cloud-sync-v1.json";

    private static final String CHANNEL_UPDATES = "expend_updates";
    private static final int NOTIF_UPDATE_AVAILABLE = 4011;
    private static final int NOTIF_UPDATE_PROGRESS = 4012;
    private static final int REQ_NOTIFY_PERMISSION = 7001;
    private static final String EXTRA_OPEN_UPDATES = "open_update_sheet";
    private static final String ACTION_INSTALL_RESULT = "com.expend.app.INSTALL_RESULT";

    private WebView webView;
    private final Map<String, byte[]> bundledAssetCache = new ConcurrentHashMap<>();
    private final ExecutorService networkExecutor = Executors.newFixedThreadPool(3);
    private int safeTopDp = 0;
    private int safeBottomDp = 0;
    private int lastImeBottomPx = -1;
    private boolean lastImeVisible = false;
    private boolean pendingOpenUpdatesFromIntent = false;
    private Uri pendingOAuthRedirectUri = null;
    private String pendingDeepLinkUrl = null;
    private volatile boolean pageLoaded = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        ensureNotificationChannel();
        captureLaunchIntent(getIntent());

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        long currentVersionCode = getInstalledVersionCode();
        long prevVersionCode = prefs.getLong(KEY_LAST_LAUNCHED_VERSION_CODE, 0L);
        if (currentVersionCode > prevVersionCode) {
            prefs.edit()
                .remove(KEY_LAST_NOTIFIED_TAG)
                .putLong(KEY_LAST_LAUNCHED_VERSION_CODE, currentVersionCode)
                .apply();
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.cancel(NOTIF_UPDATE_AVAILABLE);
                nm.cancel(NOTIF_UPDATE_PROGRESS);
            }
        }
        if (!prefs.contains(KEY_SURFACE_HEX)) {
            SharedPreferences legacy = getSharedPreferences(LEGACY_PREFS_NAME, MODE_PRIVATE);
            if (legacy.contains(KEY_SURFACE_HEX)) {
                prefs.edit()
                    .putString(KEY_SURFACE_HEX, legacy.getString(KEY_SURFACE_HEX, "#0B0B0D"))
                    .putBoolean(KEY_IS_LIGHT, legacy.getBoolean(KEY_IS_LIGHT, false))
                    .apply();
            }
        }

        int initialBg = Color.parseColor("#0B0B0D");
        try {
            initialBg = Color.parseColor(prefs.getString(KEY_SURFACE_HEX, "#0B0B0D"));
        } catch (IllegalArgumentException ignored) {
        }
        boolean initialLight = prefs.getBoolean(KEY_IS_LIGHT, false);

        configureEdgeToEdge(initialBg, initialLight);

        webView = new WebView(this);
        webView.setBackgroundColor(initialBg);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setDisplayZoomControls(false);
        settings.setBuiltInZoomControls(true);
        settings.setSupportZoom(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }

        ExpendNativeBridge bridge = new ExpendNativeBridge();
        webView.addJavascriptInterface(bridge, "ExpendNativeBridge");
        webView.addJavascriptInterface(bridge, "TabNativeBridge");

        webView.setOnApplyWindowInsetsListener((view, insets) -> {
            float density = getResources().getDisplayMetrics().density;
            int nextTopDp;
            int nextBottomDp;
            boolean nextImeVisible = lastImeVisible;
            int nextImeBottomPx = 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                int topPx = insets.getInsets(WindowInsets.Type.statusBars() | WindowInsets.Type.displayCutout()).top;
                int navBottomPx = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
                int imeBottomPx = insets.getInsets(WindowInsets.Type.ime()).bottom;
                nextImeVisible = imeBottomPx > navBottomPx;
                nextTopDp = Math.round(topPx / density);
                nextBottomDp = nextImeVisible ? 0 : Math.round(navBottomPx / density);
                nextImeBottomPx = nextImeVisible ? imeBottomPx : 0;
                if (nextImeBottomPx != lastImeBottomPx) {
                    lastImeBottomPx = nextImeBottomPx;
                    view.setPadding(0, 0, 0, nextImeBottomPx);
                }
            } else {
                nextTopDp = Math.round(insets.getSystemWindowInsetTop() / density);
                nextBottomDp = Math.round(insets.getSystemWindowInsetBottom() / density);
            }
            if (nextTopDp != safeTopDp || nextBottomDp != safeBottomDp || nextImeVisible != lastImeVisible) {
                safeTopDp = nextTopDp;
                safeBottomDp = nextBottomDp;
                lastImeVisible = nextImeVisible;
                pushSafeAreaToWeb();
            }
            return insets;
        });

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && ASSET_HOST.equalsIgnoreCase(uri.getHost())) {
                    return serveBundledAsset(uri.getPath());
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                pageLoaded = true;
                pushSafeAreaToWeb();
                if (pendingOpenUpdatesFromIntent) {
                    pendingOpenUpdatesFromIntent = false;
                    dispatchOpenUpdatesToWeb();
                }
                if (pendingOAuthRedirectUri != null) {
                    Uri oauthUri = pendingOAuthRedirectUri;
                    pendingOAuthRedirectUri = null;
                    handleGoogleOAuthRedirect(oauthUri);
                }
                if (pendingDeepLinkUrl != null) {
                    String deepUrl = pendingDeepLinkUrl;
                    pendingDeepLinkUrl = null;
                    dispatchDeepLinkToWeb(deepUrl);
                }
                // Quietly keep Firebase ID token fresh if nearing 1-hour expiry
                networkExecutor.execute(() -> ensureFreshFirebaseIdToken(false));
            }
        });

        setContentView(webView);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                new OnBackInvokedCallback() {
                    @Override
                    public void onBackInvoked() {
                        handleBackNavigation();
                    }
                }
            );
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(START_URL);
        }
    }

    private void captureLaunchIntent(Intent intent) {
        if (intent == null) return;
        if (intent.getBooleanExtra(EXTRA_OPEN_UPDATES, false)) {
            pendingOpenUpdatesFromIntent = true;
        }
        Uri data = intent.getData();
        if (data != null && "com.expend.app".equals(data.getScheme()) && "/oauth2redirect".equals(data.getPath())) {
            pendingOAuthRedirectUri = data;
        } else if (isExpendWebAppLink(data)) {
            pendingDeepLinkUrl = data.toString();
        }
    }

    private static boolean isExpendWebAppLink(Uri data) {
        if (data == null) return false;
        String host = data.getHost();
        String path = data.getPath();
        return "https".equalsIgnoreCase(data.getScheme())
            && "expend-ef2a8.web.app".equalsIgnoreCase(host)
            && path != null
            && (path.startsWith("/r.html") || path.startsWith("/j.html"));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent == null) return;

        if (ACTION_INSTALL_RESULT.equals(intent.getAction())) {
            handlePackageInstallerCallback(intent);
            return;
        }

        Uri data = intent.getData();
        if (data != null && "com.expend.app".equals(data.getScheme()) && "/oauth2redirect".equals(data.getPath())) {
            if (pageLoaded) {
                handleGoogleOAuthRedirect(data);
            } else {
                pendingOAuthRedirectUri = data;
            }
            return;
        }

        if (isExpendWebAppLink(data)) {
            if (pageLoaded) {
                dispatchDeepLinkToWeb(data.toString());
            } else {
                pendingDeepLinkUrl = data.toString();
            }
            return;
        }

        if (intent.getBooleanExtra(EXTRA_OPEN_UPDATES, false)) {
            if (pageLoaded) {
                dispatchOpenUpdatesToWeb();
            } else {
                pendingOpenUpdatesFromIntent = true;
            }
        }
    }

    private void handlePackageInstallerCallback(Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            @SuppressWarnings("deprecation")
            Intent confirmIntent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)
                : intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirmIntent != null) {
                try {
                    startActivity(confirmIntent);
                    emitUpdateEvent("ready_to_install", 100, null, null);
                } catch (Exception e) {
                    cancelProgressNotification();
                    emitUpdateEvent("error", 0, "Unable to launch package installer", null);
                }
            }
        } else if (status == PackageInstaller.STATUS_SUCCESS) {
            cancelProgressNotification();
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.cancel(NOTIF_UPDATE_AVAILABLE);
            }
            emitUpdateEvent("installed", 100, null, null);
        } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
            cancelProgressNotification();
            emitUpdateEvent("idle", 0, "Update cancelled", null);
        } else {
            cancelProgressNotification();
            String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            emitUpdateEvent("error", 0, msg != null && !msg.isEmpty() ? msg : "Package install failed", null);
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        networkExecutor.shutdownNow();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBackNavigation();
    }

    private void handleBackNavigation() {
        if (webView == null) {
            finish();
            return;
        }
        webView.evaluateJavascript(
            "(function(){ return Boolean((window.__expendHandleBack && window.__expendHandleBack()) || (window.__tabHandleBack && window.__tabHandleBack())); })()",
            value -> {
                if ("true".equals(value)) {
                    return;
                }
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    finish();
                }
            }
        );
    }

    private void pushSafeAreaToWeb() {
        if (webView == null) return;
        final String js = String.format(
            Locale.US,
            "document.documentElement.style.setProperty('--safe-top','%dpx');" +
            "document.documentElement.style.setProperty('--safe-bottom','%dpx');" +
            "document.documentElement.style.setProperty('--ime-open','%s');" +
            "window.dispatchEvent(new Event('expend-ime-change'));",
            safeTopDp,
            safeBottomDp,
            lastImeVisible ? "1" : "0"
        );
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void dispatchOpenUpdatesToWeb() {
        if (webView == null) return;
        webView.post(() -> webView.evaluateJavascript(
            "window.__expendOpenUpdates && window.__expendOpenUpdates();",
            null
        ));
    }

    private void dispatchDeepLinkToWeb(String url) {
        if (webView == null || url == null || url.isEmpty()) return;
        final String quoted = JSONObject.quote(url);
        webView.post(() -> webView.evaluateJavascript(
            "(function(){var u=" + quoted + ";"
            + "if(typeof window.__expendOnDeepLink==='function'){window.__expendOnDeepLink(u);}"
            + "else{window.__expendPendingDeepLink=u;}})();",
            null
        ));
    }

    private synchronized String ensureFreshFirebaseIdToken(boolean force) {
        try {
            SharedPreferences auth = getSharedPreferences(AUTH_PREFS_NAME, MODE_PRIVATE);
            String current = auth.getString("firebase_id_token", "");
            long expiryMs = auth.getLong("firebase_token_expiry", 0L);
            if (!force && !current.isEmpty() && System.currentTimeMillis() < expiryMs - 120000L) {
                return current;
            }
            String refresh = auth.getString("firebase_refresh_token", "");
            String apiKey = auth.getString("firebase_api_key", "");
            if (apiKey.isEmpty()) {
                apiKey = getString(R.string.firebase_api_key);
            }
            if (refresh.isEmpty() || apiKey.isEmpty()) {
                return current;
            }
            Map<String, String> params = new HashMap<>();
            params.put("grant_type", "refresh_token");
            params.put("refresh_token", refresh);
            JSONObject resp = httpPostForm(
                "https://securetoken.googleapis.com/v1/token?key=" + URLEncoder.encode(apiKey, "UTF-8"),
                params
            );
            String nextId = resp.optString("id_token", "");
            String nextRefresh = resp.optString("refresh_token", refresh);
            long expiresIn = resp.optLong("expires_in", 3600L);
            if (!nextId.isEmpty()) {
                auth.edit()
                    .putString("firebase_id_token", nextId)
                    .putString("firebase_refresh_token", nextRefresh)
                    .putLong("firebase_token_expiry", System.currentTimeMillis() + expiresIn * 1000L)
                    .apply();
                return nextId;
            }
            return current;
        } catch (Exception ignored) {
            SharedPreferences auth = getSharedPreferences(AUTH_PREFS_NAME, MODE_PRIVATE);
            return auth.getString("firebase_id_token", "");
        }
    }

    private void emitUpdateEvent(String phase, int progress, String errorMessage, JSONObject releaseJson) {
        if (webView == null) return;
        try {
            JSONObject payload = new JSONObject();
            payload.put("phase", phase);
            payload.put("progress", progress);
            if (errorMessage != null) payload.put("error", errorMessage);
            if (releaseJson != null) payload.put("release", releaseJson);
            final String js = "window.__expendOnUpdateEvent && window.__expendOnUpdateEvent(" + payload.toString() + ");";
            webView.post(() -> webView.evaluateJavascript(js, null));
        } catch (Exception ignored) {
        }
    }

    private void emitCloudEvent(String status, JSONObject accountJson, String syncedAt, String payloadJson, String errorMessage) {
        if (webView == null) return;
        try {
            JSONObject ev = new JSONObject();
            ev.put("status", status);
            if (accountJson != null) {
                ev.put("account", accountJson);
            } else if ("signed_out".equals(status)) {
                ev.put("account", JSONObject.NULL);
            }
            if (syncedAt != null) ev.put("syncedAt", syncedAt);
            if (payloadJson != null) ev.put("payloadJson", payloadJson);
            if (errorMessage != null) ev.put("error", errorMessage);
            final String js = "window.__expendOnCloudEvent && window.__expendOnCloudEvent(" + ev.toString() + ");";
            webView.post(() -> webView.evaluateJavascript(js, null));
        } catch (Exception ignored) {
        }
    }

    // ---------- Google PKCE + Firebase Auth + Drive AppData Sync Helpers ----------

    private static String randomUrlSafe(int byteCount) {
        byte[] bytes = new byte[byteCount];
        new SecureRandom().nextBytes(bytes);
        return Base64.encodeToString(bytes, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private static String sha256Base64Url(String verifier) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] digest = md.digest(verifier.getBytes(StandardCharsets.US_ASCII));
        return Base64.encodeToString(digest, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private static JSONObject httpPostForm(String endpoint, Map<String, String> params) throws Exception {
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> entry : params.entrySet()) {
            if (sb.length() > 0) sb.append('&');
            sb.append(URLEncoder.encode(entry.getKey(), "UTF-8"));
            sb.append('=');
            sb.append(URLEncoder.encode(entry.getValue(), "UTF-8"));
        }
        byte[] body = sb.toString().getBytes(StandardCharsets.UTF_8);
        HttpURLConnection conn = (HttpURLConnection) new URL(endpoint).openConnection();
        conn.setRequestMethod("POST");
        conn.setDoOutput(true);
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(15000);
        conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
        try (OutputStream out = conn.getOutputStream()) {
            out.write(body);
        }
        int code = conn.getResponseCode();
        InputStream in = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
        String resp = in != null ? new String(readStreamBytes(in), StandardCharsets.UTF_8) : "{}";
        conn.disconnect();
        if (code < 200 || code >= 300) {
            throw new IOException("HTTP " + code + ": " + resp);
        }
        return new JSONObject(resp);
    }

    private static JSONObject httpPostJson(String endpoint, JSONObject jsonBody, String bearerToken) throws Exception {
        byte[] body = jsonBody.toString().getBytes(StandardCharsets.UTF_8);
        HttpURLConnection conn = (HttpURLConnection) new URL(endpoint).openConnection();
        conn.setRequestMethod("POST");
        conn.setDoOutput(true);
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(15000);
        conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
        if (bearerToken != null) {
            conn.setRequestProperty("Authorization", "Bearer " + bearerToken);
        }
        try (OutputStream out = conn.getOutputStream()) {
            out.write(body);
        }
        int code = conn.getResponseCode();
        InputStream in = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
        String resp = in != null ? new String(readStreamBytes(in), StandardCharsets.UTF_8) : "{}";
        conn.disconnect();
        if (code < 200 || code >= 300) {
            throw new IOException("HTTP " + code + ": " + resp);
        }
        return new JSONObject(resp);
    }

    private String ensureValidGoogleAccessToken(SharedPreferences auth) throws Exception {
        String existing = auth.getString("google_access_token", "");
        long expiryMs = auth.getLong("google_token_expiry", 0L);
        if (!existing.isEmpty() && System.currentTimeMillis() < expiryMs - 60000L) {
            return existing;
        }
        String refresh = auth.getString("google_refresh_token", "");
        String clientId = auth.getString("oauth_client_id", "");
        if (refresh.isEmpty() || clientId.isEmpty()) {
            throw new IOException("DRIVE_REAUTH_REQUIRED");
        }
        Map<String, String> params = new HashMap<>();
        params.put("client_id", clientId);
        params.put("refresh_token", refresh);
        params.put("grant_type", "refresh_token");
        JSONObject tokenJson = httpPostForm("https://oauth2.googleapis.com/token", params);
        String nextAccess = tokenJson.optString("access_token", "");
        long expiresIn = tokenJson.optLong("expires_in", 3500L);
        if (nextAccess.isEmpty()) {
            throw new IOException("Failed refreshing Google access token");
        }
        auth.edit()
            .putString("google_access_token", nextAccess)
            .putLong("google_token_expiry", System.currentTimeMillis() + expiresIn * 1000L)
            .apply();
        return nextAccess;
    }

    private String findDriveBackupFileId(String accessToken) throws Exception {
        String query = URLEncoder.encode("name='" + DRIVE_BACKUP_NAME + "'", "UTF-8");
        String urlStr = "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=" + query + "&fields=files(id,modifiedTime)";
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(15000);
        conn.setRequestProperty("Authorization", "Bearer " + accessToken);
        int code = conn.getResponseCode();
        InputStream in = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
        String resp = in != null ? new String(readStreamBytes(in), StandardCharsets.UTF_8) : "{}";
        conn.disconnect();
        if (code < 200 || code >= 300) {
            throw new IOException("Drive lookup failed (" + code + ")");
        }
        JSONObject json = new JSONObject(resp);
        JSONArray files = json.optJSONArray("files");
        if (files != null && files.length() > 0) {
            JSONObject first = files.optJSONObject(0);
            if (first != null) return first.optString("id", "");
        }
        return "";
    }

    private String downloadDriveFile(String fileId, String accessToken) throws Exception {
        String urlStr = "https://www.googleapis.com/drive/v3/files/" + fileId + "?alt=media";
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(15000);
        conn.setRequestProperty("Authorization", "Bearer " + accessToken);
        int code = conn.getResponseCode();
        InputStream in = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
        String resp = in != null ? new String(readStreamBytes(in), StandardCharsets.UTF_8) : "";
        conn.disconnect();
        if (code < 200 || code >= 300) {
            throw new IOException("Drive download failed (" + code + ")");
        }
        return resp;
    }

    private static String getParamOrFragment(Uri uri, String key) {
        String val = uri.getQueryParameter(key);
        if (val != null && !val.isEmpty()) {
            return val;
        }
        String frag = uri.getEncodedFragment();
        if (frag != null && !frag.isEmpty()) {
            try {
                String fragVal = Uri.parse("https://expend.local/?" + frag).getQueryParameter(key);
                if (fragVal != null) {
                    return fragVal;
                }
            } catch (Exception ignored) {
            }
        }
        return "";
    }

    private void handleGoogleOAuthRedirect(Uri uri) {
        String oauthErr = getParamOrFragment(uri, "error");
        if (!oauthErr.isEmpty()) {
            String msg = "sign_in_cancelled".equals(oauthErr) || "access_denied".equals(oauthErr)
                ? "Sign-in cancelled"
                : oauthErr;
            emitCloudEvent("signed_out", null, null, null, msg);
            return;
        }

        final String state = getParamOrFragment(uri, "state");
        SharedPreferences auth = getSharedPreferences(AUTH_PREFS_NAME, MODE_PRIVATE);
        final String savedState = auth.getString("pkce_state", "");
        if (state.isEmpty() || !state.equals(savedState)) {
            emitCloudEvent("error", null, null, null, "OAuth verification mismatch");
            return;
        }

        // Fast-path: token payload handed back cleanly by our Firebase Hosting auth handler
        final String directFirebaseIdToken = getParamOrFragment(uri, "firebaseIdToken");
        if (!directFirebaseIdToken.isEmpty()) {
            final String uid = getParamOrFragment(uri, "firebaseUid");
            final String email = getParamOrFragment(uri, "email");
            final String displayName = getParamOrFragment(uri, "displayName");
            final String photoUrl = getParamOrFragment(uri, "photoUrl");
            final String fbRefresh = getParamOrFragment(uri, "firebaseRefreshToken");
            final String googleAccess = getParamOrFragment(uri, "googleAccessToken");

            if (uid.isEmpty()) {
                emitCloudEvent("error", null, null, null, "Incomplete Firebase Auth session");
                return;
            }

            SharedPreferences.Editor ed = auth.edit()
                .remove("pkce_state")
                .remove("pkce_verifier")
                .putString("firebase_uid", uid)
                .putString("email", email)
                .putString("display_name", displayName.isEmpty() ? "Google User" : displayName)
                .putString("photo_url", photoUrl)
                .putString("firebase_id_token", directFirebaseIdToken)
                .putString("firebase_refresh_token", fbRefresh)
                .putLong("firebase_token_expiry", System.currentTimeMillis() + 3400L * 1000L);
            if (!googleAccess.isEmpty()) {
                ed.putString("google_access_token", googleAccess);
                ed.putLong("google_token_expiry", System.currentTimeMillis() + 3400L * 1000L);
            } else {
                ed.remove("google_access_token").remove("google_token_expiry");
            }
            ed.apply();

            try {
                JSONObject acc = new JSONObject();
                acc.put("firebaseUid", uid);
                acc.put("email", email);
                acc.put("displayName", displayName.isEmpty() ? "Google User" : displayName);
                acc.put("photoUrl", photoUrl);
                emitCloudEvent("signed_in", acc, null, null, null);

                if (!googleAccess.isEmpty()) {
                    networkExecutor.execute(() -> {
                        try {
                            String fileId = findDriveBackupFileId(googleAccess);
                            if (!fileId.isEmpty()) {
                                String payload = downloadDriveFile(fileId, googleAccess);
                                emitCloudEvent("signed_in", acc, null, payload, null);
                            }
                        } catch (Exception ignored) {
                        }
                    });
                }
            } catch (Exception e) {
                emitCloudEvent("error", null, null, null, "Failed opening cloud session");
            }
            return;
        }

        // Legacy PKCE code fallback (if enabled)
        final String code = getParamOrFragment(uri, "code");
        if (code.isEmpty()) {
            emitCloudEvent("error", null, null, null, "Missing OAuth authorization code");
            return;
        }

        final String verifier = auth.getString("pkce_verifier", "");
        final String clientId = auth.getString("oauth_client_id", "");
        final String fbApiKey = auth.getString("firebase_api_key", "");
        final String fbAuthDomain = auth.getString("firebase_auth_domain", "");

        if (verifier.isEmpty() || clientId.isEmpty() || fbApiKey.isEmpty()) {
            emitCloudEvent("error", null, null, null, "OAuth verification mismatch");
            return;
        }

        emitCloudEvent("signing_in", null, null, null, null);
        networkExecutor.execute(() -> {
            try {
                Map<String, String> tokenParams = new HashMap<>();
                tokenParams.put("client_id", clientId);
                tokenParams.put("code", code);
                tokenParams.put("code_verifier", verifier);
                tokenParams.put("grant_type", "authorization_code");
                tokenParams.put("redirect_uri", OAUTH_REDIRECT_URI);
                JSONObject tokenJson = httpPostForm("https://oauth2.googleapis.com/token", tokenParams);

                String googleAccess = tokenJson.optString("access_token", "");
                String googleRefresh = tokenJson.optString("refresh_token", "");
                String googleIdToken = tokenJson.optString("id_token", "");
                long expiresIn = tokenJson.optLong("expires_in", 3500L);
                if (googleAccess.isEmpty() || googleIdToken.isEmpty()) {
                    throw new IOException("Incomplete Google token response");
                }

                // Sign in cleanly via Firebase Auth Identity Toolkit
                String idpEndpoint = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=" + URLEncoder.encode(fbApiKey, "UTF-8");
                JSONObject fbReq = new JSONObject();
                fbReq.put("requestUri", "https://" + fbAuthDomain + "/__/auth/handler");
                fbReq.put("postBody", "id_token=" + URLEncoder.encode(googleIdToken, "UTF-8") + "&providerId=google.com");
                fbReq.put("returnSecureToken", true);
                fbReq.put("returnIdpCredential", true);
                JSONObject fbJson;
                try {
                    fbJson = httpPostJson(idpEndpoint, fbReq, null);
                } catch (IOException idTokenErr) {
                    JSONObject retryReq = new JSONObject();
                    retryReq.put("requestUri", "https://" + fbAuthDomain + "/__/auth/handler");
                    retryReq.put("postBody", "access_token=" + URLEncoder.encode(googleAccess, "UTF-8") + "&providerId=google.com");
                    retryReq.put("returnSecureToken", true);
                    retryReq.put("returnIdpCredential", true);
                    fbJson = httpPostJson(idpEndpoint, retryReq, null);
                }

                String uid = fbJson.optString("localId", "");
                String email = fbJson.optString("email", "");
                String displayName = fbJson.optString("displayName", "Google User");
                String photoUrl = fbJson.optString("photoUrl", "");
                String fbIdToken = fbJson.optString("idToken", "");
                String fbRefresh = fbJson.optString("refreshToken", "");
                if (uid.isEmpty() || fbIdToken.isEmpty()) {
                    throw new IOException("Firebase Auth did not return a user session");
                }

                SharedPreferences.Editor ed = auth.edit()
                    .remove("pkce_state")
                    .remove("pkce_verifier")
                    .putString("firebase_uid", uid)
                    .putString("email", email)
                    .putString("display_name", displayName)
                    .putString("photo_url", photoUrl)
                    .putString("firebase_id_token", fbIdToken)
                    .putString("firebase_refresh_token", fbRefresh)
                    .putLong("firebase_token_expiry", System.currentTimeMillis() + 3400L * 1000L)
                    .putString("google_access_token", googleAccess)
                    .putLong("google_token_expiry", System.currentTimeMillis() + expiresIn * 1000L);
                if (!googleRefresh.isEmpty()) {
                    ed.putString("google_refresh_token", googleRefresh);
                }
                ed.apply();

                JSONObject acc = new JSONObject();
                acc.put("firebaseUid", uid);
                acc.put("email", email);
                acc.put("displayName", displayName);
                acc.put("photoUrl", photoUrl);
                emitCloudEvent("signed_in", acc, null, null, null);

                // Check if user already has an existing Drive appDataFolder backup
                try {
                    String fileId = findDriveBackupFileId(googleAccess);
                    if (!fileId.isEmpty()) {
                        String payload = downloadDriveFile(fileId, googleAccess);
                        emitCloudEvent("signed_in", acc, null, payload, null);
                    }
                } catch (Exception ignored) {
                }
            } catch (Exception e) {
                emitCloudEvent("error", null, null, null, e.getMessage() != null ? e.getMessage() : "Google sign-in failed");
            }
        });
    }

    // ---------- Notification Channels ----------

    private void ensureNotificationChannel() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel existing = nm.getNotificationChannel(CHANNEL_UPDATES);
        if (existing == null) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_UPDATES,
                getString(R.string.update_channel_name),
                NotificationManager.IMPORTANCE_DEFAULT
            );
            ch.setDescription(getString(R.string.update_channel_desc));
            ch.enableLights(true);
            ch.setLightColor(0xFFB8F296);
            nm.createNotificationChannel(ch);
        }
    }

    private boolean canPostNotificationsNow() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null && !nm.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 33) {
            return checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    @SuppressLint("MissingPermission")
    private void showUpdateAvailableNotification(String versionName, String summaryLine) {
        if (!canPostNotificationsNow()) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra(EXTRA_OPEN_UPDATES, true);
        PendingIntent pi = PendingIntent.getActivity(
            this,
            NOTIF_UPDATE_AVAILABLE,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        String body = (summaryLine != null && !summaryLine.isEmpty())
            ? summaryLine
            : "Tap to view changelog & install update.";

        Notification notif = new Notification.Builder(this, CHANNEL_UPDATES)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFFB8F296)
            .setContentTitle("expend v" + versionName + " available")
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build();
        nm.notify(NOTIF_UPDATE_AVAILABLE, notif);
    }

    @SuppressLint("MissingPermission")
    private void showDownloadProgressNotification(String versionName, int pct) {
        if (!canPostNotificationsNow()) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;

        Notification notif = new Notification.Builder(this, CHANNEL_UPDATES)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFFB8F296)
            .setContentTitle("Downloading expend v" + versionName)
            .setContentText(pct >= 0 ? (pct + "% complete") : "Fetching release APK...")
            .setProgress(100, Math.max(0, pct), pct < 0)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build();
        nm.notify(NOTIF_UPDATE_PROGRESS, notif);
    }

    private void cancelProgressNotification() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(NOTIF_UPDATE_PROGRESS);
        }
    }

    private void configureEdgeToEdge(int surfaceColor, boolean isLightMode) {
        Window window = getWindow();
        if (window == null) return;

        window.getDecorView().setBackgroundColor(surfaceColor);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                         | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(isLightMode ? mask : 0, mask);
            }
        } else {
            @SuppressWarnings("deprecation")
            int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                      | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                      | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
            if (isLightMode) {
                @SuppressWarnings("deprecation")
                int lightFlags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                flags |= lightFlags;
            }
            @SuppressWarnings("deprecation")
            View decor = window.getDecorView();
            decor.setSystemUiVisibility(flags);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
        }
    }

    private static HttpURLConnection openWithRedirects(String urlStr, String acceptHeader) throws IOException {
        String current = urlStr;
        for (int hops = 0; hops < 6; hops++) {
            URL url = new URL(current);
            if (!"https".equalsIgnoreCase(url.getProtocol())) {
                throw new IOException("Only HTTPS URLs are allowed");
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(15000);
            conn.setRequestProperty("User-Agent", "expend-android");
            if (acceptHeader != null) {
                conn.setRequestProperty("Accept", acceptHeader);
            }
            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IOException("Empty redirect location");
                }
                current = new URL(url, location).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("Too many redirects");
    }

    private static int compareSemver(String a, String b) {
        int[] pa = parseSemverParts(a);
        int[] pb = parseSemverParts(b);
        for (int i = 0; i < 3; i++) {
            if (pa[i] != pb[i]) return Integer.compare(pa[i], pb[i]);
        }
        return 0;
    }

    private static int[] parseSemverParts(String raw) {
        int[] out = new int[]{0, 0, 0};
        if (raw == null) return out;
        String clean = raw.trim().replaceFirst("^[vV]", "");
        int plusOrDash = clean.indexOf('-');
        if (plusOrDash > 0) clean = clean.substring(0, plusOrDash);
        String[] parts = clean.split("\\.");
        for (int i = 0; i < Math.min(3, parts.length); i++) {
            try {
                out[i] = Integer.parseInt(parts[i].replaceAll("[^0-9]", ""));
            } catch (NumberFormatException ignored) {
                out[i] = 0;
            }
        }
        return out;
    }

    private String getInstalledVersionName() {
        try {
            PackageInfo info = Build.VERSION.SDK_INT >= 33
                ? getPackageManager().getPackageInfo(getPackageName(), PackageManager.PackageInfoFlags.of(0))
                : getPackageManager().getPackageInfo(getPackageName(), 0);
            return info.versionName != null ? info.versionName : "1.1.0";
        } catch (Exception e) {
            return "1.1.0";
        }
    }

    private long getInstalledVersionCode() {
        try {
            PackageInfo info = Build.VERSION.SDK_INT >= 33
                ? getPackageManager().getPackageInfo(getPackageName(), PackageManager.PackageInfoFlags.of(0))
                : getPackageManager().getPackageInfo(getPackageName(), 0);
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : 2L;
        } catch (Exception e) {
            return 2L;
        }
    }

    private WebResourceResponse serveBundledAsset(String rawPath) {
        String path = rawPath == null ? "" : rawPath;
        if (path.startsWith("/")) {
            path = path.substring(1);
        }
        if (path.isEmpty()) {
            path = "index.html";
        }
        if (path.contains("..")) {
            return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", null,
                new ByteArrayInputStream("Forbidden".getBytes(StandardCharsets.UTF_8)));
        }

        AssetManager assets = getAssets();
        String assetPath = "www/" + path;
        try {
            byte[] cached = bundledAssetCache.get(assetPath);
            if (cached == null) {
                try (InputStream stream = assets.open(assetPath)) {
                    cached = readStreamBytes(stream);
                }
                bundledAssetCache.put(assetPath, cached);
            }
            String mime = detectMimeType(path);
            String encoding = isTextMime(mime) ? "utf-8" : null;
            Map<String, String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "*");
            headers.put("Cache-Control", path.startsWith("assets/")
                ? "public, max-age=31536000, immutable"
                : "no-cache");
            return new WebResourceResponse(mime, encoding, 200, "OK", headers,
                new ByteArrayInputStream(cached));
        } catch (IOException e) {
            if (!path.contains(".")) {
                try {
                    InputStream indexStream = assets.open("www/index.html");
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Access-Control-Allow-Origin", "*");
                    return new WebResourceResponse("text/html", "utf-8", 200, "OK", headers, indexStream);
                } catch (IOException ignored) {
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null,
                new ByteArrayInputStream("Not Found".getBytes(StandardCharsets.UTF_8)));
        }
    }

    private static byte[] readStreamBytes(InputStream in) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream(8192);
        byte[] chunk = new byte[16384];
        int n;
        while ((n = in.read(chunk)) != -1) {
            buffer.write(chunk, 0, n);
        }
        return buffer.toByteArray();
    }

    private static String detectMimeType(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        return "application/octet-stream";
    }

    private static boolean isTextMime(String mime) {
        return mime.startsWith("text/")
            || mime.equals("application/javascript")
            || mime.equals("application/json")
            || mime.equals("image/svg+xml");
    }

    private final class ExpendNativeBridge {

        @JavascriptInterface
        public String getAppInfo() {
            try {
                JSONObject info = new JSONObject();
                info.put("packageName", getPackageName());
                info.put("versionName", getInstalledVersionName());
                info.put("versionCode", getInstalledVersionCode());
                info.put("githubRepo", getString(R.string.github_repo));
                info.put("firebaseApiKey", getString(R.string.firebase_api_key));
                info.put("firebaseAuthDomain", getString(R.string.firebase_auth_domain));
                info.put("firebaseProjectId", getString(R.string.firebase_project_id));
                info.put("firebaseAppId", getString(R.string.firebase_app_id));
                info.put("googleClientId", getString(R.string.google_client_id));
                info.put("notificationsAllowed", canPostNotificationsNow());
                info.put("canInstallPackages", Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getPackageManager().canRequestPackageInstalls());
                info.put("sdkInt", Build.VERSION.SDK_INT);
                return info.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public String consumePendingDeepLink() {
            String url = pendingDeepLinkUrl;
            pendingDeepLinkUrl = null;
            return url != null ? url : "";
        }

        @JavascriptInterface
        public String getCloudAuthState() {
            try {
                SharedPreferences auth = getSharedPreferences(AUTH_PREFS_NAME, MODE_PRIVATE);
                String uid = auth.getString("firebase_uid", "");
                if (uid.isEmpty()) return "{}";
                JSONObject acc = new JSONObject();
                acc.put("firebaseUid", uid);
                acc.put("email", auth.getString("email", ""));
                acc.put("displayName", auth.getString("display_name", "Google User"));
                acc.put("photoUrl", auth.getString("photo_url", ""));
                JSONObject wrap = new JSONObject();
                wrap.put("account", acc);
                wrap.put("firebaseIdToken", auth.getString("firebase_id_token", ""));
                long gExp = auth.getLong("google_token_expiry", 0L);
                String gTok = auth.getString("google_access_token", "");
                boolean driveOk = !gTok.isEmpty() && System.currentTimeMillis() < gExp - 60000L;
                wrap.put("driveConnected", driveOk);
                return wrap.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public String refreshFirebaseIdToken() {
            try {
                SharedPreferences auth = getSharedPreferences(AUTH_PREFS_NAME, MODE_PRIVATE);
                String uid = auth.getString("firebase_uid", "");
                if (uid.isEmpty()) return "{}";
                String fresh = ensureFreshFirebaseIdToken(true);
                JSONObject out = new JSONObject();
                out.put("firebaseUid", uid);
                out.put("firebaseIdToken", fresh != null ? fresh : "");
                return out.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void startFirebaseGoogleSignIn(String clientId, String firebaseApiKey, String firebaseAuthDomain) {
            if (firebaseApiKey == null || firebaseApiKey.trim().isEmpty()) {
                emitCloudEvent("error", null, null, null, "Firebase configuration missing");
                return;
            }
            try {
                String state = randomUrlSafe(16);
                String domain = (firebaseAuthDomain != null && !firebaseAuthDomain.trim().isEmpty())
                    ? firebaseAuthDomain.trim()
                    : "expend-ef2a8.firebaseapp.com";
                getSharedPreferences(AUTH_PREFS_NAME, MODE_PRIVATE).edit()
                    .remove("pkce_verifier")
                    .putString("pkce_state", state)
                    .putString("oauth_client_id", clientId != null ? clientId.trim() : "")
                    .putString("firebase_api_key", firebaseApiKey.trim())
                    .putString("firebase_auth_domain", domain)
                    .apply();

                String authUrl = "https://" + domain + "/mobile-auth.html?state="
                    + URLEncoder.encode(state, "UTF-8");

                runOnUiThread(() -> {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(authUrl)));
                    } catch (Exception e) {
                        emitCloudEvent("error", null, null, null, "No browser available for Google sign-in");
                    }
                });
            } catch (Exception e) {
                emitCloudEvent("error", null, null, null, "Unable to initiate Google sign-in");
            }
        }

        @JavascriptInterface
        public void signOutFirebaseGoogle() {
            getSharedPreferences(AUTH_PREFS_NAME, MODE_PRIVATE).edit().clear().apply();
            emitCloudEvent("signed_out", null, null, null, null);
        }

        @JavascriptInterface
        public void syncStateToDrive(String jsonPayload) {
            if (jsonPayload == null || jsonPayload.isEmpty()) return;
            SharedPreferences auth = getSharedPreferences(AUTH_PREFS_NAME, MODE_PRIVATE);
            networkExecutor.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    String token = ensureValidGoogleAccessToken(auth);
                    String fileId = findDriveBackupFileId(token);
                    byte[] data = jsonPayload.getBytes(StandardCharsets.UTF_8);

                    if (!fileId.isEmpty()) {
                        conn = (HttpURLConnection) new URL(
                            "https://www.googleapis.com/upload/drive/v3/files/" + fileId + "?uploadType=media"
                        ).openConnection();
                        conn.setRequestMethod("PATCH");
                        conn.setDoOutput(true);
                        conn.setConnectTimeout(12000);
                        conn.setReadTimeout(20000);
                        conn.setRequestProperty("Authorization", "Bearer " + token);
                        conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                        try (OutputStream out = conn.getOutputStream()) {
                            out.write(data);
                        }
                    } else {
                        String boundary = "expend_sync_" + System.currentTimeMillis();
                        JSONObject meta = new JSONObject();
                        meta.put("name", DRIVE_BACKUP_NAME);
                        meta.put("parents", new JSONArray().put("appDataFolder"));
                        String head = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"
                            + meta.toString() + "\r\n--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n";
                        String tail = "\r\n--" + boundary + "--";
                        conn = (HttpURLConnection) new URL(
                            "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart"
                        ).openConnection();
                        conn.setRequestMethod("POST");
                        conn.setDoOutput(true);
                        conn.setConnectTimeout(12000);
                        conn.setReadTimeout(20000);
                        conn.setRequestProperty("Authorization", "Bearer " + token);
                        conn.setRequestProperty("Content-Type", "multipart/related; boundary=" + boundary);
                        try (OutputStream out = conn.getOutputStream()) {
                            out.write(head.getBytes(StandardCharsets.UTF_8));
                            out.write(data);
                            out.write(tail.getBytes(StandardCharsets.UTF_8));
                        }
                    }
                    int code = conn.getResponseCode();
                    if (code == 401) {
                        auth.edit().remove("google_access_token").remove("google_token_expiry").apply();
                        emitCloudEvent("drive_reauth_required", null, null, null, "Reconnect Google Drive to resume cloud backup");
                        return;
                    }
                    if (code < 200 || code >= 300) {
                        throw new IOException("Drive sync failed (" + code + ")");
                    }
                    String syncedAt = java.time.Instant.now().toString();
                    emitCloudEvent("signed_in", null, syncedAt, null, null);
                } catch (Exception e) {
                    String m = e.getMessage() != null ? e.getMessage() : "Sync failed";
                    if ("DRIVE_REAUTH_REQUIRED".equals(m)) {
                        emitCloudEvent("drive_reauth_required", null, null, null, "Reconnect Google Drive to resume cloud backup");
                    } else {
                        emitCloudEvent("error", null, null, null, m);
                    }
                } finally {
                    if (conn != null) conn.disconnect();
                }
            });
        }

        @JavascriptInterface
        public void restoreStateFromDrive() {
            SharedPreferences auth = getSharedPreferences(AUTH_PREFS_NAME, MODE_PRIVATE);
            networkExecutor.execute(() -> {
                try {
                    String token = ensureValidGoogleAccessToken(auth);
                    String fileId = findDriveBackupFileId(token);
                    if (fileId.isEmpty()) {
                        emitCloudEvent("signed_in", null, null, null, "No cloud backup found yet");
                        return;
                    }
                    String payload = downloadDriveFile(fileId, token);
                    emitCloudEvent("signed_in", null, null, payload, null);
                } catch (Exception e) {
                    String m = e.getMessage() != null ? e.getMessage() : "Restore failed";
                    if ("DRIVE_REAUTH_REQUIRED".equals(m)) {
                        emitCloudEvent("drive_reauth_required", null, null, null, "Reconnect Google Drive to restore backup");
                    } else {
                        emitCloudEvent("error", null, null, null, m);
                    }
                }
            });
        }

        @JavascriptInterface
        public void shareImageWithText(String title, String text, String pngBase64) {
            if (pngBase64 == null || pngBase64.isEmpty()) {
                runOnUiThread(() -> Toast.makeText(
                    MainActivity.this,
                    "Unable to generate receipt image",
                    Toast.LENGTH_SHORT
                ).show());
                return;
            }
            try {
                String cleanB64 = pngBase64;
                int comma = pngBase64.indexOf(',');
                if (comma > 0) {
                    cleanB64 = pngBase64.substring(comma + 1);
                }
                byte[] imgBytes = Base64.decode(cleanB64, Base64.DEFAULT);
                if (imgBytes == null || imgBytes.length == 0) {
                    runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Receipt image was empty",
                        Toast.LENGTH_SHORT
                    ).show());
                    return;
                }
                File shareDir = new File(getCacheDir(), "share");
                if (!shareDir.exists()) shareDir.mkdirs();
                File[] stale = shareDir.listFiles();
                if (stale != null) {
                    for (File f : stale) {
                        if (f.isFile()) {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        }
                    }
                }
                String fileName = "expend-receipt-" + System.currentTimeMillis() + ".png";
                File outFile = new File(shareDir, fileName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(imgBytes);
                    fos.flush();
                }
                if (!outFile.exists() || outFile.length() == 0) {
                    runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Unable to write receipt image",
                        Toast.LENGTH_SHORT
                    ).show());
                    return;
                }
                Uri contentUri = Uri.parse("content://" + ExpendShareProvider.AUTHORITY + "/" + fileName);

                runOnUiThread(() -> {
                    try {
                        String safeLabel = (title != null && !title.isEmpty()) ? title : "expend receipt";
                        Intent sendIntent = new Intent(Intent.ACTION_SEND);
                        sendIntent.setType("image/png");
                        sendIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, safeLabel);
                        if (text != null && !text.isEmpty()) {
                            sendIntent.putExtra(Intent.EXTRA_TEXT, text);
                        }
                        sendIntent.setClipData(ClipData.newUri(getContentResolver(), safeLabel, contentUri));
                        sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        Intent chooser = Intent.createChooser(sendIntent, safeLabel);
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(chooser);
                    } catch (Exception uiErr) {
                        Toast.makeText(
                            MainActivity.this,
                            "No app available to share image",
                            Toast.LENGTH_SHORT
                        ).show();
                    }
                });
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(
                    MainActivity.this,
                    "Unable to prepare receipt image",
                    Toast.LENGTH_SHORT
                ).show());
            }
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            if (Build.VERSION.SDK_INT >= 33) {
                runOnUiThread(() -> {
                    if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY_PERMISSION);
                    }
                });
            }
        }

        @JavascriptInterface
        public void openInstallPermissionSettings() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                runOnUiThread(() -> {
                    Intent intent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())
                    );
                    startActivity(intent);
                });
            }
        }

        @JavascriptInterface
        public void checkForUpdates(String repoSlug, boolean notifyUser) {
            if (repoSlug == null || repoSlug.trim().isEmpty() || !repoSlug.contains("/")) {
                emitUpdateEvent("error", 0, "GitHub release repo not configured", null);
                return;
            }
            final String cleanSlug = repoSlug.trim();
            networkExecutor.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    emitUpdateEvent("checking", 0, null, null);
                    conn = openWithRedirects(
                        "https://api.github.com/repos/" + cleanSlug + "/releases/latest",
                        "application/vnd.github+json"
                    );
                    int code = conn.getResponseCode();
                    if (code == 404) {
                        emitUpdateEvent("up_to_date", 0, null, null);
                        return;
                    }
                    if (code < 200 || code >= 300) {
                        emitUpdateEvent("error", 0, "GitHub check failed (HTTP " + code + ")", null);
                        return;
                    }
                    String bodyStr;
                    try (InputStream in = conn.getInputStream()) {
                        bodyStr = new String(readStreamBytes(in), StandardCharsets.UTF_8);
                    }
                    JSONObject rel = new JSONObject(bodyStr);
                    String tagName = rel.optString("tag_name", "");
                    String normalizedLatest = tagName.replaceFirst("^[vV]", "");
                    String currentVer = getInstalledVersionName();
                    boolean isNewer = !normalizedLatest.isEmpty() && compareSemver(normalizedLatest, currentVer) > 0;

                    String apkUrl = "";
                    String apkName = "";
                    long apkSize = 0L;
                    JSONArray assets = rel.optJSONArray("assets");
                    if (assets != null) {
                        for (int i = 0; i < assets.length(); i++) {
                            JSONObject a = assets.optJSONObject(i);
                            if (a == null) continue;
                            String name = a.optString("name", "");
                            if (name.toLowerCase(Locale.US).endsWith(".apk")) {
                                apkUrl = a.optString("browser_download_url", "");
                                apkName = name;
                                apkSize = a.optLong("size", 0L);
                                break;
                            }
                        }
                    }

                    JSONObject outRel = new JSONObject();
                    outRel.put("tagName", tagName);
                    outRel.put("version", normalizedLatest);
                    outRel.put("releaseName", rel.optString("name", tagName));
                    outRel.put("body", rel.optString("body", ""));
                    outRel.put("publishedAt", rel.optString("published_at", ""));
                    outRel.put("htmlUrl", rel.optString("html_url", "https://github.com/" + cleanSlug + "/releases"));
                    outRel.put("apkUrl", apkUrl);
                    outRel.put("apkName", apkName);
                    outRel.put("apkSizeBytes", apkSize);
                    outRel.put("isUpdateAvailable", isNewer);

                    if (isNewer && notifyUser) {
                        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                        String lastTag = prefs.getString(KEY_LAST_NOTIFIED_TAG, "");
                        if (!tagName.equals(lastTag)) {
                            prefs.edit().putString(KEY_LAST_NOTIFIED_TAG, tagName).apply();
                            String notes = rel.optString("body", "").replaceAll("[#*`]", "").trim();
                            int nl = notes.indexOf('\n');
                            String firstLine = nl > 0 ? notes.substring(0, nl).trim() : notes;
                            showUpdateAvailableNotification(normalizedLatest, firstLine);
                        }
                    }

                    emitUpdateEvent(isNewer ? "available" : "up_to_date", 0, null, outRel);
                } catch (Exception e) {
                    emitUpdateEvent("error", 0, "Offline or unable to reach GitHub", null);
                } finally {
                    if (conn != null) conn.disconnect();
                }
            });
        }

        @JavascriptInterface
        public void downloadAndInstallUpdate(String apkUrl, String versionName) {
            if (apkUrl == null || !apkUrl.startsWith("https://")) {
                emitUpdateEvent("error", 0, "Invalid update download URL", null);
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                emitUpdateEvent("permission_required", 0, "Allow expend to install unknown apps", null);
                openInstallPermissionSettings();
                return;
            }

            final String cleanVersion = (versionName != null && !versionName.isEmpty()) ? versionName : "update";
            networkExecutor.execute(() -> {
                HttpURLConnection conn = null;
                PackageInstaller.Session session = null;
                try {
                    emitUpdateEvent("downloading", 0, null, null);
                    showDownloadProgressNotification(cleanVersion, 0);

                    conn = openWithRedirects(apkUrl, "application/octet-stream");
                    int code = conn.getResponseCode();
                    if (code < 200 || code >= 300) {
                        throw new IOException("HTTP " + code + " downloading APK");
                    }

                    long totalBytes = conn.getContentLengthLong();
                    PackageInstaller installer = getPackageManager().getPackageInstaller();
                    PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                        PackageInstaller.SessionParams.MODE_FULL_INSTALL
                    );
                    params.setAppPackageName(getPackageName());
                    if (totalBytes > 0) {
                        params.setSize(totalBytes);
                    }
                    int sessionId = installer.createSession(params);
                    session = installer.openSession(sessionId);

                    byte[] buf = new byte[16384];
                    long downloaded = 0L;
                    int lastPct = 0;

                    try (InputStream in = conn.getInputStream();
                         OutputStream out = session.openWrite("expend-update.apk", 0, totalBytes > 0 ? totalBytes : -1)) {
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            out.write(buf, 0, n);
                            downloaded += n;
                            if (totalBytes > 0) {
                                int pct = (int) Math.min(99, (downloaded * 100L) / totalBytes);
                                if (pct >= lastPct + 3 || pct == 99) {
                                    lastPct = pct;
                                    emitUpdateEvent("downloading", pct, null, null);
                                    showDownloadProgressNotification(cleanVersion, pct);
                                }
                            }
                        }
                        session.fsync(out);
                    }

                    emitUpdateEvent("installing", 100, null, null);
                    cancelProgressNotification();

                    Intent callbackIntent = new Intent(MainActivity.this, MainActivity.class);
                    callbackIntent.setAction(ACTION_INSTALL_RESULT);
                    int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        piFlags |= PendingIntent.FLAG_MUTABLE;
                    }
                    PendingIntent pendingIntent = PendingIntent.getActivity(
                        MainActivity.this,
                        sessionId,
                        callbackIntent,
                        piFlags
                    );
                    session.commit(pendingIntent.getIntentSender());
                } catch (Exception e) {
                    if (session != null) {
                        try {
                            session.abandon();
                        } catch (Exception ignored) {
                        }
                    }
                    cancelProgressNotification();
                    emitUpdateEvent("error", 0, e.getMessage() != null ? e.getMessage() : "Download failed", null);
                } finally {
                    if (conn != null) conn.disconnect();
                }
            });
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            if (url == null || !url.startsWith("https://")) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void openMailto(String mailtoUrl) {
            if (mailtoUrl == null || !mailtoUrl.startsWith("mailto:")) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_SENDTO, Uri.parse(mailtoUrl)));
                } catch (Exception ignored) {
                    Toast.makeText(MainActivity.this, "No email app found", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void openUpiPayment(String upiUri) {
            if (upiUri == null || !upiUri.startsWith("upi://pay?")) return;
            runOnUiThread(() -> {
                try {
                    Intent payIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(upiUri));
                    Intent chooser = Intent.createChooser(payIntent, "Pay via UPI");
                    startActivity(chooser);
                } catch (Exception ignored) {
                    Toast.makeText(MainActivity.this, "No UPI app installed", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void setSystemBars(String surfaceHex, boolean isLightMode) {
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putString(KEY_SURFACE_HEX, surfaceHex)
                .putBoolean(KEY_IS_LIGHT, isLightMode)
                .apply();
            runOnUiThread(() -> {
                try {
                    int color = Color.parseColor(surfaceHex);
                    if (webView != null) {
                        webView.setBackgroundColor(color);
                    }
                    configureEdgeToEdge(color, isLightMode);
                } catch (IllegalArgumentException ignored) {
                }
            });
        }

        @JavascriptInterface
        public void haptic(String kind) {
            runOnUiThread(() -> {
                if (webView == null) return;
                int constant = HapticFeedbackConstants.CLOCK_TICK;
                if ("confirm".equals(kind)) {
                    constant = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                        ? HapticFeedbackConstants.CONFIRM
                        : HapticFeedbackConstants.LONG_PRESS;
                } else if ("reject".equals(kind)) {
                    constant = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                        ? HapticFeedbackConstants.REJECT
                        : HapticFeedbackConstants.LONG_PRESS;
                } else if ("click".equals(kind)) {
                    constant = HapticFeedbackConstants.CONTEXT_CLICK;
                }
                webView.performHapticFeedback(constant);
            });
        }

        @JavascriptInterface
        public void shareText(String title, String text) {
            runOnUiThread(() -> {
                Intent sendIntent = new Intent(Intent.ACTION_SEND);
                sendIntent.setType("text/plain");
                sendIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                sendIntent.putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(sendIntent, title));
            });
        }

        @JavascriptInterface
        public void exportFile(String filename, String mimeType, String content) {
            final String safeRaw = (filename == null ? "expend-export.txt" : filename)
                .replaceAll("[^a-zA-Z0-9._-]", "_")
                .replaceAll("^\\.+", "");
            final String safeName = safeRaw.isEmpty()
                ? "expend-export.txt"
                : safeRaw.substring(0, Math.min(80, safeRaw.length()));
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    try {
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                        values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/expend");
                        ContentResolver resolver = getContentResolver();
                        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                        if (uri != null) {
                            try (OutputStream out = resolver.openOutputStream(uri)) {
                                if (out != null) {
                                    out.write(content.getBytes(StandardCharsets.UTF_8));
                                }
                            }
                            Toast.makeText(MainActivity.this, "Saved to Downloads/expend/" + safeName, Toast.LENGTH_SHORT).show();
                            return;
                        }
                    } catch (Exception ignored) {
                    }
                }
                shareText(safeName, content);
            });
        }
    }
}
