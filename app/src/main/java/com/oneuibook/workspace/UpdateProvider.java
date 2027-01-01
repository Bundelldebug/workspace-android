package com.oneuibook.workspace;

import android.content.ContentProvider;
import android.content.ComponentName;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Minimal read-only provider that exposes only {@code cache/updates/*.apk} to the package installer
 * (no AndroidX FileProvider). Not exported: access comes solely from per-URI read grants.
 */
public final class UpdateProvider extends ContentProvider {
    private String authority;

    @Override public void attachInfo(Context context, ProviderInfo info) { super.attachInfo(context, info); authority = info.authority; }

    /** The manifest holds the authority; it is read back from there. */
    static Uri uriFor(Context c, String fileName) {
        String authority;
        try { authority = c.getPackageManager().getProviderInfo(new ComponentName(c, UpdateProvider.class), 0).authority; }
        catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); } // declared by this app
        return new Uri.Builder().scheme("content").authority(authority).appendPath("updates").appendPath(fileName).build();
    }

    private File resolve(Uri uri) throws FileNotFoundException {
        try {
            if (getContext() == null || uri == null || !authority.equals(uri.getAuthority())) throw new FileNotFoundException();
            java.util.List<String> seg = uri.getPathSegments();
            if (seg.size() != 2 || !"updates".equals(seg.get(0))) throw new FileNotFoundException();
            String name = seg.get(1);
            if (!name.endsWith(".apk") || name.contains("/") || name.contains("..")) throw new FileNotFoundException();
            File dir = new File(getContext().getCacheDir(), "updates").getCanonicalFile();
            File f = new File(dir, name).getCanonicalFile();
            if (!dir.equals(f.getParentFile()) || !f.isFile()) throw new FileNotFoundException();
            return f;
        } catch (java.io.IOException e) {
            throw new FileNotFoundException();
        }
    }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (mode != null && !"r".equals(mode)) throw new SecurityException("read-only");
        return ParcelFileDescriptor.open(resolve(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        try {
            File f = resolve(uri);
            MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
            c.addRow(new Object[]{f.getName(), f.length()});
            return c;
        } catch (FileNotFoundException e) {
            return null;
        }
    }

    @Override public String getType(Uri uri) { return "application/vnd.android.package-archive"; }
    @Override public boolean onCreate() { return true; }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] selectionArgs) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { throw new UnsupportedOperationException(); }
}
