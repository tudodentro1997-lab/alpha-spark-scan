// ============================================================
// MÓDULO 10 — SCANNER JOB
// src/jobs/scannerJob.ts
// ============================================================
// Loop principal do scanner. Roda a cada 5 minutos (alinhado
// ao fechamento das velas de 15m). Envia alertas individuais
// para ELITE/PRE_MOVIMENTO e um resumo de ciclo por hora.
// ============================================================

import { runScan } from "../application/scanService"
import { sendAlert, sendScanSummary } from "../infrastructure/messaging/telegram"

const SCAN_INTERVAL_MS = 5 * 60 * 1000   // 5 minutos
let scanCount = 0

export async function startScanner(): Promise<void> {
  console.warn("Legacy scannerJob desativado: use o scanner unificado do backend (/market/scan ou WebSocket).")
}

async function runScanCycle(): Promise<void> {
  scanCount++
  const start = Date.now()
  console.log(`\n[ciclo ${scanCount}] ${new Date().toLocaleString("pt-BR")}`)

  try {
    const results = await runScan()

    // Envia alertas individuais (ELITE primeiro, depois PRE_MOVIMENTO)
    const elites = results.filter(r => r.label === "ELITE")
    const preMovimentos = results.filter(r => r.label === "PRE_MOVIMENTO")

    for (const r of elites) {
      await sendAlert(r)
    }
    for (const r of preMovimentos) {
      await sendAlert(r)
    }

    // Resumo a cada 12 ciclos (~1 hora)
    if (scanCount % 12 === 0) {
      const totalProcessed = 80  // valor estimado, idealmente vem do runScan
      await sendScanSummary(results, totalProcessed)
    }

    const elapsed = ((Date.now() - start) / 1000).toFixed(1)
    console.log(`[ciclo ${scanCount}] Concluído em ${elapsed}s — ${elites.length} ELITE, ${preMovimentos.length} PRÉ-MOVIMENTO`)

  } catch (err) {
    console.error(`[ciclo ${scanCount}] Erro:`, err)
  }
}
