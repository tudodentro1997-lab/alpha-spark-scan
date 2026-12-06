import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  formatExecutablePlanAlert,
  formatPlanNotExecutedAlert,
  formatRadarObservationAlert,
  formatRadarObservationCaption,
  formatRadarObservationSummaryAlert,
  formatRadarObservationUpdateAlert,
  getSignalTelegramDeliveries,
  notifyDueRadarObservationUpdates,
  notifyRadarObservation,
  notifyRadarObservationUpdate,
  notifyExecutablePlan,
} from '../services/signalTelegramAlertService.js';
import { createRadarObservationChartForAnalysis, registerRadarObservationCandles } from '../services/analysis/radarObservationChart.js';

const executableSignal = {
  symbol: 'LSK/USDT:USDT',
  marketType: 'futures',
  direction: 'LONG',
  executionTF: '5m',
  opportunityId: 'opportunity-lsk-1',
  signalId: 'signal-lsk-1',
  entryLow: 0.1381,
  entryHigh: 0.1385,
  entry: 0.13832,
  stopLoss: 0.1361,
  takeProfit1: 0.14197,
  takeProfit2: 0.1453,
  takeProfit3: 0.14863,
  riskReward: 1.65,
};

test('signal Telegram alert presents a complete plan without claiming an order', () => {
  const message = formatExecutablePlanAlert(executableSignal);
  assert.match(message, /ENTRADA LIBERADA/);
  assert.match(message, /0\.1381 – 0\.1385/);
  assert.match(message, /Stop Loss: <code>0\.1361<\/code>/);
  assert.match(message, /TP3: <code>0\.14863<\/code>/);
  assert.match(message, /ordem ainda será revalidada/);
  assert.doesNotMatch(message, /ordem confirmada/i);
});

test('Radar observation never pretends that entry, stop, or targets exist', () => {
  const message = formatRadarObservationAlert({
    symbol: 'LSK/USDT:USDT', marketType: 'futures', direction: 'LONG', price: 0.13049, timeframe: '15m'
  });
  assert.match(message, /ATIVO EM OBSERVAÇÃO/);
  assert.match(message, /Ainda não é uma entrada/);
  assert.match(message, /Cenário técnico acompanhado: LONG/);
});

test('Radar observation explains a directional bias and its next confirmation without releasing a plan', () => {
  const message = formatRadarObservationAlert({
    symbol: 'FIL/USDT:USDT',
    marketType: 'futures',
    price: 0.9467,
    observedAt: '2026-09-13T12:34:56.000Z',
    timeframe: '15m',
    radarObservation: { direction: 'SHORT', reasons: ['volatility_squeeze'] },
    executionPlan: {
      state: 'WATCHING',
      displayReasons: [{ label: 'Compressão de volatilidade' }],
      nextAction: 'Aguardar fechamento de 5m com expansão de volume.'
    }
  });

  assert.match(message, /Viés inicial observado: SHORT/);
  assert.match(message, /Compressão de volatilidade/);
  assert.match(message, /Aguardar fechamento de 5m/);
  assert.match(message, /Ainda não é uma entrada/);
  assert.doesNotMatch(message, /— <b>N\/D<\/b>/);
});

