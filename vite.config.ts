import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { fileURLToPath } from "url";
import { componentTagger } from "lovable-tagger";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  // base './' é OBRIGATÓRIO para Capacitor WebView — paths relativos
  base: "./",
  optimizeDeps: { entries: ['index.html'] },
  // Remove logs internos do bundle publicado sem silenciar o console local.
  esbuild: { drop: mode === "production" ? ["console", "debugger"] : ["debugger"] },
  server: {
    host: "::",
    port: 8080,
    allowedHosts: true,
    proxy: {
      '/api/ws': {
        target: 'ws://127.0.0.1:3001',
        ws: true,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/ws/, '/ws'),
        secure: false,
      },
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
        secure: false,
      }
    },
    hmr: {
      overlay: false,
    },
  },
  preview: {
    host: "::",
    port: 8080,
    strictPort: true,
    proxy: {
      '/api/ws': {
        target: 'ws://127.0.0.1:3001',
        ws: true,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/ws/, '/ws'),
        secure: false,
      },
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  build: {
    // Output otimizado para WebView Android
    target: "es2015",
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: false,
    rollupOptions: {
      output: {
        // Chunks menores = carregamento mais rápido no WebView
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom"],
          charts: ["recharts", "lightweight-charts"],
          ui: ["lucide-react"],
        },
      },
    },
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
