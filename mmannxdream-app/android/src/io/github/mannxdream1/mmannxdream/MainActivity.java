package io.github.mannxdream1.mmannxdream;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.widget.FrameLayout;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** MmannXdream for Android: the bundled web app (assets/web) in a full-screen WebView, fully offline. */
public class MainActivity extends Activity {
    private static final int PICK_FILE = 41, MIC = 42, MIC_SPEECH = 43;
    private NativeBridge bridge;
    private View fullView;                           // a video playing full screen
    private WebChromeClient.CustomViewCallback fullCallback;
    private PermissionRequest micRequest;
    private WebView web;
    private ValueCallback<Uri[]> pending;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor("#05020c"));
        w.setNavigationBarColor(Color.parseColor("#05020c"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#05020c"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage: the hero image picker stores its image here
        s.setAllowFileAccess(true);            // pages load from file:///android_asset/web
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);   // background tasks can restart their recording after the app was closed
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("file".equals(u.getScheme())) return false;
                // Other websites (GitHub downloads, tool sites) open in the phone's browser, never inside the app.
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (pending != null) pending.onReceiveValue(null);
                pending = cb;
                Intent i = p.createIntent();               // honours the page's accept= types
                i.addCategory(Intent.CATEGORY_OPENABLE);
                String[] types = p.getAcceptTypes();
                if (types.length > 1 || (types.length == 1 && types[0].contains(","))) { i.setType("*/*"); }
                if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(Intent.createChooser(i, "Choose files"), PICK_FILE); }
                catch (Exception e) { pending = null; return false; }
                return true;
            }

            // Full-screen video (the reel viewer's Full screen button, and the first step of picture-in-picture)
            @Override
            public void onShowCustomView(View v, CustomViewCallback cb) {
                if (fullView != null) { cb.onCustomViewHidden(); return; }
                fullView = v; fullCallback = cb;
                ((FrameLayout) getWindow().getDecorView()).addView(v, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
                web.setVisibility(View.GONE);
                getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
            }

            @Override
            public void onHideCustomView() { exitFullView(); }

            // Voice prompts: grant only the microphone, only to the bundled pages, only after Android's own permission prompt.
            @Override
            public void onPermissionRequest(PermissionRequest r) {
                boolean audio = false;
                for (String res : r.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) audio = true;
                if (!audio || !"file".equals(r.getOrigin().getScheme())) { r.deny(); return; }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else {
                    micRequest = r;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC);
                }
            }
        });
        bridge = new NativeBridge(this, web);
        web.addJavascriptInterface(bridge, "MXNative");   // speech, save to Downloads, copy, share
        setContentView(web);
        if (saved != null) web.restoreState(saved); else web.loadUrl("file:///android_asset/web/index.html");
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == PICK_FILE && pending != null) {
            Uri[] out = null;
            if (res == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null) { out = new Uri[clip.getItemCount()]; for (int k = 0; k < out.length; k++) out[k] = clip.getItemAt(k).getUri(); }
                else if (data.getData() != null) out = new Uri[]{data.getData()};
            }
            pending.onReceiveValue(out);
            pending = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
        if (req == MIC_SPEECH) {
            bridge.onMicPermission(results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED);
            return;
        }
        if (req == MIC && micRequest != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) micRequest.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else micRequest.deny();
            micRequest = null;
        }
    }

    void exitFullView() {
        if (fullView == null) return;
        ((FrameLayout) getWindow().getDecorView()).removeView(fullView);
        fullView = null; web.setVisibility(View.VISIBLE); getWindow().getDecorView().setSystemUiVisibility(0);
        if (fullCallback != null) fullCallback.onCustomViewHidden();
        fullCallback = null;
    }

    /** Picture-in-picture (Android 8+): the full-screen reel keeps playing in a small floating window. */
    boolean enterPip() {
        if (android.os.Build.VERSION.SDK_INT < 26) return false;
        try {
            enterPictureInPictureMode(new android.app.PictureInPictureParams.Builder().setAspectRatio(new android.util.Rational(9, 16)).build());
            return true;
        } catch (Exception e) { return false; }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean inPip, android.content.res.Configuration c) {
        super.onPictureInPictureModeChanged(inPip, c);
        if (!inPip) exitFullView();
    }

    void requestMicForSpeech() { requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC_SPEECH); }

    volatile boolean inFront = true;                 // notifications only when the app isn't on screen
    @Override protected void onResume() { super.onResume(); inFront = true; }
    @Override protected void onPause() { super.onPause(); inFront = false; }
    void requestNotifications() { if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 44); }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override
    public void onBackPressed() {
        if (fullView != null) { exitFullView(); return; }
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onDestroy() { if (bridge != null) bridge.destroy(); if (web != null) web.destroy(); super.onDestroy(); }
}