test('Radar signal and re-evaluation keep their original HTML and receive separate delivery categories', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-radar-destination-routing-'));
  const filePath = path.join(directory, 'deliveries.jsonl');
  const sent = [];
  const sendWithReceipt = async (...args) => {
    sent.push(args);
    return { delivered: true, messageId: sent.length, attempts: 1 };
  };
  const env = {
    NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED: 'true',
    NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED: 'true',
    NEXUS_TELEGRAM_RADAR_WATCH_UPDATES_ENABLED: 'true'
  };
  try {
    await notifyRadarObservation({
      symbol: 'ETH/USDT', marketType: 'spot', timeframe: '15m', price: 100,
      opportunityId: 'telegram-route-spot-1', radarObservation: { direction: 'LONG' }
    }, { filePath, env, refreshTicker: async () => null, sendWithReceipt });

    await notifyRadarObservationUpdate({
      deliveryIdentity: 'telegram-route-spot-1', opportunityId: 'telegram-route-spot-1',
      symbol: 'ETH/USDT', marketType: 'spot', timeframe: '15m', direction: 'LONG', referencePrice: 100
    }, { filePath, env, now: Date.now(), refreshTicker: async () => ({ last: 101 }), sendWithReceipt });

    assert.equal(sent.length, 2);
    assert.match(sent[0][0], /ATIVO EM OBSERVAÇÃO/);
    assert.equal(sent[0][1], 'HTML');
    assert.equal(sent[0][2].category, 'radar_signals');
    assert.equal(sent[0][2].phase, 'RADAR_WATCH');
    assert.match(sent[1][0], /ATUALIZAÇÃO DA OBSERVAÇÃO/);
    assert.equal(sent[1][2].category, 'radar_reevaluations');
    assert.equal(sent[1][2].phase, 'RADAR_WATCH_UPDATE');
    assert.ok(sent.every(call => typeof call[2].idempotencyKey === 'string' && call[2].idempotencyKey.length > 0));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Radar records confirmed per-destination message times even for a partial delivery', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-radar-receipt-times-'));
  const filePath = path.join(directory, 'deliveries.jsonl');
  try {
    await notifyRadarObservation({ symbol: 'BTC/USDT', marketType: 'spot', price: 100, opportunityId: 'time-fixture',
      direction: 'SHORT', executionPlan: { direction: 'LONG' } }, {
      filePath, now: 1760000000000, env: { NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED: 'true' },
      refreshTicker: async () => null,
      sendWithReceipt: async () => ({ delivered: false, partial: true, destinations: [
        { destinationId: 'user-1', delivered: true, messageId: 10, messageSentAt: 1760000001000 },
        { destinationId: 'user-2', delivered: true, messageId: 11, messageSentAt: 1760000002000 },
        { destinationId: 'user-3', delivered: false, messageSentAt: 1760000003000 }
      ] })
    });
    const [last] = getSignalTelegramDeliveries({ filePath }).slice(-1);
    assert.equal(last.status, 'FAILED');
    assert.equal(last.direction, 'SHORT');
    assert.equal(last.planDirection, 'LONG');
    assert.equal(last.communicatedDirection, 'SHORT');
    assert.deepStrictEqual(last.deliveryReceipts, [
      { destinationId: 'user-1', messageId: 10, messageSentAt: 1760000001000 },
      { destinationId: 'user-2', messageId: 11, messageSentAt: 1760000002000 }
    ]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Radar does not claim a direction was communicated when delivery fails', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-radar-failed-direction-'));
  const filePath = path.join(directory, 'deliveries.jsonl');
  try {
    await notifyRadarObservation({ symbol: 'BTC/USDT', direction: 'LONG', opportunityId: 'failure-fixture' }, {
      filePath, now: 1760000000000, env: { NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED: 'true' },
      refreshTicker: async () => null, sendWithReceipt: async () => ({ delivered: false })
    });
    const records = getSignalTelegramDeliveries({ filePath });
    assert.equal(records.at(-1).status, 'FAILED');
    assert.equal(records.at(-1).communicatedDirection, null);
    assert.equal(records[0].communicatedDirection, null);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Radar observation gives Portuguese setup context, blockers, score semantics, and no entry authority', () => {
  const message = formatRadarObservationAlert({
    symbol: 'BTC/USDT', exchangeSource: 'binance', marketType: 'futures', timeframe: '15m',
    price: 100, change24h: -2.5, score100: 74, qualityScore: 61, setupType: 'TREND_CONTINUATION',
    watcherState: 'WAIT_ACCEPTANCE', nextAction: 'Aguardar fechamento acima da resistência com volume.',
    executionBlockers: ['WAIT_FOR_CLOSED_CANDLE'],
    radarObservation: { direction: 'LONG', reasons: ['higher_lows', 'BUYER_VOLUME'] },
    executionPlan: { levels: { invalidation: 96 }, displayReasons: [{ label: 'Fundos ascendentes' }] }
  });
  assert.match(message, /Continuação/);
  assert.match(message, /Aguardando confirmação/);
  assert.match(message, /priorização, não probabilidade/);
  assert.match(message, /Pendências\/bloqueios/);
  assert.match(message, /Invalidação da hipótese \(não é stop\)/);
  assert.match(message, /não libera entrada/);
  assert.doesNotMatch(message, /Stop Loss:|Take Profit:|— <b>LONG<\/b>/);

  const caption = formatRadarObservationCaption({
    symbol: '<BTC>', marketType: 'futures', timeframe: '15m', price: 100,
    radarObservation: { direction: 'LONG' }, nextAction: 'Aguardar confirmação'
  });
  assert.match(caption, /&lt;BTC&gt;/);
  assert.match(caption, /não representa alvo, gatilho nem autorização/);
  assert.ok(caption.length < 1024);
});

