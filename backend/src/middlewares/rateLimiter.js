import rateLimit from 'express-rate-limit';
import { sendError } from '../utils/response.js';

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 1000, // Limite de 1000 requisições por janela (aumentado para suportar o polling do Radar)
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
