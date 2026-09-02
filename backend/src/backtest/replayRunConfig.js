import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_TIMEFRAMES = new Set(['1m', '5m', '15m', '1h', '4h', '1d', '1w']);
const ALLOWED_MARKETS = new Set(['spot', 'futures']);
const ALLOWED_MODES = new Set(['conservative', 'hunter']);
const ALLOWED_DERIVATIVES_MODES = new Set(['disabled', 'historical-real']);

function fail(message) {
  throw new Error(`Configuracao de replay invalida: ${message}`);
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function replayConfigHash(config) {
  return crypto.createHash('sha256').update(stableJson(config)).digest('hex');
}

export function readReplayRunConfig(configPath) {
  const absolutePath = path.resolve(configPath);
  if (!fs.existsSync(absolutePath)) fail(`arquivo nao encontrado: ${absolutePath}`);
  let config;
  try {
    config = JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
  } catch (error) {
    fail(`JSON invalido em ${absolutePath}: ${error.message}`);
  }
  return validateReplayRunConfig(config, absolutePath);
}

export function validateReplayRunConfig(config, sourcePath = null) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) fail('objeto raiz ausente');
  if (config.schemaVersion !== 1) fail('schemaVersion precisa ser 1');
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(String(config.id || ''))) fail('id deve usar apenas letras minusculas, numeros, _ ou -');
  if (config.frozen !== true) fail('frozen precisa ser true para impedir alteracao silenciosa de regras');
  if (!ALLOWED_MARKETS.has(config.marketType)) fail('marketType precisa ser spot ou futures');
  if (!Array.isArray(config.symbols) || config.symbols.length === 0) fail('symbols precisa conter ao menos um ativo');
  if (!Array.isArray(config.modes) || !config.modes.length || config.modes.some(mode => !ALLOWED_MODES.has(mode))) {
    fail('modes precisa conter conservative e/ou hunter');
  }

  const window = config.window || {};
  const endTimeMs = Date.parse(window.endTime);
  if (!Number.isFinite(endTimeMs)) fail('window.endTime precisa ser ISO fixo; nao use agora');
  if (!(Number(window.days) > 0) || !(Number(window.warmupDays) >= 0)) fail('window.days e window.warmupDays precisam ser validos');

  const clocks = config.clocks || {};
  if (!ALLOWED_TIMEFRAMES.has(clocks.decisionTimeframe)) fail('clocks.decisionTimeframe invalido');
  if (!ALLOWED_TIMEFRAMES.has(clocks.analysisTargetTimeframe)) fail('clocks.analysisTargetTimeframe invalido');
  if (clocks.executionTimeframe !== '5m') fail('o motor atual suporta executionTimeframe=5m; outro valor exige uma alteracao do replay');
  if (Number(clocks.decisionSampleStep) !== 1) fail('decisionSampleStep precisa ser 1 em um perfil de validacao');

  const integrity = config.integrity || {};
  if (integrity.closedCandlesOnly !== true || integrity.noLookahead !== true) {
    fail('integrity.closedCandlesOnly e integrity.noLookahead precisam ser true');
  }
  if (!ALLOWED_DERIVATIVES_MODES.has(integrity.derivativesMode)) {
    fail('derivativesMode precisa ser disabled ou historical-real; proxies sinteticos nao sao aceitos');
  }
  if (integrity.derivativesMode === 'historical-real' && !config.historicalData?.datasetPath) {
    fail('historical-real exige historicalData.datasetPath com proveniencia declarada');
  }

  const risk = config.risk || {};
  for (const key of ['riskPct', 'feeRate', 'defaultSlippage', 'maxSimultaneous', 'maxTradesPerDay']) {
    if (!Number.isFinite(Number(risk[key])) || Number(risk[key]) < 0) fail(`risk.${key} invalido`);
  }

  const normalized = {
    ...config,
    sourcePath,
    endTimeMs,
    configHash: replayConfigHash(config)
  };
  return Object.freeze(normalized);
}

export function replayOptionsFromConfig(config, { root, outputDir, cacheDir, refresh = false } = {}) {
  return {
    root,
    outputDir,
    cacheDir,
    days: Number(config.window.days),
    warmupDays: Number(config.window.warmupDays),
    endTime: config.endTimeMs,
    marketType: config.marketType,
    symbols: config.symbols,
    modes: config.modes,
    decisionTimeframe: config.clocks.decisionTimeframe,
    analysisTargetTimeframe: config.clocks.analysisTargetTimeframe,
    executionTimeframe: config.clocks.executionTimeframe,
    decisionSampleStep: Number(config.clocks.decisionSampleStep),
    riskPct: Number(config.risk.riskPct),
    feeRate: Number(config.risk.feeRate),
    defaultSlippage: Number(config.risk.defaultSlippage),
    highSlippageMin: Number(config.risk.highSlippageMin),
    highSlippageMax: Number(config.risk.highSlippageMax),
    maxSimultaneous: Number(config.risk.maxSimultaneous),
    maxTradesPerDay: Number(config.risk.maxTradesPerDay),
    partialModel: config.risk.partialModel || 'principal',
    auditCompare: config.features?.auditCompare === true,
    auditSampleInterval: Number(config.features?.auditSampleInterval || 12),
    opportunityAudit: config.features?.opportunityAudit === true,
    targetAuditHorizonCandles: Number(config.features?.targetAuditHorizonCandles || 288),
    opportunityEntryFillPolicy: config.features?.opportunityEntryFillPolicy || 'assume_filled',
    lifecycleCompare: config.features?.lifecycleCompare === true,
    timingReentryCompare: config.features?.timingReentryCompare === true,
    signal15m5mShadow: config.features?.signal15m5mShadow === true,
    signal15m5mTtlMinutes: Number(config.features?.signal15m5mTtlMinutes || 60),
    refresh,
    progress: true,
    compactOutput: config.features?.compactOutput === true,
    replayConfig: {
      id: config.id,
      schemaVersion: config.schemaVersion,
      configHash: config.configHash,
      frozen: true,
      integrity: config.integrity,
      historicalData: config.historicalData || null
    }
  };
}
