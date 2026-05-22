/**
 * ═══════════════════════════════════════════════════════
 *   TELEGRAM NOTIFICATION SERVICE — Alpha Spark NEXUS
 *   API Gratuita. Zero custo.
 *   Setup: criar bot no @BotFather e adicionar ao .env:
 *     TELEGRAM_BOT_TOKEN=xxxx
 *     TELEGRAM_CHAT_ID=xxxx
 * ═══════════════════════════════════════════════════════
 */

import logger from '../utils/logger.js';

// ── Getters Dinâmicos para suportar reconfiguração em runtime ────────────
const getBotToken = () => process.env.TELEGRAM_BOT_TOKEN;
const getChatId = () => process.env.TELEGRAM_CHAT_ID;
const getBaseUrl = () => {
  const token = getBotToken();
  return token ? `https://api.telegram.org/bot${token}` : null;
};

// ── Verifica se o Telegram está configurado ────────────
function isEnabled() {
  if (!getBotToken() || !getChatId()) {
    return false;
  }
  return true;
}

// ── Fila e Controle de Rate Limit (HTTP 429 Blindagem) ────────
const messageQueue = [];
let isProcessingQueue = false;

async function processQueue() {
  if (isProcessingQueue || messageQueue.length === 0) return;
  isProcessingQueue = true;

  while (messageQueue.length > 0) {
    const task = messageQueue[0];
    let success = false;
    let attempts = 0;
    const maxAttempts = 5;
    let delay = 1500; // Recuo exponencial base de 1.5s

    while (!success && attempts < maxAttempts) {
      if (!isEnabled()) {
        messageQueue.shift();
        break;
      }
      try {
        let res;
        const chatId = getChatId();
        const baseUrl = getBaseUrl();
        if (task.type === 'document') {
          const formData = new FormData();
          formData.append('chat_id', chatId);
          const blob = new Blob([task.document], { type: 'image/svg+xml' });
          formData.append('document', blob, task.filename || 'replay.svg');
          if (task.caption) {
            formData.append('caption', task.caption);
            formData.append('parse_mode', task.parseMode || 'HTML');
          }
          res = await fetch(`${baseUrl}/sendDocument`, {
            method: 'POST',
            body: formData,
          });
        } else {
          res = await fetch(`${baseUrl}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: task.text,
              parse_mode: task.parseMode,
              disable_web_page_preview: true,
            }),
          });
        }

        if (res.ok) {
          success = true;
          messageQueue.shift(); // Remove somente após confirmação da API
          // Intervalo de segurança intradiário para manter chamadas sob controle (máx 6.6 msgs/seg)
          await new Promise(resolve => setTimeout(resolve, 150));
        } else if (res.status === 429) {
          attempts++;
          const retryAfter = res.headers.get('retry-after');
          const waitTime = retryAfter ? (parseInt(retryAfter) * 1000) + 500 : delay;
          logger.warn(`[TELEGRAM] Rate limit ativo (HTTP 429). Aguardando ${waitTime}ms antes da tentativa ${attempts}/${maxAttempts}...`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          delay *= 2;
        } else {
          // Erros fatais (ex: canal incorreto ou bot desativado) -> descarta para evitar loop
          const err = await res.text();
          logger.error(`[TELEGRAM] Erro fatal de entrega (HTTP ${res.status}): ${err}`);
          messageQueue.shift();
          break;
        }
      } catch (e) {
        attempts++;
        logger.warn(`[TELEGRAM] Instabilidade de rede (Tentativa ${attempts}/${maxAttempts}): ${e.message}`);
        if (attempts >= maxAttempts) {
          messageQueue.shift(); // Remover para evitar gargalo total da fila se internet cair por muito tempo
        } else {
          await new Promise(resolve => setTimeout(resolve, delay));
          delay *= 2;
        }
      }
    }
  }

  isProcessingQueue = false;
}

// ── Envio base enriquecido com Fila Assíncrona ──────────
async function sendMessage(text, parseMode = 'HTML') {
  if (!isEnabled()) return; // Silencioso se não configurado
  messageQueue.push({ text, parseMode });
  processQueue().catch(err => logger.error(`[TELEGRAM] Erro crítico na fila: ${err.message}`));
}

async function sendDocument(document, filename, caption = '', parseMode = 'HTML') {
  if (!isEnabled()) return; // Silencioso se não configurado
  messageQueue.push({ type: 'document', document, filename, caption, parseMode });
  processQueue().catch(err => logger.error(`[TELEGRAM] Erro crítico na fila: ${err.message}`));
}

// ── Notificações de Trade ──────────────────────────────

/**
 * Trade aberto pelo NEXUS
 */
export async function notifyTradeOpen({ symbol, type, entry, stopLoss, takeProfit, score, mode, visualReplaySvg }) {
  const emoji = type === 'LONG' ? '🟢' : '🔴';
  const modeTag = mode === 'TEST' ? ' <i>[SIMULAÇÃO]</i>' : '';

  const captionText = `${emoji} <b>NEXUS — Trade Aberto${modeTag}</b>\n\n` +
    `📌 <b>${symbol}</b> — ${type}\n` +
    `💰 Entrada: <code>${parseFloat(entry).toFixed(4)}</code>\n` +
    `🛡️ Stop Loss: <code>${parseFloat(stopLoss).toFixed(4)}</code>\n` +
    `🎯 Take Profit: <code>${parseFloat(takeProfit).toFixed(4)}</code>\n` +
    `⭐ Score: <b>${score}/100</b>\n` +
    `🕐 ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`;

  if (visualReplaySvg) {
    await sendDocument(visualReplaySvg, 'replay.svg', captionText);
  } else {
    await sendMessage(captionText);
  }
}

/**
 * Trade fechado
 */
export async function notifyTradeClose({ symbol, type, pnl, entryPrice, closePrice, mode }) {
  const pnlValue = parseFloat(pnl || 0);
  const emoji = pnlValue >= 0 ? '✅' : '❌';
  const pnlText = pnlValue >= 0 ? `+$${pnlValue.toFixed(2)}` : `-$${Math.abs(pnlValue).toFixed(2)}`;
  const modeTag = mode === 'TEST' ? ' <i>[SIMULAÇÃO]</i>' : '';

  await sendMessage(
    `${emoji} <b>NEXUS — Trade Fechado${modeTag}</b>\n\n` +
    `📌 <b>${symbol}</b> — ${type}\n` +
    `📈 Entrada: <code>${parseFloat(entryPrice).toFixed(4)}</code>\n` +
    `📉 Fechamento: <code>${parseFloat(closePrice || 0).toFixed(4)}</code>\n` +
    `💵 PnL Real: <b>${pnlText}</b>\n` +
    `🕐 ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
  );
}

/**
 * Breakeven movido
 */
export async function notifyBreakeven({ symbol, newStop }) {
  await sendMessage(
    `🛡️ <b>Breakeven Ativado — ${symbol}</b>\n\n` +
    `Stop movido para entrada: <code>${parseFloat(newStop).toFixed(4)}</code>\n` +
    `Posição protegida contra perda. 🔒`
  );
}

/**
 * Parcial (Take Profit Parcial)
 */
export async function notifyPartial({ symbol, amount, pnl }) {
  await sendMessage(
    `💰 <b>Parcial Realizada — ${symbol}</b>\n\n` +
    `Lucro capturado: <b>+$${parseFloat(pnl).toFixed(2)}</b>\n` +
    `Posição reduzida. 🛡️`
  );
}

/**
 * Trailing stop atualizado
 */
export async function notifyTrailingStop({ symbol, newStop, pnlR }) {
  await sendMessage(
    `👣 <b>Trailing Stop — ${symbol}</b>\n\n` +
    `Novo Stop: <code>${parseFloat(newStop).toFixed(4)}</code>\n` +
    `Lucro travado: <b>~${pnlR.toFixed(1)}R</b> ✅`
  );
}

/**
 * Circuit Breaker ativado (Daily Loss Limit)
 */
export async function notifyCircuitBreaker({ dailyLoss, limitPct }) {
  await sendMessage(
    `🚨 <b>CIRCUIT BREAKER ATIVADO</b>\n\n` +
    `O NEXUS foi pausado automaticamente.\n\n` +
    `📉 Perda do dia: <b>$${Math.abs(dailyLoss).toFixed(2)}</b>\n` +
    `🔴 Limite configurado: <b>${limitPct}% da conta</b>\n\n` +
    `O bot retomará automaticamente amanhã às 00:00 UTC.\n` +
    `Para reativar manualmente, acesse o painel de configurações.`
  );
}

/**
 * Erro crítico de execução
 */
export async function notifyError({ symbol, error }) {
  await sendMessage(
    `⚠️ <b>Erro Crítico — NEXUS</b>\n\n` +
    `Símbolo: <code>${symbol || 'N/A'}</code>\n` +
    `Erro: <code>${String(error).substring(0, 200)}</code>\n` +
    `🕐 ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
  );
}

/**
 * Sinal elite encontrado pelo scanner (sem trade — só alerta)
 */
export async function notifyEliteSignal({ symbol, type, score, entry, rr }) {
  const emoji = type === 'LONG' ? '📈' : '📉';
  await sendMessage(
    `${emoji} <b>Sinal Elite Detectado</b>\n\n` +
    `📌 <b>${symbol}</b> — ${type}\n` +
    `⭐ Score: <b>${score}/100</b>\n` +
    `💰 Entrada estimada: <code>${parseFloat(entry || 0).toFixed(4)}</code>\n` +
    `📊 R:R estimado: <b>${parseFloat(rr || 0).toFixed(2)}x</b>`
  );
}

/**
 * Heartbeat diário (status do bot)
 */
export async function notifyDailyStatus({ tradesOpen, dailyPnl, nextScan }) {
  const pnlEmoji = dailyPnl >= 0 ? '📈' : '📉';
  await sendMessage(
    `🤖 <b>Status Diário — Alpha Spark</b>\n\n` +
    `${pnlEmoji} PnL do dia: <b>${dailyPnl >= 0 ? '+' : ''}$${parseFloat(dailyPnl).toFixed(2)}</b>\n` +
    `📊 Posições abertas: <b>${tradesOpen}</b>\n` +
    `⏰ Próxima varredura: <b>${nextScan}</b>\n\n` +
    `<i>Alpha Spark Scan — Operacional ✅</i>`
  );
}

export const telegramService = {
  notifyTradeOpen,
  notifyTradeClose,
  notifyPartial,
  notifyBreakeven,
  notifyTrailingStop,
  notifyCircuitBreaker,
  notifyError,
  notifyEliteSignal,
  notifyDailyStatus,
  isEnabled,
  sendMessage,
  sendDocument,
};
