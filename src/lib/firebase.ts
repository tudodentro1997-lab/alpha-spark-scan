import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

// Configurações do Firebase extraídas do google-services.json
// NOTA: Para o Google Login funcionar na Web (Lovable), você precisa do "appId" da Web.
// Acesse o Console do Firebase -> Configurações do Projeto -> Seus Aplicativos -> Adicionar App (Web).
const firebaseConfig = {
  apiKey: "AIzaSyDTKafN48IzL1jfyO4amL1XhdShrMnhFpo",
  authDomain: "alpha-spark-scan.firebaseapp.com",
  projectId: "alpha-spark-scan",
  storageBucket: "alpha-spark-scan.firebasestorage.app",
  messagingSenderId: "341373065170",
  appId: "COLOQUE_SEU_WEB_APP_ID_AQUI" // Ex: "1:341373065170:web:xxxxx"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export default app;
