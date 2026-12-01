package com.oneuibook.workspace;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Clear Liquid Glass home-screen widget for Workspace.
 */
public final class WorkspaceWidget extends AppWidgetProvider {

    @Override public void onUpdate(Context context, AppWidgetManager mgr, int[] appWidgetIds) {
        RemoteViews rv = build(context);
        for (int id : appWidgetIds) {
            mgr.updateAppWidget(id, rv);
        }
    }

    static void updateAll(Context context) {
        if (context == null) return;
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            if (mgr == null) return;
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, WorkspaceWidget.class));
            if (ids != null && ids.length > 0) {
                mgr.updateAppWidget(ids, build(context));
            }
        } catch (Throwable ignored) {}
    }

    static RemoteViews build(Context c) {
        RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget_workspace);
        JSONArray rec = OfficeCodec.getRecent(c, "workspace");
        int n = rec.length();
        rv.setTextViewText(R.id.ww_count, n > 0 ? ("최근 " + n + "건") : c.getString(R.string.widget_desc));
        if (n > 0) rv.setTextViewText(R.id.ww_count, "문서 " + n + "개");
        else rv.setTextViewText(R.id.ww_count, "DOC · XLS · HWP");

        rv.setOnClickPendingIntent(R.id.ww_root, openAppIntent(c, 200));
        rv.setOnClickPendingIntent(R.id.ww_open, pickerIntent(c, 201));
        rv.setOnClickPendingIntent(R.id.ww_new_typing, newDocIntent(c, 202, "typing", "blank"));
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

    private static void bindRow(Context c, RemoteViews rv, JSONObject it,
                                int rowId, int kindId, int nameId, int timeId, int req) {
        if (it == null) {
            rv.setViewVisibility(rowId, View.GONE);
            return;
        }
        rv.setViewVisibility(rowId, View.VISIBLE);
        String kind = it.optString("kind", "typing");
        String tag = "graphs".equals(kind) ? "XLS" : ("present".equals(kind) ? "PPT" : "DOC");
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
