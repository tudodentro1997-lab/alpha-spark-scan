# Pipeline da Analise Manual

## Fluxo comprovado

```mermaid
flowchart TD
  A[GET /api/market/analyze] --> B[auth, rate limit e credito]
  B --> C[normalizeMarketForUser]
  C --> D[busca ticker e OHLCV]
  D --> E[analyzeAsset para 5m, 15m, 1h, 4h e 1d]
  E --> F[decisionEngine]
  F --> G[smartMoney.getAiSignal e plano]
  G --> H[regime, timing, score calibrado e blockers]
  H --> I[manualEntryVerdict]
  I --> J[hybrid trigger apenas explicativo]
  J --> K[adaptador tradicional, quando aplicavel]
  K --> L[resposta multi-timeframe]
```

## Autoridades

- Entrada HTTP: `backend/src/controllers/marketController.js:606`.
- Normalizacao de mercado: `marketController.js:621`.
- Motor comum: `analysis/index.js:627`.
- O Manual chama o motor cinco vezes, em `marketController.js:744-797`.
- Direcao candidata: `decisionEngine.js:429-506`.
- Direcao/plano operacional: `smartMoney.js:1097-1515`.
- Bloqueios e stage finais: `analysis/index.js:1301-1555`.
- Veredito explicativo: `manualEntryVerdict.js`, chamado por `analysis/index.js`.

## Adaptacoes exclusivas

1. `source: manual` ativa apresentacao especifica de timing. Um sinal direcional pode virar `LATE_ENTRY_BLOCKED` ou `SCOUT_ONLY` no Manual enquanto o Autoscan, com o mesmo score, aparece `NEUTRAL`.
2. O microtrigger de 1m e anexado em `marketController.js:804-816`; ele nao altera o resultado do motor nessa rota.
3. Para Forex, acoes e commodities, `applyTraditionalManualPlan` substitui entrada, stop e alvos depois do motor (`marketController.js:93-145`, `818-825`).
4. O cache usa `${symbol}_${marketType}_multi_tf` (`marketController.js:677`) e nao inclui exchange, versao do motor ou hash dos candles.

## Riscos

- `safeSlice` sempre remove o ultimo candle, mesmo quando o chamador ja entregou somente candles fechados.
- `result.signal` e formatado como `Long`/`Short`, mas o `validationMap` testa `LONG`/`SHORT`; o ramo executavel e inalcançavel (`analysis/index.js:1154`, `1804`, `2175`).
- Derivativos ausentes comecam como zeros, enquanto order flow ausente usa semantica `available:false` (`marketController.js:702-725`).
- O adaptador tradicional cria um segundo plano fora do construtor central.

## Contrato observado

O Manual nao e o Autoscan sob uma simples apresentacao diferente. Em cripto, compartilha o motor central, mas usa varios target timeframes e politica de timing manual. Em mercados tradicionais, tambem aplica um construtor de plano posterior.

