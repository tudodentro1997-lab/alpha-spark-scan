# Mapa do motor compartilhado

```mermaid
flowchart LR
  DATA[OHLCV normalizado] --> CORE[analysis/index.js]
  CORE --> STRUCT[smartMoney.detectStructure]
  CORE --> IND[indicators]
  CORE --> PAT[patternEngine/candlestickEngine]
  CORE --> DEC[decisionEngine]
  DEC --> PLAN[smartMoney.getAiSignal]
  PLAN --> REG[marketRegime + lifecycle]
  REG --> TIM[entryTiming + lateEntry]
  TIM --> SCORE[scoreCalibration]
  SCORE --> SNAP[result]
  SNAP --> MAN[Manual policy]
  SNAP --> SCAN[Autoscan policy]
  SCAN --> FEED[Auto Signal policy]
  SCAN --> RADAR[Radar watcher]
```

## Compartilhamento real

| Mercado/fluxo | Motor de indicadores/direcao | Plano posterior | Observacao |
|---|---|---|---|
| Manual cripto | `analysis/index.js` | manual timing | compartilhado |
| Autoscan cripto | `analysis/index.js` | scanner/feed | compartilhado apos prefiltros |
| Sinais Automaticos cripto | nao analisa | auto signal contract | deriva do Autoscan |
| Manual tradicional | `analysis/index.js` | `traditionalTradePlanEngine` | plano substituido |
| Autoscan tradicional | `marketIntelligenceService` | adapter + traditional plan | motor diferente |
| Radar cripto | reanalisa com `analysis/index.js` | execution watcher | pode promover NO_TRADE |

## Conclusao

Nao existe um unico caminho imutavel de decisao. Existe um nucleo comum para cripto, seguido de politicas parcialmente legitimas e de mutacoes operacionais. A maior quebra de contrato esta no Radar: uma saida marcada `nexusAgentsShadow.operational:false` pode virar direcao real de observacao e ser preservada pelo watcher.

