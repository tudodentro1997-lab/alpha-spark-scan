# Auditoria de Suficiencia de Dados do Andros - 2026-07-11

## A. Resumo executivo

**Veredito: NAO, APENAS PARA FORMAR HIPOTESES.**

Nenhum segmento mercado + ativo + timeframe + evento/setup + direcao atingiu amostra utilizavel para teste (200) ou elegivel para recalibracao (500 com WIN e LOSS, mais de um regime e holdout temporal).

O total bruto e enganoso:

- SQLite atual: 36.126 observacoes, mas somente entre 2026-07-10 07:23 UTC e 2026-07-11 17:51 UTC, sem um unico outcome persistido.
- Mongo historico: 3.353 timelines resolvidas, mas divididas em 1.281 segmentos; o maior segmento tem 9 casos.
- Signal journal: exatamente 1.000 registros por truncamento, 998 pendentes e somente 2 resultados finais.

O conjunto pode sustentar hipoteses exploratorias sobre estados e indicadores. Nao sustenta mudanca de peso, threshold, blocker, score ou regra operacional.

## B. Arquitetura encontrada

Fluxo oficial do motor:

`scanner/radar/manual -> analysis/index.js::analyzeAsset() -> market regime/score/blockers -> journal/radar/auto signal`

Fluxo observacional do Andros IA:

`runObservationCycle() -> fetchCandlesWithCache() -> buildAndrosIntelligentSnapshot() -> detectAndrosIntelligentObservations() -> resolveOpenOutcomes() -> evaluateAndrosIntelligentOutcome() -> createMovementTimeline() -> learning stats/market state/pattern aggregates`

Fontes executaveis:

- Motor oficial: `backend/src/services/analysis/index.js`, funcao `analyzeAsset()` na linha 627.
- Radar: `backend/src/services/scanner/radarService.js`, chamadas ao motor nas linhas 412 e 946.
- Scanner: `backend/src/services/scanner/scannerV2.js`, chamadas ao motor nas linhas 743 e 1306.
- Andros: `backend/src/services/androsIntelligent/androsIntelligentService.js`, ciclo na linha 137.
- Snapshot: `backend/src/services/androsIntelligent/androsIntelligentBrain.js`, linha 33.
- Outcome: mesmo arquivo, linha 178.
- Journal: `backend/src/services/signalJournal.js`.
- Avaliador de plano congelado: `backend/src/services/sharedEvaluator.js`, linha 65.

O Andros IA permanece isolado e informativo. Nao foi encontrada promocao automatica das estatisticas aprendidas para o score operacional.

## C. Dados existentes

Medicao congelada em 2026-07-11 17:51 UTC.

| Fonte | Localizacao | Registros | Periodo observado | Retencao | Completa? | Serve para recalibracao? |
| --- | --- | ---: | --- | --- | --- | --- |
| Assets Andros atual | SQLite `assets` | 120 | cadastro em 2026-07-10 | sem TTL local | sim para universo | nao |
| Candles Andros atual | SQLite `candles` | 208.688 | fetchedAt 2026-07-10 a 2026-07-11 | limpeza de 10 min por fetchedAt | fechados, mas cache e nao serie historica duravel | nao sozinho |
| Snapshots Andros atual | SQLite `snapshots` | 8.215 | 34h28m | sem TTL implementado no adaptador local | indicadores ricos, sem versoes | somente hipotese |
| Observacoes Andros atual | SQLite `observations` | 36.126 | 34h28m | sem TTL local | sem outcome | nao |
| Outcomes Andros atual | SQLite `outcomes` | 0 | nenhum | sem TTL local | nao | nao |
| Timelines Andros atual | SQLite `timelines` | 0 | nenhum | sem TTL local | nao | nao |
| Timelines Andros antigas | Mongo `androsintelligenttimelines` | 3.353 | 2026-07-06 a 2026-07-10 | TTL 14 dias | parcial | somente hipotese |
| Outcomes Andros antigos | Mongo `androsintelligentoutcomes` | 3.356 | 2026-07-06 a 2026-07-10 | TTL 14 dias | desfecho direcional curto | somente hipotese |
| Learning stats | Mongo `androsintelligentlearningstats` | 19.124 documentos agregados | 2026-06-29 a 2026-07-10 | sem TTL no schema | agregados, nao eventos independentes | nao como amostra bruta |
| Market state patterns | Mongo `androsintelligentmarketstatepatterns` | 9.063 | 2026-06-29 a 2026-07-10 | TTL 30 dias | agregado | somente hipotese |
| Pattern aggregates | Mongo `androsintelligentpatternaggregates` | 3.017 | 2026-07-03 a 2026-07-10 | TTL 30 dias | agregado | somente hipotese |
| Signal journal | `backend/data/signal_journal.json` | 1.000 | 2026-07-11 03:56 a 17:49 UTC | ultimos 1.000 | fortemente truncado | nao |
| Radar reports | `backend/data/reports` | 68 arquivos, 3.379.168 bytes | 2026-06-08 a 2026-07-11 | arquivos locais | agregados diarios | apoio, nao treino |
| Trades simulados | Mongo `simulatednexustrades` | 271 | 2026-07-04 a 2026-07-05 | nao confirmada nesta auditoria | periodo estreito | nao |
| Nexus daily audits | Mongo `nexusdailyaudits` | 78 | 2026-06-23 a 2026-07-06 | sem prova de serie continua | agregado | nao sozinho |

