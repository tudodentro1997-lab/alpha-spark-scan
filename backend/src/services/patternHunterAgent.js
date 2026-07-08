/**
 * PatternHunterAgent
 *
 * Agente especialista que consome candles OHLCV já persistidos no banco
 * (AndrosIntelligentCandle) para detectar padrões gráficos recentes em
 * timeframes 1H, 4H e 1D. Nunca faz chamadas a APIs externas.
 *
 * Gera detecções monetizáveis na aba Overview.
 */

import { PatternHunterDetection } from '../models/PatternHunterDetection.js';
import { AndrosIntelligentCandle } from '../models/AndrosIntelligentCandle.js';
import { AndrosIntelligentAsset } from '../models/AndrosIntelligentAsset.js';
import { detectPatterns } from './analysis/patternEngine.js';
import logger from '../utils/logger.js';

// ─── Configuração ────────────────────────────────────────────────

const HUNTER_TIMEFRAMES = ['1h', '4h', '1d'];
const MIN_CANDLES = 50;
const MIN_STRENGTH = 70;
const MAX_CANDLES_SINCE_BREAKOUT = 5;
const MAX_DISTANCE_PCT = 3; // 3% do preço
const TTL_HOURS = 24;

export function isPatternHunterEnabled() {
  return String(process.env.PATTERN_HUNTER_ENABLED || 'true').toLowerCase() !== 'false';
}

export function getPatternHunterIntervalMinutes() {
  const raw = Number(process.env.PATTERN_HUNTER_INTERVAL_MINUTES || 5);
  return Number.isFinite(raw) ? Math.max(1, Math.min(30, Math.floor(raw))) : 5;
}

// ─── Slug mapping ────────────────────────────────────────────────

const PATTERN_SLUG_MAP = [
  [/Head & Shoulders|OCO\)/i, 'head_and_shoulders'],
  [/Inverse Head & Shoulders|OCOI/i, 'inverse_head_and_shoulders'],
  [/Double Top/i, 'double_top'],
  [/Double Bottom/i, 'double_bottom'],
  [/Ascending Triangle/i, 'ascending_triangle'],
  [/Descending Triangle/i, 'descending_triangle'],
  [/Symmetrical Triangle|Triangle/i, 'symmetrical_triangle'],
  [/Channel Up|Canal de alta/i, 'ascending_channel'],
  [/Channel Down|Canal de baixa/i, 'descending_channel'],
  [/Wedge|Cunha/i, 'wedge'],
  [/Flag|Bandeira/i, 'flag'],
  [/Pennant|Flamula/i, 'pennant'],
  [/Rectangle|Consolidação|Acumulação/i, 'consolidation'],
  [/Cup/i, 'cup_and_handle'],
  [/Rounded Bottom/i, 'rounded_bottom'],
  [/Rounded Top/i, 'rounded_top'],
  [/Diamond/i, 'diamond'],
  [/Breakout/i, 'breakout']
];

const PATTERN_NAMES_PT = {
  head_and_shoulders: 'OCO (Ombro-Cabeça-Ombro)',
  inverse_head_and_shoulders: 'OCO Invertido',
  double_top: 'Topo Duplo',
  double_bottom: 'Fundo Duplo',
  ascending_triangle: 'Triângulo Ascendente',
  descending_triangle: 'Triângulo Descendente',
  symmetrical_triangle: 'Triângulo Simétrico',
  ascending_channel: 'Canal de Alta',
  descending_channel: 'Canal de Baixa',
  wedge: 'Cunha',
  flag: 'Bandeira',
  pennant: 'Flâmula',
  consolidation: 'Consolidação / Acumulação',
  cup_and_handle: 'Cup & Handle',
  rounded_bottom: 'Fundo Arredondado',
  rounded_top: 'Topo Arredondado',
  diamond: 'Diamante',
  breakout: 'Rompimento'
};