test('Radar setup aliases that used to show Others become a clear Portuguese label', () => {
  const message = formatRadarObservationAlert({
    symbol: 'SOL/USDT', marketType: 'futures', price: 100, setupType: 'OTHERS',
    radarObservation: { direction: 'LONG' }
  });
  assert.match(message, /Outro tipo \(sem classificação\)/);
  assert.match(message, /Futuros/);
  assert.doesNotMatch(message, /\bOthers\b/);
});

test('Radar alert text and caption stay bounded with oversized external descriptions', () => {
  const longText = '<script>' + 'x'.repeat(10000);
  const signal = {
    symbol: longText, exchangeSource: longText, marketType: 'futures', timeframe: '15m',
    price: 100, nextAction: longText, score100: 75, qualityScore: 60,
    change24h: 2.5, volume24h: 500000,
    radarObservation: { direction: 'LONG', reasons: [longText, longText, longText] },
    executionPlan: { displayReasons: [{ label: longText }], blockers: [longText] }
  };
  const message = formatRadarObservationAlert(signal);
  const caption = formatRadarObservationCaption(signal);
  assert.ok(message.length < 4096);
  assert.ok(caption.length < 1024);
  assert.doesNotMatch(message, /<script>/);
  assert.match(message, /Volume 24h/);
});

test('Radar observation makes official and observed directional disagreement explicit', () => {
  const message = formatRadarObservationAlert({
    symbol: 'BTC/USDT', price: 100, direction: 'SHORT', officialDirection: 'SHORT',
    observationDirection: 'LONG', radarObservation: { direction: 'LONG' },
    nextAction: 'Executar agora'
  });
  assert.match(message, /Divergência direcional: análise oficial SHORT; hipótese observacional do Radar LONG/);
  assert.match(message, /Aguardar um aviso separado de entrada liberada/);
  assert.match(message, /não libera entrada/);

  const englishAction = formatRadarObservationAlert({
    symbol: 'BTC/USDT', radarObservation: { direction: 'LONG' }, nextAction: 'Enter now'
  });
  assert.match(englishAction, /Aguardar um aviso separado de entrada liberada/);
  assert.doesNotMatch(englishAction, /Enter now/);
});

