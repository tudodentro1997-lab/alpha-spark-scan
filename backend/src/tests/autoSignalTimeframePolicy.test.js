import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildFinalExecutionDecision, buildTradePlanContract } from '../services/analysis/executionDecision.js';
import {
  getAutoscan5mCapabilities,
  getAutoscan5mIntervalMinutes,
  getAutoscan5mMode,
  partitionAutoscanExecutionCandidates,
  assessAutoscanPlanQuality,
  prepareAutoscanTimeframeAnalysis,
  shouldQueueAutoscanAnalysis,
  shouldShortCircuitForFast5mExecution
} from '../services/scanner/autoSignalTimeframePolicy.js';

const tradePlan = buildTradePlanContract({ signal: 'LONG', plan: { entry: 100, stopLoss: 95, takeProfit1: 110, hasStructuralTP: true } });
const now = Date.now();
const approvedPlan = {
  analysisIdentity: { symbol: 'BTC/USDT', exchange: 'binance', marketType: 'futures' },
  timestamp: now - 5 * 60_000, executionTF: '5m', executionMode: 'SCOUT',
  inputDataQuality: { requiredTimeframes: ['5m'], timeframes: { '5m': { lastClosedAt: now - 5 * 60_000 } } },
  dataQualityGate: { executionAllowed: true }, entryPrice: 100, stopLoss: 95, takeProfit1: 110,
  finalExecutionDecision: buildFinalExecutionDecision({ dataQuality: { executionAllowed: true }, directionalDecision: { signal: 'LONG' }, tradePlan, score: 72, requiredMinScore: 70, requestedMode: 'SCOUT', scoutConfirmed: true }),
  rawSignal: 'LONG',
  signalStage: 'ENTRY',
  isExecutable: true,
  confidenceScore: 72,
  targetPlanType: 'structural',
  tradeStrategy: { hasStructuralTP1: true },
  tradePlan
};
const parentPlan = { ...approvedPlan, executionTF: '15m', timestamp: now - 15 * 60_000, confidenceScore: 65,
  inputDataQuality: { requiredTimeframes: ['15m'], timeframes: { '15m': { lastClosedAt: now - 15 * 60_000 } } },
  finalExecutionDecision: buildFinalExecutionDecision({ dataQuality: { executionAllowed: true }, directionalDecision: { signal: 'LONG' }, tradePlan, score: 65, requiredMinScore: 85 }) };