function slugPattern(name = '') {
  return PATTERN_SLUG_MAP.find(([regex]) => regex.test(name))?.[1]
    || String(name || 'unknown').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

// ─── Status Labels PT ────────────────────────────────────────────

const STATUS_LABELS_PT = {
  FORMING: 'Em formação',
  NEAR_BREAKOUT: 'Próximo do rompimento',
  BROKEN_WAITING_RETEST: 'Rompeu, aguardando reteste',
  CONFIRMED: 'Confirmado',
  INVALIDATED: 'Invalidado'
};

const DIRECTION_LABELS_PT = {
  LONG: 'Alta',
  SHORT: 'Baixa',
  NEUTRAL: 'Indefinida'
};

// ─── Ciclo Principal ─────────────────────────────────────────────

let running = false;

export async function runPatternHunterCycle() {
  if (running) {
    logger.debug('[PATTERN-HUNTER] Ciclo anterior ainda em execução. Pulando.');
    return { skipped: true };
  }
  if (!isPatternHunterEnabled()) {
    return { disabled: true };
  }

  running = true;
  const startedAt = Date.now();
  const summary = { assetsScanned: 0, patternsDetected: 0, patternsSaved: 0, patternsFiltered: 0, errors: [] };

  try {
    const assets = await AndrosIntelligentAsset.find({ enabled: true })
      .sort({ fixed: -1, updatedAt: 1 })
      .lean();

    for (const asset of assets) {
      try {
        const result = await analyzeAssetPatterns(asset);
        summary.assetsScanned++;
        summary.patternsDetected += result.detected;
        summary.patternsSaved += result.saved;
        summary.patternsFiltered += result.filtered;
      } catch (err) {
        summary.errors.push({ asset: asset.symbol, error: err.message });
      }
    }

    // Limpar detecções invalidadas
    await PatternHunterDetection.deleteMany({ patternStatus: 'INVALIDATED' });

    const elapsed = Date.now() - startedAt;
    logger.info(`[PATTERN-HUNTER] Ciclo concluído em ${elapsed}ms. ` +
      `Ativos: ${summary.assetsScanned}, Detectados: ${summary.patternsDetected}, ` +
      `Salvos: ${summary.patternsSaved}, Filtrados: ${summary.patternsFiltered}, ` +
      `Erros: ${summary.errors.length}`);

    return { success: true, ...summary, elapsedMs: elapsed };
  } catch (err) {
    logger.error(`[PATTERN-HUNTER] Falha no ciclo: ${err.message}`);
    return { success: false, error: err.message, ...summary };
  } finally {
    running = false;
  }
}

// ─── Análise por Ativo ───────────────────────────────────────────

async function analyzeAssetPatterns(asset) {
  const result = { detected: 0, saved: 0, filtered: 0 };
  const candlesByTf = {};

  // 1. Ler candles do banco para cada timeframe
  for (const tf of HUNTER_TIMEFRAMES) {
    const candles = await loadCachedCandles(asset, tf, 220);
    if (candles.length >= MIN_CANDLES) {
      candlesByTf[tf] = candles;
    }
  }

  if (!Object.keys(candlesByTf).length) return result;

  // 2. Detectar padrões em cada timeframe
  for (const [tf, candles] of Object.entries(candlesByTf)) {
    try {
      const detected = detectPatterns(candles, {}, tf);
      result.detected += detected.length;

      for (const rawPattern of detected) {
        const detection = buildDetection(asset, tf, candles, rawPattern, candlesByTf);
        if (!detection) {
          result.filtered++;
          continue;
        }

        // Upsert para deduplicação
        await PatternHunterDetection.findOneAndUpdate(
          { asset: detection.asset, timeframe: detection.timeframe, patternType: detection.patternType },
          detection,
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        result.saved++;
      }
    } catch (err) {
      logger.warn(`[PATTERN-HUNTER] Erro ao detectar padrões ${tf} para ${asset.symbol}: ${err.message}`);
    }
  }

  return result;
}

// ─── Carregar Candles do Cache ────────────────────────────────────

async function loadCachedCandles(asset, timeframe, limit = 220) {
  const providers = asset.providerPriority || ['binance'];
  const provider = providers[0] || 'binance';

  const cached = await AndrosIntelligentCandle.find({
    market: asset.market,
    symbol: asset.symbol,
    provider,
    timeframe,
    isClosed: true
  }).sort({ openTime: -1 }).limit(limit).lean();

  return cached.reverse().map(c => ({
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
    volume: c.volume || 0,
    openTime: c.openTime,
    closeTime: c.closeTime,
    isClosed: true
  }));
}

// ─── Construir Detecção ──────────────────────────────────────────

function buildDetection(asset, timeframe, candles, rawPattern, allCandlesByTf) {
  const slug = slugPattern(rawPattern.name);
  const close = candles[candles.length - 1]?.close;
  if (!close) return null;

  // Extrair dados do padrão
  const direction = inferDirection(slug, rawPattern);
  const status = classifyStatus(rawPattern, candles);

  // Se invalidado, não gerar card
  if (status === 'INVALIDATED') return null;

  // Extrair níveis
  const patternTop = Number(rawPattern.details?.resistance ?? rawPattern.details?.annotations?.resistance ?? null);
  const patternBottom = Number(rawPattern.details?.support ?? rawPattern.details?.annotations?.support ?? null);
  const neckline = Number(rawPattern.details?.neckline ?? rawPattern.breakoutLevel ?? null);
  const breakoutLevel = Number(rawPattern.breakoutLevel ?? rawPattern.triggerPrice ?? neckline ?? null);
  const invalidation = Number(rawPattern.invalidation ?? rawPattern.details?.invalidation ?? rawPattern.lifecycle?.invalidation ?? null);
  const entry = Number(rawPattern.entry ?? rawPattern.details?.entry ?? close);
  const target = Number(rawPattern.target ?? rawPattern.details?.target ?? rawPattern.lifecycle?.target ?? null);

  // Pivôs - usar anotações do padrão se disponíveis
  const annotations = rawPattern.details?.annotations || {};
  const pivots = annotations.pivots || [];
  const pivotHighs = pivots.filter(p => p.type === 'high').map(p => p.price);
  const pivotLows = pivots.filter(p => p.type === 'low').map(p => p.price);
  const mainPivotHigh = pivotHighs.length ? Math.max(...pivotHighs) : (Number.isFinite(patternTop) ? patternTop : null);
  const mainPivotLow = pivotLows.length ? Math.min(...pivotLows) : (Number.isFinite(patternBottom) ? patternBottom : null);

  // Calcular distância ao breakout
  let currentDistanceToBreakout = null;
  if (Number.isFinite(breakoutLevel) && breakoutLevel > 0) {
    currentDistanceToBreakout = Number((((breakoutLevel - close) / close) * 100).toFixed(2));
  }

  // Candles desde rompimento
  let candlesSinceBreakout = null;
  if (rawPattern.confirmed && rawPattern.lifecycle?.breakoutIndex != null) {
    candlesSinceBreakout = candles.length - 1 - rawPattern.lifecycle.breakoutIndex;
  }

  // Volume
  const avgVol = averageVolume(candles, 20);
  const recentVol = averageVolume(candles, 3);
  const volumeConfirmation = recentVol > avgVol * 1.2;

  // ATR para stops e entries
  const atr = calcATR(candles);

  // Entradas
  const aggressiveEntry = Number.isFinite(entry) ? entry : null;
  const conservativeEntry = Number.isFinite(breakoutLevel) && Number.isFinite(atr)
    ? (direction === 'LONG'
      ? Number((breakoutLevel + atr * 0.15).toFixed(8))
      : Number((breakoutLevel - atr * 0.15).toFixed(8)))
    : aggressiveEntry;

  // Stop
  const stopSuggestion = Number.isFinite(invalidation) ? invalidation
    : Number.isFinite(atr) && Number.isFinite(entry)
      ? (direction === 'LONG' ? entry - atr * 1.5 : entry + atr * 1.5)
      : null;

  // Alvos
  const technicalTargets = [];
  if (Number.isFinite(target)) technicalTargets.push(target);
  if (Number.isFinite(breakoutLevel) && Number.isFinite(patternTop) && Number.isFinite(patternBottom)) {
    const height = Math.abs(patternTop - patternBottom);
    if (direction === 'LONG') {
      technicalTargets.push(Number((breakoutLevel + height * 0.618).toFixed(8)));
      technicalTargets.push(Number((breakoutLevel + height).toFixed(8)));
    } else if (direction === 'SHORT') {
      technicalTargets.push(Number((breakoutLevel - height * 0.618).toFixed(8)));
      technicalTargets.push(Number((breakoutLevel - height).toFixed(8)));
    }
  }
  const uniqueTargets = [...new Set(technicalTargets.filter(Number.isFinite))];

  // Reteste
  const retestZone = Number.isFinite(breakoutLevel) && Number.isFinite(atr) ? {
    top: Number((breakoutLevel + atr * 0.3).toFixed(8)),
    bottom: Number((breakoutLevel - atr * 0.3).toFixed(8))
  } : { top: null, bottom: null };

  // Multi-timeframe context
  const multiTimeframeContext = buildMultiTimeframeContext(asset, timeframe, allCandlesByTf);

  // Calcular strengthScore
  const strengthScore = calcStrengthScore(rawPattern, {
    volumeConfirmation,
    multiTimeframeContext,
    candlesSinceBreakout,
    currentDistanceToBreakout,
    status
  });

  // Filtros de freshness e qualidade
  if (strengthScore < MIN_STRENGTH) return null;
  if (status === 'CONFIRMED' && candlesSinceBreakout != null && candlesSinceBreakout > MAX_CANDLES_SINCE_BREAKOUT) return null;
  if (status === 'CONFIRMED' && currentDistanceToBreakout != null && Math.abs(currentDistanceToBreakout) > MAX_DISTANCE_PCT) return null;

  // Risk level
  const riskLevel = strengthScore >= 85 ? 'LOW' : strengthScore >= 75 ? 'MEDIUM' : 'HIGH';

  // Technical snapshot (frozen)
  const technicalSnapshot = {
    frozenAt: new Date().toISOString(),
    price: close,
    pattern: {
      name: rawPattern.name,
      slug,
      confidence: rawPattern.confidence,
      confirmed: rawPattern.confirmed,
      tradable: rawPattern.tradable,
      lifecycle: rawPattern.lifecycle || null,
      details: rawPattern.details || null
    },
    levels: {
      entry,
      breakoutLevel: Number.isFinite(breakoutLevel) ? breakoutLevel : null,
      neckline: Number.isFinite(neckline) ? neckline : null,
      stopSuggestion: Number.isFinite(stopSuggestion) ? stopSuggestion : null,
      invalidation: Number.isFinite(invalidation) ? invalidation : null,
      targets: uniqueTargets,
      patternTop: Number.isFinite(patternTop) ? patternTop : null,
      patternBottom: Number.isFinite(patternBottom) ? patternBottom : null
    },
    entries: {
      aggressive: aggressiveEntry,
      conservative: conservativeEntry,
      trigger: Number.isFinite(breakoutLevel) ? breakoutLevel : entry
    },
    volume: { avgVolume20: avgVol, recentVolume3: recentVol, confirmed: volumeConfirmation },
    atr,
    multiTimeframeContext,
    strengthScore,
    candles: candles.slice(-5).map(c => ({ open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }))
  };

  return {
    patternType: slug,
    asset: asset.symbol,
    market: asset.market || 'crypto',
    timeframe,
    detectedAt: new Date(),
    detectionPrice: close,
    patternStatus: status,
    directionBias: direction,
    patternTop: Number.isFinite(patternTop) ? patternTop : null,
    patternBottom: Number.isFinite(patternBottom) ? patternBottom : null,
    mainPivotHigh,
    mainPivotLow,
    neckline: Number.isFinite(neckline) ? neckline : null,
    breakoutLevel: Number.isFinite(breakoutLevel) ? breakoutLevel : null,
    retestZone,
    entryTrigger: Number.isFinite(breakoutLevel) ? breakoutLevel : entry,
    aggressiveEntry,
    conservativeEntry,
    invalidationLevel: Number.isFinite(invalidation) ? invalidation : (Number.isFinite(stopSuggestion) ? stopSuggestion : null),
    stopSuggestion: Number.isFinite(stopSuggestion) ? stopSuggestion : null,
    technicalTargets: uniqueTargets,
    currentDistanceToBreakout,
    candlesSinceBreakout,
    volumeConfirmation,
    strengthScore,
    riskLevel,
    multiTimeframeContext,
    technicalSnapshot,
    expiresAt: new Date(Date.now() + TTL_HOURS * 60 * 60 * 1000)
  };
}

// ─── Classificação de Status ─────────────────────────────────────

function classifyStatus(rawPattern, candles) {
  const close = candles[candles.length - 1]?.close;
  const breakout = Number(rawPattern.breakoutLevel ?? rawPattern.triggerPrice ?? rawPattern.details?.neckline);
  const invalidation = Number(rawPattern.invalidation ?? rawPattern.details?.invalidation ?? rawPattern.lifecycle?.invalidation);

  // Se tem lifecycle state
  const lifecycleState = String(rawPattern.lifecycle?.state || '').toLowerCase();

  // Se padrão já foi invalidado (preço ultrapassou invalidação)
  if (Number.isFinite(invalidation) && Number.isFinite(close)) {
    const direction = inferDirection(slugPattern(rawPattern.name), rawPattern);
    if (direction === 'LONG' && close < invalidation) return 'INVALIDATED';
    if (direction === 'SHORT' && close > invalidation) return 'INVALIDATED';
  }

  if (rawPattern.tradable) return 'CONFIRMED';

  if (rawPattern.confirmed) {
    if (lifecycleState.includes('retest')) return 'BROKEN_WAITING_RETEST';
    return 'CONFIRMED';
  }

  // Pré-rompimento: quão perto estamos do breakout?
  if (Number.isFinite(breakout) && Number.isFinite(close) && breakout > 0) {
    const distance = Math.abs((breakout - close) / close);
    if (distance < 0.008) return 'NEAR_BREAKOUT'; // < 0.8% do preço
  }

  return 'FORMING';
}

// ─── Inferir Direção ─────────────────────────────────────────────

function inferDirection(slug, rawPattern) {
  // Padrões inerentemente direcionais
  if (['double_top', 'head_and_shoulders', 'rounded_top', 'descending_channel'].includes(slug)) return 'SHORT';
  if (['double_bottom', 'inverse_head_and_shoulders', 'rounded_bottom', 'ascending_channel', 'cup_and_handle'].includes(slug)) return 'LONG';

  // Direção explícita do padrão
  if (rawPattern.direction === 'LONG' || rawPattern.direction === 'SHORT') return rawPattern.direction;
  if (rawPattern.breakoutDirection === 'LONG' || rawPattern.breakoutDirection === 'SHORT') return rawPattern.breakoutDirection;

  return 'NEUTRAL';
}

// ─── Calcular strengthScore ──────────────────────────────────────

function calcStrengthScore(rawPattern, context) {
  let score = Math.round(Number(rawPattern.confidence || 50));

  // Bonificadores
  if (context.volumeConfirmation) score += 5;
  if (context.multiTimeframeContext?.aligned) score += 5;
  if (rawPattern.lifecycle?.retestConfirmed) score += 3;
  if (rawPattern.tradable) score += 5;
  if (rawPattern.confirmed) score += 3;
  if (rawPattern.details?.touches >= 3) score += 3;

  // Penalizadores
  if (context.multiTimeframeContext?.conflicting) score -= 10;
  if (rawPattern.details?.touches != null && rawPattern.details.touches < 3) score -= 5;
  if (!context.volumeConfirmation) score -= 3;
  if (rawPattern.visualOnly) score -= 8;

  // Status-based
  if (context.status === 'FORMING') score -= 5;
  if (context.status === 'NEAR_BREAKOUT') score += 3;

  return Math.max(0, Math.min(100, score));
}

// ─── Multi-Timeframe Context ─────────────────────────────────────

function buildMultiTimeframeContext(asset, currentTf, allCandlesByTf) {
  const tfOrder = ['1h', '4h', '1d'];
  const currentIdx = tfOrder.indexOf(currentTf);
  const result = { currentTimeframe: currentTf, higher: [], lower: [], aligned: false, conflicting: false, summary: '' };

  for (const [tf, candles] of Object.entries(allCandlesByTf)) {
    if (tf === currentTf || candles.length < 20) continue;
    const bias = classifyBias(candles);
    const tfIdx = tfOrder.indexOf(tf);
    const entry = { timeframe: tf, bias, candles: candles.length };

    if (tfIdx > currentIdx) {
      result.higher.push(entry);
    } else {
      result.lower.push(entry);
    }
  }

  // Classificar alinhamento
  const currentBias = allCandlesByTf[currentTf] ? classifyBias(allCandlesByTf[currentTf]) : 'MIXED';
  const allBiases = [currentBias, ...result.higher.map(h => h.bias), ...result.lower.map(l => l.bias)];
  const bullish = allBiases.filter(b => b === 'BULLISH').length;
  const bearish = allBiases.filter(b => b === 'BEARISH').length;

  if (bullish >= 2 && bearish === 0) {
    result.aligned = true;
    result.summary = 'Multi-timeframe alinhado em alta';
  } else if (bearish >= 2 && bullish === 0) {
    result.aligned = true;
    result.summary = 'Multi-timeframe alinhado em baixa';
  } else if (bullish > 0 && bearish > 0) {
    result.conflicting = true;
    result.summary = 'Conflito entre timeframes — aguardar alinhamento';
  } else {
    result.summary = 'Sem viés claro entre timeframes';
  }

  return result;
}

function classifyBias(candles) {
  if (!candles || candles.length < 20) return 'MIXED';
  const recent = candles.slice(-20);
  const first = recent[0].close;
  const current = recent[recent.length - 1].close;
  const mid = recent[Math.floor(recent.length / 2)];
  const highsUp = recent[recent.length - 1].high > mid.high;
  const lowsUp = recent[recent.length - 1].low > mid.low;
  const change = first > 0 ? (current - first) / first : 0;

  if (Math.abs(change) < 0.012) return 'RANGE';
  if (change > 0 && highsUp && lowsUp) return 'BULLISH';
  if (change < 0 && !highsUp && !lowsUp) return 'BEARISH';
  return 'MIXED';
}

// ─── Utilitários ─────────────────────────────────────────────────

function calcATR(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length < period + 1) return 0;
  const tr = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    tr.push(Math.max(
      c.high - c.low,
      Math.abs(c.high - prev.close),
      Math.abs(c.low - prev.close)
    ));
  }
  const recent = tr.slice(-period);
  return recent.reduce((s, v) => s + v, 0) / recent.length;
}

