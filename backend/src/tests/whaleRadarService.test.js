import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateLiquidationDistance,
  calculateWhalePressure,
  classifyLiquidationRisk,
  classifyWhaleSize,
  detectWhalePositionChange,
  normalizeHyperliquidPosition
} from '../services/WhaleRadarService.js';

describe('WhaleRadarService', () => {
  it('normaliza uma posição Hyperliquid real sem inventar campos', () => {
    const position = normalizeHyperliquidPosition({ position: {
      coin: 'BTC', szi: '-2', entryPx: '60000', markPx: '62000', liquidationPx: '64000', leverage: { value: '20' }, unrealizedPnl: '-4000', marginUsed: '6200'
    } }, '0x0000000000000000000000000000000000000001', 'Whale 001', 1_000);
    assert.equal(position.side, 'SHORT');
    assert.equal(position.positionValueUsd, 124000);
    assert.equal(position.liquidationDistancePct, 3.2258);
    assert.equal(position.source, 'hyperliquid');
    assert.equal(position.isReal, true);
  });

  it('trata ausência de liquidação como desconhecida', () => {
    assert.equal(calculateLiquidationDistance(100, null), null);
    assert.equal(classifyLiquidationRisk(null), 'UNKNOWN');
  });

  it('classifica tamanho, risco e mudança material sem alertar microvariação', () => {
    assert.equal(classifyWhaleSize(100_000_000), 'CRITICAL');
    assert.equal(classifyLiquidationRisk(1.5), 'VERY_HIGH');
    const previous = { side: 'LONG', positionValueUsd: 10_000_000, liquidationDistancePct: 8 };
    assert.equal(detectWhalePositionChange(previous, { ...previous, positionValueUsd: 10_500_000 }), null);
    assert.equal(detectWhalePositionChange(previous, { ...previous, positionValueUsd: 11_000_000 }), 'INCREASE_POSITION');
    assert.equal(detectWhalePositionChange(previous, { ...previous, side: 'SHORT' }), 'FLIP_POSITION');
    assert.equal(detectWhalePositionChange(previous, null), 'CLOSE_POSITION');
  });

  it('calcula pressão como contexto, não como probabilidade de trade', () => {
    const pressure = calculateWhalePressure({ positionValueUsd: 120_000_000, leverage: 40, liquidationDistancePct: 1.2 }, { openInterestUsd: 1, oiChangePct: 7, fundingRate: 0.001 });
    assert.equal(pressure.score, 100);
    assert.equal(pressure.level, 'VERY_HIGH');
    assert.ok(pressure.drivers.length > 0);
  });
});