describe('autoSignalTimeframePolicy', () => {
  it('mantem o 5m desligado por padrao e usa off para valor invalido', () => {
    assert.equal(getAutoscan5mMode(undefined, {}), 'off');
    assert.equal(getAutoscan5mMode('qualquer-coisa', {}), 'off');
    assert.deepEqual(getAutoscan5mCapabilities('off'), {
      mode: 'off',
      analyze: false,
      record: false,
      publish: false,
      queueForExecution: false
    });
  });

  it('separa capacidades de shadow, feed e operational', () => {
    assert.deepEqual(getAutoscan5mCapabilities('shadow'), {
      mode: 'shadow', analyze: true, record: true, publish: false, queueForExecution: false
    });
    assert.deepEqual(getAutoscan5mCapabilities('feed'), {
      mode: 'feed', analyze: true, record: true, publish: true, queueForExecution: false
    });
    assert.deepEqual(getAutoscan5mCapabilities('operational'), {
      mode: 'operational', analyze: true, record: true, publish: true, queueForExecution: true
    });
  });

  it('usa ciclo rapido de 5m e limita configuracao entre 5m e 15m', () => {
    assert.equal(getAutoscan5mIntervalMinutes(undefined, {}), 5);
    assert.equal(getAutoscan5mIntervalMinutes(2, {}), 5);
    assert.equal(getAutoscan5mIntervalMinutes(30, {}), 15);
  });

  it('impede 5m de chegar a fila de execucao antes do modo operational', () => {
    const fast = { ...approvedPlan, autoscanRoute: 'FAST_5M' };
    assert.equal(shouldQueueAutoscanAnalysis(fast, 'shadow'), false);
    assert.equal(shouldQueueAutoscanAnalysis(fast, 'feed'), false);
    assert.equal(shouldQueueAutoscanAnalysis(fast, 'operational'), true);
    assert.equal(shouldQueueAutoscanAnalysis({ ...fast, inputDataQuality: undefined }, 'operational'), false);
    assert.equal(shouldQueueAutoscanAnalysis({ ...approvedPlan, autoscanRoute: 'STRUCTURAL_15M' }, 'off'), true);
  });

  it('nao publica ENTRY nem enfileira um 5m com reversao ainda em confirmacao', () => {
    const waiting = prepareAutoscanTimeframeAnalysis({
      ...approvedPlan, entryTiming: { action: 'WAIT_CONFIRMATION', blocked: false }
    }, { timeframe: '5m', structuralAnalysis: parentPlan, mode: 'operational' });
    assert.equal(waiting.signalStage, 'WAIT_CONFIRMATION');
    assert.equal(waiting.isExecutable, false);
    assert.equal(waiting.scoutReady, false);
    assert.equal(shouldQueueAutoscanAnalysis(waiting, 'operational'), false);
  });

  it('nao publica ENTRY a partir de estado 15m antigo que contradiz o timing', () => {
    const waiting = prepareAutoscanTimeframeAnalysis({
      ...parentPlan, confidenceScore: 90, scoutReady: true,
      entryTiming: { phase: 'REVERSAL_WAIT_CONFIRMATION', blocked: false }
    }, { timeframe: '15m', mode: 'operational' });
    assert.equal(waiting.signalStage, 'WAIT_CONFIRMATION');
    assert.equal(waiting.isExecutable, false);
    assert.equal(waiting.scoutReady, false);
  });

  it('nao usa tese 15m com reversao pendente como confirmacao do scout 5m', () => {
    const structuralAnalysis = { ...parentPlan, entryTiming: { action: 'WAIT_CONFIRMATION', blocked: false } };
    const waiting = prepareAutoscanTimeframeAnalysis(approvedPlan, { timeframe: '5m', structuralAnalysis, mode: 'operational' });
    assert.ok(waiting.executionBlockers.includes('AUTOSCAN_5M_PARENT_VETO'));
    assert.equal(waiting.isExecutable, false);
    assert.equal(shouldQueueAutoscanAnalysis(waiting, 'operational'), false);
  });

  it('executa FAST_5M agora e mantem tese 15m no Radar em Futures', () => {
    const routed = partitionAutoscanExecutionCandidates([
      { symbol: 'BTC/USDT', autoscanRoute: 'STRUCTURAL_15M' },
      { symbol: 'ETH/USDT', autoscanRoute: 'FAST_5M' }
    ], 'futures');

    assert.deepEqual(routed.executeNow.map(signal => signal.symbol), ['ETH/USDT']);
    assert.deepEqual(routed.deferToRadar.map(signal => signal.symbol), ['BTC/USDT']);
  });

  it('marca sinal publicado em feed como nao acionavel', () => {
    const result = prepareAutoscanTimeframeAnalysis(approvedPlan, {
      timeframe: '5m',
      structuralAnalysis: { rawSignal: 'LONG', confidenceScore: 65 },
      mode: 'feed'
    });

    assert.equal(result.signalStage, 'ENTRY');
    assert.equal(result.isExecutable, false);
    assert.ok(result.executionBlockers.includes('AUTOSCAN_5M_FEED_ONLY'));
  });

  it('mantem 5m alinhado com a tese 15m como candidato executavel', () => {
    const result = prepareAutoscanTimeframeAnalysis(approvedPlan, {
      timeframe: '5m',
      structuralAnalysis: { ...parentPlan }
    });

    assert.equal(result.autoscanRoute, 'FAST_5M');
    assert.equal(result.decisionTimeframe, '5m');
    assert.equal(result.signalStage, 'ENTRY');
    assert.equal(result.isExecutable, true);
    assert.equal(result.executionMode, 'SCOUT');
    assert.equal(result.positionSizeMultiplier, 0.25);
    assert.equal(result.tradeContext.managementProfile, 'fast_5m_scalp');
    assert.equal(result.fastExecution.eligible, true);
    assert.deepEqual(result.executionBlockers, []);
  });

  it('trata HTF ausente como degradacao apenas no scout 5m alinhado', () => {
    const result = prepareAutoscanTimeframeAnalysis({
      ...approvedPlan,
      executionBlockers: ['HTF_DATA_INSUFFICIENT'],
      dataQualityGate: {
        allowDegradedHtfForScout: true,
        degradedHtf: true
      }
    }, {
      timeframe: '5m',
      structuralAnalysis: { ...parentPlan },
      mode: 'operational'
    });

    assert.equal(result.isExecutable, true);
    assert.deepEqual(result.executionBlockers, []);
    assert.ok(result.executionWarnings.some(warning => warning.includes('HTF_DATA_INSUFFICIENT')));
  });

  it('nao suaviza HTF ausente sem autorizacao explicita do gate de dados', () => {
    const result = prepareAutoscanTimeframeAnalysis({
      ...approvedPlan,
      executionBlockers: ['HTF_DATA_INSUFFICIENT']
    }, {
      timeframe: '5m',
      structuralAnalysis: { rawSignal: 'LONG', confidenceScore: 65 },
      mode: 'operational'
    });

    assert.equal(result.isExecutable, false);
    assert.ok(result.executionBlockers.includes('HTF_DATA_INSUFFICIENT'));
  });

  it('mantem HTF ausente como blocker fora da rota scout 5m alinhada', () => {
    const result = prepareAutoscanTimeframeAnalysis({
      ...approvedPlan,
      executionBlockers: ['HTF_DATA_INSUFFICIENT']
    }, {
      timeframe: '15m',
      mode: 'operational'
    });

    assert.equal(result.isExecutable, false);
    assert.ok(result.executionBlockers.includes('HTF_DATA_INSUFFICIENT'));
  });

  it('promove setup 15m limpo para ENTRY no feed sem liberar execucao direta', () => {
    const result = prepareAutoscanTimeframeAnalysis({
      ...approvedPlan,
      signalStage: 'SETUP',
      isExecutable: false,
      confidenceScore: 72
    }, { timeframe: '15m', mode: 'operational' });

    assert.equal(result.signalStage, 'ENTRY');
    assert.equal(result.isExecutable, false);
    assert.equal(result.autoscanRoute, 'STRUCTURAL_15M');
  });

  it('nao promove 5m quando o timing bloqueia perseguicao', () => {
    const result = prepareAutoscanTimeframeAnalysis({
      ...approvedPlan,
      confidenceScore: 76,
      entryTiming: { blocked: true },
      executionBlockers: ['ENTRY_TOO_LATE_WAIT_PULLBACK']
    }, {
      timeframe: '5m',
      structuralAnalysis: { rawSignal: 'LONG', confidenceScore: 70 },
      mode: 'operational'
    });

    assert.equal(result.isExecutable, false);
    assert.equal(result.fastExecution.eligible, false);
    assert.ok(result.executionBlockers.includes('ENTRY_TOO_LATE_WAIT_PULLBACK'));
  });

  it('rebaixa 5m contrario ao 15m para observacao', () => {
    const result = prepareAutoscanTimeframeAnalysis(approvedPlan, {
      timeframe: '5m',
      structuralAnalysis: { rawSignal: 'SHORT', confidenceScore: 65 }
    });

    assert.equal(result.signalStage, 'SETUP');
    assert.equal(result.isExecutable, false);
    assert.ok(result.executionBlockers.includes('AUTOSCAN_5M_15M_DIRECTION_CONFLICT'));
  });

  it('identifica alvo puramente matematico e impede execucao', () => {
    const analysis = {
      ...approvedPlan,
      targetPlanType: 'qualified_mathematical',
      tradeStrategy: {
        qualifiedMathematicalTP: true,
        hasStructuralTP1: false,
        qualifiedSetupAwareTP: false
      }
    };
    const quality = assessAutoscanPlanQuality(analysis);
    const result = prepareAutoscanTimeframeAnalysis(analysis, { timeframe: '15m' });

    assert.equal(quality.mathematicalOnly, true);
    assert.equal(result.isExecutable, false);
    assert.ok(result.executionBlockers.includes('TP1_MATHEMATICAL_NOT_EXECUTABLE'));
    assert.ok(result.executionWarnings.includes('MATHEMATICAL_TARGET_ONLY'));
  });

  it('nunca aprova plano bloqueado pelo contrato oficial', () => {
    const result = prepareAutoscanTimeframeAnalysis({
      ...approvedPlan,
      tradePlan: { planExecutionApproved: false }
    }, { timeframe: '15m' });

    assert.equal(result.isExecutable, false);
    assert.ok(result.executionBlockers.includes('PLAN_EXECUTION_NOT_APPROVED'));
  });

  it('prioriza execucao imediata apenas para contrato FAST_5M operacional', () => {
    const fastSignal = {
      ...approvedPlan,
      autoscanRoute: 'FAST_5M'
    };
    const base = {
      marketType: 'futures',
      shouldExecuteNexus: true,
      isBotActive: true,
      mode: 'operational',
      executableSignals: [fastSignal]
    };

    assert.equal(shouldShortCircuitForFast5mExecution(base), true);
    assert.equal(shouldShortCircuitForFast5mExecution({ ...base, isBotActive: false }), false);
    assert.equal(shouldShortCircuitForFast5mExecution({ ...base, mode: 'feed' }), false);
    assert.equal(shouldShortCircuitForFast5mExecution({ ...base, marketType: 'spot' }), false);
    assert.equal(shouldShortCircuitForFast5mExecution({
      ...base,
      executableSignals: [{ ...fastSignal, isExecutable: false }]
    }), false);
    assert.equal(shouldShortCircuitForFast5mExecution({
      ...base,
      executableSignals: [{ ...fastSignal, autoscanRoute: 'STRUCTURAL_15M' }]
    }), false);
  });
});