function averageVolume(candles, period = 20) {
  const recent = candles.slice(-period);
  if (!recent.length) return 0;
  return recent.reduce((s, c) => s + (c.volume || 0), 0) / recent.length;
}

// ─── Análise Completa Contextualizada ────────────────────────────

/**
 * Gera análise completa a partir de um snapshot salvo + candles atuais.
 * Preserva valores originais e destaca divergências.
 */
export async function generatePatternContextAnalysis(detection) {
  if (!detection?.technicalSnapshot) {
    return { error: 'Snapshot técnico não encontrado para esta detecção.' };
  }

  const snapshot = detection.technicalSnapshot;
  const asset = { market: detection.market, symbol: detection.asset, providerPriority: ['binance'] };

  // Buscar candles atuais do cache
  const currentCandles = await loadCachedCandles(asset, detection.timeframe, 60);
  const currentPrice = currentCandles.length ? currentCandles[currentCandles.length - 1].close : null;

  // Buscar candles dos timeframes menores para context
  const lowerTfCandles = {};
  const lowerTimeframes = detection.timeframe === '1d' ? ['4h', '1h'] : detection.timeframe === '4h' ? ['1h'] : [];
  for (const ltf of lowerTimeframes) {
    const lc = await loadCachedCandles(asset, ltf, 40);
    if (lc.length >= 20) lowerTfCandles[ltf] = lc;
  }

  // Detectar se padrão ainda é válido com candles atuais
  let currentPatterns = [];
  if (currentCandles.length >= MIN_CANDLES) {
    currentPatterns = detectPatterns(currentCandles, {}, detection.timeframe);
  }
  const stillValid = currentPatterns.some(p => slugPattern(p.name) === detection.patternType);

  // Volume atual
  const currentAvgVol = averageVolume(currentCandles, 20);
  const currentRecentVol = averageVolume(currentCandles, 3);
  const currentVolumeConfirmed = currentRecentVol > currentAvgVol * 1.2;

  // Calcular bias dos timeframes menores
  const lowerBiases = {};
  for (const [ltf, lc] of Object.entries(lowerTfCandles)) {
    lowerBiases[ltf] = classifyBias(lc);
  }

  // Divergências
  const divergences = [];
  if (currentPrice && snapshot.price && Math.abs((currentPrice - snapshot.price) / snapshot.price) > 0.005) {
    divergences.push({
      field: 'Preço',
      original: snapshot.price,
      current: currentPrice,
      reason: `Preço moveu ${((currentPrice - snapshot.price) / snapshot.price * 100).toFixed(2)}% desde a detecção.`
    });
  }
  if (snapshot.volume?.confirmed !== currentVolumeConfirmed) {
    divergences.push({
      field: 'Confirmação de Volume',
      original: snapshot.volume?.confirmed,
      current: currentVolumeConfirmed,
      reason: currentVolumeConfirmed ? 'Volume aumentou e agora confirma.' : 'Volume diminuiu e não confirma mais.'
    });
  }

  // Respostas às perguntas obrigatórias
  const analysis = {
    generatedAt: new Date().toISOString(),
    asset: detection.asset,
    timeframe: detection.timeframe,
    patternType: detection.patternType,
    patternName: PATTERN_NAMES_PT[detection.patternType] || detection.patternType,

    // 1. O padrão ainda está válido?
    patternStillValid: stillValid,
    patternValidityReason: stillValid
      ? 'O padrão continua visível na estrutura de candles atual.'
      : 'O padrão não é mais detectado na estrutura atual de candles; pode ter sido rompido ou invalidado.',

    // 2. A tendência do padrão já iniciou?
    trendStarted: detection.patternStatus === 'CONFIRMED' || detection.candlesSinceBreakout > 0,
    trendStartedReason: detection.candlesSinceBreakout > 0
      ? `Rompimento ocorreu há ${detection.candlesSinceBreakout} candles.`
      : 'Ainda não houve rompimento confirmado.',

    // 3. Qual rompimento precisa acontecer?
    requiredBreakout: snapshot.levels?.breakoutLevel
      ? `Preço precisa ${detection.directionBias === 'LONG' ? 'fechar acima de' : 'fechar abaixo de'} ${formatPrice(snapshot.levels.breakoutLevel)}.`
      : 'Nível de rompimento não definido nesta formação.',

    // 4. Qual candle precisa fechar acima ou abaixo?
    candleCloseRequired: snapshot.levels?.breakoutLevel
      ? `Candle de ${detection.timeframe} precisa fechar ${detection.directionBias === 'LONG' ? 'acima' : 'abaixo'} de ${formatPrice(snapshot.levels.breakoutLevel)}.`
      : 'Aguardando definição do nível de rompimento.',

    // 5. Qual zona deve ser retestada?
    retestZone: detection.retestZone?.top && detection.retestZone?.bottom
      ? `Zona entre ${formatPrice(detection.retestZone.bottom)} e ${formatPrice(detection.retestZone.top)}.`
      : 'Zona de reteste não aplicável neste estágio.',

    // 6. Qual fundo ou topo invalida o padrão?
    invalidationLevel: Number.isFinite(detection.invalidationLevel)
      ? `${detection.directionBias === 'LONG' ? 'Perder' : 'Recuperar'} ${formatPrice(detection.invalidationLevel)} invalida completamente o padrão.`
      : 'Nível de invalidação não definido.',

    // 7. Entrada agressiva
    aggressiveEntry: Number.isFinite(detection.aggressiveEntry)
      ? `Entrada agressiva em ${formatPrice(detection.aggressiveEntry)}. Risco maior — para quem aceita entrar antes da confirmação.`
      : 'Entrada agressiva não sugerida neste cenário.',

    // 8. Entrada conservadora
    conservativeEntry: Number.isFinite(detection.conservativeEntry)
      ? `Entrada conservadora em ${formatPrice(detection.conservativeEntry)}. Confirmação parcial necessária.`
      : 'Entrada conservadora não definida.',

    // 9. Stop técnico
    stopSuggestion: Number.isFinite(detection.stopSuggestion)
      ? `Stop técnico sugerido em ${formatPrice(detection.stopSuggestion)}.`
      : 'Stop técnico não definido.',

    // 10. Alvos técnicos
    technicalTargets: detection.technicalTargets?.length
      ? detection.technicalTargets.map((t, i) => `Alvo ${i + 1}: ${formatPrice(t)}`)
      : ['Nenhum alvo técnico definido.'],

    // 11. O 4H e 1H confirmam, divergem ou mandam aguardar?
    lowerTimeframeBias: Object.keys(lowerBiases).length
      ? Object.entries(lowerBiases).map(([tf, bias]) => {
          const label = bias === 'BULLISH' ? 'confirma alta' : bias === 'BEARISH' ? 'confirma baixa' : bias === 'RANGE' ? 'lateralizado — aguardar' : 'misto — conflitante';
          return `${tf.toUpperCase()}: ${label}`;
        })
      : ['Dados insuficientes nos timeframes menores.'],

    // 12. O volume confirmou?
    volumeStatus: currentVolumeConfirmed
      ? 'Volume acima da média. Confirmação presente.'
      : 'Volume abaixo da média. Sem confirmação de volume.',

    // 13. O risco atual aumentou ou diminuiu?
    riskChange: (() => {
      if (!currentPrice || !snapshot.price) return 'Não é possível avaliar mudança no risco.';
      const dir = detection.directionBias;
      const inv = detection.invalidationLevel;
      if (!Number.isFinite(inv)) return 'Sem nível de invalidação para comparar risco.';
      const originalDist = Math.abs(snapshot.price - inv);
      const currentDist = Math.abs(currentPrice - inv);
      if (currentDist < originalDist * 0.7) return 'Risco AUMENTOU — preço mais próximo da invalidação.';
      if (currentDist > originalDist * 1.3) return 'Risco DIMINUIU — preço mais distante da invalidação.';
      return 'Risco praticamente igual ao momento da detecção.';
    })(),

    // Divergências snapshot vs atual
    divergences,
    hasDivergences: divergences.length > 0,

    // Snapshot original preservado
    originalSnapshot: snapshot,

    // Dados atuais
    currentPrice,
    currentVolumeConfirmed
  };

  return analysis;
}

// ─── Format ──────────────────────────────────────────────────────

function formatPrice(value) {
  if (!Number.isFinite(value)) return 'N/D';
  if (Math.abs(value) >= 1000) return value.toFixed(2);
  if (Math.abs(value) >= 1) return value.toFixed(4);
  return value.toFixed(6);
}

export { PATTERN_NAMES_PT, STATUS_LABELS_PT, DIRECTION_LABELS_PT };
