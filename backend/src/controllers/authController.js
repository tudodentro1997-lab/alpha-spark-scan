import { authService } from '../services/auth/index.js';
import { sendSuccess, sendError } from '../utils/response.js';

export const register = async (req, res) => {
  try {
    const { email, password, name } = req.body;
    await authService.register(email, password, name);
    sendSuccess(res, { message: 'Código enviado ao seu e-mail.' });
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await authService.login(email, password);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, 401);
  }
};

export const verifyOTP = async (req, res) => {
  try {
    const { email, code } = req.body;
    const result = await authService.verifyOTP(email, code);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const sendCode = async (req, res) => {
  try {
    const { email } = req.body;
    await authService.sendOTP(email);
    sendSuccess(res, { message: 'Novo código enviado.' });
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    await authService.forgotPassword(email);
    // Sempre retorna sucesso genérico para evitar vazamento de e-mails cadastrados
    sendSuccess(res, { message: 'Se o e-mail estiver cadastrado, enviaremos um código de recuperação em instantes.' });
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    const result = await authService.resetPassword(email, code, newPassword);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const googleLogin = async (req, res) => {
  try {
    const { uid, email, name, photo, idToken } = req.body;
    const result = await authService.googleLogin(uid, email, name, photo, idToken);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const logout = async (req, res) => {
  try {
    const { email } = req.body;
    if (email) {
      await authService.logout(email);
    }
    sendSuccess(res, { message: 'Logout realizado com sucesso.' });
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const getMe = async (req, res) => {
  try {
    const user = await authService.getProfile(req.user);
    sendSuccess(res, { user });
  } catch (error) {
    sendError(res, error, 404);
  }
};

export const getWallet = async (req, res) => {
  try {
    const wallet = await authService.getWallet(req.user, req.query.limit);
    sendSuccess(res, wallet);
  } catch (error) {
    sendError(res, error, 404);
  }
};

export const getWhatsappAlerts = async (req, res) => {
  try {
    const { getWhatsappAlertSettings } = await import('../services/whatsappSignalService.js');
    const settings = await getWhatsappAlertSettings(req.user);
    sendSuccess(res, settings);
  } catch (error) {
    sendError(res, error, error.statusCode || 400);
  }
};

export const updateWhatsappAlerts = async (req, res) => {
  try {
    const { updateWhatsappAlertSettings } = await import('../services/whatsappSignalService.js');
    const settings = await updateWhatsappAlertSettings(req.user, req.body || {});
    sendSuccess(res, settings);
  } catch (error) {
    sendError(res, error, error.statusCode || 400);
  }
};

export const updateOnboarding = async (req, res) => {
  try {
    const result = await authService.updateOnboarding(req.user, req.body?.preferences || {});
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const toggleAutoSignals = async (req, res) => {
  try {
    const { enabled } = req.body;
    const result = await authService.toggleAutoSignals(req.user, enabled);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const toggleAlphaRadar = async (req, res) => {
  try {
    const { enabled } = req.body;
    const result = await authService.toggleAlphaRadar(req.user, enabled);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const updateActiveSegment = async (req, res) => {
  try {
    const { activeSegment } = req.body;
    const result = await authService.updateActiveSegment(req.user, activeSegment);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error, 400);
  }
};


