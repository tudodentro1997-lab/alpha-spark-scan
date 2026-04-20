// ============================================================
// MÓDULO 1 — DOMAIN TYPES
// src/domain/Asset.ts
// ============================================================
// Expande o domínio para suportar histórico de candles,
// métricas de futuros (OI, funding) e o novo sistema de score.
// ============================================================

export interface Candle {
  openTime: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  closeTime: number
}

export interface Asset {
  symbol: string
  price: number
  volume24h: number
  liquidity: number
  fdv: number
  chain: string
  pairAddress: string
}

export interface AssetWithCandles extends Asset {
  candles15m: Candle[]   // últimos 50 candles de 15 minutos
  candles1h: Candle[]    // últimos 50 candles de 1 hora
}

export interface FuturesData {
  symbol: string
  openInterest: number          // OI atual em USD
  openInterestPrev4h: number    // OI 4 horas atrás
  fundingRate: number           // taxa atual de funding
  longShortRatio: number        // ratio longs/shorts (se disponível)
}

// ---- Sub-scores ----

export interface PrecursorScore {
  bbSqueeze: boolean           // Bollinger Band comprimido
  priceCoiling: boolean        // range estreitando
  volAccumulating: boolean     // volume crescendo gradualmente
  oiRisingPriceFlat: boolean   // OI subindo, preço flat
  fundingNeutralOrNeg: boolean // funding baixo/negativo
  total: number                // soma ponderada (0–10)
}

export interface TriggerScore {
  emaCrossConfirmed: boolean   // EMA cross com vol 1.5x acima da média
  rsiExitOversold: boolean     // RSI cruzando 30→40
  macdHistogramTurning: boolean // histogram virando positivo
  obvDivergence: boolean       // OBV divergindo positivamente
  breakoutConfirmed: boolean   // fechamento acima da resistência
  total: number                // soma ponderada (0–10)
}

export interface RiskFlags {
  lowLiquidity: boolean
  isolatedVolumeSpike: boolean // vol spike sem acumulação anterior
  inDowntrend: boolean         // EMA 1h ainda bearish
  level: "LOW" | "MEDIUM" | "HIGH"
  score: number
}

export interface ScanResult {
  asset: AssetWithCandles
  futures?: FuturesData
  precursor: PrecursorScore
  trigger: TriggerScore
  risk: RiskFlags
  confluenceScore: number      // score final combinado (0–100)
  label: "ELITE" | "PRE_MOVIMENTO" | "WATCHING" | "NEUTRO"
  shouldSend: boolean
  reasons: string[]            // lista legível dos sinais ativos
  timestamp: number
}
