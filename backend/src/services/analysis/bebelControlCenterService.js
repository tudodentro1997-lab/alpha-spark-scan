import { riskGuard } from './riskGuard.js';
import { macroService } from './analysis/macroService.js';
import { newsGuard } from './analysis/newsGuard.js';
import { radarService } from './scanner/radarService.js';
import { Trade } from '../models/Trade.js';
import { BotLog } from '../models/BotLog.js';
import { getSignalMetrics } from './signalJournal.js';
import { exchange } from './exchange.js';
import { analyzeMarketStructure } from './analysis/marketStructureEngine.js';
import logger from '../utils/logger.js';

/**
 * ═══════════════════════════════════════════════════════
 * BEBEL CONTROL CENTER SERVICE
 * Cérebro agregador de transparência operacional.
 * ═══════════════════════════════════════════════════════
 */
class BebelControlCenterService {

    async getDashboardState() {
        try {
            const now = Date.now();

            // 1. Coleta de Estados Globais em Paralelo
            const [
                riskStatus,
                macroData,
                newsStatus,
                activeTrades,
                radarAssets,
                timelineLogs,
                btcKlines1h,
                btcKlines4h
            ] = await Promise.all([
                riskGuard.getRiskStatus(),
                macroService.getMacroData(),
                newsGuard.isMarketSafeToTrade(),
                Trade.find({ status: 'OPEN' }).lean(),
                radarService.getActive(),
                BotLog.find().sort({ timestamp: -1 }).limit(30).lean(),
                exchange.fetchOHLCV('BTC/USDT', '1h', 50, 'binance', 'spot').catch(() => []),
                exchange.fetchOHLCV('BTC/USDT', '4h', 50, 'binance', 'spot').catch(() => [])
            ]);

            // 2. Análise do Contexto BTC (Guarda Estrutural)
            const btcStruct1h = btcKlines1h.length > 20 ? analyzeMarketStructure(btcKlines1h.slice(0, -1), '1h') : { trend: 'unknown' };
            const btcStruct4h = btcKlines4h.length > 20 ? analyzeMarketStructure(btcKlines4h.slice(0, -1), '4h') : { trend: 'unknown' };
            const btcRiskOff = btcStruct4h.trend === 'bearish' && btcStruct1h.trend === 'bearish';
            const btcRiskOn = btcStruct4h.trend === 'bullish' && btcStruct1h.trend === 'bullish';

            // 3. Determinação do Estado Atual da IA (Hierarquia de Prioridade)
            const activeBlocks = [];
            let aiState = 'OPERANDO NORMALMENTE';
            let aiStateDescription = 'A Bebel está buscando setups de alta probabilidade baseados em SMC e fluxo de ordens.';

            // Checagem 1: Circuit Breaker (Loss Máximo)
            if (riskStatus.dailyPnl <= -(riskStatus.accountBalance * (riskStatus.limits.dailyLossLimitPct / 100))) {
                aiState = 'BLOQUEADA POR DRAWDOWN';
                aiStateDescription = 'O limite máximo de perda diária foi atingido. As operações foram encerradas para proteger o capital restante.';
                activeBlocks.push({
                    type: 'Daily Loss Guard',
                    reason: 'Drawdown diário atingido',
                    limit: `-${riskStatus.limits.dailyLossLimitPct}%`,
                    remainingTime: 'Reseta às 00:00 UTC',
                    status: 'Proteção Ativa'
                });
            }
            // Checagem 2: Tilt Guard (Sequência de Losses)
            else if (riskStatus.isPaused && riskStatus.consecutiveLosses >= riskStatus.limits.maxConsecutiveLosses) {
                aiState = 'PAUSADA POR RISCO (TILT GUARD)';
                aiStateDescription = `A Bebel detectou ${riskStatus.consecutiveLosses} losses consecutivos e pausou as operações para evitar revenge trading algorítmico.`;
                activeBlocks.push({
                    type: 'Tilt Guard (Sequência de Losses)',
                    reason: 'Prevenção de overtrading em cenário adverso',
                    limit: `${riskStatus.limits.maxConsecutiveLosses} losses`,
                    remainingTime: riskStatus.resumeTime ? `Retoma às ${riskStatus.resumeTime}` : 'Manual',
                    status: 'Pausa Ativa'
                });
            }
            // Checagem 3: Limite de Trades Diário
            else if (riskStatus.tradesToday >= riskStatus.limits.maxTradesPerDay) {
                aiState = 'BLOQUEADA POR LIMITE DIÁRIO';
                aiStateDescription = 'O limite máximo de exposições no dia foi atingido. Operações bloqueadas para evitar overtrading.';
                activeBlocks.push({
                    type: 'Daily Trade Limit',
                    reason: 'Preservação de qualidade de setups',
                    limit: `${riskStatus.limits.maxTradesPerDay} trades/dia`,
                    remainingTime: 'Reseta às 00:00 UTC',
                    status: 'Bloqueio Ativo'
                });
            }
            // Checagem 4: Eventos Macroeconômicos (News)
            else if (newsStatus.blocked) {
                aiState = 'BLOQUEADA POR NEWS';
                aiStateDescription = `Operações suspensas devido a evento macroeconômico de alto impacto (${newsStatus.eventTitle}).`;
                activeBlocks.push({
                    type: 'News Guard',
                    reason: newsStatus.reason,
                    limit: 'Volatilidade Extrema',
                    remainingTime: `${newsStatus.minutesToClear} min`,
                    status: 'Aguardando normalização'
                });
            }
            // Checagem 5: BTC Guard
            else if (btcRiskOff) {
                aiState = 'BLOQUEADA POR BTC (RISK-OFF)';
                aiStateDescription = 'O Bitcoin perdeu estrutura (Bearish no 1H e 4H). A Bebel bloqueou novas compras (LONGs) em altcoins para evitar ser arrastada pela queda do mercado.';
                activeBlocks.push({
                    type: 'BTC Correlation Guard',
                    reason: 'Estrutura Macro Bearish',
                    limit: 'Bloqueio de Longs',
                    remainingTime: 'Dinâmico',
                    status: 'Ativo'
                });
            }
            else if (radarAssets.length > 0) {
                aiState = 'AGUARDANDO SETUP ELITE';
                aiStateDescription = 'Ativos no radar (pre-movimento). Aguardando confirmação final de deslocamento e volume institucional para disparar a ordem.';
            }

            // 4. Central de Risco (Exposição)
            let exposureLong = 0;
            let exposureShort = 0;
            activeTrades.forEach(t => {
                const notional = (t.amount || 0) * (t.entryPrice || 0);
                if (t.type === 'LONG') exposureLong += notional;
                if (t.type === 'SHORT') exposureShort += notional;
            });
            const totalExposure = exposureLong + exposureShort;

            // 5. Histórico de Decisões e Rejeições (Transparência)
            const signalMetrics = getSignalMetrics();
            const recentRejected = (signalMetrics.recent || [])
                .filter(s => s.decisionStatus === 'REJECTED')
                .slice(0, 10)
                .map(s => ({
                    symbol: s.symbol,
                    direction: s.direction,
                    score: s.score,
                    time: new Date(s.timestamp).toLocaleTimeString('pt-BR'),
                    reason: s.rejectionReason || s.executionBlockers?.[0] || 'Ausência de confluência direcional'
                }));

            // 6. Timeline Operacional Classificada
            const timeline = timelineLogs.map(log => {
                let classification = 'Informativo';
                let priority = 'Low';

                const msg = log.message.toLowerCase();
                if (msg.includes('erro') || msg.includes('falha') || msg.includes('bloqueio')) {
                    classification = 'Crítico'; priority = 'High';
                } else if (msg.includes('parcial') || msg.includes('lucro') || msg.includes('fechado')) {
                    classification = 'Gestão'; priority = 'Medium';
                } else if (msg.includes('stop movido') || msg.includes('breakeven')) {
                    classification = 'Proteção'; priority = 'Medium';
                } else if (msg.includes('alvo') || msg.includes('ordem executada')) {
                    classification = 'Importante'; priority = 'High';
                }

                return {
                    time: new Date(log.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
                    message: log.message.replace(/\[.*?\]\s*/g, ''), // Limpa as tags [BEBEL] para a UI
                    classification,
                    priority
                };
            });

            // Montagem do Payload Final
            return {
                aiStatus: {
                    state: aiState,
                    description: aiStateDescription
                },
                marketMonitor: {
                    btcTrend1h: btcStruct1h.trend.toUpperCase(),
                    btcTrend4h: btcStruct4h.trend.toUpperCase(),
                    fearGreed: macroData?.fearGreed || 50,
                    sentiment: macroData?.fngClassification || 'Neutral',
                    btcDominance: macroData?.btcDominance || 50,
                    regime: btcRiskOff ? 'Bearish (Risk-Off)' : btcRiskOn ? 'Bullish (Risk-On)' : 'Misto/Lateral'
                },
                activeBlocks,
                riskCenter: {
                    dailyPnl: riskStatus.dailyPnl,
                    dailyPnlPct: riskStatus.pnlPercentage,
                    drawdownCurrent: Math.min(0, riskStatus.pnlPercentage),
                    tradesToday: `${riskStatus.tradesToday} / ${riskStatus.limits.maxTradesPerDay}`,
                    winLossStreak: riskStatus.consecutiveLosses > 0 ? `${riskStatus.consecutiveLosses} Losses Seguidos` : 'Normal',
                    exposure: {
                        totalUSD: totalExposure.toFixed(2),
                        longPct: totalExposure > 0 ? ((exposureLong / totalExposure) * 100).toFixed(1) : 0,
                        shortPct: totalExposure > 0 ? ((exposureShort / totalExposure) * 100).toFixed(1) : 0
                    },
                    tiltGuardActive: riskStatus.consecutiveLosses >= riskStatus.limits.maxConsecutiveLosses
                },
                monitoredCoins: radarAssets.map(a => ({
                    symbol: a.symbol,
                    score: a.score100,
                    status: a.status === 'MONITORING' ? 'Observação' : 'Executado',
                    reason: a.reason
                })),
                rejectedSignals: recentRejected,
                timeline
            };

        } catch (error) {
            logger.error(`[CONTROL CENTER] Erro ao compilar dados do dashboard: ${error.message}`);
            throw error;
        }
    }
}

export const bebelControlCenterService = new BebelControlCenterService();