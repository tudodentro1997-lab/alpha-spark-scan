export const SMART_MONEY_CONFIG = {
  timeframes: ['15m', '1h', '4h'],
  dominantTimeframes: ['4h', '1h'],         // peso maior na direção
  equalLevel_tolerance: 0.003,              // 0.3% — topos/fundos "iguais"
  bosConfirmation_candles: 1,               // 1 candle para não atrasar a entrada
  
  // Dinâmica baseada em Volatilidade (ATR)
  choch_atrMultiplier: 1.2,                 // CHoCH mínimo = 1.2x ATR
  fvg_atrMultiplier: 0.5,                   // FVG mínimo = 0.5x ATR
  maxDistanceFromEMA: 1.5,                  // Anti-FOMO: Preço não pode estar > 1.5x ATR longe da EMA 50
  
  ob_lookback: 150,                         // buscar OBs mais relevantes
  ob_invalidation: 'close_through',
  ob_maxAge_candles: 120,                   // expira após 120 candles (dinâmico no 4H)
  
  stopHunt_wickRatio: 2.0,                  // pavio ≥ 2x o corpo
  stopHunt_volumeMultiplier: 1.5,           // volume ≥ 1.5x a média
  volumeMA_period: 20,
  
  fundingRate_high: 0.0003,                 // penalidade para longs (risco de dump)
  fundingRate_low: -0.0003,                 // penalidade para shorts (risco de squeeze)
  
  // Regras Institucionais OBRIGATÓRIAS
  require_liquidity_event: 'preferred',     // 'true' = obrigatório, 'preferred' = bônus na confiança
  
  // Premium / Discount baseado em Fib (0 - 62%)
  premium_discount_fib: 0.62,
};
