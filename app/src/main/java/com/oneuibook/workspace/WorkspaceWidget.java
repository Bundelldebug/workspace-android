package com.oneuibook.workspace;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Style-aware multi-size home-screen widgets (4x3 Full, 4x1 Quick, 2x2 Compact) for Workspace.
 */
public class WorkspaceWidget extends AppWidgetProvider {

    public static final class Quick extends WorkspaceWidget {
        @Override int mode() { return 1; }
    }

    public static final class Compact extends WorkspaceWidget {
        @Override int mode() { return 2; }
    }

    int mode() { return 0; }

    @Override public void onUpdate(Context context, AppWidgetManager mgr, int[] appWidgetIds) {
        RemoteViews rv = build(context, mode());
        for (int id : appWidgetIds) {
            mgr.updateAppWidget(id, rv);
        }
    }

    static void updateAll(Context context) {
        if (context == null) return;
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            if (mgr == null) return;
            updateProvider(context, mgr, WorkspaceWidget.class, 0);
            updateProvider(context, mgr, Quick.class, 1);
            updateProvider(context, mgr, Compact.class, 2);
        } catch (Throwable ignored) {}
    }

    private static void updateProvider(Context c, AppWidgetManager mgr, Class<?> cls, int mode) {
        int[] ids = mgr.getAppWidgetIds(new ComponentName(c, cls));
        if (ids != null && ids.length > 0) {
            mgr.updateAppWidget(ids, build(c, mode));
        }
    }

    static RemoteViews build(Context c) { return build(c, 0); }

    static RemoteViews build(Context c, int mode) {
        int layout = mode == 1 ? R.layout.widget_workspace_quick
                : (mode == 2 ? R.layout.widget_workspace_compact : R.layout.widget_workspace);
        RemoteViews rv = new RemoteViews(c.getPackageName(), layout);
        applyStyle(c, rv, mode);

        JSONArray rec = Recents.list(c);
        int n = rec.length();

        rv.setOnClickPendingIntent(R.id.ww_root, openAppIntent(c, 200 + mode * 20));
        rv.setOnClickPendingIntent(R.id.ww_open, pickerIntent(c, 201 + mode * 20));
        rv.setOnClickPendingIntent(R.id.ww_new_typing, newDocIntent(c, 202 + mode * 20, "typing", "blank"));

        if (mode == 1) {
            rv.setOnClickPendingIntent(R.id.ww_new_graphs, newDocIntent(c, 223, "graphs", "budget"));
            rv.setOnClickPendingIntent(R.id.ww_new_present, newDocIntent(c, 224, "present", "pitch"));
            return rv;
        }

        if (mode == 2) {
            rv.setTextViewText(R.id.ww_count, n > 0 ? ("문서 " + n + "개") : "타이핑 · 그래프즈 · 프레젠트");
            JSONObject first = n > 0 ? rec.optJSONObject(0) : null;
            rv.setTextViewText(R.id.ww_r1_name, first != null ? first.optString("name", "제목 없음") : "새 문서 만들기");
            return rv;
        }

        if (n > 0) rv.setTextViewText(R.id.ww_count, "문서 " + n + "개");
        else rv.setTextViewText(R.id.ww_count, "타이핑 · 그래프즈 · 프레젠트");

        rv.setOnClickPendingIntent(R.id.ww_new_graphs, newDocIntent(c, 203, "graphs", "budget"));
        rv.setOnClickPendingIntent(R.id.ww_new_present, newDocIntent(c, 204, "present", "pitch"));

        if (n == 0) {
            rv.setViewVisibility(R.id.ww_empty, View.VISIBLE);
            rv.setViewVisibility(R.id.ww_row1, View.GONE);
            rv.setViewVisibility(R.id.ww_sep, View.GONE);
            rv.setViewVisibility(R.id.ww_row2, View.GONE);
        } else {
            rv.setViewVisibility(R.id.ww_empty, View.GONE);
            bindRow(c, rv, rec.optJSONObject(0), R.id.ww_row1, R.id.ww_r1_kind, R.id.ww_r1_name, R.id.ww_r1_time, 210);
            if (n > 1) {
                rv.setViewVisibility(R.id.ww_sep, View.VISIBLE);
                bindRow(c, rv, rec.optJSONObject(1), R.id.ww_row2, R.id.ww_r2_kind, R.id.ww_r2_name, R.id.ww_r2_time, 211);
            } else {
                rv.setViewVisibility(R.id.ww_sep, View.GONE);
                rv.setViewVisibility(R.id.ww_row2, View.GONE);
            }
        }
        return rv;
    }

    private static void applyStyle(Context c, RemoteViews rv, int mode) {
        SharedPreferences p = Recents.prefs(c);
        String style = "google"; // M3 tonal surfaces
        boolean isE = "google".equals(style);
        boolean isG = "blur".equals(style);
        String theme = p.getString("ui_theme", "system");
        boolean dark;
        if ("dark".equals(theme)) dark = true;
        else if ("light".equals(theme)) dark = false;
                else dark = (c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;

        int bgRes = isE ? (dark ? R.drawable.widget_bg_android_dark : R.drawable.widget_bg_android_light)
                : (isG ? (dark ? R.drawable.widget_bg_oneui_dark : R.drawable.widget_bg_oneui_light)
                : R.drawable.widget_glass_bg);
        rv.setInt(R.id.ww_root, "setBackgroundResource", bgRes);

        if (isE || isG) {
            int fg = dark ? 0xFFE3E7EE : 0xFF1A1C1E;
            int fg2 = dark ? 0xFFA2ABB8 : 0xFF5F6368;
            if (mode == 1) {
                rv.setTextColor(R.id.ww_new_typing, fg);
                rv.setTextColor(R.id.ww_new_graphs, fg);
                rv.setTextColor(R.id.ww_new_present, fg);
                rv.setTextColor(R.id.ww_open, fg);
            } else if (mode == 2) {
                rv.setTextColor(R.id.ww_count, fg);
                rv.setTextColor(R.id.ww_r1_name, fg2);
                rv.setTextColor(R.id.ww_new_typing, fg);
                rv.setTextColor(R.id.ww_open, fg);
            } else {
                rv.setTextColor(R.id.ww_count, fg2);
                rv.setTextColor(R.id.ww_r1_name, fg);
                rv.setTextColor(R.id.ww_r2_name, fg);
            }
        }
    }

    private static void bindRow(Context c, RemoteViews rv, JSONObject it,
                                int rowId, int kindId, int nameId, int timeId, int req) {
        if (it == null) {
            rv.setViewVisibility(rowId, View.GONE);
            return;
        }
        rv.setViewVisibility(rowId, View.VISIBLE);
        String kind = it.optString("kind", "docs");
        String tag = "sheets".equals(kind) ? "XLS" : "slides".equals(kind) ? "PPT" : "pdf".equals(kind) ? "PDF" : "image".equals(kind) ? "IMG" : "media".equals(kind) ? "AV" : "DOC";
        rv.setTextViewText(kindId, tag);
        rv.setTextViewText(nameId, it.optString("name", "제목 없음"));
        rv.setTextViewText(timeId, it.optString("time", ""));
        String path = it.optString("path", "");
        rv.setOnClickPendingIntent(rowId, openDocIntent(c, req, path, kind));
    }

    private static PendingIntent openAppIntent(Context c, int req) {
        Intent i = new Intent(c, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent pickerIntent(Context c, int req) {
        Intent i = new Intent(c, MainActivity.class)
                .putExtra("open_picker", true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent newDocIntent(Context c, int req, String kind, String template) {
        Intent i = new Intent(c, MainActivity.class)
                .putExtra("new_kind", kind)
                .putExtra("new_template", template)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent openDocIntent(Context c, int req, String path, String kind) {
        Intent i = new Intent(c, MainActivity.class)
                .putExtra("open_path", path)
                .putExtra("open_kind", kind)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
