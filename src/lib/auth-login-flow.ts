const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message.trim() : String(error || "").trim();

export const getGoogleLoginErrorMessage = (error: unknown) => {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  const messages: Record<string, string> = {
    "auth/unauthorized-domain": "Este endereço ainda não está autorizado para login Google. Use o endereço oficial ou entre com e-mail e senha.",
    "auth/popup-blocked": "O navegador bloqueou a janela do Google. Permita pop-ups para este site e tente novamente.",
    "auth/popup-closed-by-user": "A janela do Google foi fechada antes de concluir o login. Tente novamente.",
    "auth/cancelled-popup-request": "Já existe uma tentativa de login Google em andamento. Aguarde ou tente novamente.",
    "auth/network-request-failed": "Não foi possível conectar ao Google. Verifique sua conexão e tente novamente.",
    "auth/operation-not-allowed": "O login Google não está habilitado neste ambiente. Entre com e-mail e senha.",
    "auth/too-many-requests": "Muitas tentativas de login Google. Aguarde alguns minutos antes de tentar novamente.",
  };
  return messages[code] || "Não foi possível entrar com Google. Tente novamente em instantes.";
};

export const isSocialPasswordLoginError = (error: unknown) =>
  /login social|conta.*google|google.*conta/i.test(getErrorMessage(error));

export const isNativeGoogleCredentialUnavailable = (error: unknown) =>
  /no credentials available|no credential available|credential.*(?:unavailable|not found)/i.test(getErrorMessage(error));
