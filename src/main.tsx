import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import "./lib/firebase";

// Captura de erros global para depuração no celular
window.onerror = function(message, source, lineno, colno, error) {
  const errorDiv = document.createElement('div');
  errorDiv.style.position = 'fixed';
  errorDiv.style.top = '0';
  errorDiv.style.left = '0';
  errorDiv.style.width = '100%';
  errorDiv.style.height = '100%';
  errorDiv.style.backgroundColor = 'red';
  errorDiv.style.color = 'white';
  errorDiv.style.zIndex = '9999';
  errorDiv.style.padding = '20px';
  errorDiv.style.overflow = 'scroll';
  errorDiv.innerHTML = `
    <h1>Erro Detectado:</h1>
    <p><strong>Mensagem:</strong> ${message}</p>
    <p><strong>Arquivo:</strong> ${source}</p>
    <p><strong>Linha:</strong> ${lineno}:${colno}</p>
    <pre>${error?.stack || ''}</pre>
    <button onclick="window.location.reload()" style="padding: 10px; background: white; color: red; border: none; border-radius: 5px;">Recarregar App</button>
  `;
  document.body.appendChild(errorDiv);
  return false;
};

// Montagem direta e robusta do React
const rootElement = document.getElementById("root");
if (rootElement) {
  createRoot(rootElement).render(<App />);
} else {
  alert("Erro Fatal: Elemento #root não encontrado no HTML!");
}
