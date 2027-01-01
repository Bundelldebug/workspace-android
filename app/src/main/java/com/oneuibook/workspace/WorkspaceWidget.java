package com.oneuibook.workspace;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.text.format.DateUtils;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Multi-size home-screen widgets (4x3 Full, 4x1 Quick, 2x2 Compact) for Workspace.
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

        JSONArray rec = Recents.list(c);
        int n = rec.length();

        rv.setOnClickPendingIntent(R.id.ww_root, openAppIntent(c, 200 + mode * 20));
        rv.setOnClickPendingIntent(R.id.ww_open, pickerIntent(c, 201 + mode * 20));
        rv.setOnClickPendingIntent(R.id.ww_new_typing, newDocIntent(c, 202 + mode * 20, "docs"));

        if (mode == 1) {
            rv.setOnClickPendingIntent(R.id.ww_new_graphs, newDocIntent(c, 223, "sheets"));
            rv.setOnClickPendingIntent(R.id.ww_new_present, newDocIntent(c, 224, "slides"));
            return rv;
        }

        if (mode == 2) {
            rv.setTextViewText(R.id.ww_count, summary(c, n));
            JSONObject first = n > 0 ? rec.optJSONObject(0) : null;
            rv.setTextViewText(R.id.ww_r1_name, first != null ? first.optString("name", c.getString(R.string.untitled)) : c.getString(R.string.widget_create));
            return rv;
        }

        rv.setTextViewText(R.id.ww_count, summary(c, n));

        rv.setOnClickPendingIntent(R.id.ww_new_graphs, newDocIntent(c, 203, "sheets"));
        rv.setOnClickPendingIntent(R.id.ww_new_present, newDocIntent(c, 204, "slides"));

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

    private static String summary(Context c, int documents) {
        return documents > 0 ? c.getResources().getQuantityString(R.plurals.widget_documents, documents, documents)
                : c.getString(R.string.name_docs) + " · " + c.getString(R.string.name_sheets) + " · " + c.getString(R.string.name_slides);
    }

    private static void bindRow(Context c, RemoteViews rv, JSONObject it,
                                int rowId, int kindId, int nameId, int timeId, int req) {
        if (it == null) {
            rv.setViewVisibility(rowId, View.GONE);
            return;
        }
        rv.setViewVisibility(rowId, View.VISIBLE);
        rv.setTextViewText(kindId, Spec.ext(it.optString("name")).toUpperCase(java.util.Locale.ROOT));
        rv.setTextViewText(nameId, it.optString("name", c.getString(R.string.untitled)));
        rv.setTextViewText(timeId, it.has("at") ? DateUtils.formatDateTime(c, it.optLong("at"), DateUtils.FORMAT_SHOW_DATE | DateUtils.FORMAT_NO_YEAR | DateUtils.FORMAT_ABBREV_MONTH | DateUtils.FORMAT_SHOW_TIME) : "");
        String path = it.optString("path", "");
        rv.setOnClickPendingIntent(rowId, openDocIntent(c, req, path));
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

    private static PendingIntent newDocIntent(Context c, int req, String kind) {
        Intent i = new Intent(c, MainActivity.class)
                .putExtra("new_kind", kind)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent openDocIntent(Context c, int req, String path) {
        Intent i = new Intent(c, MainActivity.class)
                .putExtra("open_path", path)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
