import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

// Configurações do Firebase extraídas do google-services.json
// NOTA: Para o Google Login funcionar na Web (Lovable), você precisa do "appId" da Web.
// Acesse o Console do Firebase -> Configurações do Projeto -> Seus Aplicativos -> Adicionar App (Web).
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDTKafN48IzL1jfyO4amL1XhdShrMnhFpo",
  authDomain: "alpha-spark-scan.firebaseapp.com",
  projectId: "alpha-spark-scan",
  storageBucket: "alpha-spark-scan.firebasestorage.app",
  messagingSenderId: "341373065170",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:341373065170:android:83bd16204b67a26c7e5a0b"
};

let app;
let auth;

try {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
} catch (error) {
  console.error("Firebase Initialization Error:", error);
}

export { auth };
export default app;

