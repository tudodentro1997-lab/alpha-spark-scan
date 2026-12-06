// ============================================================
// MÓDULO 9 — TELEGRAM ALERTS
// src/infrastructure/messaging/telegram.ts
// ============================================================
// Formata e envia alertas ricos com todos os detalhes do sinal.
// Inclui anti-spam: não reenvia o mesmo símbolo por 4 horas.
// ============================================================

import type { ScanResult } from "../../domain/Asset"

// Legacy server-only adapter. The disabled legacy scanner remains disabled.
async function sendMessage(text: string): Promise<void> {
  if (typeof window !== 'undefined' || typeof process === 'undefined') {
    throw new Error('Legacy Telegram is server-only')
  }
  const token = process.env.TELEGRAM_TOKEN
  const chatId = process.env.CHAT_ID
  if (!token || !chatId) throw new Error('Legacy Telegram is not configured')
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' }),
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    })
    const payload: unknown = await response.json()
    if (!response.ok || !payload || typeof payload !== 'object' || !('ok' in payload) || payload.ok !== true) {
      throw new Error('Message not accepted')
    }
  } catch {
    // Provider errors may contain the token in the request URL.
    throw new Error('Legacy Telegram delivery failed')
  }
}

// ---- Anti-spam: cooldown por símbolo ----
const recentAlerts = new Map<string, number>()
const COOLDOWN_MS = 4 * 60 * 60 * 1000  // 4 horas

function isOnCooldown(symbol: string): boolean {
  const last = recentAlerts.get(symbol)
  if (!last) return false
  return Date.now() - last < COOLDOWN_MS
}

// ---- Formatador de mensagem ----

function formatAlert(result: ScanResult): string {
  const { asset, precursor, trigger, risk, confluenceScore, label, reasons, futures } = result

  const emoji = label === "ELITE" ? "🚀" : "⚡"
  const labelText = label === "ELITE" ? "ELITE — Alta probabilidade" : "PRÉ-MOVIMENTO"

  const riskEmoji = risk.level === "LOW" ? "🟢" : risk.level === "MEDIUM" ? "🟡" : "🔴"

  const lines = [
    `${emoji} *${asset.symbol}* — ${labelText}`,
    ``,
    `💰 Preço: \`$${asset.price.toFixed(6)}\``,
    `📊 Score: *${confluenceScore}/100*`,
    `   ├ Precursores: ${precursor.total.toFixed(1)}/10`,
    `   └ Gatilhos: ${trigger.total.toFixed(1)}/10`,
    `${riskEmoji} Risco: ${risk.level}`,
    ``
  ]

  if (futures) {
    lines.push(`📈 *Futuros*`)
    lines.push(`   ├ OI: $${(futures.openInterest / 1_000_000).toFixed(1)}M`)
    lines.push(`   ├ Funding: ${(futures.fundingRate * 100).toFixed(4)}%`)
    lines.push(`   └ L/S Ratio: ${futures.longShortRatio.toFixed(2)}`)
    lines.push(``)
  }

  lines.push(`📋 *Sinais ativos*`)
  reasons.forEach(r => lines.push(`   ${r}`))

  lines.push(``)
  lines.push(`⏱ ${new Date().toLocaleTimeString("pt-BR")} — Binance`)

  return lines.join("\n")
}

// ---- Envio ----

export async function sendAlert(result: ScanResult): Promise<void> {
  const { symbol } = result.asset

  if (isOnCooldown(symbol)) {
    console.log(`[telegram] ${symbol} em cooldown, pulando.`)
    return
  }

  const message = formatAlert(result)

  try {
    await sendMessage(message)
    recentAlerts.set(symbol, Date.now())
    console.log(`[telegram] Alerta enviado: ${symbol} (score ${result.confluenceScore})`)
  } catch (err) {
    console.error(`[telegram] Erro ao enviar alerta:`, err)
  }
}

// ---- Resumo de ciclo ----

export async function sendScanSummary(results: ScanResult[], total: number): Promise<void> {
  if (results.length === 0) return

  const lines = [
    `📡 *Scan concluído* — ${new Date().toLocaleTimeString("pt-BR")}`,
    `${total} pares analisados | ${results.length} sinais encontrados`,
    ``
  ]

  results.slice(0, 5).forEach((r, i) => {
    const label = r.label === "ELITE" ? "🚀 ELITE" : "⚡ PRÉ"
    lines.push(`${i + 1}. ${label} *${r.asset.symbol}* — ${r.confluenceScore}/100`)
  })

  try {
    await sendMessage(lines.join("\n"))
  } catch (err) {
    console.error(`[telegram] Erro ao enviar resumo:`, err)
  }
}

// ---- Envio Genérico ----

export async function sendTelegramMessage(text: string): Promise<void> {
  try {
    await sendMessage(text)
  } catch (err) {
    console.error(`[telegram] Erro ao enviar mensagem genérica:`, err)
  }
}
