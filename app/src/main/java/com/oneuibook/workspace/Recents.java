package com.oneuibook.workspace;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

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
            next.put(new JSONObject().put("path", uri).put("name", name).put("kind", kind).put("at", System.currentTimeMillis()));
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
}
