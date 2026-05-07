/**
 * ═══════════════════════════════════════════════════════
 *   TELEGRAM NOTIFICATION SERVICE — Alpha Spark BEBEL
 *   API Gratuita. Zero custo.
 *   Setup: criar bot no @BotFather e adicionar ao .env:
 *     TELEGRAM_BOT_TOKEN=xxxx
 *     TELEGRAM_CHAT_ID=xxxx
 * ═══════════════════════════════════════════════════════
 */

import logger from '../utils/logger.js';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID   = process.env.TELEGRAM_CHAT_ID;
const BASE_URL  = BOT_TOKEN ? `https://api.telegram.org/bot${BOT_TOKEN}` : null;

// ── Verifica se o Telegram está configurado ────────────
function isEnabled() {
  if (!BOT_TOKEN || !CHAT_ID) {
    return false;
  }
  return true;
}

// ── Envio base ─────────────────────────────────────────
async function sendMessage(text, parseMode = 'HTML') {
  if (!isEnabled()) return; // Silencioso se não configurado

  try {
    const res = await fetch(`${BASE_URL}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        text,
        parse_mode: parseMode,
        disable_web_page_preview: true,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      logger.warn(`[TELEGRAM] Falha ao enviar mensagem: ${err}`);
    }
  } catch (e) {
    logger.warn(`[TELEGRAM] Erro de rede: ${e.message}`);
  }
}

// ── Notificações de Trade ──────────────────────────────

/**
 * Trade aberto pelo BEBEL
 */
export async function notifyTradeOpen({ symbol, type, entry, stopLoss, takeProfit, score, mode }) {
  const emoji = type === 'LONG' ? '🟢' : '🔴';
  const modeTag = mode === 'TEST' ? ' <i>[SIMULAÇÃO]</i>' : '';

  await sendMessage(
    `${emoji} <b>BEBEL — Trade Aberto${modeTag}</b>\n\n` +
    `📌 <b>${symbol}</b> — ${type}\n` +
    `💰 Entrada: <code>${parseFloat(entry).toFixed(4)}</code>\n` +
    `🛡️ Stop Loss: <code>${parseFloat(stopLoss).toFixed(4)}</code>\n` +
    `🎯 Take Profit: <code>${parseFloat(takeProfit).toFixed(4)}</code>\n` +
    `⭐ Score: <b>${score}/100</b>\n` +
    `🕐 ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
  );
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
    `${emoji} <b>BEBEL — Trade Fechado${modeTag}</b>\n\n` +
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
    `O BEBEL foi pausado automaticamente.\n\n` +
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
    `⚠️ <b>Erro Crítico — BEBEL</b>\n\n` +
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
};
