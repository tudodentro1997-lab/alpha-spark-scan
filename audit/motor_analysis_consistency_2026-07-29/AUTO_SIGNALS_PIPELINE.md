# Pipeline dos Sinais Automaticos

## Fluxo comprovado

```mermaid
flowchart TD
  A[resultado atual do Autoscan] --> B[getAutoSignalExecutableContracts]
  B --> C[buildAutoSignalFeedItem]
  C --> D{ENTRY ou EXECUTABLE, score >= 70, sem blocker, geometria valida?}
  D -- nao --> E[rejeitado]
  D -- sim --> F[buildAutoSignalExecutionContract]
  F --> G[fila atual de execucao]
  A --> H[buildAutoSignalSnapshot]
  H --> I[merge com itens do dia por ate 45 min]
  I --> J[GET /api/market/auto-signals]
```

## Natureza do fluxo

Sinais Automaticos nao executam uma nova analise de candles. Eles sao uma politica posterior ao resultado do Autoscan.

Regras em `autoSignalFeedService.js`:

- score minimo estatico 70 (`:5`);
- stages publicaveis `ENTRY` e `EXECUTABLE` (`:8`);
- `SETUP` vira watchlist;
- qualquer blocker ou `blockedByGuard` rejeita (`:288-310`);
- geometria LONG/SHORT e validada (`:196-200`);
- faixa de entrada e criada quando o motor nao entregou faixa explicita (`:203-286`);
- o contrato trava direcao, entrada, stop e targets (`:356-455`).

## Divergencias

1. A faixa de entrada pode ser reconstruida depois do motor. Isso e `PLAN_DRIFT`, ainda que a direcao nao mude.
2. O feed persiste um sinal nao observado no ciclo seguinte por ate 45 minutos (`mergeFeedItems`, `:104-160`). Ele pode continuar visivel depois de a tese deixar de aparecer no scan atual.
3. O threshold 70 nao e a mesma coisa que o threshold dinamico de execucao do motor, calculado com RiskGuard e DNA em `analysis/index.js:1491-1522`.
4. Em `market=all`, usuarios nao-admin recebem tambem o feed Futures (`marketController.js:1155-1198`). Isso viola o contrato publico Spot-only.

## Teste de contrato

- 69: rejeitado.
- 70: publicado quando ENTRY e geometria valida.
- 71: publicado.
- 95 com hard blocker: rejeitado.
- O teste nao encontrou hard blocker atravessando diretamente este contrato.

