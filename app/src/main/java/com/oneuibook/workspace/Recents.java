package com.oneuibook.workspace;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Recently opened files, kept by the host so the home screen widget can list them. */
final class Recents {
    private Recents() {}

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("workspace_android", Context.MODE_PRIVATE);
    }

    /** kind: docs | sheets | slides | pdf | image | media */
    static JSONArray list(Context c) {
        try { return new JSONArray(prefs(c).getString("recent_files", "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    static void add(Context c, String uri, String name, String kind) {
        if (uri == null || uri.isEmpty()) return;
        try {
            JSONArray all = list(c), next = new JSONArray();
            String now = new SimpleDateFormat("M월 d일 HH:mm", Locale.KOREA).format(new Date());
            next.put(new JSONObject().put("path", uri).put("name", name).put("kind", kind).put("time", now));
            for (int i = 0; i < all.length() && next.length() < 30; i++) {
                JSONObject it = all.getJSONObject(i);
                if (!uri.equals(it.optString("path"))) next.put(it);
            }
            prefs(c).edit().putString("recent_files", next.toString()).apply();
        } catch (Exception ignored) {}
    }

    static void remove(Context c, String uri) {
        try {
            JSONArray all = list(c), next = new JSONArray();
            for (int i = 0; i < all.length(); i++) if (!uri.equals(all.getJSONObject(i).optString("path"))) next.put(all.getJSONObject(i));
            prefs(c).edit().putString("recent_files", next.toString()).apply();
        } catch (Exception ignored) {}
    }

    static String kindOf(String name) {
        String n = name == null ? "" : name.toLowerCase(Locale.ROOT);
        String ext = n.contains(".") ? n.substring(n.lastIndexOf('.') + 1) : "";
        switch (ext) {
            case "xlsx": case "xlsm": case "xls": case "ods": case "csv": case "tsv": return "sheets";
            case "pptx": case "odp": return "slides";
            case "pdf": return "pdf";
            case "png": case "jpg": case "jpeg": case "gif": case "bmp": case "webp": case "svg": case "heic": case "heif": case "avif": case "ico": return "image";
            case "mp4": case "webm": case "mov": case "m4v": case "mkv": case "mp3": case "m4a": case "aac": case "wav": case "flac": case "ogg": case "opus": return "media";
            default: return "docs";
        }
    }
}
