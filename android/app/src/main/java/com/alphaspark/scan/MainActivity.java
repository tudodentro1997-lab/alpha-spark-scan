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
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Sobrescreve o WebViewClient para bypassar o aviso do ngrok
        this.bridge.getWebView().setWebViewClient(new com.getcapacitor.BridgeWebViewClient(this.bridge) {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();

                // Aplica bypass apenas para URLs do ngrok
                if (url.contains("ngrok-free") || url.contains("ngrok.io") || url.contains("ngrok.app")) {
                    return interceptNgrokRequest(request);
                }
                return super.shouldInterceptRequest(view, request);
            }
        });
    }

    /**
     * Refaz a request HTTP adicionando o header ngrok-skip-browser-warning
     * para bypassar a página de aviso do ngrok no Android WebView
     */
    private WebResourceResponse interceptNgrokRequest(WebResourceRequest request) {
        try {
            URL url = new URL(request.getUrl().toString());
            HttpURLConnection connection = (HttpURLConnection) url.openConnection();

            // Copia os headers originais
            for (Map.Entry<String, String> entry : request.getRequestHeaders().entrySet()) {
                connection.setRequestProperty(entry.getKey(), entry.getValue());
            }

            // Headers para bypassar o ngrok
            connection.setRequestProperty("ngrok-skip-browser-warning", "true");
            connection.setRequestProperty("User-Agent", "Mozilla/5.0 TitanApp/1.0 Android");
            connection.setRequestMethod(request.getMethod());
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.connect();

            int statusCode = connection.getResponseCode();
            String contentType = connection.getContentType();
            if (contentType == null) contentType = "text/html";

            String mimeType = contentType.split(";")[0].trim();
            String charset = "utf-8";
            if (contentType.contains("charset=")) {
                charset = contentType.split("charset=")[1].trim();
            }

            // Copia os headers de resposta
            Map<String, String> responseHeaders = new HashMap<>();
            for (Map.Entry<String, List<String>> entry : connection.getHeaderFields().entrySet()) {
                if (entry.getKey() != null && !entry.getValue().isEmpty()) {
                    responseHeaders.put(entry.getKey(), entry.getValue().get(0));
                }
            }

            InputStream inputStream = statusCode >= 400
                    ? connection.getErrorStream()
                    : connection.getInputStream();

            return new WebResourceResponse(
                    mimeType,
                    charset,
                    statusCode,
                    statusCode == 200 ? "OK" : "Error",
                    responseHeaders,
                    inputStream
            );

        } catch (IOException e) {
            return null; // Deixa o WebView tratar normalmente em caso de erro
        }
    }
}
