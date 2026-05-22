import test from 'node:test';
import assert from 'node:assert';
import { telegramService } from '../services/telegramService.js';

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
