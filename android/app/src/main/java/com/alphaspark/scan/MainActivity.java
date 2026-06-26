package com.alphaspark.scan;

import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Sobrescreve o WebViewClient para bypassar o aviso do ngrok
        this.bridge.getWebView().setWebViewClient(
            new com.getcapacitor.BridgeWebViewClient(this.bridge) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    String url = request.getUrl().toString();
                    String method = request.getMethod();
                    
                    // Intercepta apenas requisições GET que não sejam de API (/api/) para bypassar o aviso do ngrok
                    if ("GET".equalsIgnoreCase(method) && 
                        !url.contains("/api/") && 
                        (url.contains("ngrok-free") || url.contains("ngrok.io") || url.contains("ngrok.app"))) {
                        return makeNgrokRequest(request);
                    }
                    return super.shouldInterceptRequest(view, request);
                }
            }
        );
    }

    private WebResourceResponse makeNgrokRequest(WebResourceRequest request) {
        HttpURLConnection connection = null;
        try {
            URL url = new URL(request.getUrl().toString());
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod(request.getMethod());

            for (Map.Entry<String, String> entry : request.getRequestHeaders().entrySet()) {
                connection.setRequestProperty(entry.getKey(), entry.getValue());
            }

            // Headers para bypassar o ngrok
            connection.setRequestProperty("ngrok-skip-browser-warning", "true");
            connection.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36");
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setInstanceFollowRedirects(true);
            connection.connect();

            int statusCode = connection.getResponseCode();
            String contentType = connection.getContentType();
            if (contentType == null) contentType = "text/html; charset=utf-8";

            String mimeType = contentType.split(";")[0].trim();
            String charset = "utf-8";
            if (contentType.contains("charset=")) {
                charset = contentType.split("charset=")[1].trim();
            }

            Map<String, String> responseHeaders = new HashMap<>();
            for (Map.Entry<String, List<String>> entry : connection.getHeaderFields().entrySet()) {
                if (entry.getKey() != null && !entry.getValue().isEmpty()) {
                    responseHeaders.put(entry.getKey(), entry.getValue().get(0));
                }
            }
            responseHeaders.remove("X-Frame-Options");

            InputStream inputStream;
            try {
                inputStream = connection.getInputStream();
            } catch (IOException e) {
                inputStream = connection.getErrorStream();
            }

            return new WebResourceResponse(mimeType, charset, statusCode, "OK", responseHeaders, inputStream);

        } catch (IOException e) {
            if (connection != null) connection.disconnect();
            return null;
        }
    }
}
