import test from 'node:test';
import assert from 'node:assert';
import { telegramService } from '../services/telegramService.js';
import logger from '../utils/logger.js';

// Helper para interceptar e validar requisições HTTP do Telegram
let mockFetchCalls = [];
let originalFetch = globalThis.fetch;

function setupMockFetch() {
  mockFetchCalls = [];
  globalThis.fetch = async (url, options) => {
    mockFetchCalls.push({ url, options });
    return {
      ok: true,
      status: 200,
      text: async () => '{"ok":true}'
    };
  };
}

function restoreMockFetch() {
  globalThis.fetch = originalFetch;
}

// Função utilitária para configurar temporariamente o Telegram
function withTelegramConfig(botToken, chatId, fn) {
  const oldToken = process.env.TELEGRAM_BOT_TOKEN;
  const oldChatId = process.env.TELEGRAM_CHAT_ID;
  
  if (botToken === undefined) {
    delete process.env.TELEGRAM_BOT_TOKEN;
  } else {
    process.env.TELEGRAM_BOT_TOKEN = botToken;
  }
  
  if (chatId === undefined) {
    delete process.env.TELEGRAM_CHAT_ID;
  } else {
    process.env.TELEGRAM_CHAT_ID = chatId;
  }
  
  try {
    return fn();
  } finally {
    if (oldToken === undefined) {
      delete process.env.TELEGRAM_BOT_TOKEN;
    } else {
      process.env.TELEGRAM_BOT_TOKEN = oldToken;
    }
    
    if (oldChatId === undefined) {
      delete process.env.TELEGRAM_CHAT_ID;
    } else {
      process.env.TELEGRAM_CHAT_ID = oldChatId;
    }
  }
}

test('telegramService - isEnabled detects configurations correctly', () => {
  withTelegramConfig(undefined, undefined, () => {
    assert.strictEqual(telegramService.isEnabled(), false);
  });

  withTelegramConfig('bot123', 'chat456', () => {
    assert.strictEqual(telegramService.isEnabled(), true);
  });
});

test('telegramService - notifyTradeOpen without visualReplaySvg calls sendMessage with HTML', async () => {
  setupMockFetch();
  
  try {
    await withTelegramConfig('bot123', 'chat456', async () => {
      await telegramService.notifyTradeOpen({
        symbol: 'BTCUSDT',
        type: 'LONG',
        entry: 60000,
        stopLoss: 59000,
        takeProfit: 63000,
        score: 85,
        mode: 'TEST'
      });

      // Aguarda o processamento assíncrono da fila e o delay de 150ms
      await new Promise(resolve => setTimeout(resolve, 300));
    });

    assert.strictEqual(mockFetchCalls.length, 1);
    assert.strictEqual(mockFetchCalls[0].url, 'https://api.telegram.org/botbot123/sendMessage');
    const body = JSON.parse(mockFetchCalls[0].options.body);
    assert.strictEqual(body.chat_id, 'chat456');
    assert.ok(body.text.includes('BTCUSDT'));
    assert.ok(body.text.includes('60000'));
    assert.ok(body.text.includes('[SIMULAÇÃO]'));
  } finally {
    restoreMockFetch();
  }
});

test('telegramService - sendMessageWithReceipt exposes Telegram confirmation metadata', async () => {
  setupMockFetch();
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    mockFetchCalls.push({ url, options });
    return {
      ok: true,
      status: 200,
      text: async () => '{"ok":true,"result":{"message_id":321}}'
    };
  };

  try {
    await withTelegramConfig('bot123', 'chat456', async () => {
      const receipt = await telegramService.sendMessageWithReceipt('<b>Plano liberado</b>');
      assert.deepStrictEqual(receipt, { delivered: true, messageId: 321, attempts: 1 });
    });
    assert.strictEqual(mockFetchCalls.length, 1);
  } finally {
    globalThis.fetch = previousFetch;
    restoreMockFetch();
  }
});

test('telegramService - preserves each confirmed Telegram message time without inventing missing dates', async () => {
  const previousFetch = globalThis.fetch;
  const previousToken = process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_BOT_TOKEN = 'bot123';
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    const result = body.chat_id === '71000001'
      ? { message_id: 1, date: 1760000000 }
      : body.chat_id === '71000002' ? { message_id: 2, date: 1760000002 } : { message_id: 3, date: -1 };
    return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, result }) };
  };
  try {
    const destinations = ['71000001', '71000002', '71000003'].map((chatId, index) => ({
      id: `date-test-${index}`, chatId, enabled: true, categories: ['radar_signals']
    }));
    const receipt = await telegramService.sendMessageWithReceipt('<b>Radar</b>', 'HTML', { category: 'radar_signals', destinations });
    assert.equal(receipt.delivered, true);
    assert.equal(receipt.destinations[0].messageSentAt, 1760000000000);
    assert.equal(receipt.destinations[1].messageSentAt, 1760000002000);
    assert.equal(Object.hasOwn(receipt.destinations[2], 'messageSentAt'), false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = previousToken;
  }
});

