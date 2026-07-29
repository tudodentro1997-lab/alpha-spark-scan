# Achados da auditoria

## Resumo executivo

**Veredito:** `MOTOR_CONSISTENCY_FAILED`.

Cripto Manual e Autoscan compartilham `analysis/index.js`, e o teste fechado mostrou a mesma direcao e score quando ambos chegaram ao nucleo. Isso nao basta para aprovar: o Radar pode reintroduzir direcao depois de `NO_TRADE`, Spot/Futures colidem na mesma identidade e o feed consolidado publico inclui Futures.

## P0 - fatos comprovados

### P0-001 - Direcao shadow torna-se operacional

- Fato: `nexusAgentsShadow` e gravado como `operational:false` em `analysis/index.js`.
- Fato: `radarService.addToRadar` usa `finalDirection` quando `sendToRadar=true` e substitui `rawSignal`/`signal`.
- Fato: `executionWatcher.resolveWatcherDirection` preserva a direcao anterior quando a nova analise e `NO_TRADE`.
- Inferencia de alto risco: essa tese pode avancar para scout/full se satisfizer gates posteriores.
- Pendente: contar no banco/logs quantas promocoes chegaram a ordem.

### P0-002 - Spot e Futures compartilham identidade

- Fato: `Radar.symbol` e `unique:true`.
- Fato: todas as queries principais de Radar usam somente `symbol`.
- Fato: cooldown usa somente `symbol:direction`.
- Consequencia deterministica: nao e possivel representar simultaneamente BTC/USDT Spot e Futures.

### P0-003 - Futures aparece no feed publico consolidado

- Fato: `getAutoSignals` busca Futures no ramo `all` antes de aplicar somente limite quantitativo do plano.
- Fato: nao existe filtro `isAdmin` que remova Futures nesse ramo.
- Consequencia: o contrato publico Spot-only nao e garantido pelo backend.

## P1 - materiais

| ID | Problema | Evidencia curta |
|---|---|---|
| P1-004 | ultimo candle removido incondicionalmente e duas vezes no Autoscan | `safeSlice` + `structurePrefilter`; fixture fechada |
| P1-005 | validationMap executavel nunca e selecionado | `Long` versus `LONG` |
| P1-006 | pesos do score v1 somam 1.10 | formula em `scoreCalibration.js` |
| P1-007 | feed reconstrui faixa e mantem tese nao reobservada | `extractEntryRange` + `mergeFeedItems` |
| P1-008 | stage divergiu em 9/22 observacoes | snapshot deterministico |
| P1-009 | derivativo ausente vira zero | defaults/controller + serialization |
| P1-010 | motores tradicionais diferentes | Manual central+adapter; Autoscan market intelligence |
| P1-011 | candidato sem direcao recebe LONG | `buildRadarDisplayCandidate` |

## P2

- Importar o motor inicia CVD WebSocket e timers, salvo flag definida antes do import.
- Cache Manual omite exchange, versao do motor/config e max candle fechado.
- A flag `useMtfConfluence` nao controla de fato uma opcao binaria no nucleo atual.

## O que foi rejeitado como bug

- **Autoscan ter prefilter e Manual nao:** diferenca intencional de custo/produto. O bug e a remocao duplicada de candle, nao a existencia do prefilter.
- **Sinais Automaticos recusarem SETUP:** contrato correto; SETUP e watchlist.
- **Cooldown nao bloquear execucao:** o codigo o trata como cooldown de publicacao. Deve ser renomeado/telemetrado, mas nao e risk guard.
- **Hard blocker atravessar Auto Signal:** nao reproduzido. Score 95 com blocker foi rejeitado.

## Hipoteses ainda nao provadas

- Quantidade real de trades afetados pelas promocoes do Radar.
- Se o peso 110% piora ou melhora discriminacao historica; estruturalmente ele impede interpretar score como probabilidade, mas performance exige estudo separado.
- Quais prefiltros sao rigorosos demais em PnL. Esta auditoria mediu consistencia, nao utilidade historica.

## Arquivos de maior risco

1. `backend/src/services/scanner/radarService.js`
2. `backend/src/services/scanner/executionWatcher.js`
3. `backend/src/models/Radar.js`
4. `backend/src/controllers/marketController.js`
5. `backend/src/services/analysis/index.js`
6. `backend/src/services/analysis/scoreCalibration.js`
7. `backend/src/services/autoSignalFeedService.js`

Detalhes estruturados completos: `findings.json`.