O SQLite ocupa 763.531.264 bytes. O journal ocupa aproximadamente 12,5 MB. Os 208 mil candles nao representam 208 mil decisoes independentes: sao ate 220 candles de aquecimento/cache por ativo e timeframe, rebaixados e regravados pelos ciclos.

## D. Falhas criticas

1. **Zero outcomes no armazenamento atual.** `runObservationCycle()` chama `resolveOpenOutcomes({ limit: 300 })`, mas 36.126 observacoes locais continuam sem `outcomeId`. Sem outcome nao ha WIN/LOSS, MFE/MAE validado nem atribuicao de indicador.
2. **Periodo atual curto.** Cerca de 34 horas nao contem multiplos regimes de mercado nem permite separacao temporal treino/validacao/teste.
3. **Fragmentacao extrema.** SQLite possui 1.958 segmentos: 1.568 abaixo de 30, 380 entre 30 e 99, 10 entre 100 e 199, zero acima de 199.
4. **Historico antigo tambem e insuficiente por segmento.** Mongo possui 1.281 segmentos; todos abaixo de 30 e maximo de 9.
5. **Journal destrutivo para pesquisa.** `writeJournal()` usa `records.slice(-1000)` em `signalJournal.js:39`; o recorte atual cobre menos de 14 horas.
6. **Falta de versionamento de decisao.** Os 8.215 snapshots locais nao possuem `engineVersion`, `configVersion` nem `algorithmVersion`. Nao e possivel separar mudancas de regra ao longo do tempo.
7. **Ausencia de snapshot operacional completo no Andros.** Os snapshots possuem indicadores multi-timeframe, mas nao `scoreBreakdown`, `executionBlockers`, entrada, stop, TPs, RR ou decisao final do motor.
8. **Retencao Mongo curta.** Snapshots expiram em 7 dias; observacoes, outcomes e timelines em 14; estados agregados em 30. Isso impede um dataset bruto permanente multi-regime.
9. **Selecao e dependencia.** Varias observacoes podem nascer do mesmo snapshot/candle e nao sao amostras estatisticamente independentes.
10. **Journal quase todo pendente.** 998/1.000 `PENDING`; somente dois resultados finais. Nao permite profit factor, expectancy ou drawdown confiaveis.

## E. Segmentos elegiveis

Nenhum.

Nao existe segmento com 200 casos para teste, muito menos 500 casos validos e balanceados para recalibracao.

Exemplo anonimizado da melhor amostra Mongo: um ativo cripto no 15m, evento `volatility_compression`, teve 9 casos, 3 confirmados e 6 inconclusivos. Esse resultado e apenas exploratorio e nao autoriza regra.

## F. Segmentos insuficientes

- Crypto 15m: maior cobertura, mas nenhum evento por ativo com 200 casos resolvidos.
- Forex 1h, acoes 1h e commodities 1h: observacoes atuais existem, mas sem outcomes locais; historico resolvido por segmento abaixo de 30.
- Setups direcionais LONG/SHORT: campo `expectedDirection` nao esta materializado nas observacoes locais auditadas; o corte retorna nulo.
- Regimes: campo `regime` tambem esta nulo nos segmentos locais de observacao.
- Sinais automaticos, manuais e Radar: journal curto e predominantemente pendente.

## G. Qualidade estatistica

Mongo antigo:

- 3.353 timelines;
- 894 confirmadas (26,7%);
- 343 falhas (10,2%);
- 2.212 inconclusivas (66,0%);
- 1.616 com pelo menos tres janelas disponiveis (48,2%);
- 3.353 com lead/lag;
- zero grupos duplicados por `observationId`;
- 284 documentos de learning stats em `probable_pattern`, maximo agregado de 96 ocorrencias;
- nenhum `strong_pattern` ou `consolidated_pattern`.

Os 19.124 learning stats nao sao 19.124 trades ou movimentos independentes. Cada timeline alimenta varios indicadores, papeis e assinaturas. Somar `occurrences` entre documentos causaria dupla ou multipla contagem.

Nao foram calculados win rate operacional, profit factor, expectancy, drawdown ou PnL liquido porque os outcomes do Andros medem deslocamento direcional em cinco candles, nao trades ativados com entrada, stop, alvo, fees, spread e slippage.