test('telegramService - legacy receipt carries Telegram message time when available', async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200,
    text: async () => '{"ok":true,"result":{"message_id":9,"date":1760000000}}' });
  try {
    await withTelegramConfig('bot123', 'chat456', async () => {
      const receipt = await telegramService.sendMessageWithReceipt('Teste');
      assert.equal(receipt.messageId, 9);
      assert.equal(receipt.messageSentAt, 1760000000000);
    });
  } finally { globalThis.fetch = previousFetch; }
});

test('telegramService - sendDocumentWithReceipt confirms the uploaded observation chart', async () => {
  setupMockFetch();
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    mockFetchCalls.push({ url, options });
    return { ok: true, status: 200, text: async () => '{"ok":true,"result":{"message_id":654}}' };
  };
  try {
    await withTelegramConfig('bot123', 'chat456', async () => {
      const receipt = await telegramService.sendDocumentWithReceipt('<svg></svg>', 'andros-radar-observation.svg', 'Radar observa');
      assert.deepStrictEqual(receipt, { delivered: true, messageId: 654, attempts: 1 });
    });
    assert.equal(mockFetchCalls[0].url, 'https://api.telegram.org/botbot123/sendDocument');
    assert.equal(mockFetchCalls[0].options.body.get('caption'), 'Radar observa');
    assert.equal(mockFetchCalls[0].options.body.get('document').type, 'image/svg+xml');
  } finally {
    globalThis.fetch = previousFetch;
    restoreMockFetch();
  }
});

test('telegramService - HTTP success without Telegram ok confirmation fails closed', async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => '{"ok":false,"description":"rejected"}' });
  try {
    await withTelegramConfig('bot123', 'chat456', async () => {
      const receipt = await telegramService.sendDocumentWithReceipt('<svg></svg>', 'chart.svg', 'caption');
      assert.deepStrictEqual(receipt, { delivered: false, reason: 'TELEGRAM_UNCONFIRMED_RESPONSE', attempts: 1 });
    });
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('telegramService - repeated 429 resolves the receipt at the bounded retry limit', async () => {
  let calls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    calls += 1;
    return { ok: false, status: 429, headers: { get: () => '0' }, text: async () => '{"ok":false}' };
  };
  try {
    await withTelegramConfig('bot123', 'chat456', async () => {
      const receipt = await telegramService.sendDocumentWithReceipt('<svg></svg>', 'chart.svg', 'caption');
      assert.deepStrictEqual(receipt, { delivered: false, reason: 'TELEGRAM_RETRY_LIMIT', attempts: 5 });
    });
    assert.equal(calls, 5);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('telegramService - retry logs redact a bot token echoed by a failed request', async () => {
  const previousFetch = globalThis.fetch;
  const previousSetTimeout = globalThis.setTimeout;
  const previousWarn = logger.warn;
  const warnings = [];
  globalThis.fetch = async () => {
    throw new Error('request failed at https://api.telegram.org/botbot-secret-marker/sendDocument');
  };
  globalThis.setTimeout = callback => { queueMicrotask(callback); return 0; };
  logger.warn = message => warnings.push(String(message));
  try {
    const receipt = await withTelegramConfig('bot-secret-marker', 'chat456', () =>
      telegramService.sendDocumentWithReceipt('<svg></svg>', 'chart.svg', 'caption'));
    assert.deepStrictEqual(receipt, { delivered: false, reason: 'TELEGRAM_NETWORK_UNAVAILABLE', attempts: 5 });
    assert.equal(warnings.length, 5);
    assert.doesNotMatch(warnings.join('\n'), /bot-secret-marker/);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.setTimeout = previousSetTimeout;
    logger.warn = previousWarn;
  }
});

test('telegramService - notifyTradeOpen with visualReplaySvg calls sendDocument with FormData and Blob', async () => {
  setupMockFetch();
  
  try {
    await withTelegramConfig('bot123', 'chat456', async () => {
      await telegramService.notifyTradeOpen({
        symbol: 'ETHUSDT',
        type: 'SHORT',
        entry: 3000,
        stopLoss: 3100,
        takeProfit: 2800,
        score: 92,
        mode: 'LIVE',
        visualReplaySvg: '<svg>mock-svg</svg>'
      });

      // Aguarda o processamento assíncrono da fila e o delay de 150ms
      await new Promise(resolve => setTimeout(resolve, 300));
    });

    assert.strictEqual(mockFetchCalls.length, 1);
    assert.strictEqual(mockFetchCalls[0].url, 'https://api.telegram.org/botbot123/sendDocument');
    
    const options = mockFetchCalls[0].options;
    assert.ok(options.body instanceof FormData);
    
    const formData = options.body;
    assert.strictEqual(formData.get('chat_id'), 'chat456');
    
    const caption = formData.get('caption');
    assert.ok(caption.includes('ETHUSDT'));
    assert.ok(caption.includes('3000'));
    assert.ok(!caption.includes('[SIMULAÇÃO]')); // Live mode
    
    const doc = formData.get('document');
    assert.ok(doc instanceof Blob);
    assert.strictEqual(doc.type, 'image/svg+xml');
  } finally {
    restoreMockFetch();
  }
});

test('telegramService - fans out one formatted alert and isolates a rejected destination', async () => {
  const previousFetch = globalThis.fetch;
  const previousInterval = process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS;
  process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS = '250';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, body });
    if (body.chat_id === '-1003000000002') {
      return { ok: false, status: 403, headers: { get: () => null }, text: async () => '{"ok":false}' };
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => `{"ok":true,"result":{"message_id":${calls.length}}}`
    };
  };
  try {
    await withTelegramConfig('bot123', undefined, async () => {
      const destinations = ['-1003000000001', '-1003000000002', '-1003000000003'].map((chatId, index) => ({
        id: `fanout-${Date.now()}-${index}`,
        name: `Destino ${index}`,
        chatId,
        enabled: true,
        categories: ['radar_signals']
      }));
      const receipt = await telegramService.sendMessageWithReceipt('<b>Radar Nexus</b>\nSinal BTCUSDT', 'HTML', {
        category: 'radar_signals', phase: 'RADAR_WATCH', destinations
      });
      assert.equal(receipt.delivered, false);
      assert.equal(receipt.partial, true);
      assert.equal(receipt.destinations.length, 3);
      assert.equal(receipt.destinations.filter(item => item.delivered).length, 2);
      assert.equal(receipt.destinations.find(item => item.destinationId === destinations[1].id).reason, 'TELEGRAM_HTTP_403');
      assert.equal(calls.length, 3);
      assert.ok(calls.every(call => call.body.text === '<b>Radar Nexus</b>\nSinal BTCUSDT'));
    });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousInterval === undefined) delete process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS;
    else process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS = previousInterval;
  }
});

