# Pipeline do Autoscan

## Fluxo comprovado

```mermaid
flowchart TD
  A[GET /api/market/scan ou scheduler] --> B[universo/rotacao]
  B --> C[tickerPrefilter]
  C --> D[structurePrefilter]
  D --> E{mercado tradicional?}
  E -- nao --> F[analyzeAsset multi ou 15m fast lane]
  E -- sim --> G[analyzeMarketAsset]
  G --> H[adaptTraditionalAnalysisToSignal]
  F --> I[shouldPublishScannerSetup]
  H --> I
  I --> J[cooldown de publicacao]
  J --> K[resultados do Autoscan]
  F --> L[radarService em scan global]
  F --> M[fila executavel se isExecutable]
  M --> N[contrato dos Sinais Automaticos]
```

## Autoridades

- Controller publico isolado: `marketController.js:1061-1076` com `executeNexus:false` e `isolated:true`.
- Scanner: `scannerV2.js:279`.
- Prefiltros: `prefilter.js:232` e `309`.
- Cripto: motor central em `scannerV2.js:734-740`.
- Tradicional: outro motor em `scannerV2.js:660-672`.
- Politica de publicacao: `scannerQualityPolicy.js:3-6`.
- Fila operacional: `scannerV2.js:778-845`.

## Diferencas comprovadas

1. O Autoscan pode rejeitar antes do motor por volume, spread, range, volatilidade ou expansao. O Manual sempre chega ao motor quando ha dados.
2. `structurePrefilter` remove o ultimo candle (`prefilter.js:324`) e `analyzeAsset` remove novamente (`analysis/index.js:645-647`).
3. O target normal e `multi`, cuja execucao interna e 1h e trigger e 15m; a fast lane usa 15m.
4. O cooldown restringe exibicao, mas um executavel suprimido continua entrando em `executableSignals` (`scannerV2.js:790-845`). Isso e intencional no codigo, mas precisa ser explicitado como politica, nao filtro de risco.
5. `buildRadarDisplayCandidate` escolhe `LONG` quando nao consegue inferir direcao (`scannerV2.js:185-186`). E apenas display, mas cria viés visual.
6. A chave do cooldown e somente `symbol:direction`; nao inclui mercado ou exchange (`signalCooldown.js:11-14`).

## Resultado do teste fechado

- Quando ambos chegaram ao motor, direcao e score coincidiram nos snapshots sinteticos.
- Baixa liquidez foi bloqueada antes do motor pelo Autoscan e analisada como `NO_TRADE` no Manual.
- Houve 9 derivas de stage em 22 observacoes, principalmente Manual `LATE_ENTRY_BLOCKED` versus Autoscan `NEUTRAL`.

