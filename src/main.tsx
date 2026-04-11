import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// Inicializa Capacitor antes de montar o React
// Em ambiente web, isso é um no-op seguro
const mountApp = () => {
  createRoot(document.getElementById("root")!).render(<App />);
};

// Aguarda plataforma nativa estar pronta (Android/iOS)
if (typeof (window as any).Capacitor !== "undefined") {
  document.addEventListener("deviceready", mountApp, false);
  // Fallback: se o evento não disparar em 3s, monta mesmo assim
  setTimeout(mountApp, 3000);
} else {
  mountApp();
}
