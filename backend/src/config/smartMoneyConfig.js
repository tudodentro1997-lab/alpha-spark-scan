export const SMART_MONEY_CONFIG = {
  timeframes: ['1h', '4h', '1d', '1w'],
  dominantTimeframes: ['1d', '4h'],         // peso maior na direção
  equalLevel_tolerance: 0.003,              // 0.3% — topos/fundos "iguais"
  bosConfirmation_candles: 2,               // candles fechados acima/abaixo para confirmar BOS
  choch_minSwing: 0.015,                    // 1.5% de movimento mínimo para CHoCH válido
  ob_lookback: 100,                         // candles para buscar Order Blocks
  ob_invalidation: 'close_through',         // OB invalidada quando candle FECHA além dela
  ob_maxAge_candles: 200,                   // OB expira após N candles sem teste
  fvg_minSize: 0.002,                       // FVG mínimo de 0.2% do preço
  stopHunt_wickRatio: 2.0,                  // pavio ≥ 2x o corpo do candle
  stopHunt_volumeMultiplier: 1.5,           // volume ≥ 1.5x a média dos últimos 20
  volumeMA_period: 20,
  fundingRate_high: 0.0003,                 // 0.03% — acima disso = risco de dump
  fundingRate_low: -0.0003,                 // abaixo disso = risco de squeeze
  score_minEntry: 6.0,                      // abaixo disso = NO TRADE
  score_strongEntry: 8.0,
};
