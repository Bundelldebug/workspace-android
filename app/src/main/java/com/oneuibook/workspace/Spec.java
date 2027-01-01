package com.oneuibook.workspace;

import android.content.Context;
import android.webkit.MimeTypeMap;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** The table shared with the page and the PC version (assets/app/spec.js): repository, file types, limits. */
final class Spec {
    private static Spec now;
    final String repo, apk;
    final long openBytes, imageBytes;
    final int openMB, imageMB;
    private final Map<String, String[]> types = new HashMap<>(); // extension → { kind, mime or null }

    static synchronized Spec get(Context c) {
        if (now == null) {
            try (InputStream in = c.getAssets().open("app/spec.js")) {
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
                now = new Spec(b.toString("UTF-8"));
            } catch (Exception e) { throw new IllegalStateException("spec.js", e); } // part of the app: without it nothing works
        }
        return now;
    }

    private Spec(String script) throws Exception {
        JSONObject all = new JSONObject(script.substring(script.indexOf('{'), script.lastIndexOf('}') + 1));
        repo = all.getString("repo");
        apk = all.getString("apk");
        JSONObject limits = all.getJSONObject("limits");
        openMB = limits.getInt("openMB");
        imageMB = limits.getInt("imageMB");
        openBytes = openMB * 1048576L;
        imageBytes = imageMB * 1048576L;
        JSONArray list = all.getJSONArray("types");
        for (int i = 0; i < list.length(); i++) {
            JSONArray t = list.getJSONArray(i);
            types.put(t.getString(0), new String[] { t.getString(1), t.getJSONObject(2).has("mime") ? t.getJSONObject(2).getString("mime") : null });
        }
    }

    static String ext(String name) {
        String n = name == null ? "" : name.toLowerCase(Locale.ROOT);
        return n.contains(".") ? n.substring(n.lastIndexOf('.') + 1) : "";
    }

    /** docs | sheets | slides | pdf | image | media; anything unknown is shown as text */
    String kindOf(String name) { String[] t = types.get(ext(name)); return t == null ? "docs" : t[0]; }

    String mimeOf(String name) {
        String[] t = types.get(ext(name));
        if (t != null && t[1] != null) return t[1];
        String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext(name));
        return m != null ? m : "application/octet-stream";
    }
}
