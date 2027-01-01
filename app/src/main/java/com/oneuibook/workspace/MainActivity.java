package com.oneuibook.workspace;

import android.app.Activity;
import android.content.Context;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 워크스페이스 (안드로이드). 화면과 모든 문서 형식 처리는 assets/app(PC와 같은 웹 앱)이 맡고,
 * 이 호스트는 파일 열기·저장·인쇄·PDF 페이지 그리기만 한다.
 * web → WorkspaceAndroid.postMessage({ id, method, args }), host → window.__wsHost({ id, result } | { id, error, code } | { event, data }).
 */
public final class MainActivity extends Activity {
    static final String APP_HOST = "appassets.workspace.local", FILE_HOST = "files.workspace.local";
    static final String ORIGIN = "https://" + APP_HOST;
    private static final int REQ_OPEN = 5101, REQ_CREATE = 5102, REQ_IMAGE = 5103, REQ_PDF = 5104;
    private static final int PDF_MIN_WIDTH = 100, PDF_MAX_WIDTH = 2600, PDF_QUALITY = 88; // one page picture
    private static final long RANGE_CHUNK = 4L * 1024 * 1024; // how much of a video one open-ended request returns

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Map<String, Uri> served = new HashMap<>();
    private final Map<String, PdfDoc> pdfs = new HashMap<>();
    WebView web;
    private boolean loaded, ready, dirty;
    private Uri pendingOpen;
    private String pendingNewKind;
    private boolean pendingPicker;
    private String openReqId, createReqId, imageReqId, pdfReqId;
    private byte[] createBytes;
    private float density = 1f;
    private int topInset, bottomInset;

    private static final class PdfDoc { ParcelFileDescriptor fd; PdfRenderer renderer; File file; }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        density = getResources().getDisplayMetrics().density;
        Window w = getWindow();
        w.setDecorFitsSystemWindows(false);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        w.setNavigationBarContrastEnforced(false);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setSaveFormData(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setBuiltInZoomControls(false);
        s.setSupportMultipleWindows(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setAlgorithmicDarkeningAllowed(false);
        web.setBackgroundColor(surface(dark()));
        web.addJavascriptInterface(new Bridge(), "WorkspaceAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (u != null && APP_HOST.equalsIgnoreCase(u.getHost())) return false;
                if (u != null && ("https".equals(u.getScheme()) || "mailto".equals(u.getScheme())) && r.hasGesture()) openExternal(u);
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return intercept(r); }
            @Override public void onPageFinished(WebView v, String url) { loaded = true; pushInsets(); }
        });

