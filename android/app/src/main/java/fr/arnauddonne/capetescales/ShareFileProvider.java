package fr.arnauddonne.capetescales;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.Locale;

/**
 * ContentProvider interne sécurisé pour partager et ouvrir les exports (.html, .docx, .capescales)
 * sans dépendance AndroidX externe.
 */
public final class ShareFileProvider extends ContentProvider {
    public static final String AUTHORITY = "fr.arnauddonne.capetescales.directai.files";

    public static Uri buildUri(String fileName) {
        return new Uri.Builder()
            .scheme("content")
            .authority(AUTHORITY)
            .appendPath(fileName)
            .build();
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    private File resolveExportFile(Uri uri) throws FileNotFoundException {
        if (getContext() == null || uri == null) {
            throw new FileNotFoundException("URI invalide");
        }
        String name = uri.getLastPathSegment();
        if (name == null || name.isEmpty() || name.contains("/") || name.contains("\\") || name.contains("..")) {
            throw new FileNotFoundException("Nom de fichier non autorisé");
        }
        File exportsDir = new File(getContext().getFilesDir(), "exports");
        try {
            String baseCanonical = exportsDir.getCanonicalPath() + File.separator;
            File target = new File(exportsDir, name);
            if (!target.getCanonicalPath().startsWith(baseCanonical) || !target.exists()) {
                throw new FileNotFoundException("Fichier introuvable");
            }
            return target;
        } catch (IOException e) {
            throw new FileNotFoundException("Erreur de résolution du fichier");
        }
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File file = resolveExportFile(uri);
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public String getType(Uri uri) {
        String name = uri != null && uri.getLastPathSegment() != null
            ? uri.getLastPathSegment().toLowerCase(Locale.ROOT)
            : "";
        if (name.endsWith(".html") || name.endsWith(".htm")) return "text/html";
        if (name.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        if (name.endsWith(".pdf")) return "application/pdf";
        if (name.endsWith(".apk")) return "application/vnd.android.package-archive";
        if (name.endsWith(".capescales") || name.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        try {
            File file = resolveExportFile(uri);
            String[] cols = projection != null ? projection : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
            MatrixCursor cursor = new MatrixCursor(cols, 1);
            Object[] row = new Object[cols.length];
            for (int i = 0; i < cols.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) {
                    row[i] = file.getName();
                } else if (OpenableColumns.SIZE.equals(cols[i])) {
                    row[i] = file.length();
                }
            }
            cursor.addRow(row);
            return cursor;
        } catch (FileNotFoundException e) {
            return new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }, 0);
        }
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
