import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSignalWhatsappMessage,
  isValidWhatsappEntrySignal,
  normalizeWhatsappNumber,
  updateWhatsappAlertSettings
} from '../services/whatsappSignalService.js';
import { User } from '../models/User.js';

const validSignal = {
  symbol: 'BTC/USDT',
  rawSignal: 'LONG',
  signalStage: 'ENTRY',
  confidenceScore: 82,
  entryPrice: 65000,
  stopLoss: 64000,
  takeProfit1: 67000,
  takeProfit2: 69000,
  takeProfit3: 72000,
  setupQuality: 'PULLBACK_CONTINUATION'
};

describe('whatsappSignalService', () => {
  it('normaliza telefone brasileiro para formato E.164', () => {
    assert.equal(normalizeWhatsappNumber('(11) 99999-8888'), '+5511999998888');
    assert.equal(normalizeWhatsappNumber('+55 21 98888-7777'), '+5521988887777');
    assert.equal(normalizeWhatsappNumber('123'), '');
  });

  it('aceita apenas sinal direcional com score, entrada e stop', () => {
    assert.equal(isValidWhatsappEntrySignal(validSignal, { minStage: 'ENTRY', minScore: 70 }), true);
    assert.equal(isValidWhatsappEntrySignal({ ...validSignal, rawSignal: 'NO_TRADE' }, { minStage: 'ENTRY', minScore: 70 }), false);
    assert.equal(isValidWhatsappEntrySignal({ ...validSignal, stopLoss: null }, { minStage: 'ENTRY', minScore: 70 }), false);
    assert.equal(isValidWhatsappEntrySignal({ ...validSignal, confidenceScore: 60 }, { minStage: 'ENTRY', minScore: 70 }), false);
  });

  it('monta mensagem com ativo, entrada, stop e alvos', () => {
    const message = buildSignalWhatsappMessage(validSignal);
    assert.match(message, /BTC\/USDT/);
    assert.match(message, /Entrada: 65000\.00/);
    assert.match(message, /Stop loss: 64000\.00/);
    assert.match(message, /TP1: 67000\.00/);
  });

  it('agenda autoscan com intervalo minimo de 30 minutos ao ativar', async () => {
    const originalFindOne = User.findOne;
    const savedUser = {
      settings: {},
      save: async () => savedUser
    };
    User.findOne = () => Promise.resolve(savedUser);

    try {
      const before = Date.now();
      const settings = await updateWhatsappAlertSettings(
        { email: 'user@example.com', isAdmin: false },
        {
          enabled: true,
          phone: '11999998888',
          autoScan: {
            enabled: true,
            intervalMinutes: 5,
            market: 'futures',
            mode: 'safe'
          }
        }
      );
      const nextRunAt = new Date(settings.autoScan.nextRunAt).getTime();
      assert.equal(settings.autoScan.enabled, true);
      assert.equal(settings.autoScan.intervalMinutes, 30);
      assert.equal(settings.autoScan.market, 'spot');
      assert.ok(nextRunAt >= before + 29 * 60 * 1000);
    } finally {
      User.findOne = originalFindOne;
    }
  });
});
