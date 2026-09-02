import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { ChartLayout } from '../models/ChartLayout.js';
import { ChartAlert } from '../models/ChartAlert.js';
import logger from '../utils/logger.js';

const router = express.Router();

// Middleware de autenticação obrigatório
router.use(requireAuth);

// @route GET /api/chart/layout/:symbol
// @desc Retorna o layout salvo de um par específico para o usuário logado
router.get('/layout/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const uid = req.user.uid;
    const market = String(req.query.market || 'spot').toLowerCase();
    const timeframe = String(req.query.timeframe || '15m').toLowerCase();

    const layout = await ChartLayout.findOne({ uid, symbol, market, timeframe });
    return res.json({ success: true, data: layout || null });
  } catch (error) {
    logger.error(`[ChartRoutes] Erro ao buscar layout: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Erro ao buscar layout do gráfico' });
  }
});

// @route POST /api/chart/layout/:symbol
// @desc Salva ou atualiza o layout (desenhos, indicadores) para um par
router.post('/layout/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const uid = req.user.uid;
    const market = String(req.query.market || 'spot').toLowerCase();
    const { timeframe, indicators, drawings, layoutVersion } = req.body;
    const tf = String(timeframe || req.query.timeframe || '15m').toLowerCase();

    const layout = await ChartLayout.findOneAndUpdate(
      { uid, symbol, market, timeframe: tf },
      { 
        uid, 
        symbol, 
        market,
        timeframe: tf, 
        layoutVersion: layoutVersion || 1,
        indicators: indicators || {}, 
        drawings: drawings || [], 
        updatedAt: new Date() 
      },
      { new: true, upsert: true }
    );

    return res.json({ success: true, data: layout });
  } catch (error) {
    logger.error(`[ChartRoutes] Erro ao salvar layout: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Erro ao salvar layout do gráfico' });
  }
});

/**
 * @route GET /api/chart/alerts
 * @desc Retorna os alertas de preço ativos do usuário
 */
router.get('/alerts', async (req, res) => {
  try {
    const uid = req.user.uid;
    const alerts = await ChartAlert.find({ uid, status: 'active' }).sort({ createdAt: -1 });
    return res.json({ success: true, data: alerts });
  } catch (error) {
    logger.error(`[ChartRoutes] Erro ao buscar alertas: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Erro ao buscar alertas' });
  }
});

/**
 * @route POST /api/chart/alerts
 * @desc Cria um novo alerta de preço
 */
router.post('/alerts', async (req, res) => {
  try {
    const uid = req.user.uid;
    const { symbol, priceTarget, condition, note } = req.body;

    if (!symbol || !priceTarget || !condition) {
      return res.status(400).json({ success: false, message: 'Parâmetros incompletos' });
    }

    const alert = new ChartAlert({
      uid,
      symbol: symbol.toUpperCase(),
      priceTarget,
      condition,
      note: note || '',
      status: 'active'
    });

    await alert.save();
    return res.json({ success: true, data: alert });
  } catch (error) {
    logger.error(`[ChartRoutes] Erro ao salvar alerta: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Erro ao criar alerta' });
  }
});

/**
 * @route DELETE /api/chart/alerts/:id
 * @desc Cancela um alerta
 */
router.delete('/alerts/:id', async (req, res) => {
  try {
    const uid = req.user.uid;
    const { id } = req.params;
    
    const alert = await ChartAlert.findOneAndUpdate(
      { _id: id, uid },
      { status: 'cancelled' },
      { new: true }
    );
    
    if (!alert) return res.status(404).json({ success: false, message: 'Alerta não encontrado' });
    return res.json({ success: true, data: alert });
  } catch (error) {
    logger.error(`[ChartRoutes] Erro ao cancelar alerta: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Erro ao cancelar alerta' });
  }
});

export default router;