test('telegramService - filters by category and retries HTTP 429 without affecting delivery receipts', async () => {
  const previousFetch = globalThis.fetch;
  const previousInterval = process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS;
  process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS = '250';
  const calls = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    calls.push(body.chat_id);
    if (body.chat_id === '-1004000000002') {
      return { ok: false, status: 429, headers: { get: name => name === 'retry-after' ? '0' : null }, text: async () => '{"ok":false}' };
    }
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{"ok":true,"result":{"message_id":10}}' };
  };
  try {
    await withTelegramConfig('bot123', undefined, async () => {
      const destinations = [
        { id: `reeval-${Date.now()}`, chatId: '-1004000000001', enabled: true, categories: ['radar_reevaluations'] },
        { id: `wrong-${Date.now()}`, chatId: '-1004000000003', enabled: true, categories: ['radar_signals'] }
      ];
      const sent = await telegramService.sendMessageWithReceipt('<b>Reavaliação</b>', 'HTML', {
        category: 'radar_reevaluations', destinations
      });
      assert.equal(sent.delivered, true);
      assert.deepEqual(calls, ['-1004000000001']);

      const retried = await telegramService.sendMessageWithReceipt('<b>Com limite</b>', 'HTML', {
        category: 'radar_reevaluations', destinations: [{
          id: `rate-${Date.now()}`, chatId: '-1004000000002', enabled: true, categories: ['radar_reevaluations']
        }]
      });
      assert.equal(retried.delivered, false);
      assert.equal(retried.destinations[0].attempts, 5);
      assert.equal(calls.filter(chatId => chatId === '-1004000000002').length, 5);
    });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousInterval === undefined) delete process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS;
    else process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS = previousInterval;
  }
});

test('telegramService - applies the minimum frequency per destination', async () => {
  const previousFetch = globalThis.fetch;
  const previousInterval = process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS;
  process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS = '250';
  const sentAt = [];
  globalThis.fetch = async () => {
    sentAt.push(Date.now());
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{"ok":true}' };
  };
  try {
    await withTelegramConfig('bot123', undefined, async () => {
      const destination = {
        id: `frequency-${Date.now()}`,
        chatId: '-1005000000001',
        enabled: true,
        categories: ['radar_signals']
      };
      const send = () => telegramService.sendMessageWithReceipt('Sinal', 'HTML', {
        category: 'radar_signals', destinations: [destination]
      });
      const receipts = await Promise.all([send(), send()]);
      assert.ok(receipts.every(receipt => receipt.delivered));
      assert.equal(sentAt.length, 2);
      assert.ok(sentAt[1] - sentAt[0] >= 230);
    });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousInterval === undefined) delete process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS;
    else process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS = previousInterval;
  }
});
