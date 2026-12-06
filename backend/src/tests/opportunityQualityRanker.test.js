import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluateQualityExecutionGate,
  rankOpportunityQuality
} from '../services/scanner/opportunityQualityRanker.js';

function baseAnalysis(overrides = {}) {
  return {
    symbol: 'LINK/USDT',
    rawSignal: 'LONG',
    score100: 92,
    setupType: 'PULLBACK_LONG',
    tradeStrategy: {
      plannedEntry: 10,
      stopLoss: 9.5,
      takeProfit: 11,
      hasStructuralTarget: true
    },
    tradeContext: {
      tradeType: 'PULLBACK_LONG'
    },
    ...overrides
  };
}

describe('opportunityQualityRanker', () => {
  it('promove oportunidade com setup validado, protecao e RR coerente', () => {
    const quality = rankOpportunityQuality({
      analysis: baseAnalysis(),
      executionPlan: {
        direction: 'LONG',
        score: 88,
        route: { key: 'TREND' },
        levels: { entry: 10, stopLoss: 9.5, takeProfit1: 11 },
        checks: { structuralTarget: true }
      },
      symbol: 'LINK/USDT',
      marketType: 'futures'
    });

    assert.equal(quality.stage, 'SINAL_FORTE');
    assert.equal(quality.executionAllowed, true);
    assert.equal(quality.hardBlockers.length, 0);
    assert.ok(quality.score >= 78);
    assert.equal(quality.legacyPriorAudit.source, 'LEGACY_UNVERIFIED');
    assert.equal(quality.reproducibleShadow.operational, false);
    assert.equal(quality.reproducibleShadow.executionAllowed, false);
  });

  it('calcula comparacao neutra sem permitir que shadow promova execucao', () => {
    const quality = rankOpportunityQuality({
      analysis: baseAnalysis({ symbol: 'BTC/USDT', setupType: 'LONG_CONTINUATION' }),
      executionPlan: {
        direction: 'LONG',
        score: 90,
        route: { key: 'TREND' },
        levels: { entry: 10, stopLoss: 9.5, takeProfit1: 11 },
        checks: { structuralTarget: true }
      },
      symbol: 'BTC/USDT'
    });

    assert.notEqual(quality.legacyPriorAudit.setupPoints, 0);
    assert.notEqual(quality.legacyPriorAudit.symbolPoints, 0);
    assert.equal(quality.reproducibleShadow.setupPoints, 0);
    assert.equal(quality.reproducibleShadow.symbolPoints, 0);
    assert.equal(quality.reproducibleShadow.executionAllowed, false);
  });

  it('bloqueia execucao quando falta stop ou alvo tecnico', () => {
    const quality = rankOpportunityQuality({
      analysis: baseAnalysis({
        tradeStrategy: {
          plannedEntry: 10,
          stopLoss: 0,
          takeProfit: 0
        }
      }),
      executionPlan: {
        direction: 'LONG',
        score: 90,
        route: { key: 'TREND' },
        levels: { entry: 10 }
      },
      symbol: 'LINK/USDT'
    });

    assert.equal(quality.executionAllowed, false);
    assert.ok(quality.hardBlockers.includes('Sem stop tecnico.'));
    assert.ok(quality.hardBlockers.includes('Sem alvo tecnico.'));
  });

  it('rebaixa continuação fraca quando a entrada esta atrasada', () => {
    const quality = rankOpportunityQuality({
      analysis: baseAnalysis({
        symbol: 'BTC/USDT',
        setupType: 'LONG_CONTINUATION',
        tradeContext: { tradeType: 'LONG_CONTINUATION' },
        entryTiming: {
          action: 'WAIT_PULLBACK',
          blockers: ['ENTRY_TOO_LATE']
        }
      }),
      executionPlan: {
        direction: 'LONG',
        score: 88,
        route: { key: 'TREND' },
        levels: { entry: 10, stopLoss: 9.5, takeProfit1: 11 },
        checks: { structuralTarget: true }
      },
      symbol: 'BTC/USDT'
    });

    assert.equal(quality.executionAllowed, false);
    assert.ok(quality.hardBlockers.some(reason => /Entrada atrasada/.test(reason)));
    assert.notEqual(quality.stage, 'SINAL_FORTE');
  });

  it('impede transformar chop ou range em sinal forte', () => {
    const quality = rankOpportunityQuality({
      analysis: baseAnalysis({
        setupType: 'CHOP_NO_TRADE',
        marketRegime: { dominantRegime: 'RANGE' },
        tradeContext: { tradeType: 'CHOP_NO_TRADE' }
      }),
      executionPlan: {
        direction: 'LONG',
        score: 90,
        route: { key: 'RANGE' },
        levels: { entry: 10, stopLoss: 9.5, takeProfit1: 11 },
        checks: { structuralTarget: true }
      },
      symbol: 'LINK/USDT'
    });

    assert.equal(quality.executionAllowed, false);
    assert.ok(quality.hardBlockers.some(reason => /Mercado lateral/.test(reason)));
  });

  it('permite scout reduzido em SETUP_BOM sem afrouxar entrada FULL', () => {
    const quality = {
      stage: 'SETUP_BOM',
      executionAllowed: false,
      rr: 1.2,
      levels: { entry: 10, stopLoss: 9.5, takeProfit1: 10.6 },
      hardBlockers: [],
      softBlockers: ['Timing pede tamanho menor ou mais confirmacao.']
    };

    assert.equal(evaluateQualityExecutionGate(quality, 'FULL').allowed, false);
    assert.equal(evaluateQualityExecutionGate(quality, 'SCOUT').allowed, true);
  });

  it('mantem scout bloqueado com hard blocker, protecao invalida ou RR abaixo de 1', () => {
    const baseQuality = {
      stage: 'SETUP_BOM',
      executionAllowed: false,
      rr: 1.2,
      levels: { entry: 10, stopLoss: 9.5, takeProfit1: 10.6 },
      hardBlockers: []
    };

    assert.equal(evaluateQualityExecutionGate({
      ...baseQuality,
      hardBlockers: ['Entrada atrasada.']
    }, 'SCOUT').allowed, false);
    assert.equal(evaluateQualityExecutionGate({
      ...baseQuality,
      levels: { entry: 10, stopLoss: 0, takeProfit1: 10.6 }
    }, 'SCOUT').allowed, false);
    assert.equal(evaluateQualityExecutionGate({
      ...baseQuality,
      rr: 0.95
    }, 'SCOUT').allowed, false);
  });
});
