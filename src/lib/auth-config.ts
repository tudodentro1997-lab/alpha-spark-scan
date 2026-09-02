// ============================================================
// AUTH CONFIG — configure seus Client IDs aqui
// ============================================================
//
// GOOGLE:
//   1. Acesse: https://console.cloud.google.com/
//   2. Crie um projeto → APIs & Services → Credentials
//   3. "Create Credentials" → OAuth 2.0 Client ID → Web application
//   4. Authorized origins: http://localhost:8080 (ou sua porta)
//   5. Authorized redirect URIs: http://localhost:8080
//   6. Cole o Client ID abaixo
//
// FACEBOOK:
//   1. Acesse: https://developers.facebook.com/
//   2. "My Apps" → Create App → Consumer
//   3. Adicione o produto "Facebook Login"
//   4. Settings → Basic → App ID
//   5. Site URL: http://localhost:8080
//   6. Cole o App ID abaixo
// ============================================================

export const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "YOUR_GOOGLE_CLIENT_ID_HERE";

export const FACEBOOK_APP_ID =
  import.meta.env.VITE_FACEBOOK_APP_ID ?? "YOUR_FACEBOOK_APP_ID_HERE";

export const IS_GOOGLE_CONFIGURED =
  GOOGLE_CLIENT_ID !== "YOUR_GOOGLE_CLIENT_ID_HERE" &&
  GOOGLE_CLIENT_ID.length > 10;

export const IS_FACEBOOK_CONFIGURED =
  FACEBOOK_APP_ID !== "YOUR_FACEBOOK_APP_ID_HERE" &&
  FACEBOOK_APP_ID.length > 3;
