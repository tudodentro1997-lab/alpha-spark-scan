import rateLimit from 'express-rate-limit';
import { sendError } from '../utils/response.js';

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 100, // Limite de 100 requisições por janela
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return sendError(res, 'Muitas requisições. Tente novamente mais tarde.', 429);
  }
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 30, // Limite de 30 tentativas
  handler: (req, res) => {
    return sendError(res, 'Bloqueio preventivo: excesso de tentativas de autenticação.', 429);
  }
});

export const exchangeCredentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return sendError(res, 'Muitas tentativas de conexao com a exchange. Aguarde alguns minutos.', 429);
  }
});