test('Radar observation sends the observation SVG as a document with a bounded caption receipt', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-radar-telegram-image-'));
  const filePath = path.join(directory, 'deliveries.jsonl');
  const sends = [];
  const chartAnalysis = {};
  registerRadarObservationCandles(chartAnalysis, Array.from({ length: 20 }, (_, index) => {
    const open = 100 + index;
    return { open, close: open + 1, high: open + 2, low: open - 1 };
  }));
  const radarObservationChart = createRadarObservationChartForAnalysis(chartAnalysis, { direction: 'SHORT', symbol: 'ETH/USDT' });
  try {
    const result = await notifyRadarObservation({
      symbol: 'ETH/USDT', marketType: 'spot', timeframe: '1h', price: 2000,
      opportunityId: 'radar-svg-eth', observedAt: '2026-11-27T13:00:00.000Z',
      radarObservation: { direction: 'SHORT', score: 74 }, qualityScore: 68,
      change24h: -1.25, volume24h: 1200000,
      marketRegime: { dominantRegime: 'Tendência de baixa' },
      derivativesSnapshot: { openInterestUsd: 8500000, oiChangePct: 2.3 },
      timeframeConsensus: { m5: 'SHORT', m15: 'SHORT', h1: 'Aguardar' },
      radarObservationChart,
      visualReplaySvg: '<svg>ENTRY 2000 STOP LOSS 2100</svg>',
      nextAction: 'Aguardar fechamento abaixo do suporte.'
    }, {
      filePath,
      env: { NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED: 'true', NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED: 'true' },
      refreshTicker: async () => ({ last: 1990 }),
      sendDocumentWithReceipt: async (...args) => {
        sends.push(args);
        return { delivered: true, messageId: 456, attempts: 1 };
      }
    });
    assert.equal(result.sent, true);
    assert.equal(sends.length, 1);
    assert.equal(sends[0][1], 'andros-radar-observation.svg');
    assert.match(sends[0][0], /<svg/);
    assert.match(sends[0][2], /Preço observado/);
    assert.match(sends[0][2], /Cotação conferida ao enviar/);
    assert.match(sends[0][2], /Regime de mercado:/);
    assert.match(sends[0][2], /Interesse em aberto \(OI\)/);
    assert.match(sends[0][2], /Confluência entre períodos/);
    assert.ok(sends[0][2].length <= 1024);
    const delivery = getSignalTelegramDeliveries({ filePath }).at(-1);
    assert.equal(delivery.status, 'SENT');
    assert.equal(delivery.messageId, 456);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Radar never attaches the trade-plan replay in place of an observation chart', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-radar-no-replay-'));
  const sent = [];
  try {
    await notifyRadarObservation({
      symbol: 'ETH/USDT', price: 2000, opportunityId: 'radar-no-replay',
      direction: 'LONG', visualReplaySvg: '<svg>ENTRY STOP LOSS TARGET</svg>',
      radarObservationChart: { mimeType: 'image/svg+xml', content: '<svg onload="alert(1)"></svg>' }
    }, {
      filePath: path.join(directory, 'deliveries.jsonl'),
      env: { NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED: 'true', NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED: 'true' },
      refreshTicker: async () => null,
      sendWithReceipt: async message => { sent.push(message); return { delivered: true, messageId: 7, attempts: 1 }; },
      sendDocumentWithReceipt: async () => { throw new Error('TRADE_REPLAY_MUST_NOT_BE_SENT'); }
    });
    assert.equal(sent.length, 1);
    assert.doesNotMatch(sent[0], /<svg|ENTRY STOP LOSS TARGET/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Radar observation refreshes the public quote immediately before Telegram delivery', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-radar-telegram-'));
  const filePath = path.join(directory, 'deliveries.jsonl');
  let deliveredMessage = '';
  const calls = [];
  try {
    const result = await notifyRadarObservation({
      symbol: 'FIL/USDT:USDT',
      marketType: 'futures',
      exchangeSource: 'binance',
      price: 0.9467,
      observedAt: '2026-09-13T12:34:56.000Z',
      opportunityId: 'radar-fil-1'
    }, {
      filePath,
      env: {
        NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED: 'true',
        NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED: 'true'
      },
      refreshTicker: async (...args) => {
        calls.push(args);
        return { last: 0.9521 };
      },
      sendWithReceipt: async message => {
        deliveredMessage = message;
        return { delivered: true, messageId: 123, attempts: 1 };
      }
    });

    assert.equal(result.sent, true);
    assert.deepEqual(calls, [['FIL/USDT:USDT', 'binance', 'futures']]);
    assert.match(deliveredMessage, /Preço no momento da observação: <code>0\.9467<\/code>/);
    assert.match(deliveredMessage, /Cotação conferida no envio: <code>0\.9521<\/code>/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Radar observation update explains a SHORT move without presenting it as a trade result', () => {
  const message = formatRadarObservationUpdateAlert({
    symbol: 'FIL/USDT:USDT',
    marketType: 'futures',
    timeframe: '15m',
    direction: 'SHORT',
    referencePrice: 0.9467,
    currentPrice: 0.9145,
    originalAlertAt: '2026-09-13T12:00:00.000Z',
    currentPriceAt: '2026-09-13T12:30:00.000Z'
  });

  assert.match(message, /Aviso original enviado às/);
  assert.match(message, /Tempo desde o aviso: <b>30 min<\/b>/);
  assert.match(message, /↓ -3,40%/);
  assert.match(message, /a favor do cenário SHORT/);
  assert.match(message, /Não confirma entrada, Stop Loss ou Take Profit/);
});