        FrameLayout root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets sys = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            int ime = insets.getInsets(WindowInsets.Type.ime()).bottom;
            topInset = sys.top;
            bottomInset = ime > 0 ? 0 : sys.bottom;
            // the keyboard shrinks the page; system bars are reported to CSS as --sat / --sab
            v.setPadding(0, 0, 0, ime);
            pushInsets();
            return WindowInsets.CONSUMED;
        });
        setContentView(root);
        applyBars(dark());
        takeIntent(getIntent());
        web.loadUrl(ORIGIN + "/index.html");
        Updater.autoCheck(this);
    }

    private boolean dark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    /** The page's own background for a theme the user may have picked against the system. */
    private int surface(boolean darkUi) {
        Configuration c = new Configuration(getResources().getConfiguration());
        c.uiMode = c.uiMode & ~Configuration.UI_MODE_NIGHT_MASK | (darkUi ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO);
        return createConfigurationContext(c).getColor(R.color.m3_surface);
    }

    private void applyBars(boolean darkUi) {
        WindowInsetsController c = getWindow().getInsetsController();
        if (c == null) return;
        int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        c.setSystemBarsAppearance(darkUi ? 0 : light, light);
    }

    private void pushInsets() {
        if (!loaded) return;
        float t = topInset / density, b = bottomInset / density;
        web.evaluateJavascript("document.documentElement.style.setProperty('--sat','" + t + "px');document.documentElement.style.setProperty('--sab','" + b + "px')", null);
    }

    @Override public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        event("theme", dark() ? "dark" : "light");
    }

    @Override protected void onResume() { super.onResume(); WorkspaceWidget.updateAll(this); }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        takeIntent(intent);
        if (ready) flushIntent();
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (ready) event("back", null); else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        for (PdfDoc d : pdfs.values()) closePdf(d);
        pdfs.clear();
        io.shutdownNow();
        web.destroy();
        super.onDestroy();
    }

    // ---------- incoming intents ----------
    private void takeIntent(Intent i) {
        if (i == null) return;
        Uri u = null;
        if (Intent.ACTION_VIEW.equals(i.getAction())) u = i.getData();
        else if (Intent.ACTION_SEND.equals(i.getAction())) u = i.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        else if (i.hasExtra("open_path")) { String p = i.getStringExtra("open_path"); if (p != null && !p.isEmpty()) u = Uri.parse(p); }
        if (u != null && ("content".equals(u.getScheme()) || "file".equals(u.getScheme()))) {
            if ((i.getFlags() & Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION) != 0) {
                try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION); }
                catch (Exception e) { try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) {} }
            }
            pendingOpen = u;
        }
        String nk = i.getStringExtra("new_kind");
        if (nk != null) pendingNewKind = nk;
        if (i.getBooleanExtra("open_picker", false)) pendingPicker = true;
        i.removeExtra("new_kind"); i.removeExtra("open_picker"); i.removeExtra("open_path");
    }

    /** After the app is up: hand a newly arrived file or widget action to the page. */
    private void flushIntent() {
        if (pendingOpen != null) {
            Uri u = pendingOpen; pendingOpen = null;
            io.execute(() -> {
                try { JSONArray arr = new JSONArray(); arr.put(fileObject(u)); main.post(() -> event("open", arr)); }
                catch (Exception e) { main.post(() -> event("error", messageOf(e))); }
            });
        } else if (pendingPicker) { pendingPicker = false; event("openDialog", null); }
        else if (pendingNewKind != null) { String k = pendingNewKind; pendingNewKind = null; event("newDocument", k); }
    }

    // ---------- protocol ----------
    final class Bridge {
        @JavascriptInterface public void postMessage(String json) {
            main.post(() -> {
                loaded = true; // the page is running, so it can take replies even before onPageFinished
                String id = null;
                try {
                    JSONObject m = new JSONObject(json);
                    id = m.optString("id");
                    dispatch(id, m.optString("method"), m.optJSONObject("args") != null ? m.optJSONObject("args") : new JSONObject());
                } catch (Exception e) { if (id != null) fail(id, e); }
            });
        }
    }

    private void reply(String id, Object result) {
        try { send(new JSONObject().put("id", id).put("result", result == null ? JSONObject.NULL : result)); } catch (Exception ignored) {}
    }
    /** Files that moved away and files that lost their permission look the same from here. */
    private static String codeOf(Exception e) {
        return e instanceof HostError ? ((HostError) e).code : e instanceof FileNotFoundException || e instanceof SecurityException ? "NOT_FOUND" : "";
    }
    /** What the user reads; the system's own wording goes to the log. */
    private String messageOf(Exception e) {
        if (e instanceof HostError) return e.getMessage();
        android.util.Log.w("Workspace", e);
        return text("NOT_FOUND".equals(codeOf(e)) ? R.string.err_not_found : R.string.err_unknown);
    }
    private void fail(String id, Exception e) {
        String msg = messageOf(e), code = codeOf(e);
        try { send(new JSONObject().put("id", id).put("error", msg).put("code", code)); } catch (Exception ignored) {}
    }
    private void event(String name, Object data) {
        try { send(new JSONObject().put("event", name).put("data", data == null ? JSONObject.NULL : data)); } catch (Exception ignored) {}
    }
    private void send(JSONObject msg) {
        main.post(() -> { if (loaded) web.evaluateJavascript("window.__wsHost&&window.__wsHost(" + JSONObject.quote(msg.toString()) + ")", null); });
    }
    private interface Job { Object run() throws Exception; }
    private void background(String id, Job job) {
        io.execute(() -> { try { Object r = job.run(); reply(id, r); } catch (Exception e) { fail(id, e); } });
    }

    private void dispatch(String id, String method, JSONObject a) throws Exception {
        switch (method) {
            case "bootstrap": {
                speak(a.optString("lang"));
                JSONObject app = new JSONObject().put("name", text(R.string.app_name)).put("kind", "workspace").put("version", Updater.current(this));
                JSONObject r = new JSONObject().put("app", app).put("platform", "android").put("theme", dark() ? "dark" : "light").put("openFiles", new JSONArray());
                r.put("autoUpdate", Recents.prefs(this).getBoolean(Updater.PREF_AUTO, true));
                if (pendingNewKind != null && pendingOpen == null) { r.put("newKind", pendingNewKind); pendingNewKind = null; }
                if (pendingOpen != null) {
                    Uri u = pendingOpen; pendingOpen = null;
                    io.execute(() -> {
                        try { r.getJSONArray("openFiles").put(fileObject(u)); } catch (Exception e) { try { r.put("openError", messageOf(e)); } catch (Exception ignored) {} }
                        reply(id, r);
                    });
                    return;
                }
                reply(id, r);
                return;
            }
            case "update.auto":
                Recents.prefs(this).edit().putBoolean(Updater.PREF_AUTO, a.getBoolean("enabled")).apply();
                reply(id, true); return;
            case "update.check":
                Updater.check(this, (release, err) -> {
                    if (isFinishing() || isDestroyed()) return;
                    if (err != null) { fail(id, new HostError("UPDATE", text(R.string.upd_check_failed))); return; }
                    reply(id, release != null);
                    if (release != null) Updater.offer(this, release);
                });
                return;
            case "ready": ready = true; reply(id, true); flushIntent(); return;
            case "openDialog": {
                openReqId = id;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                startActivityForResult(i, REQ_OPEN);
                return;
            }
            case "readFile": { Uri u = Uri.parse(a.optString("path")); background(id, () -> fileObject(u)); return; }
            case "saveFile": save(id, a); return;
            case "pickImage": {
                imageReqId = id;
                startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), REQ_IMAGE);
                return;
            }
            case "pickPdf": {
                pdfReqId = id;
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/pdf")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), REQ_PDF);
                return;
            }
            case "print": case "exportPdf": print(id, a.optString("name", text(R.string.untitled)).replaceAll("\\.pdf$", "")); return;
            case "share": {
                Uri u = Uri.parse(a.optString("path"));
                Intent send = new Intent(Intent.ACTION_SEND).setType(Spec.get(this).mimeOf(a.optString("name"))).putExtra(Intent.EXTRA_STREAM, u)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(ClipData.newRawUri(a.optString("name"), u));
                startActivity(Intent.createChooser(send, text(R.string.share)));
                reply(id, true);
                return;
            }
            case "openUrl": { Uri u = Uri.parse(a.optString("url")); if (!"https".equals(u.getScheme()) && !"mailto".equals(u.getScheme())) throw new HostError("BAD_URL", text(R.string.err_url)); openExternal(u); reply(id, true); return; }
            case "setTheme": { boolean d = a.optBoolean("dark"); applyBars(d); web.setBackgroundColor(surface(d)); reply(id, true); return; }
            case "setDirty": dirty = a.optBoolean("dirty"); reply(id, true); return;
            case "setTitle": reply(id, true); return;
            case "fullscreen": {
                WindowInsetsController c = getWindow().getInsetsController();
                if (c != null) {
                    if (a.optBoolean("on")) { c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsets.Type.systemBars()); }
                    else c.show(WindowInsets.Type.systemBars());
                }
                reply(id, true);
                return;
            }
            case "exit": reply(id, true); finish(); return;
            case "pdfOpen": { String data = a.optString("data"); background(id, () -> pdfOpen(data)); return; }
            case "pdfPage": { String pid = a.optString("id"); int index = a.optInt("index"), width = a.getInt("width"); background(id, () -> pdfPage(pid, index, width)); return; }
            case "pdfClose": { PdfDoc d = pdfs.remove(a.optString("id")); if (d != null) io.execute(() -> closePdf(d)); reply(id, true); return; }
            default: throw new HostError("UNSUPPORTED", text(R.string.err_unsupported, method));
        }
    }

    private void openExternal(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException ignored) {}
    }

    // ---------- files ----------
    private String nameOf(Uri u) {
        String name = null;
        try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) name = c.getString(0);
        } catch (Exception ignored) {}
        if (name == null) name = u.getLastPathSegment();
        if (name == null) name = text(R.string.file);
        if (!name.contains(".")) {
            String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(getContentResolver().getType(u));
            if (ext != null) name += "." + ext;
        }
        return name;
    }

    private long sizeOf(Uri u) {
        try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.SIZE }, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getLong(0);
        } catch (Exception ignored) {}
        return -1;
    }

    /** { name, path, size, data(base64) } or { …, url } for audio/video, which are streamed. */
    private JSONObject fileObject(Uri u) throws Exception {
        String name = nameOf(u);
        long size = sizeOf(u);
        String kind = Spec.get(this).kindOf(name);
        JSONObject r = new JSONObject().put("name", name).put("path", u.toString()).put("size", size);
        if ("media".equals(kind)) {
            try (InputStream probe = getContentResolver().openInputStream(u)) { if (probe == null) throw new FileNotFoundException(); }
            String token = UUID.randomUUID().toString().replace("-", "");
            synchronized (served) { served.put(token, u); }
            r.put("url", "https://" + FILE_HOST + "/" + token + "/" + Uri.encode(name));
        } else {
            if (size > Spec.get(this).openBytes) throw tooBig();
            r.put("data", Base64.encodeToString(readAll(u), Base64.NO_WRAP));
        }
        Recents.add(this, u.toString(), name, kind);
        main.post(() -> WorkspaceWidget.updateAll(this));
        return r;
    }

    // messages follow the language chosen in the page's settings, which may not be the one of the phone
    private Context words;
    private void speak(String lang) {
        if (lang.isEmpty()) return;
        Configuration c = new Configuration(getResources().getConfiguration()); c.setLocale(Locale.forLanguageTag(lang)); words = createConfigurationContext(c);
    }
    private String text(int id, Object... with) { return (words == null ? this : words).getString(id, with); }

    private HostError tooBig() { return new HostError("TOO_BIG", text(R.string.err_too_big, Spec.get(this).openMB)); }

    private byte[] readAll(Uri u) throws Exception {
        try (InputStream in = getContentResolver().openInputStream(u)) {
            if (in == null) throw new FileNotFoundException();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            long max = Spec.get(this).openBytes;
            int n; long total = 0;
            while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); total += n; if (total > max) throw tooBig(); }
            return out.toByteArray();
        }
    }

    private void save(String id, JSONObject a) throws Exception {
        String path = a.optString("path"), ext = a.optString("ext").toLowerCase(Locale.ROOT), name = a.optString("name", text(R.string.untitled));
        byte[] bytes = Base64.decode(a.optString("data"), Base64.DEFAULT);
        boolean inPlace = !a.optBoolean("saveAs") && path.startsWith("content://") && ext.equals(Spec.ext(nameOf(Uri.parse(path))));
        if (inPlace) {
            Uri u = Uri.parse(path);
            background(id, () -> {
                try (OutputStream out = getContentResolver().openOutputStream(u, "wt")) {
                    if (out == null) throw new HostError("NO_ACCESS", text(R.string.err_no_access));
                    out.write(bytes);
                } catch (SecurityException | FileNotFoundException | UnsupportedOperationException e) { throw new HostError("READ_ONLY", text(R.string.err_no_access)); }
                return new JSONObject().put("path", u.toString()).put("name", nameOf(u)).put("ext", ext);
            });
            return;
        }
        createReqId = id; createBytes = bytes;
        if (!name.toLowerCase(Locale.ROOT).endsWith("." + ext)) name = name + "." + ext;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(Spec.get(this).mimeOf(name)).putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(i, REQ_CREATE);
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        Uri u = res == RESULT_OK && data != null ? data.getData() : null;
        if (req == REQ_OPEN && openReqId != null) {
            String id = openReqId; openReqId = null;
            if (u == null) { reply(id, null); return; }
            persist(u, data.getFlags());
            background(id, () -> fileObject(u));
        } else if (req == REQ_CREATE && createReqId != null) {
            String id = createReqId; byte[] bytes = createBytes; createReqId = null; createBytes = null;
            if (u == null) { reply(id, null); return; }
            persist(u, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            background(id, () -> {
                try (OutputStream out = getContentResolver().openOutputStream(u, "wt")) {
                    if (out == null) throw new HostError("NO_ACCESS", text(R.string.err_no_access));
                    out.write(bytes);
                }
                String name = nameOf(u);
                Recents.add(this, u.toString(), name, Spec.get(this).kindOf(name));
                return new JSONObject().put("path", u.toString()).put("name", name).put("ext", Spec.ext(name));
            });
        } else if (req == REQ_IMAGE && imageReqId != null) {
            String id = imageReqId; imageReqId = null;
            if (u == null) { reply(id, null); return; }
            background(id, () -> {
                byte[] picture = readAll(u); // the size a provider names may be missing, so the bytes decide
                if (picture.length > Spec.get(this).imageBytes) throw new HostError("TOO_BIG", text(R.string.err_image_too_big, Spec.get(this).imageMB));
                return new JSONObject().put("name", nameOf(u)).put("data", Base64.encodeToString(picture, Base64.NO_WRAP));
            });
        } else if (req == REQ_PDF && pdfReqId != null) {
            String id = pdfReqId; pdfReqId = null;
            if (u == null) { reply(id, null); return; }
            background(id, () -> fileObject(u));
        }
    }

    private void persist(Uri u, int flags) {
        try { getContentResolver().takePersistableUriPermission(u, flags & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION)); }
        catch (Exception e) { try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) {} }
    }

    // ---------- printing: the page has put the printable copy in #print-root; answer once the job is written ----------
    private void print(String id, String name) {
        PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
        PrintDocumentAdapter inner = web.createPrintDocumentAdapter(name);
        PrintDocumentAdapter adapter = new PrintDocumentAdapter() {
            @Override public void onStart() { inner.onStart(); }
            @Override public void onLayout(PrintAttributes o, PrintAttributes n, CancellationSignal c, LayoutResultCallback cb, Bundle b) { inner.onLayout(o, n, c, cb, b); }
            @Override public void onWrite(PageRange[] p, ParcelFileDescriptor d, CancellationSignal c, WriteResultCallback cb) { inner.onWrite(p, d, c, cb); }
            @Override public void onFinish() { inner.onFinish(); reply(id, new JSONObject()); }
        };
        pm.print(name, adapter, new PrintAttributes.Builder().build());
    }

    // ---------- PDF pages (PdfRenderer) ----------
    private JSONObject pdfOpen(String b64) throws Exception {
        File f = File.createTempFile("view", ".pdf", getCacheDir());
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(b64, Base64.DEFAULT)); }
        PdfDoc d = new PdfDoc();
        d.file = f;
        d.fd = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
        try { d.renderer = new PdfRenderer(d.fd); }
        catch (SecurityException e) { closePdf(d); throw new HostError("PASSWORD_REQUIRED", text(R.string.err_pdf_locked)); }
        catch (Exception e) { closePdf(d); throw new HostError("BAD_PDF", text(R.string.err_pdf_broken)); }
        String pid = UUID.randomUUID().toString();
        JSONArray sizes = new JSONArray();
        for (int i = 0; i < d.renderer.getPageCount(); i++) {
            try (PdfRenderer.Page p = d.renderer.openPage(i)) { sizes.put(new JSONArray().put(p.getWidth()).put(p.getHeight())); }
        }
        synchronized (pdfs) { pdfs.put(pid, d); }
        return new JSONObject().put("id", pid).put("pages", d.renderer.getPageCount()).put("sizes", sizes);
    }

    private JSONObject pdfPage(String pid, int index, int width) throws Exception {
        PdfDoc d; synchronized (pdfs) { d = pdfs.get(pid); }
        if (d == null) throw new HostError("CLOSED", text(R.string.err_pdf_closed));
        width = Math.max(PDF_MIN_WIDTH, Math.min(width, PDF_MAX_WIDTH));
        try (PdfRenderer.Page p = d.renderer.openPage(index)) {
            int height = Math.max(1, Math.round(width * (float) p.getHeight() / p.getWidth()));
            Bitmap bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            bmp.eraseColor(Color.WHITE);
            p.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, PDF_QUALITY, out);
            bmp.recycle();
            return new JSONObject().put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)).put("type", "image/jpeg");
        }
    }

    private static void closePdf(PdfDoc d) {
        try { if (d.renderer != null) d.renderer.close(); } catch (Exception ignored) {}
        try { if (d.fd != null) d.fd.close(); } catch (Exception ignored) {}
        if (d.file != null) d.file.delete();
    }

    // ---------- page resources: the web app from assets, audio/video streamed with byte ranges ----------
    private WebResourceResponse intercept(WebResourceRequest r) {
        Uri u = r.getUrl();
        if (u == null || !"https".equals(u.getScheme())) return deny(403);
        if (APP_HOST.equalsIgnoreCase(u.getHost())) {
            String rel = assetPath(u.getPath());
            if (rel == null) return deny(404);
            try { return new WebResourceResponse(assetMime(rel), "utf-8", getAssets().open("app/" + rel)); }
            catch (Exception e) { return deny(404); }
        }
        if (FILE_HOST.equalsIgnoreCase(u.getHost())) return stream(u, r.getRequestHeaders());
        return deny(403); // the editor never loads anything from the network
    }

    private static WebResourceResponse deny(int code) {
        return new WebResourceResponse("text/plain", "utf-8", code, code == 404 ? "Not Found" : "Forbidden", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    static String assetPath(String raw) {
        if (raw == null || raw.isEmpty() || "/".equals(raw)) return "index.html";
        String p = raw.startsWith("/") ? raw.substring(1) : raw;
        if (p.contains("..") || p.contains("\\") || p.startsWith("/")) return null;
        return p;
    }

    private static String assetMime(String p) {
        switch (Spec.ext(p)) { // the kinds of files the page itself is made of
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "json": return "application/json";
            case "woff2": return "font/woff2";
            default: return "application/octet-stream";
        }
    }

    private WebResourceResponse stream(Uri u, Map<String, String> headers) {
        java.util.List<String> seg = u.getPathSegments();
        Uri src; synchronized (served) { src = seg.isEmpty() ? null : served.get(seg.get(0)); }
        if (src == null) return deny(404);
        try {
            long length = sizeOf(src);
            String range = null;
            for (Map.Entry<String, String> h : headers.entrySet()) if ("range".equalsIgnoreCase(h.getKey())) range = h.getValue();
            String mime = Spec.get(this).mimeOf(seg.size() > 1 ? seg.get(1) : "");
            Map<String, String> out = new HashMap<>();
            out.put("Accept-Ranges", "bytes");
            InputStream in = getContentResolver().openInputStream(src);
            if (in == null) return deny(404);
            if (range != null && range.startsWith("bytes=") && length > 0) {
                String[] p = range.substring(6).split(",")[0].split("-");
                long start = p[0].isEmpty() ? 0 : Long.parseLong(p[0].trim());
                long end = p.length > 1 && !p[1].trim().isEmpty() ? Math.min(Long.parseLong(p[1].trim()), length - 1) : Math.min(length - 1, start + RANGE_CHUNK - 1);
                if (start >= length) { in.close(); return deny(404); }
                long skipped = 0; while (skipped < start) { long k = in.skip(start - skipped); if (k <= 0) break; skipped += k; }
                long n = end - start + 1;
                byte[] buf = new byte[(int) n];
                int read = 0; while (read < n) { int k = in.read(buf, read, (int) n - read); if (k <= 0) break; read += k; }
                in.close();
                out.put("Content-Range", "bytes " + start + "-" + (start + read - 1) + "/" + length);
                out.put("Content-Length", String.valueOf(read));
                return new WebResourceResponse(mime, null, 206, "Partial Content", out, new ByteArrayInputStream(buf, 0, read));
            }
            if (length > 0) out.put("Content-Length", String.valueOf(length));
            return new WebResourceResponse(mime, null, 200, "OK", out, in);
        } catch (Exception e) { return deny(404); }
    }
}
