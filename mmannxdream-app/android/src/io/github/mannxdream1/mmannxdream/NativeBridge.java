package io.github.mannxdream1.mmannxdream;

import android.Manifest;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import android.util.Base64;

/**
 * Phone features the web pages can't do well inside a WebView, exposed to the bundled pages as window.MXNative:
 * live speech-to-text (Android's own recognizer), saving files to Downloads, copy and share.
 * The WebView only ever loads the app's own file:///android_asset pages; every other site opens in the browser.
 */
public class NativeBridge {
    private final MainActivity activity;
    private final WebView web;
    private SpeechRecognizer recognizer;
    private String pendingLang;

    NativeBridge(MainActivity activity, WebView web) { this.activity = activity; this.web = web; }

    // ---------- speech ----------
    @JavascriptInterface
    public boolean speechAvailable() { return SpeechRecognizer.isRecognitionAvailable(activity); }

    @JavascriptInterface
    public void startSpeech(final String lang) {
        activity.runOnUiThread(() -> {
            if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                pendingLang = lang;
                activity.requestMicForSpeech();
                return;
            }
            begin(lang);
        });
    }

    @JavascriptInterface
    public void stopSpeech() { activity.runOnUiThread(() -> { if (recognizer != null) recognizer.stopListening(); }); }

    void onMicPermission(boolean granted) {
        if (granted && pendingLang != null) begin(pendingLang); else emit("error", "insufficient_permissions");
        pendingLang = null;
    }

    private void begin(String lang) {
        if (recognizer != null) { recognizer.destroy(); recognizer = null; }
        recognizer = SpeechRecognizer.createSpeechRecognizer(activity);
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle b) { emit("start", ""); }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int t, Bundle b) { }
            @Override public void onPartialResults(Bundle b) { emit("partial", first(b)); }
            @Override public void onResults(Bundle b) { emit("final", first(b)); emit("end", ""); }
            @Override public void onError(int code) { emit("error", errorName(code)); }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        if (lang != null && !lang.isEmpty()) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, activity.getPackageName());
        recognizer.startListening(i);
    }

    private static String first(Bundle b) {
        ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return r == null || r.isEmpty() ? "" : r.get(0);
    }

    private static String errorName(int code) {
        switch (code) {
            case SpeechRecognizer.ERROR_NO_MATCH: return "no_match";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "speech_timeout";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "insufficient_permissions";
            case SpeechRecognizer.ERROR_NETWORK: case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: return "network";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "busy";
            case SpeechRecognizer.ERROR_AUDIO: return "audio";
            default: return "error_" + code;
        }
    }

    private void emit(String type, String text) {
        final String js = "window.__mxNative&&window.__mxNative(" + JSONObject.quote(type) + "," + JSONObject.quote(text) + ")";
        web.post(() -> web.evaluateJavascript(js, null));
    }

    void destroy() { if (recognizer != null) { recognizer.destroy(); recognizer = null; } }

    // ---------- files ----------
    /** Saves text to Downloads/MmannXdream. Returns where it went, or "ERR:<reason>". */
    @JavascriptInterface
    public String saveFile(String name, String mime, String text) {
        String safe = (name == null ? "file.txt" : name).replaceAll("[^A-Za-z0-9._-]", "_");
        if (safe.isEmpty() || safe.startsWith(".")) safe = "file" + safe;
        byte[] data = (text == null ? "" : text).getBytes(StandardCharsets.UTF_8);
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                cv.put(MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "text/plain" : mime);
                cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MmannXdream");
                ContentResolver r = activity.getContentResolver();
                Uri uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                if (uri == null) return "ERR:could not create the file";
                try (OutputStream o = r.openOutputStream(uri)) { if (o == null) return "ERR:could not open the file"; o.write(data); }
                return "Downloads/MmannXdream/" + safe;
            }
            File dir = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (dir == null) return "ERR:storage is not available";
            File f = new File(dir, safe);
            try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
            return f.getAbsolutePath();
        } catch (Exception e) {
            return "ERR:" + e.getClass().getSimpleName();
        }
    }

    // ---------- big files (rendered clips), sent in base64 chunks ----------
    private final Map<String, OutputStream> open = new HashMap<>();
    private final Map<String, String> where = new HashMap<>();

    @JavascriptInterface
    public String saveStart(String name, String mime) {
        String safe = (name == null ? "clip.mp4" : name).replaceAll("[^A-Za-z0-9._-]", "_");
        try {
            String id = Long.toString(System.nanoTime(), 36);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                cv.put(MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "video/mp4" : mime);
                cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/MmannXdream");
                Uri uri = activity.getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, cv);
                if (uri == null) return "ERR:could not create the file";
                open.put(id, activity.getContentResolver().openOutputStream(uri));
                where.put(id, "Movies/MmannXdream/" + safe);
            } else {
                File dir = activity.getExternalFilesDir(Environment.DIRECTORY_MOVIES);
                if (dir == null) return "ERR:storage is not available";
                File f = new File(dir, safe);
                open.put(id, new FileOutputStream(f));
                where.put(id, f.getAbsolutePath());
            }
            return id;
        } catch (Exception e) { return "ERR:" + e.getClass().getSimpleName(); }
    }

    @JavascriptInterface
    public boolean saveAppend(String id, String b64) {
        OutputStream o = open.get(id);
        if (o == null) return false;
        try { o.write(Base64.decode(b64, Base64.DEFAULT)); return true; } catch (Exception e) { return false; }
    }

    @JavascriptInterface
    public String saveFinish(String id) {
        OutputStream o = open.remove(id);
        String w = where.remove(id);
        if (o == null) return "ERR:unknown file";
        try { o.close(); return w; } catch (Exception e) { return "ERR:" + e.getClass().getSimpleName(); }
    }

    // ---------- picture-in-picture ----------
    @JavascriptInterface
    public boolean pipAvailable() { return Build.VERSION.SDK_INT >= 26 && activity.getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE); }

    @JavascriptInterface
    public void enterPip() { activity.runOnUiThread(activity::enterPip); }

    // ---------- copy & share ----------
    @JavascriptInterface
    public boolean copy(String text) {
        ClipboardManager cm = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
        if (cm == null) return false;
        cm.setPrimaryClip(ClipData.newPlainText("MmannXdream", text));
        return true;
    }

    @JavascriptInterface
    public void share(final String title, final String text) {
        activity.runOnUiThread(() -> {
            Intent s = new Intent(Intent.ACTION_SEND);
            s.setType("text/plain");
            s.putExtra(Intent.EXTRA_SUBJECT, title);
            s.putExtra(Intent.EXTRA_TEXT, text);
            activity.startActivity(Intent.createChooser(s, "Share"));
        });
    }
}
