import { authService } from '../services/auth/index.js';
import { sendSuccess, sendError } from '../utils/response.js';

function authFailureStatus(error, fallback) {
  return ['CREDIT_STORAGE_UNAVAILABLE', 'CREDIT_WALLET_UNAVAILABLE', 'CREDIT_RECONCILIATION_REQUIRED', 'CREDIT_OPERATION_CONFLICT'].includes(error?.code) ? 503 : fallback;
}

export const register = async (req, res) => {
  try {
    const { email, password, name } = req.body;
    await authService.register(email, password, name);
    sendSuccess(res, { message: 'Código enviado ao seu e-mail.' });
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 400));
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await authService.login(email, password);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 401));
  }
};

export const verifyOTP = async (req, res) => {
  try {
    const { email, code } = req.body;
    const result = await authService.verifyOTP(email, code);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 400));
  }
};

export const sendCode = async (req, res) => {
  try {
    const { email } = req.body;
    await authService.sendOTP(email);
    sendSuccess(res, { message: 'Se o endereço estiver elegível, enviaremos um código.' });
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 400));
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    await authService.forgotPassword(email);
    // Sempre retorna sucesso genérico para evitar vazamento de e-mails cadastrados
    sendSuccess(res, { message: 'Se o e-mail estiver cadastrado, enviaremos um código de recuperação em instantes.' });
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 400));
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    const result = await authService.resetPassword(email, code, newPassword);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 400));
  }
};

export const googleLogin = async (req, res) => {
  try {
    const { uid, email, name, photo, idToken } = req.body;
    const result = await authService.googleLogin(uid, email, name, photo, idToken);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, authFailureStatus(error, error.code === 'AUTH_PROVIDER_UNAVAILABLE' ? 503 : 400));
  }
};

export const logout = async (req, res) => {
  try {
    // SECURITY: Ignora e-mail vindo do body para evitar limpar sessões de terceiros
    const email = req.user?.email;
    if (email) {
      await authService.logout(email);
    }
    sendSuccess(res, { message: 'Logout realizado com sucesso.' });
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 401));
  }
};

export const getMe = async (req, res) => {
  try {
    const user = await authService.getProfile(req.user);
    sendSuccess(res, { user });
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 404));
  }
};

export const getWallet = async (req, res) => {
  try {
    const wallet = await authService.getWallet(req.user, req.query.limit);
    sendSuccess(res, wallet);
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 404));
  }
};

export const updateOnboarding = async (req, res) => {
  try {
    const result = await authService.updateOnboarding(req.user, req.body?.preferences || {});
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 400));
  }
};

export const toggleAutoSignals = async (req, res) => {
  try {
    const { enabled } = req.body;
    const result = await authService.toggleAutoSignals(req.user, enabled);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 400));
  }
};

export const toggleAlphaRadar = async (req, res) => {
  try {
    const { enabled } = req.body;
    const result = await authService.toggleAlphaRadar(req.user, enabled);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 400));
  }
};

export const updateActiveSegment = async (req, res) => {
  try {
    const { activeSegment } = req.body;
    const result = await authService.updateActiveSegment(req.user, activeSegment);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, authFailureStatus(error, 400));
  }
};

export const refreshToken = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    const result = await authService.refreshTokens(refreshToken);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, error.code === 'AUTH_INVALID' ? 401 : 503);
  }
};