test('Radar sends one deduplicated update thirty minutes after the delivered observation', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-radar-telegram-follow-up-'));
  const filePath = path.join(directory, 'deliveries.jsonl');
  const startedAt = Date.UTC(2026, 8, 13, 12, 0, 0);
  const messages = [];
  const env = {
    NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED: 'true',
    NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED: 'true',
    NEXUS_TELEGRAM_RADAR_WATCH_UPDATES_ENABLED: 'true'
  };
  const sendWithReceipt = async message => {
    messages.push(message);
    return { delivered: true, messageId: messages.length, attempts: 1 };
  };

  try {
    const observation = await notifyRadarObservation({
      symbol: 'FIL/USDT:USDT',
      marketType: 'futures',
      exchangeSource: 'binance',
      direction: 'LONG',
      timeframe: '15m',
      price: 100,
      observedAt: new Date(startedAt).toISOString(),
      opportunityId: 'radar-follow-up-fil'
    }, {
      filePath,
      env,
      now: startedAt,
      refreshTicker: async () => ({ last: 100 }),
      sendWithReceipt
    });

    assert.equal(observation.sent, true);
    const update = await notifyDueRadarObservationUpdates({
      filePath,
      env,
      now: startedAt + (30 * 60 * 1000),
      refreshTicker: async () => ({ last: 105 }),
      sendWithReceipt
    });

    assert.equal(update.sent, 1);
    assert.equal(messages.length, 2);
    assert.match(messages[1], /ATUALIZAÇÃO DA OBSERVAÇÃO/);
    assert.match(messages[1], /Aviso original enviado às/);
    assert.match(messages[1], /↑ \+5,00%/);
    assert.match(messages[1], /a favor do cenário LONG/);

    const deliveries = getSignalTelegramDeliveries({ filePath });
    const sentUpdate = deliveries.find(record => record.phase === 'RADAR_WATCH_UPDATE' && record.status === 'SENT');
    assert.equal(sentUpdate.referencePrice, 100);
    assert.equal(sentUpdate.currentPrice, 105);
    assert.equal(sentUpdate.rawPriceChangePct, 5);
    assert.equal(sentUpdate.movementAlignment, 'ALIGNED');

    const duplicate = await notifyDueRadarObservationUpdates({
      filePath,
      env,
      now: startedAt + (31 * 60 * 1000),
      refreshTicker: async () => ({ last: 106 }),
      sendWithReceipt
    });
    assert.equal(duplicate.sent, 0);
    assert.equal(messages.length, 2);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Radar sends one retrospective 7-to-3 summary after ten delivered observation updates', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-radar-summary-'));
  const filePath = path.join(directory, 'deliveries.jsonl');
  const startedAt = Date.UTC(2026, 8, 14, 12, 0, 0);
  const messages = [];
  const env = {
    NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED: 'true',
    NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED: 'true',
    NEXUS_TELEGRAM_RADAR_WATCH_UPDATES_ENABLED: 'true',
    NEXUS_TELEGRAM_RADAR_WATCH_SUMMARIES_ENABLED: 'true'
  };
  const sendWithReceipt = async message => {
    messages.push(message);
    return { delivered: true, messageId: messages.length, attempts: 1 };
  };

  try {
    for (let index = 0; index < 10; index += 1) {
      const symbol = 'ASSET' + index + '/USDT';
      const observation = await notifyRadarObservation({
        symbol,
        marketType: 'futures',
        exchangeSource: 'binance',
        direction: 'LONG',
        timeframe: '15m',
        price: 100,
        observedAt: new Date(startedAt + index * 1000).toISOString(),
        opportunityId: 'radar-summary-' + index
      }, {
        filePath,
        env,
        now: startedAt + index * 1000,
        refreshTicker: async () => ({ last: 100 }),
        sendWithReceipt
      });
      assert.equal(observation.sent, true);
    }

    const firstNine = await notifyDueRadarObservationUpdates({
      filePath,
      env,
      now: startedAt + (30 * 60 * 1000) + 20000,
      limit: 9,
      refreshTicker: async symbol => {
        const index = Number(symbol.match(/ASSET(\d+)/)?.[1]);
        return { last: index < 7 ? 101 : 99 };
      },
      sendWithReceipt
    });
    assert.equal(firstNine.sent, 9);
    assert.equal(firstNine.summarySent, false);
    assert.equal(messages.length, 19);

    const tenth = await notifyDueRadarObservationUpdates({
      filePath,
      env,
      now: startedAt + (30 * 60 * 1000) + 20000,
      limit: 1,
      refreshTicker: async symbol => {
        const index = Number(symbol.match(/ASSET(\d+)/)?.[1]);
        return { last: index < 7 ? 101 : 99 };
      },
      sendWithReceipt
    });

    assert.equal(tenth.sent, 1);
    assert.equal(tenth.summarySent, true);
    assert.deepEqual(tenth.summaryCounts, { aligned: 7, contrary: 3, neutral: 0, unknown: 0 });
    assert.equal(messages.length, 21);
    assert.match(messages[20], /RESUMO DE 10 OBSERVAÇÕES/);
    assert.match(messages[20], /A favor do cenário observado: <b>7<\/b>/);
    assert.match(messages[20], /Contra o cenário observado: <b>3<\/b>/);
    assert.match(messages[20], /Não é taxa de acerto/);

    const records = getSignalTelegramDeliveries({ filePath });
    const summary = records.find(record => record.phase === 'RADAR_WATCH_BATCH_SUMMARY' && record.status === 'SENT');
    assert.ok(summary);
    assert.equal(summary.summaryUpdateKeys.length, 10);
    assert.deepEqual(summary.summaryCounts, { aligned: 7, contrary: 3, neutral: 0, unknown: 0 });

    const duplicateSummary = await notifyDueRadarObservationUpdates({
      filePath,
      env,
      now: startedAt + (31 * 60 * 1000),
      refreshTicker: async () => ({ last: 102 }),
      sendWithReceipt
    });
    assert.equal(duplicateSummary.summarySent, false);
    assert.equal(messages.length, 21);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Radar observation summary keeps directionless and neutral results in separate counts', () => {
  const message = formatRadarObservationSummaryAlert({
    summaryTotal: 10,
    summaryCounts: { aligned: 6, contrary: 2, neutral: 1, unknown: 1 }
  });
  assert.match(message, /A favor do cenário observado: <b>6<\/b>/);
  assert.match(message, /Contra o cenário observado: <b>2<\/b>/);
  assert.match(message, /Sem variação relevante: <b>1<\/b>/);
  assert.match(message, /Direção indefinida: <b>1<\/b>/);
});

test('observation-only mode refuses executable-plan Telegram delivery without dispatching', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-signal-telegram-'));
  const filePath = path.join(directory, 'deliveries.jsonl');
  let sends = 0;
  try {
    const options = {
      filePath,
      env: {
        NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED: 'true',
        NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED: 'true',
      },
      sendWithReceipt: async () => {
        sends += 1;
        return { delivered: true, messageId: 90210, attempts: 1 };
      },
    };
    const first = await notifyExecutablePlan(executableSignal, options);
    const duplicate = await notifyExecutablePlan(executableSignal, options);

    assert.deepEqual(first, { sent: false, reason: 'OBSERVATION_ONLY' });
    assert.deepEqual(duplicate, { sent: false, reason: 'OBSERVATION_ONLY' });
    assert.equal(sends, 0);
    assert.deepEqual(getSignalTelegramDeliveries({ filePath }), []);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('not-executed alert says no order was opened and tells the user not to chase', () => {
  const message = formatPlanNotExecutedAlert(executableSignal, 'O preço saiu da zona de entrada.');
  assert.match(message, /Nenhuma ordem foi aberta/);
  assert.match(message, /não persiga/i);
});
