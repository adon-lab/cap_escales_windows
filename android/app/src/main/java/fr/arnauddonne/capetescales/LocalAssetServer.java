package fr.arnauddonne.capetescales;

import android.content.res.AssetManager;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Serveur HTTP/1.1 léger sur 127.0.0.1 servant les fichiers statiques embarqués dans assets/wwwroot/
 * afin de supporter pleinement les modules ES6, Leaflet et localStorage dans la WebView Android.
 */
public final class LocalAssetServer {
    private static final String ANDROID_BRIDGE_INJECTION =
        "<link rel=\"stylesheet\" href=\"css/android.css\" />\n" +
        "<script>\n" +
        "(function () {\n" +
        "  document.documentElement.classList.add('is-android-app');\n" +
        "  const listeners = new Set();\n" +
        "  window.chrome = window.chrome || {};\n" +
        "  window.chrome.webview = {\n" +
        "    postMessage(msg) {\n" +
        "      if (window.AndroidHost && typeof window.AndroidHost.postMessage === 'function') {\n" +
        "        window.AndroidHost.postMessage(typeof msg === 'string' ? msg : JSON.stringify(msg));\n" +
        "      }\n" +
        "    },\n" +
        "    addEventListener(type, fn) {\n" +
        "      if (type === 'message' && typeof fn === 'function') listeners.add(fn);\n" +
        "    },\n" +
        "    removeEventListener(type, fn) {\n" +
        "      if (type === 'message') listeners.delete(fn);\n" +
        "    }\n" +
        "  };\n" +
        "  window.__capAndroidDeliver = function (jsonStr) {\n" +
        "    let data = jsonStr;\n" +
        "    try { data = JSON.parse(jsonStr); } catch (_) {}\n" +
        "    const evt = { data };\n" +
        "    listeners.forEach((fn) => {\n" +
        "      try { fn(evt); } catch (e) { console.error(e); }\n" +
        "    });\n" +
        "  };\n" +
        "  document.addEventListener('DOMContentLoaded', () => {\n" +
        "    const shortLabels = {\n" +
        "      prepare: 'Préparer',\n" +
        "      circuits: 'Voyage',\n" +
        "      tours: 'Agences',\n" +
        "      flights: 'Transports',\n" +
        "      summary: 'Budget'\n" +
        "    };\n" +
        "    document.querySelectorAll('#mainTabsBar .tab-btn[data-tab]').forEach((btn) => {\n" +
        "      const key = btn.dataset.tab;\n" +
        "      if (!shortLabels[key]) return;\n" +
        "      const span = btn.querySelector('span:not(.tab-icon-wrap):not(.tab-count-pill)') || btn.querySelector('#tabTransportLabel');\n" +
        "      if (span) span.textContent = shortLabels[key];\n" +
        "    });\n" +
        "    const skipBtn = document.getElementById('btnFirstLaunchSkip');\n" +
        "    if (skipBtn) skipBtn.textContent = 'Plus tard';\n" +
        "  });\n" +
        "})();\n" +
        "</script>\n";

    private final AssetManager assets;
    private ServerSocket serverSocket;
    private ExecutorService executor;
    private volatile boolean running;
    private int port;

    public LocalAssetServer(AssetManager assets) {
        this.assets = assets;
    }

    public int start() throws IOException {
        serverSocket = new ServerSocket(0, 32, InetAddress.getByName("127.0.0.1"));
        port = serverSocket.getLocalPort();
        running = true;
        executor = Executors.newCachedThreadPool();

        Thread acceptThread = new Thread(() -> {
            while (running) {
                try {
                    final Socket client = serverSocket.accept();
                    executor.execute(() -> handleClient(client));
                } catch (IOException ignored) {
                    if (!running) break;
                }
            }
        }, "CapEscales-LocalHttp");
        acceptThread.setDaemon(true);
        acceptThread.start();
        return port;
    }

    public int getPort() {
        return port;
    }

    public void stop() {
        running = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (IOException ignored) {
        }
        if (executor != null) {
            executor.shutdownNow();
        }
    }

    private void handleClient(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(8000);
            BufferedInputStream in = new BufferedInputStream(s.getInputStream());
            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;

            String line;
            while ((line = readLine(in)) != null && !line.isEmpty()) {
                // Ignore remaining request headers
            }

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                sendError(s.getOutputStream(), 400, "Bad Request");
                return;
            }

            String rawPath = parts[1];
            int qIdx = rawPath.indexOf('?');
            if (qIdx >= 0) rawPath = rawPath.substring(0, qIdx);
            rawPath = URLDecoder.decode(rawPath, "UTF-8");

            if (rawPath.equals("/") || rawPath.isEmpty()) {
                rawPath = "/index.html";
            }

            String cleanPath = rawPath.startsWith("/") ? rawPath.substring(1) : rawPath;
            if (cleanPath.contains("..")) {
                sendError(s.getOutputStream(), 403, "Forbidden");
                return;
            }

            String assetPath = "wwwroot/" + cleanPath;
            byte[] body;
            try (InputStream assetStream = assets.open(assetPath)) {
                body = readAllBytes(assetStream);
            } catch (IOException notFound) {
                sendError(s.getOutputStream(), 404, "Not Found");
                return;
            }

            if (cleanPath.equalsIgnoreCase("index.html")) {
                String html = new String(body, StandardCharsets.UTF_8);
                int headEnd = html.toLowerCase(Locale.ROOT).lastIndexOf("</head>");
                if (headEnd >= 0) {
                    html = html.substring(0, headEnd) + ANDROID_BRIDGE_INJECTION + html.substring(headEnd);
                    body = html.getBytes(StandardCharsets.UTF_8);
                }
            }

            String mime = getMimeType(cleanPath);
            OutputStream out = s.getOutputStream();
            String headers =
                "HTTP/1.1 200 OK\r\n" +
                "Content-Type: " + mime + "\r\n" +
                "Content-Length: " + body.length + "\r\n" +
                "Cache-Control: no-cache\r\n" +
                "Connection: close\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.US_ASCII));
            out.write(body);
            out.flush();
        } catch (Exception ignored) {
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int prev = -1;
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\n') {
                byte[] arr = buf.toByteArray();
                int len = (prev == '\r' && arr.length > 0) ? arr.length - 1 : arr.length;
                return new String(arr, 0, len, StandardCharsets.UTF_8);
            }
            buf.write(b);
            prev = b;
        }
        if (buf.size() == 0) return null;
        return buf.toString("UTF-8");
    }

    private static byte[] readAllBytes(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int n;
        while ((n = in.read(buffer)) != -1) {
            out.write(buffer, 0, n);
        }
        return out.toByteArray();
    }

    private static void sendError(OutputStream out, int code, String msg) throws IOException {
        byte[] body = msg.getBytes(StandardCharsets.UTF_8);
        String headers =
            "HTTP/1.1 " + code + " " + msg + "\r\n" +
            "Content-Type: text/plain; charset=utf-8\r\n" +
            "Content-Length: " + body.length + "\r\n" +
            "Connection: close\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
        out.write(body);
        out.flush();
    }

    private static String getMimeType(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html; charset=utf-8";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".json")) return "application/json; charset=utf-8";
        if (lower.endsWith(".md") || lower.endsWith(".txt")) return "text/markdown; charset=utf-8";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }
}