## H. Riscos

Pontos positivos de integridade temporal:

- `fetchCandlesWithCache()` aplica `filterClosedCandles()` antes de persistir (`androsIntelligentService.js:301`).
- Todos os 208.688 candles locais auditados tinham `isClosed=true` e chave simbolo + timeframe + openTime unica.
- Outcome usa candles com `openTime > observationTime` (`androsIntelligentService.js:319`).
- Quando favoravel e adverso ocorrem na mesma vela, o outcome fica inconclusivo (`androsIntelligentBrain.js:236`).
- O avaliador operacional trata TP e SL na mesma vela como loss conservador (`sharedEvaluator.js:130`).

Bloqueios e riscos:

- Nao houve replay independente de todas as 3.353 timelines nesta rodada.
- Apenas 48,2% das timelines Mongo tinham tres ou mais janelas disponiveis.
- Snapshots nao guardam versao do motor/configuracao.
- O SQLite nao implementa os TTLs declarados nos schemas Mongo, criando divergencia de retencao.
- A limpeza por `fetchedAt < agora - 10 minutos` em `androsIntelligentService.js:179` transforma candles em cache efemero e dificulta reprodutibilidade.
- Ajustar agora seria overfitting de poucos dias e de um unico regime recente.

## I. Ajustes candidatos

Nenhuma mudanca de motor esta aprovada.

| Hipotese | Evidencia atual | Confianca | Teste necessario |
| --- | --- | --- | --- |
| Compressao 15m merece corte separado | evento local com maior repeticao em alguns criptoativos | baixa | 500 outcomes independentes por classe/regime e walk-forward |
| Estados neutros geram excesso de inconclusivos | 66,0% das timelines Mongo sao inconclusivas | media como diagnostico, nao edge | revisar rotulo/horizonte em holdout |
| Backlog de outcomes precisa ser resolvido antes de aprender | 36.126 observacoes locais e zero outcomes | alta | teste de pipeline e monitor open->resolved |
| Snapshot precisa de versao imutavel | zero snapshots com versao de motor/config | alta para auditoria | adicionar versionamento em etapa futura, sem alterar score |

## J. Plano de coleta

Meta minima por segmento candidato:

- 500 outcomes validos e independentes;
- pelo menos 100 confirmados e 100 falhos, ou balanceamento justificado;
- no minimo tres regimes temporais distintos;
- 95% ou mais de snapshots com campos obrigatorios e versoes;
- 95% ou mais de observacoes resolvidas dentro do horizonte;
- MFE/MAE e janelas temporais completas;
- retencao bruta maior que treino + validacao + teste.

Deficit atual:

- melhor segmento SQLite: 112 observacoes, ainda sem outcome; faltam 500 outcomes utilizaveis, nao apenas 388 observacoes.
- melhor segmento Mongo: 9 outcomes; faltam 491 para o minimo nominal.
- todos os demais segmentos Mongo: deficit maior que 491.

## K. Plano de validacao

1. Corrigir e provar o fluxo open observation -> outcome -> timeline no SQLite.
2. Congelar contrato de snapshot com versoes e campos obrigatorios.
3. Manter dataset bruto append-only ou arquivado antes dos TTLs.
4. Definir previamente segmentos, metricas e criterio de aprovacao.
5. Separar cronologicamente treino, validacao e teste fora da amostra.
6. Executar replay anti-lookahead com `sampleStep=1` e regra conservadora intrabar.
7. Comparar champion atual vs challenger em shadow mode.
8. Incluir fees, spread e slippage quando a hipotese chegar ao plano operacional.
9. Rodar forward test sem alteracao adaptativa durante a janela.
10. Exigir rollback e versionamento antes de qualquer promocao.

## L. Veredito final

**REPROVADO PARA RECALIBRACAO. APROVADO SOMENTE PARA FORMAR HIPOTESES E CORRIGIR A COLETA.**

Nao alterar score, peso, filtro, blocker, Radar, Sinais Automaticos, Risk Guard ou execucao com base nestes dados.

## Evidencias reproduziveis

```powershell
node --use-system-ca backend/scratch/auditAndrosDataSufficiency.mjs
node --use-system-ca backend/scratch/auditAndrosDataSufficiency.mjs --no-mongo
```

Arquivos principais auditados:

- `backend/src/services/analysis/index.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `backend/src/services/signalJournal.js`
- `backend/src/services/sharedEvaluator.js`
- `backend/src/services/simulatedNexusAuditService.js`
- `backend/src/services/TradeMonitorEngine.js`
- modelos `AndrosIntelligent*`, `Radar`, `NexusRadarDetection` e `NexusDailyAudit`

Links:

- [[andros_ia_fluxo_de_aprendizado]]
- [[andros_ia_relatorios]]
- [[backtest]]
- [[bugs_abertos]]
- [[changelog]]
