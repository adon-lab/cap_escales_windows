package fr.arnauddonne.capetescales;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.graphics.Canvas;
import android.graphics.Insets;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;

public class MainActivity extends Activity {

    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_SAVE_TRIP = 1002;
    private static final int REQ_LOAD_TRIP = 1003;
    private static final int REQ_SAVE_BINARY = 1004;
    private static final int REQ_PICK_FOLDER = 1005;

    private static final String PREFS_NAME = "cap_android_prefs";
    private static final String KEY_DEFAULT_FOLDER_URI = "default_folder_tree_uri";
    private static final String AI_NOTIF_CHANNEL_ID = "cap_ai_ready";
    private static final int AI_NOTIF_ID = 2501;
    private static final int REQ_POST_NOTIFICATIONS = 1006;

    private static final Set<String> ALLOWED_PROXY_HOSTS = new HashSet<>(
        Arrays.asList("api.duffel.com", "serpapi.com")
    );

    private WebView webView;
    private LocalAssetServer assetServer;
    private final ExecutorService networkExecutor = Executors.newCachedThreadPool();

    private ValueCallback<Uri[]> pendingFileChooserCallback;
    private String pendingSaveTripRequestId;
    private String pendingSaveTripContent;
    private String pendingLoadTripRequestId;
    private String pendingBinaryRequestId;
    private byte[] pendingBinaryBytes;
    private String pendingBinaryMime;
    private String pendingPickFolderRequestId;
    private long lastBackPressMs = 0L;
    private boolean awaitingAiClipboardImport = false;
    private String lastPromptSentToAi = "";

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        root.setFitsSystemWindows(false);
        webView = new WebView(this);
        webView.setHorizontalScrollBarEnabled(false);
        root.addView(webView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                    v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                } else {
                    v.setPadding(
                        insets.getSystemWindowInsetLeft(),
                        insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),
                        insets.getSystemWindowInsetBottom()
                    );
                }
                return insets;
            }
        });
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setAllowFileAccess(false);
        settings.setLoadWithOverviewMode(false);
        settings.setUseWideViewPort(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        webView.addJavascriptInterface(new AndroidHostBridge(), "AndroidHost");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String host = uri.getHost();
                if ("127.0.0.1".equals(host) || "localhost".equals(host)) {
                    return false;
                }
                openExternalUri(uri);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                postHostCapabilities();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView tempView = new WebView(MainActivity.this);
                tempView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                        if (request.getUrl() != null) {
                            openExternalUri(request.getUrl());
                        }
                        v.destroy();
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(tempView);
                resultMsg.sendToTarget();
                return true;
            }

            @Override
            public boolean onShowFileChooser(
                WebView webView,
                ValueCallback<Uri[]> filePathCallback,
                FileChooserParams fileChooserParams
            ) {
                if (pendingFileChooserCallback != null) {
                    pendingFileChooserCallback.onReceiveValue(null);
                }
                pendingFileChooserCallback = filePathCallback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                } catch (ActivityNotFoundException e) {
                    pendingFileChooserCallback = null;
                    return false;
                }
                return true;
            }
        });

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                new OnBackInvokedCallback() {
                    @Override
                    public void onBackInvoked() {
                        handleAndroidBack();
                    }
                }
            );
        }

        try {
            createNotificationChannel();
            assetServer = new LocalAssetServer(getAssets());
            int port = assetServer.start();
            webView.loadUrl("http://127.0.0.1:" + port + "/index.html");
        } catch (IOException e) {
            Toast.makeText(this, "Impossible de démarrer le serveur local : " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (Build.VERSION.SDK_INT < 33) {
            handleAndroidBack();
        } else {
            super.onBackPressed();
        }
    }

    private void handleAndroidBack() {
        final String js =
            "(function(){" +
            "  const dl = document.getElementById('androidDirectAiLoading');" +
            "  if (dl && !dl.hidden) { document.getElementById('btnCancelAndroidDirectAi')?.click(); return 'handled'; }" +
            "  const modals = Array.from(document.querySelectorAll('.modal-backdrop')).filter(m => !m.hidden);" +
            "  if (modals.length > 0) {" +
            "    const top = modals[modals.length - 1];" +
            "    const closeBtn = top.querySelector('.icon-close, [data-close-modal]');" +
            "    if (closeBtn) closeBtn.click(); else top.hidden = true;" +
            "    return 'handled';" +
            "  }" +
            "  const splash = document.getElementById('splashOverlay');" +
            "  if (splash && !splash.hidden) { document.getElementById('btnDismissSplash')?.click(); return 'handled'; }" +
            "  const actTab = document.querySelector('#mainTabsBar .tab-btn[data-tab].active')?.dataset?.tab || 'prepare';" +
            "  if (actTab === 'customize') {" +
            "    const cAct = document.querySelector('#customizeSubTabsBar .customize-subtab-btn.active')?.dataset?.customizeView || 'bookings';" +
            "    if (cAct !== 'bookings') {" +
            "      document.querySelector('#customizeSubTabsBar [data-customize-view=\"bookings\"]')?.click();" +
            "      return 'handled';" +
            "    }" +
            "  }" +
            "  if (actTab === 'circuits') {" +
            "    const vView = document.documentElement.getAttribute('data-android-voyage-view') || 'itinerary';" +
            "    if (vView !== 'itinerary') {" +
            "      document.querySelector('#androidVoyageBottomBar [data-voyage-view=\"itinerary\"]')?.click();" +
            "      return 'handled';" +
            "    }" +
            "  }" +
            "  if (actTab === 'summary') {" +
            "    const sAct = document.querySelector('#summaryBottomBar .summary-bottom-tab.active')?.dataset?.summaryView || 'exports';" +
            "    if (sAct !== 'exports') {" +
            "      document.querySelector('#summaryBottomBar [data-summary-view=\"exports\"]')?.click();" +
            "      return 'handled';" +
            "    }" +
            "  }" +
            "  if (actTab !== 'prepare') {" +
            "    document.querySelector('#mainTabsBar .tab-btn[data-tab=\"prepare\"]')?.click();" +
            "    return 'handled';" +
            "  }" +
            "  return '';" +
            "})()";
        webView.evaluateJavascript(js, value -> {
            if (value != null && value.contains("handled")) {
                return;
            }
            if (webView.canGoBack()) {
                webView.goBack();
                return;
            }
            long now = System.currentTimeMillis();
            if (now - lastBackPressMs < 2000L) {
                finish();
            } else {
                lastBackPressMs = now;
                Toast.makeText(this, "Appuyez encore une fois pour quitter", Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (awaitingAiClipboardImport && webView != null) {
            webView.postDelayed(this::tryAutoImportClipboardTrip, 350L);
        }
    }

    @Override
    protected void onDestroy() {
        if (assetServer != null) {
            assetServer.stop();
        }
        networkExecutor.shutdownNow();
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode == REQ_FILE_CHOOSER) {
            if (pendingFileChooserCallback != null) {
                Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                pendingFileChooserCallback.onReceiveValue(results);
                pendingFileChooserCallback = null;
            }
            return;
        }

        if (requestCode == REQ_SAVE_TRIP) {
            String reqId = pendingSaveTripRequestId;
            String content = pendingSaveTripContent;
            pendingSaveTripRequestId = null;
            pendingSaveTripContent = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null && content != null) {
                Uri uri = data.getData();
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    if (out != null) {
                        out.write(content.getBytes(StandardCharsets.UTF_8));
                        out.flush();
                    }
                    String name = queryDisplayName(uri, "voyage.capescales");
                    JSONObject res = new JSONObject();
                    res.put("type", "save_trip_file_result");
                    res.put("requestId", reqId);
                    res.put("ok", true);
                    res.put("canceled", false);
                    res.put("filePath", uri.toString());
                    res.put("fileName", name);
                    deliverToWeb(res);
                } catch (Exception ex) {
                    sendErrorResult("save_trip_file_result", reqId, ex.getMessage());
                }
            } else {
                sendCanceledResult("save_trip_file_result", reqId);
            }
            return;
        }

        if (requestCode == REQ_LOAD_TRIP) {
            String reqId = pendingLoadTripRequestId;
            pendingLoadTripRequestId = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                Uri uri = data.getData();
                try (InputStream in = getContentResolver().openInputStream(uri)) {
                    byte[] bytes = readAllBytes(in);
                    String text = new String(bytes, StandardCharsets.UTF_8);
                    String name = queryDisplayName(uri, "voyage.capescales");
                    JSONObject res = new JSONObject();
                    res.put("type", "load_trip_file_result");
                    res.put("requestId", reqId);
                    res.put("ok", true);
                    res.put("canceled", false);
                    res.put("content", text);
                    res.put("filePath", uri.toString());
                    res.put("fileName", name);
                    deliverToWeb(res);
                } catch (Exception ex) {
                    sendErrorResult("load_trip_file_result", reqId, ex.getMessage());
                }
            } else {
                sendCanceledResult("load_trip_file_result", reqId);
            }
            return;
        }

        if (requestCode == REQ_PICK_FOLDER) {
            String reqId = pendingPickFolderRequestId;
            pendingPickFolderRequestId = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                Uri treeUri = data.getData();
                try {
                    int takeFlags = data.getFlags()
                        & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    if (takeFlags == 0) {
                        takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                    }
                    getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
                } catch (Exception ignored) {
                }
                SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                prefs.edit().putString(KEY_DEFAULT_FOLDER_URI, treeUri.toString()).apply();
                String displayPath = formatTreeDisplayPath(treeUri);
                try {
                    JSONObject res = new JSONObject();
                    res.put("type", "pick_folder_result");
                    res.put("requestId", reqId);
                    res.put("ok", true);
                    res.put("canceled", false);
                    res.put("directory", displayPath);
                    deliverToWeb(res);
                } catch (JSONException ignored) {
                }
            } else {
                sendCanceledResult("pick_folder_result", reqId);
            }
            return;
        }

        if (requestCode == REQ_SAVE_BINARY) {
            String reqId = pendingBinaryRequestId;
            byte[] bytes = pendingBinaryBytes;
            String mime = pendingBinaryMime;
            pendingBinaryRequestId = null;
            pendingBinaryBytes = null;
            pendingBinaryMime = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null && bytes != null) {
                Uri uri = data.getData();
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    if (out != null) {
                        out.write(bytes);
                        out.flush();
                    }
                    String name = queryDisplayName(uri, "Cap et Escales.docx");
                    openContentUri(uri, mime != null ? mime : "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
                    JSONObject res = new JSONObject();
                    res.put("type", "save_binary_file_result");
                    res.put("requestId", reqId);
                    res.put("ok", true);
                    res.put("canceled", false);
                    res.put("filePath", uri.toString());
                    res.put("fileName", name);
                    deliverToWeb(res);
                } catch (Exception ex) {
                    sendErrorResult("save_binary_file_result", reqId, ex.getMessage());
                }
            } else {
                sendCanceledResult("save_binary_file_result", reqId);
            }
        }
    }

    private final class AndroidHostBridge {
        @JavascriptInterface
        public void postMessage(final String rawJson) {
            if (rawJson == null || rawJson.isEmpty()) return;
            runOnUiThread(() -> handleWebMessage(rawJson));
        }
    }

    private void handleWebMessage(String rawJson) {
        try {
            JSONObject root = new JSONObject(rawJson);
            String msgType = root.optString("type", "");
            String requestId = root.optString("requestId", "");

            switch (msgType) {
                case "host_ping":
                    postHostCapabilities();
                    break;

                case "context_hint":
                case "trip_state":
                case "close_confirmed":
                    break;

                case "pick_folder": {
                    pendingPickFolderRequestId = requestId;
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    intent.addFlags(
                        Intent.FLAG_GRANT_READ_URI_PERMISSION
                            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                    );
                    Uri initialUri = getSavedFolderInitialUri();
                    if (initialUri != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialUri);
                    }
                    try {
                        startActivityForResult(intent, REQ_PICK_FOLDER);
                    } catch (ActivityNotFoundException ex) {
                        pendingPickFolderRequestId = null;
                        sendErrorResult("pick_folder_result", requestId, "Sélecteur de dossier indisponible sur cet appareil.");
                    }
                    break;
                }

                case "open_folder": {
                    Uri folderUri = getSavedFolderInitialUri();
                    String displayDir = getSavedFolderDisplayPath();
                    boolean opened = false;
                    if (folderUri != null) {
                        try {
                            Intent viewDir = new Intent(Intent.ACTION_VIEW);
                            viewDir.setDataAndType(folderUri, "vnd.android.document/directory");
                            viewDir.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(viewDir);
                            opened = true;
                        } catch (ActivityNotFoundException ignored) {
                        }
                    }
                    if (!opened) {
                        try {
                            Intent filesIntent = new Intent(Intent.ACTION_VIEW);
                            filesIntent.setType("resource/folder");
                            startActivity(filesIntent);
                            opened = true;
                        } catch (ActivityNotFoundException ignored) {
                        }
                    }
                    if (!opened) {
                        Toast.makeText(this, "Dossier par défaut : " + displayDir, Toast.LENGTH_LONG).show();
                    }
                    JSONObject res = new JSONObject();
                    res.put("type", "open_folder_result");
                    res.put("requestId", requestId);
                    res.put("ok", true);
                    res.put("directory", displayDir);
                    deliverToWeb(res);
                    break;
                }

                case "save_trip_file": {
                    String suggestedName = sanitizeFileName(root.optString("suggestedFileName", root.optString("suggestedName", "Cap et Escales - Voyage.capescales")));
                    String content = root.optString("content", "");
                    boolean shareDirectly = root.optBoolean("shareDirectly", false);
                    if (shareDirectly) {
                        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
                        File outFile = writeExportFile(suggestedName, bytes);
                        copyToUserDefaultFolderIfConfigured(outFile.getName(), "application/json", bytes);
                        Uri fileUri = ShareFileProvider.buildUri(outFile.getName());
                        shareContentUri(fileUri, "application/json", outFile.getName());
                        JSONObject res = new JSONObject();
                        res.put("type", "save_trip_file_result");
                        res.put("requestId", requestId);
                        res.put("ok", true);
                        res.put("canceled", false);
                        res.put("filePath", outFile.getAbsolutePath());
                        res.put("fileName", outFile.getName());
                        deliverToWeb(res);
                        break;
                    }
                    pendingSaveTripRequestId = requestId;
                    pendingSaveTripContent = content;
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/json");
                    intent.putExtra(Intent.EXTRA_TITLE, suggestedName);
                    Uri initialUri = getSavedFolderInitialUri();
                    if (initialUri != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialUri);
                    }
                    startActivityForResult(intent, REQ_SAVE_TRIP);
                    break;
                }

                case "load_trip_file": {
                    pendingLoadTripRequestId = requestId;
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    Uri initialUri = getSavedFolderInitialUri();
                    if (initialUri != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialUri);
                    }
                    startActivityForResult(intent, REQ_LOAD_TRIP);
                    break;
                }

                case "save_html_file": {
                    String suggestedName = sanitizeFileName(root.optString("suggestedFileName", root.optString("suggestedName", "Cap et Escales - Road Book.html")));
                    String content = root.optString("content", "");
                    String postActionUrl = root.optString("postActionUrl", "");
                    byte[] htmlBytes = content.getBytes(StandardCharsets.UTF_8);
                    File outFile = writeExportFile(suggestedName, htmlBytes);
                    copyToUserDefaultFolderIfConfigured(outFile.getName(), "text/html", htmlBytes);
                    Uri fileUri = ShareFileProvider.buildUri(outFile.getName());

                    if (!postActionUrl.isEmpty()) {
                        openExternalUri(Uri.parse(postActionUrl));
                    } else {
                        shareOrOpenContentUri(fileUri, "text/html", outFile.getName());
                    }

                    JSONObject res = new JSONObject();
                    res.put("type", "save_html_file_result");
                    res.put("requestId", requestId);
                    res.put("ok", true);
                    res.put("canceled", false);
                    res.put("filePath", outFile.getAbsolutePath());
                    res.put("fileName", outFile.getName());
                    res.put("directory", outFile.getParent());
                    deliverToWeb(res);
                    break;
                }

                case "save_binary_file": {
                    String suggestedName = sanitizeFileName(root.optString("suggestedFileName", root.optString("suggestedName", "Cap et Escales - Voyage.docx")));
                    String b64 = root.optString("base64Content", "");
                    byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
                    String docxMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
                    File outFile = writeExportFile(suggestedName, bytes);
                    copyToUserDefaultFolderIfConfigured(outFile.getName(), docxMime, bytes);
                    Uri fileUri = ShareFileProvider.buildUri(outFile.getName());
                    shareOrOpenContentUri(fileUri, docxMime, outFile.getName());

                    JSONObject res = new JSONObject();
                    res.put("type", "save_binary_file_result");
                    res.put("requestId", requestId);
                    res.put("ok", true);
                    res.put("canceled", false);
                    res.put("filePath", outFile.getAbsolutePath());
                    res.put("fileName", outFile.getName());
                    deliverToWeb(res);
                    break;
                }

                case "save_pdf_file": {
                    String suggestedName = sanitizeFileName(root.optString("suggestedFileName", root.optString("suggestedName", "Cap et Escales - Voyage.pdf")));
                    if (!suggestedName.toLowerCase(Locale.ROOT).endsWith(".pdf")) {
                        suggestedName = suggestedName + ".pdf";
                    }
                    int contentHeightPx = root.optInt("contentHeightPx", 0);
                    File pdfFile = exportWebViewToPdfFile(suggestedName, contentHeightPx);
                    if (pdfFile != null) {
                        try (java.io.FileInputStream fis = new java.io.FileInputStream(pdfFile)) {
                            copyToUserDefaultFolderIfConfigured(pdfFile.getName(), "application/pdf", readAllBytes(fis));
                        } catch (Exception ignored) {
                        }
                        Uri fileUri = ShareFileProvider.buildUri(pdfFile.getName());
                        shareOrOpenContentUri(fileUri, "application/pdf", pdfFile.getName());
                    } else {
                        PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                        if (pm != null) {
                            PrintAttributes attrs = new PrintAttributes.Builder()
                                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                .build();
                            pm.print(suggestedName, webView.createPrintDocumentAdapter(suggestedName), attrs);
                        }
                    }
                    JSONObject res = new JSONObject();
                    res.put("type", "save_pdf_file_result");
                    res.put("requestId", requestId);
                    res.put("ok", true);
                    res.put("canceled", false);
                    res.put("fileName", suggestedName);
                    deliverToWeb(res);
                    break;
                }

                case "open_user_manual": {
                    File manualFile = copyAssetToExports("Manuel_Utilisateur_Cap_et_Escales.docx");
                    Uri uri = ShareFileProvider.buildUri(manualFile.getName());
                    openContentUri(uri, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
                    JSONObject res = new JSONObject();
                    res.put("type", "open_user_manual_result");
                    res.put("requestId", requestId);
                    res.put("ok", true);
                    res.put("filePath", manualFile.getAbsolutePath());
                    deliverToWeb(res);
                    break;
                }

                case "open_file_action": {
                    String filePath = root.optString("filePath", "");
                    String action = root.optString("action", "open");
                    if (!filePath.isEmpty()) {
                        File f = new File(filePath);
                        if (f.exists()) {
                            Uri uri = ShareFileProvider.buildUri(f.getName());
                            if ("share".equals(action)) {
                                shareContentUri(uri, "text/html", f.getName());
                            } else {
                                openExportInBrowserOrShare(uri, "text/html", f.getName());
                            }
                        }
                    }
                    JSONObject res = new JSONObject();
                    res.put("type", "open_file_action_result");
                    res.put("requestId", requestId);
                    res.put("ok", true);
                    deliverToWeb(res);
                    break;
                }

                case "http_proxy": {
                    final String proxyId = root.optString("id", "");
                    final String urlStr = root.optString("url", "");
                    final String method = root.optString("method", "GET").toUpperCase(Locale.ROOT);
                    final JSONObject headers = root.optJSONObject("headers");
                    final String body = root.has("body") && !root.isNull("body") ? root.optString("body", null) : null;
                    executeHttpProxy(proxyId, urlStr, method, headers, body);
                    break;
                }

                case "launch_ai_app": {
                    String providerId = root.optString("providerId", "gemini");
                    String providerName = root.optString("providerName", "Assistant IA");
                    String urlStr = root.optString("url", "https://gemini.google.com/app");
                    String prompt = root.optString("prompt", "");
                    String mode = launchAiAppWithPrompt(providerId, providerName, urlStr, prompt);
                    JSONObject res = new JSONObject();
                    res.put("type", "launch_ai_app_result");
                    res.put("requestId", requestId);
                    res.put("ok", true);
                    res.put("mode", mode);
                    deliverToWeb(res);
                    break;
                }

                case "direct_ai_generate": {
                    ensureNotificationPermission();
                    final String reqId = requestId;
                    final String provider = root.optString("provider", "gemini");
                    final String apiKey = root.optString("apiKey", "");
                    final String model = root.optString("model", "");
                    final String prompt = root.optString("prompt", "");
                    final String destination = root.optString("destination", "votre voyage");
                    executeDirectAiGenerate(reqId, provider, apiKey, model, prompt, destination);
                    break;
                }

                case "check_app_update": {
                    executeCheckAppUpdate(requestId);
                    break;
                }

                case "install_app_update": {
                    final String downloadUrl = root.optString("downloadUrl", "");
                    final String releaseUrl = root.optString("releaseUrl", "");
                    executeInstallAppUpdate(requestId, downloadUrl, releaseUrl);
                    break;
                }

                case "check_urls_batch": {
                    org.json.JSONArray arr = root.optJSONArray("urls");
                    executeCheckUrlsBatch(requestId, arr);
                    break;
                }

                default:
                    break;
            }
        } catch (Exception ex) {
            Toast.makeText(this, "Erreur bridge Android : " + ex.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    private void executeHttpProxy(
        final String proxyId,
        final String urlStr,
        final String method,
        final JSONObject headers,
        final String body
    ) {
        networkExecutor.execute(() -> {
            HttpsURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                if (!"https".equalsIgnoreCase(url.getProtocol()) || !ALLOWED_PROXY_HOSTS.contains(url.getHost())) {
                    postProxyResponse(proxyId, false, 403, "", "Hôte non autorisé par le bridge HTTP local.");
                    return;
                }

                conn = (HttpsURLConnection) url.openConnection();
                conn.setRequestMethod(method);
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(45000);

                if (headers != null) {
                    Iterator<String> keys = headers.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        if ("Content-Type".equalsIgnoreCase(k)) continue;
                        conn.setRequestProperty(k, headers.optString(k, ""));
                    }
                }

                if (body != null && ("POST".equals(method) || "PUT".equals(method) || "PATCH".equals(method))) {
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(body.getBytes(StandardCharsets.UTF_8));
                    }
                }

                int status = conn.getResponseCode();
                InputStream stream = (status >= 200 && status < 400) ? conn.getInputStream() : conn.getErrorStream();
                String respText = stream != null ? new String(readAllBytes(stream), StandardCharsets.UTF_8) : "";
                postProxyResponse(proxyId, status >= 200 && status < 300, status, respText, null);
            } catch (Exception ex) {
                postProxyResponse(proxyId, false, 0, "", ex.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private void postProxyResponse(String id, boolean ok, int status, String text, String error) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "http_proxy_response");
            obj.put("id", id);
            obj.put("ok", ok);
            obj.put("status", status);
            obj.put("text", text != null ? text : "");
            if (error != null) obj.put("error", error);
            deliverToWeb(obj);
        } catch (JSONException ignored) {
        }
    }

    private void postHostCapabilities() {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "host_capabilities");
            obj.put("fileDialogs", true);
            obj.put("htmlSave", true);
            obj.put("openFileAction", true);
            obj.put("binarySave", true);
            obj.put("pdfExport", true);
            obj.put("folderPicker", true);
            obj.put("openFolder", true);
            obj.put("defaultFolder", getSavedFolderDisplayPath());
            obj.put("appUpdate", true);
            obj.put("platform", "android");
            obj.put("version", "2.12.4");
            deliverToWeb(obj);
        } catch (JSONException ignored) {
        }
    }

    private static int compareSemVer(String a, String b) {
        int[] pa = parseSemVerParts(a);
        int[] pb = parseSemVerParts(b);
        for (int i = 0; i < 3; i++) {
            if (pa[i] != pb[i]) return Integer.compare(pa[i], pb[i]);
        }
        return 0;
    }

    private static int[] parseSemVerParts(String s) {
        int[] res = new int[] { 0, 0, 0 };
        if (s == null) return res;
        String clean = s.trim();
        if (clean.startsWith("v") || clean.startsWith("V")) clean = clean.substring(1);
        int dash = clean.indexOf('-');
        if (dash >= 0) clean = clean.substring(0, dash);
        String[] segs = clean.split("\\.");
        for (int i = 0; i < 3 && i < segs.length; i++) {
            try {
                res[i] = Integer.parseInt(segs[i].trim());
            } catch (NumberFormatException ignored) {
            }
        }
        return res;
    }

    private static boolean isAllowedGitHubUpdateUrl(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        String lower = url.trim().toLowerCase(Locale.ROOT);
        return lower.startsWith("https://github.com/adon-lab/cap_escales_windows/")
            || lower.startsWith("https://objects.githubusercontent.com/");
    }

    private void executeCheckAppUpdate(final String requestId) {
        final String currentVersion = "2.12.4";
        final String latestUrl = "https://github.com/adon-lab/cap_escales_windows/releases/latest";
        networkExecutor.execute(() -> {
            HttpsURLConnection conn = null;
            try {
                String currentUrl = latestUrl;
                int status = 0;
                for (int hop = 0; hop < 5; hop++) {
                    if (conn != null) conn.disconnect();
                    conn = (HttpsURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(20000);
                    conn.setRequestProperty("User-Agent", "CapEtEscales-Android/" + currentVersion);
                    conn.setRequestProperty("Accept", "application/json");
                    status = conn.getResponseCode();
                    if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                        String loc = conn.getHeaderField("Location");
                        if (loc == null || loc.isEmpty()) break;
                        currentUrl = loc.startsWith("/") ? "https://github.com" + loc : loc;
                        continue;
                    }
                    break;
                }

                if (status == 404) {
                    JSONObject res = new JSONObject();
                    res.put("type", "check_app_update_result");
                    res.put("requestId", requestId);
                    res.put("ok", true);
                    res.put("currentVersion", currentVersion);
                    res.put("latestVersion", currentVersion);
                    res.put("updateAvailable", false);
                    res.put("noReleaseYet", true);
                    deliverToWeb(res);
                    return;
                }

                InputStream stream = (status >= 200 && status < 400) ? conn.getInputStream() : conn.getErrorStream();
                String respText = stream != null ? new String(readAllBytes(stream), StandardCharsets.UTF_8) : "";
                if (status < 200 || status >= 300) {
                    JSONObject res = new JSONObject();
                    res.put("type", "check_app_update_result");
                    res.put("requestId", requestId);
                    res.put("ok", false);
                    res.put("currentVersion", currentVersion);
                    res.put("error", "HTTP " + status);
                    deliverToWeb(res);
                    return;
                }

                String tagName = "";
                try {
                    JSONObject root = new JSONObject(respText);
                    tagName = root.optString("tag_name", "");
                } catch (Exception ignored) {
                }

                if (tagName.isEmpty()) {
                    int idx = currentUrl.indexOf("/releases/tag/");
                    if (idx >= 0) {
                        tagName = currentUrl.substring(idx + "/releases/tag/".length()).replace("/", "");
                    }
                }
                if (tagName.isEmpty()) {
                    tagName = "v" + currentVersion;
                }

                String latestVersion = (tagName.startsWith("v") || tagName.startsWith("V")) ? tagName.substring(1) : tagName;
                String releaseUrl = "https://github.com/adon-lab/cap_escales_windows/releases/tag/" + tagName;
                String assetName = "CapEtEscales-" + tagName + "-Standard.apk";
                String downloadUrl = "https://github.com/adon-lab/cap_escales_windows/releases/download/" + tagName + "/" + assetName;

                JSONObject res = new JSONObject();
                res.put("type", "check_app_update_result");
                res.put("requestId", requestId);
                res.put("ok", true);
                res.put("currentVersion", currentVersion);
                res.put("latestVersion", latestVersion);
                res.put("updateAvailable", compareSemVer(latestVersion, currentVersion) > 0);
                res.put("releaseUrl", releaseUrl);
                res.put("downloadUrl", downloadUrl);
                res.put("assetName", assetName);
                res.put("releaseNotes", "");
                deliverToWeb(res);
            } catch (Exception ex) {
                try {
                    JSONObject res = new JSONObject();
                    res.put("type", "check_app_update_result");
                    res.put("requestId", requestId);
                    res.put("ok", false);
                    res.put("currentVersion", currentVersion);
                    res.put("error", ex.getMessage() != null ? ex.getMessage() : "Erreur réseau");
                    deliverToWeb(res);
                } catch (JSONException ignored) {
                }
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private void executeInstallAppUpdate(final String requestId, final String downloadUrl, final String releaseUrl) {
        networkExecutor.execute(() -> {
            HttpsURLConnection conn = null;
            try {
                if (downloadUrl == null || downloadUrl.trim().isEmpty()) {
                    final String target = isAllowedGitHubUpdateUrl(releaseUrl)
                        ? releaseUrl
                        : "https://github.com/adon-lab/cap_escales_windows/releases";
                    runOnUiThread(() -> {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(target)));
                        } catch (Exception ignored) {
                        }
                    });
                    JSONObject res = new JSONObject();
                    res.put("type", "install_app_update_result");
                    res.put("requestId", requestId);
                    res.put("ok", true);
                    res.put("openedBrowser", true);
                    deliverToWeb(res);
                    return;
                }

                if (!isAllowedGitHubUpdateUrl(downloadUrl)) {
                    JSONObject res = new JSONObject();
                    res.put("type", "install_app_update_result");
                    res.put("requestId", requestId);
                    res.put("ok", false);
                    res.put("error", "URL de téléchargement non autorisée.");
                    deliverToWeb(res);
                    return;
                }

                String currentUrl = downloadUrl.trim();
                for (int hop = 0; hop < 5; hop++) {
                    if (conn != null) conn.disconnect();
                    conn = (HttpsURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(60000);
                    conn.setRequestProperty("User-Agent", "CapEtEscales-Android/2.8.0");
                    int code = conn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        if (loc == null || loc.isEmpty()) break;
                        currentUrl = loc;
                        continue;
                    }
                    break;
                }

                if (conn == null || conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) {
                    throw new IOException("Échec du téléchargement de la mise à jour (HTTP " + (conn != null ? conn.getResponseCode() : 0) + ")");
                }

                java.io.File exportsDir = new java.io.File(getFilesDir(), "exports");
                if (!exportsDir.exists()) exportsDir.mkdirs();
                final String apkFileName = "CapEtEscales-update.apk";
                java.io.File outFile = new java.io.File(exportsDir, apkFileName);
                try (InputStream in = conn.getInputStream();
                     java.io.FileOutputStream fos = new java.io.FileOutputStream(outFile)) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) >= 0) {
                        if (n > 0) fos.write(buf, 0, n);
                    }
                }

                final Uri apkUri = ShareFileProvider.buildUri(apkFileName);
                runOnUiThread(() -> {
                    Intent installIntent = new Intent(Intent.ACTION_VIEW);
                    installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                    installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(installIntent);
                });

                JSONObject res = new JSONObject();
                res.put("type", "install_app_update_result");
                res.put("requestId", requestId);
                res.put("ok", true);
                res.put("installing", true);
                deliverToWeb(res);
            } catch (Exception ex) {
                try {
                    JSONObject res = new JSONObject();
                    res.put("type", "install_app_update_result");
                    res.put("requestId", requestId);
                    res.put("ok", false);
                    res.put("error", ex.getMessage() != null ? ex.getMessage() : "Erreur d'installation");
                    deliverToWeb(res);
                } catch (JSONException ignored) {
                }
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private void executeCheckUrlsBatch(final String requestId, final org.json.JSONArray urlsArr) {
        networkExecutor.execute(() -> {
            JSONObject results = new JSONObject();
            if (urlsArr != null) {
                int max = Math.min(urlsArr.length(), 40);
                for (int i = 0; i < max; i++) {
                    String u = urlsArr.optString(i, "").trim();
                    if (u.isEmpty()) continue;
                    String statusLabel = "unverified";
                    java.net.HttpURLConnection c = null;
                    try {
                        URL parsed = new URL(u);
                        String proto = parsed.getProtocol();
                        if (!"http".equalsIgnoreCase(proto) && !"https".equalsIgnoreCase(proto)) {
                            results.put(u, "dead");
                            continue;
                        }
                        c = (java.net.HttpURLConnection) parsed.openConnection();
                        c.setInstanceFollowRedirects(true);
                        c.setRequestMethod("HEAD");
                        c.setConnectTimeout(5000);
                        c.setReadTimeout(5000);
                        c.setRequestProperty("User-Agent", "Mozilla/5.0 CapEtEscales/2.12.4");
                        int code = c.getResponseCode();
                        if (code == 405) {
                            c.disconnect();
                            c = (java.net.HttpURLConnection) parsed.openConnection();
                            c.setInstanceFollowRedirects(true);
                            c.setRequestMethod("GET");
                            c.setConnectTimeout(5000);
                            c.setReadTimeout(5000);
                            c.setRequestProperty("User-Agent", "Mozilla/5.0 CapEtEscales/2.12.4");
                            code = c.getResponseCode();
                        }
                        if (code >= 200 && code < 400) statusLabel = "ok";
                        else if (code == 404 || code == 410) statusLabel = "dead";
                    } catch (java.net.UnknownHostException uhe) {
                        statusLabel = "dead";
                    } catch (Exception ignored) {
                        statusLabel = "unverified";
                    } finally {
                        if (c != null) c.disconnect();
                    }
                    try {
                        results.put(u, statusLabel);
                    } catch (JSONException ignored) {
                    }
                }
            }
            try {
                JSONObject res = new JSONObject();
                res.put("type", "check_urls_batch_result");
                res.put("requestId", requestId);
                res.put("ok", true);
                res.put("results", results);
                deliverToWeb(res);
            } catch (JSONException ignored) {
            }
        });
    }

    private void deliverToWeb(JSONObject obj) {
        final String json = obj.toString();
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript("window.__capAndroidDeliver(" + JSONObject.quote(json) + ");", null);
            }
        });
    }

    private void sendCanceledResult(String type, String requestId) {
        try {
            JSONObject res = new JSONObject();
            res.put("type", type);
            res.put("requestId", requestId);
            res.put("ok", false);
            res.put("canceled", true);
            deliverToWeb(res);
        } catch (JSONException ignored) {
        }
    }

    private void sendErrorResult(String type, String requestId, String error) {
        try {
            JSONObject res = new JSONObject();
            res.put("type", type);
            res.put("requestId", requestId);
            res.put("ok", false);
            res.put("canceled", false);
            res.put("error", error != null ? error : "Erreur inconnue");
            deliverToWeb(res);
        } catch (JSONException ignored) {
        }
    }

    private void openExternalUri(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Aucune application trouvée pour ouvrir ce lien.", Toast.LENGTH_SHORT).show();
        }
    }

    private void openExportInBrowserOrShare(Uri uri, String mime, String title) {
        try {
            Intent viewIntent = new Intent(Intent.ACTION_VIEW);
            viewIntent.setDataAndType(uri, mime);
            viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(viewIntent);
        } catch (ActivityNotFoundException e) {
            shareContentUri(uri, mime, title);
        }
    }

    private void openContentUri(Uri uri, String mime) {
        try {
            Intent viewIntent = new Intent(Intent.ACTION_VIEW);
            viewIntent.setDataAndType(uri, mime);
            viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(viewIntent);
        } catch (ActivityNotFoundException ignored) {
        }
    }

    private void shareOrOpenContentUri(Uri uri, String mime, String title) {
        try {
            new AlertDialog.Builder(this)
                .setTitle("Export prêt")
                .setMessage(title)
                .setPositiveButton("Ouvrir", (d, w) -> openContentUri(uri, mime))
                .setNeutralButton("Partager", (d, w) -> shareContentUri(uri, mime, title))
                .setNegativeButton("Fermer", null)
                .show();
        } catch (Exception ignored) {
            shareContentUri(uri, mime, title);
        }
    }

    private void shareContentUri(Uri uri, String mime, String title) {
        try {
            Intent share = new Intent(Intent.ACTION_SEND);
            share.setType(mime);
            share.putExtra(Intent.EXTRA_STREAM, uri);
            share.putExtra(Intent.EXTRA_SUBJECT, title);
            share.setClipData(ClipData.newRawUri(title, uri));
            share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(share, "Partager : " + title));
        } catch (ActivityNotFoundException ignored) {
        }
    }

    private File getExportsDir() {
        File dir = new File(getFilesDir(), "exports");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    private File exportWebViewToPdfFile(String fileName, int contentHeightPx) {
        int prevLayerType = webView.getLayerType();
        try {
            int viewW = webView.getWidth();
            if (viewW <= 0) return null;
            float density = getResources().getDisplayMetrics().density;
            int domH = contentHeightPx > 0 ? (int) Math.ceil(contentHeightPx * density) : 0;
            int webH = (int) Math.ceil(webView.getContentHeight() * webView.getScale());
            int contentH = Math.max(domH, Math.max(webView.getHeight(), webH));
            if (contentH <= 0) return null;

            webView.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
            webView.scrollTo(0, 0);

            final int pageW = 595;
            final int pageH = 842;
            final int margin = 24;
            final float printableW = pageW - (margin * 2);
            final float printableH = pageH - (margin * 2);
            final float scale = printableW / viewW;
            final int sliceViewH = Math.max(1, (int) Math.floor(printableH / scale));
            final int totalPages = Math.min(80, Math.max(1, (int) Math.ceil((double) contentH / sliceViewH)));

            PdfDocument pdf = new PdfDocument();
            int prevScrollX = webView.getScrollX();
            int prevScrollY = webView.getScrollY();

            for (int p = 0; p < totalPages; p++) {
                PdfDocument.PageInfo info = new PdfDocument.PageInfo.Builder(pageW, pageH, p + 1).create();
                PdfDocument.Page page = pdf.startPage(info);
                Canvas canvas = page.getCanvas();
                canvas.drawColor(android.graphics.Color.WHITE);
                canvas.save();
                canvas.translate(margin, margin);
                canvas.scale(scale, scale);
                int sy = p * sliceViewH;
                canvas.translate(0, -sy);
                canvas.clipRect(0, sy, viewW, Math.min(contentH, sy + sliceViewH));
                webView.draw(canvas);
                canvas.restore();
                pdf.finishPage(page);
            }
            webView.scrollTo(prevScrollX, prevScrollY);

            File outFile = new File(getExportsDir(), fileName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                pdf.writeTo(fos);
                fos.flush();
            } finally {
                pdf.close();
            }
            return outFile;
        } catch (Exception e) {
            return null;
        } finally {
            webView.setLayerType(prevLayerType, null);
        }
    }

    private File writeExportFile(String fileName, byte[] data) throws IOException {
        File outFile = new File(getExportsDir(), fileName);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(data);
            fos.flush();
        }
        return outFile;
    }

    private File copyAssetToExports(String assetName) throws IOException {
        File outFile = new File(getExportsDir(), assetName);
        try (InputStream in = getAssets().open(assetName);
             FileOutputStream fos = new FileOutputStream(outFile)) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                fos.write(buf, 0, n);
            }
            fos.flush();
        }
        return outFile;
    }

    private void createNotificationChannel() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
            AI_NOTIF_CHANNEL_ID,
            "Génération de voyage IA",
            NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription("Notifie dès que votre voyage généré par IA est prêt");
        nm.createNotificationChannel(ch);
    }

    private void ensureNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, REQ_POST_NOTIFICATIONS);
            }
        }
    }

    private void showAiReadyNotification(String title, String body) {
        try {
            if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                return;
            }
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            Intent tapIntent = new Intent(this, MainActivity.class);
            tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getActivity(this, 0, tapIntent, flags);

            Notification notif = new Notification.Builder(this, AI_NOTIF_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build();
            nm.notify(AI_NOTIF_ID, notif);
        } catch (Exception ignored) {
        }
    }

    private void executeDirectAiGenerate(
        final String requestId,
        final String provider,
        final String apiKey,
        final String model,
        final String prompt,
        final String destination
    ) {
        networkExecutor.execute(() -> {
            HttpsURLConnection conn = null;
            try {
                if (apiKey == null || apiKey.trim().isEmpty()) {
                    throw new IllegalArgumentException("Clé API manquante. Renseignez-la dans Réglages.");
                }
                String prov = (provider != null ? provider.trim().toLowerCase(Locale.ROOT) : "gemini");
                String key = apiKey.trim();
                String extractedText = null;
                String modelUsed = "";

                if ("mistral".equals(prov) || "openai".equals(prov) || "groq".equals(prov) || "openrouter".equals(prov)) {
                    String defaultModel = "mistral".equals(prov) ? "mistral-large-latest"
                        : ("groq".equals(prov) ? "llama-3.3-70b-versatile"
                        : ("openrouter".equals(prov) ? "google/gemini-2.0-flash-exp:free" : "gpt-4o-mini"));
                    String m = (model != null && !model.trim().isEmpty() && !"auto".equalsIgnoreCase(model.trim()))
                        ? model.trim()
                        : defaultModel;
                    String endpoint = "mistral".equals(prov) ? "https://api.mistral.ai/v1/chat/completions"
                        : ("groq".equals(prov) ? "https://api.groq.com/openai/v1/chat/completions"
                        : ("openrouter".equals(prov) ? "https://openrouter.ai/api/v1/chat/completions"
                        : "https://api.openai.com/v1/chat/completions"));
                    JSONObject body = new JSONObject();
                    body.put("model", m);
                    body.put("temperature", 0.4);
                    body.put("response_format", new JSONObject().put("type", "json_object"));
                    JSONArray msgs = new JSONArray();
                    msgs.put(new JSONObject().put("role", "user").put("content", prompt));
                    body.put("messages", msgs);

                    for (int attempt = 0; attempt < 2; attempt++) {
                        if (conn != null) {
                            conn.disconnect();
                            conn = null;
                        }
                        URL url = new URL(endpoint);
                        conn = (HttpsURLConnection) url.openConnection();
                        conn.setRequestMethod("POST");
                        conn.setConnectTimeout(30000);
                        conn.setReadTimeout(600000);
                        conn.setDoOutput(true);
                        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                        conn.setRequestProperty("Authorization", "Bearer " + key);
                        try (OutputStream os = conn.getOutputStream()) {
                            os.write(body.toString().getBytes(StandardCharsets.UTF_8));
                        }

                        int status = conn.getResponseCode();
                        InputStream stream = (status >= 200 && status < 400) ? conn.getInputStream() : conn.getErrorStream();
                        String respText = stream != null ? new String(readAllBytes(stream), StandardCharsets.UTF_8) : "";
                        if (status >= 200 && status < 300) {
                            JSONObject jsonResp = new JSONObject(respText);
                            extractedText = jsonResp.getJSONArray("choices")
                                .getJSONObject(0)
                                .getJSONObject("message")
                                .getString("content");
                            modelUsed = m;
                            break;
                        }
                        if ((status == 503 || status == 502 || status == 504 || status == 429) && attempt == 0) {
                            try { Thread.sleep(3000); } catch (InterruptedException ignored) {}
                            continue;
                        }
                        throw new IOException("Erreur API (" + status + ") : " + respText);
                    }
                } else {
                    java.util.List<String> candidates = buildGeminiCandidateModels(key, model);
                    String lastError = "Aucun modèle Gemini disponible.";
                    for (String candidateModel : candidates) {
                        for (int attempt = 0; attempt < 2; attempt++) {
                            HttpsURLConnection gConn = null;
                            try {
                                String endpoint = "https://generativelanguage.googleapis.com/v1beta/models/"
                                    + Uri.encode(candidateModel) + ":generateContent?key=" + Uri.encode(key);
                                JSONObject part = new JSONObject().put("text", prompt);
                                JSONObject contentObj = new JSONObject().put("parts", new JSONArray().put(part));
                                JSONObject genCfg = new JSONObject()
                                    .put("temperature", 0.4)
                                    .put("responseMimeType", "application/json");
                                JSONObject body = new JSONObject()
                                    .put("contents", new JSONArray().put(contentObj))
                                    .put("generationConfig", genCfg);

                                gConn = (HttpsURLConnection) new URL(endpoint).openConnection();
                                gConn.setRequestMethod("POST");
                                gConn.setConnectTimeout(30000);
                                gConn.setReadTimeout(600000);
                                gConn.setDoOutput(true);
                                gConn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                                try (OutputStream os = gConn.getOutputStream()) {
                                    os.write(body.toString().getBytes(StandardCharsets.UTF_8));
                                }

                                int status = gConn.getResponseCode();
                                InputStream stream = (status >= 200 && status < 400) ? gConn.getInputStream() : gConn.getErrorStream();
                                String respText = stream != null ? new String(readAllBytes(stream), StandardCharsets.UTF_8) : "";

                                if (status >= 200 && status < 300) {
                                    JSONObject jsonResp = new JSONObject(respText);
                                    extractedText = jsonResp.getJSONArray("candidates")
                                        .getJSONObject(0)
                                        .getJSONObject("content")
                                        .getJSONArray("parts")
                                        .getJSONObject(0)
                                        .getString("text");
                                    modelUsed = candidateModel;
                                    break;
                                }

                                lastError = "Erreur Gemini (" + candidateModel + ", HTTP " + status + ") : " + respText;
                                if ((status == 503 || status == 429) && attempt == 0) {
                                    try { Thread.sleep(2500); } catch (InterruptedException ignored) {}
                                    continue;
                                }
                                if (status == 401 || status == 403) {
                                    throw new IOException(lastError);
                                }
                                break;
                            } finally {
                                if (gConn != null) gConn.disconnect();
                            }
                        }
                        if (extractedText != null) {
                            break;
                        }
                    }
                    if (extractedText == null) {
                        throw new IOException(lastError);
                    }
                }

                JSONObject okRes = new JSONObject();
                okRes.put("type", "direct_ai_result");
                okRes.put("requestId", requestId);
                okRes.put("ok", true);
                okRes.put("text", extractedText);
                okRes.put("modelUsed", modelUsed);
                deliverToWeb(okRes);

                String dest = (destination != null && !destination.trim().isEmpty()) ? destination.trim() : "votre voyage";
                showAiReadyNotification(
                    "✈️ Votre voyage est prêt !",
                    "Vos 3 circuits pour " + dest + " ont été générés. Touchez pour afficher."
                );
            } catch (Exception ex) {
                JSONObject errRes = new JSONObject();
                try {
                    errRes.put("type", "direct_ai_result");
                    errRes.put("requestId", requestId);
                    errRes.put("ok", false);
                    errRes.put("error", ex.getMessage() != null ? ex.getMessage() : "Erreur inconnue");
                    deliverToWeb(errRes);
                } catch (JSONException ignored) {
                }
                showAiReadyNotification(
                    "⚠️ Génération IA interrompue",
                    ex.getMessage() != null ? ex.getMessage() : "Vérifiez votre clé API et votre connexion."
                );
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private java.util.List<String> buildGeminiCandidateModels(String apiKey, String preferredModel) {
        java.util.List<String> result = new java.util.ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();

        if (preferredModel != null && !preferredModel.trim().isEmpty() && !"auto".equalsIgnoreCase(preferredModel.trim())) {
            String clean = preferredModel.trim().replaceFirst("^models/", "");
            result.add(clean);
            seen.add(clean);
        }

        java.util.List<String> discovered = discoverGeminiModels(apiKey);
        String[] priorityPrefixes = new String[] {
            "gemini-2.5-flash",
            "gemini-2.0-flash",
            "gemini-2.5-pro",
            "gemini-1.5-flash",
            "gemini-1.5-pro"
        };
        for (String prefix : priorityPrefixes) {
            for (String m : discovered) {
                if (m.startsWith(prefix) && !m.contains("lite") && !m.contains("image") && seen.add(m)) {
                    result.add(m);
                }
            }
        }
        for (String m : discovered) {
            if (m.contains("gemini") && !m.contains("embedding") && !m.contains("imagen") && seen.add(m)) {
                result.add(m);
            }
        }

        String[] staticFallback = new String[] {
            "gemini-2.0-flash",
            "gemini-2.5-flash",
            "gemini-1.5-flash-latest",
            "gemini-1.5-flash"
        };
        for (String fb : staticFallback) {
            if (seen.add(fb)) {
                result.add(fb);
            }
        }
        return result;
    }

    private java.util.List<String> discoverGeminiModels(String apiKey) {
        java.util.List<String> models = new java.util.ArrayList<>();
        HttpsURLConnection conn = null;
        try {
            URL url = new URL("https://generativelanguage.googleapis.com/v1beta/models?key=" + Uri.encode(apiKey));
            conn = (HttpsURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);
            int status = conn.getResponseCode();
            if (status >= 200 && status < 300) {
                String resp = new String(readAllBytes(conn.getInputStream()), StandardCharsets.UTF_8);
                JSONObject obj = new JSONObject(resp);
                JSONArray arr = obj.optJSONArray("models");
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject item = arr.optJSONObject(i);
                        if (item == null) continue;
                        JSONArray methods = item.optJSONArray("supportedGenerationMethods");
                        boolean supportsGen = false;
                        if (methods != null) {
                            for (int j = 0; j < methods.length(); j++) {
                                if ("generateContent".equals(methods.optString(j))) {
                                    supportsGen = true;
                                    break;
                                }
                            }
                        }
                        if (!supportsGen) continue;
                        String name = item.optString("name", "").replaceFirst("^models/", "");
                        if (!name.isEmpty()) models.add(name);
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return models;
    }

    private void openCustomTabUri(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            Bundle extras = new Bundle();
            extras.putBinder("android.support.customtabs.extra.SESSION", null);
            intent.putExtras(extras);
            intent.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", 0xFF006494);
            intent.putExtra("android.support.customtabs.extra.TITLE_VISIBILITY", 1);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            openExternalUri(uri);
        }
    }

    private void tryAutoImportClipboardTrip() {
        if (!awaitingAiClipboardImport) return;
        try {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null || !cm.hasPrimaryClip()) return;
            ClipData clip = cm.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return;
            CharSequence rawSeq = clip.getItemAt(0).coerceToText(this);
            if (rawSeq == null) return;
            String text = rawSeq.toString().trim();
            if (text.isEmpty() || text.equals(lastPromptSentToAi)) return;
            boolean looksLikeTripJson =
                text.contains("{") && text.contains("}") && text.contains("\"circuits\"") && text.contains("\"days\"");
            if (!looksLikeTripJson) return;

            awaitingAiClipboardImport = false;
            JSONObject obj = new JSONObject();
            obj.put("type", "android_clipboard_trip");
            obj.put("text", text);
            deliverToWeb(obj);
            Toast.makeText(this, "✨ Réponse IA détectée ! Import du voyage en cours…", Toast.LENGTH_LONG).show();
        } catch (Exception ignored) {
        }
    }

    private void copyToUserDefaultFolderIfConfigured(String fileName, String mime, byte[] data) {
        if (fileName == null || data == null) return;
        try {
            String raw = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(KEY_DEFAULT_FOLDER_URI, null);
            if (raw == null || raw.isEmpty()) return;
            Uri parentDocUri = getSavedFolderInitialUri();
            if (parentDocUri == null) return;
            Uri created = DocumentsContract.createDocument(getContentResolver(), parentDocUri, mime, fileName);
            if (created == null) return;
            try (OutputStream os = getContentResolver().openOutputStream(created)) {
                if (os != null) {
                    os.write(data);
                    os.flush();
                }
            }
        } catch (Exception ignored) {
        }
    }

    private String launchAiAppWithPrompt(String providerId, String providerName, String fallbackUrl, String prompt) {
        if (prompt != null && !prompt.isEmpty()) {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("Prompt Cap & Escales", prompt));
            }
        }
        awaitingAiClipboardImport = true;
        lastPromptSentToAi = prompt != null ? prompt.trim() : "";

        // 1. Préférer l'envoi direct via ACTION_SEND vers l'application IA installée (pré-remplit la zone de texte)
        String pkg = resolveAiPackage(providerId);
        PackageManager pm = getPackageManager();
        if (pkg != null && prompt != null && !prompt.isEmpty()) {
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType("text/plain");
            sendIntent.putExtra(Intent.EXTRA_TEXT, prompt);
            sendIntent.setPackage(pkg);
            if (pm.resolveActivity(sendIntent, 0) != null) {
                try {
                    startActivity(sendIntent);
                    Toast.makeText(
                        this,
                        "Demande envoyée dans " + providerName + " ! Appuyez sur Envoyer, puis copiez la réponse.",
                        Toast.LENGTH_LONG
                    ).show();
                    return "app_send";
                } catch (ActivityNotFoundException ignored) {
                }
            }
        }

        // 2. Repli : onglet Chrome Custom Tab avec demande copiée dans le presse-papiers
        if (fallbackUrl != null && !fallbackUrl.isEmpty()) {
            openCustomTabUri(Uri.parse(fallbackUrl));
            Toast.makeText(
                this,
                "Demande copiée ! Collez-la dans " + providerName + ", envoyez, puis copiez la réponse et fermez l'onglet (✕).",
                Toast.LENGTH_LONG
            ).show();
            return "custom_tab";
        }

        if (pkg != null) {
            Intent launchIntent = pm.getLaunchIntentForPackage(pkg);
            if (launchIntent != null) {
                try {
                    startActivity(launchIntent);
                    Toast.makeText(this, "Demande copiée ! Appui long → Coller dans " + providerName, Toast.LENGTH_LONG).show();
                    return "app";
                } catch (ActivityNotFoundException ignored) {
                }
            }
        }
        return "web";
    }

    private static String resolveAiPackage(String providerId) {
        if (providerId == null) return null;
        switch (providerId.toLowerCase(Locale.ROOT)) {
            case "gemini":
                return "com.google.android.apps.bard";
            case "chatgpt":
                return "com.openai.chatgpt";
            case "claude":
                return "com.anthropic.claude";
            case "mistral":
                return "ai.mistral.chat";
            case "perplexity":
                return "ai.perplexity.app.android";
            case "copilot":
                return "com.microsoft.copilot";
            default:
                return null;
        }
    }

    private Uri getSavedFolderInitialUri() {
        try {
            String raw = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(KEY_DEFAULT_FOLDER_URI, null);
            if (raw == null || raw.isEmpty()) return null;
            Uri treeUri = Uri.parse(raw);
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            return DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
        } catch (Exception e) {
            return null;
        }
    }

    private String getSavedFolderDisplayPath() {
        try {
            String raw = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(KEY_DEFAULT_FOLDER_URI, null);
            if (raw == null || raw.isEmpty()) return "Dossier par défaut du téléphone";
            return formatTreeDisplayPath(Uri.parse(raw));
        } catch (Exception e) {
            return "Dossier par défaut du téléphone";
        }
    }

    private static String formatTreeDisplayPath(Uri treeUri) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            if (docId == null || docId.isEmpty()) return treeUri.toString();
            int colon = docId.indexOf(':');
            if (colon >= 0) {
                String root = docId.substring(0, colon);
                String rel = docId.substring(colon + 1);
                if ("primary".equalsIgnoreCase(root)) {
                    return rel.isEmpty() ? "Stockage interne" : rel;
                }
                return rel.isEmpty() ? root : (root + "/" + rel);
            }
            return docId;
        } catch (Exception e) {
            return treeUri.toString();
        }
    }

    private String queryDisplayName(Uri uri, String fallback) {
        try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.isEmpty()) return name;
                }
            }
        } catch (Exception ignored) {
        }
        return fallback;
    }

    private static String sanitizeFileName(String name) {
        if (name == null || name.trim().isEmpty()) return "CapEtEscales.dat";
        return name.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
    }

    private static byte[] readAllBytes(InputStream in) throws IOException {
        if (in == null) return new byte[0];
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) != -1) {
            out.write(buf, 0, n);
        }
        return out.toByteArray();
    }
}
