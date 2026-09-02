# Auditoria do Motor de Analise Pos-Integridade - 2026-08-19

Links: [[motor_visao_geral]], [[score_e_filtros]], [[entrada_stop_tp]], [[multi_timeframe]], [[varredura_automatica]], [[execution_watcher]], [[nexus_execucao]], [[backtest]], [[auditoria_motor_analise_execucao_2026_08_19]].

## 1. Veredito executivo

Veredito: **PARCIALMENTE funcional, edge NAO COMPROVADO e execucao automatica ainda NAO VALIDADA estatisticamente**.

O motor possui protecoes reais: usa candles fechados, separa LONG e SHORT, exige geometria de entrada/stop/alvo, aplica timing, Quality Gate, Risk Guard e contratos de execucao. Os Nexus Agents e as novas pesquisas de pre-ignicao e pullback permanecem shadow.

As correcoes recentes melhoraram o codigo, mas ainda nao melhoraram a base viva: o journal atual tem 1.000 registros e nenhum possui `opportunityId` ou `snapshotId`; o processo que produz esses dados ainda nao gravou o novo contrato. O shadow 5m possui 13.293 linhas, 12.809 IDs distintos e todos os resultados continuam pendentes.

Foram encontrados dois riscos de integridade de decisao: o Radar reaproveita oportunidade e tese congelada quando o mesmo simbolo reaparece com direcao oposta; e o Pre-Move Intelligence considera qualquer sweep como alinhado, enquanto o Market Regime exige sweep direcional. O segundo caso cria divergencia de score entre motores.

Os replays atuais passaram anti-lookahead, mas a amostra operacional continua minima: 0 trades em 1 dia e 2 trades em 7 dias. Nao ha controles equivalentes de momentum, compressao ou selecao aleatoria. Portanto nao existe evidencia para recalibrar score, afrouxar blockers ou aumentar risco.

## 2. Escopo e reproducibilidade

- Branch: `feat/andros-mobile-first-simple-pro-2026-08-05`, nao `main`.
- Commit registrado pelos replays: `fd67638bff393d1ecfa50e41d302b82d59c6988f`.
- Worktree preexistente estava sujo; nenhuma mudanca do usuario foi revertida.
- Auditoria somente leitura do codigo operacional; apenas relatorio e cerebro tecnico foram atualizados.
- Testes focados: 74 aprovados, 0 falhas.
- Replay 1 dia BTC Futures: 96 decisoes, 0 trades, 0 falhas anti-lookahead.
- Replay 7 dias BTC/ETH/SOL Futures: 672 decisoes por modo, 2 trades por modo, 0 falhas anti-lookahead.
- Replays usam taxa e slippage, mas derivativos historicos permanecem desativados; paridade e parcial.

Artefatos novos:

- `audit_results/replay_runs/futures_1d_btc_15m_5m_operational_smoke_v1/2026-08-19T09-18-43-796Z_fd67638/`
- `audit_results/replay_runs/futures_7d_3_assets_analysis15m_execution5m_v1/2026-08-19T09-19-04-701Z_fd67638/`

## 3. Fluxo real

| Etapa | Arquivo / funcao | Comportamento atual |
| --- | --- | --- |
| Scheduler | `schedulerService.js` | macro 15m; Fast Discovery 5m; watcher 3m; trigger 5m |
| Universo | `scannerV2.js`, `rotation.js` | master list, rotacao, Hot Lane, Fast Discovery e ativos fixos |
| Descoberta rapida | `automaticScanProfile.js` | 20 ativos por padrao; nao confundir com os 120 do Andros IA observacional |
| Pre-ignicao | `preIgnitionShadow.js` | ate 5 ativos quietos, somente shadow, sem Radar/feed/executor |
| Prefiltros | `prefilter.js` | spread, liquidez, compressao, estrutura, momentum, turning point e anti-FOMO |
| Dados profundos | `scannerDeepDataCollector.js` | 5m, 15m, 1h, 4h, 1d e 1w; qualidade obrigatoria separada da opcional |
| Motor | `analysis/index.js::analyzeAsset()` | candles fechados, indicadores, SMC, MTF, regime, direcao, timing e plano |
| Direcao | `decisionEngine.js` | placares LONG/SHORT; blockers ainda podem converter para NO_TRADE |
| Regime/ciclo | `marketRegimeEngine.js`, `movementLifecycleEngine.js` | trend, squeeze, breakout, reversal, compression, ignition, continuation e exhaustion |
| Radar | `radarService.js::addToRadar/scanRadar` | persiste tese e aguarda watcher/trigger |
| Trigger | `hybridTrigger.js` | confirmacao por candle fechado; parametro chamado 1m recebe 5m no Radar |
| Autoscan 5m | `autoSignalTimeframePolicy.js` | no modo operational pode ir direto ao executor apos contrato, sem passar pelo Radar |
| Qualidade | `opportunityQualityRanker.js` | RR, timing e blockers; priors legados ainda alteram score operacional |
| Execucao Futures | `binanceExecutor.js` | admin, Risk Guard, locks, protecao e monitoramento |
| Execucao Spot pessoal | `personalSpotExecutionService.js` | somente LONG, conta armada, lista permitida, OCO e monitor 30s |

## 4. Achados

| Prioridade | Achado | Evidencia | Impacto |
| --- | --- | --- | --- |
| P0 | Virada LONG/SHORT reaproveita oportunidade e tese antiga no Radar | `radarService.js:180-212,259-269` | uma direcao nova pode herdar `firstDetectedAt`, `opportunityId`, plano anterior e `frozen15mThesis` da direcao oposta |
| P0 | Sweep nao direcional ainda aumenta reversao no Pre-Move | `preMoveIntelligenceEngine.js:308,378,398-399` | sweep bearish pode adicionar score a hipotese LONG e vice-versa |
| P1 | Market Regime e Pre-Move discordam sobre sweep | `marketRegimeEngine.js:383,418` contra Pre-Move acima | o mesmo snapshot recebe leitura direcional em um motor e generica em outro |
| P1 | Priors sem procedencia continuam operacionais | `opportunityQualityRanker.js:1-14,199-240,302-309` | estatisticas nao reproduziveis ainda podem promover ou bloquear oportunidade |
| P1 | Journal vivo ainda nao recebeu os novos IDs | `backend/data/signal_journal.json` | 1.000/1.000 sem `opportunityId` e `snapshotId`; mudanca ainda nao esta validada em runtime |
| P1 | Journal descarta NO_TRADE e limita a 1.000 linhas | `signalJournal.js:48,705-713` | nao mede universo negativo, falsos negativos nem historico longo; janela atual e de 2,36 dias |
| P1 | Shadow 5m ainda nao possui outcomes | `backend/.data/autoscan-5m-shadow/snapshots.jsonl` | 13.293 snapshots, todos `PENDING_FUTURE_CANDLES`; nenhuma taxa de acerto ou edge pode ser calculada |
| P1 | Oportunidades do replay ainda sao episodios aproximados | `movementCaptureAnalyzer.js:126-145` | separacao por ID/fenda temporal ainda repete partes do mesmo movimento macro; 50 nao equivalem a 50 teses independentes |
| P1 | Relatorio ainda usa conclusoes fortes fora do veredito final | `performanceReport.js:314-316`; auditor de comparacao | `Edge promissor` pode aparecer com 3 casos e acerto direcional pode parecer trade executado |
| P2 | Microgatilho nominal de 1m recebe 5m | `radarService.js:637,1233`; `hybridTrigger.js:488` | tuning e telemetria podem atribuir o resultado ao timeframe errado |
| P2 | Autoscan operacional 5m contorna o Radar por desenho | `scannerV2.js:724-787,1063` | caminho e valido por contrato, mas precisa de metrica separada do funil Radar |
| P2 | `VALIDATED` depende apenas de quantidade e booleano OOS | `performanceReport.js:16-20` | nao exige artefato de estabilidade, folds, custos ou controle pareado |

## 5. Integridade dos dados

- `safeSlice()` usa apenas candles `isClosed=true` quando existe metadado; adapters legados sem metadado perdem o ultimo candle de forma conservadora.
- O preco de decisao vem do ultimo candle fechado; ticker live fica apenas para exibicao.
- Os dois replays novos tiveram `LOOKAHEAD=0` e nenhum alerta de integridade dos candles.
- A paridade continua incompleta sem CVD, OI, funding, order book e noticias historicos.
- Spot e Futures possuem identidade composta correta no schema; o defeito restante e a direcao dentro da mesma identidade ativa.
- O relatorio vivo de 19/08 tem 12 sinais, 12 pendentes e 0 fechados. Ele corretamente mostra `INSUFFICIENT_SAMPLE`.
- O mesmo relatorio ainda contem `XAU/USDT` antigo; isso e dado legado anterior a remocao do ciclo fixo, nao evidencia de que o codigo novo falhou.

## 6. Resultados atuais

### Journal vivo

- 1.000 registros entre 2026-08-17T00:39:09Z e 2026-08-19T09:14:36Z.
- 671 LONG e 329 SHORT.
- 922 rejeitados, 76 publicados, 1 executavel e 1 bloqueado na execucao.
- 840 Futures, 73 Spot, 45 commodities e 42 acoes.
- 0 IDs de oportunidade e 0 IDs de snapshot persistidos no arquivo atual.

Esses numeros sao snapshots, nao oportunidades independentes e nao resultados fechados.

### Shadow 5m

- 13.293 linhas; 12.809 `snapshotId` distintos.
- 11.201 NEUTRAL, 1.312 LONG e 780 SHORT.
- 7 estados `ENTRY`; nenhum outcome futuro preenchido.
- 10.085 snapshots possuem timestamp fechado no ledger; o restante inclui legado sem timestamp de candle.
- 608 alinhados, 59 conflitantes e 12.626 sem alinhamento resolvido.

### Replay 1 dia

- 96 decisoes, 0 trades.
- 1 episodio favoravel LONG de +1,34% nao executado.
- Principais blockers: entrada tardia, range e score direcional.

### Replay 7 dias

- 672 decisoes por modo, 2 trades por modo, ambos SOL LONG.
- Resultado liquido +US$0,30 em cada modo; 2 wins nao estimam win rate ou PF.
- 50 episodios favoraveis aproximados, 2 associados a trades e 48 nao executados.
- Captura media nas duas entradas: 63,92%; movimento perdido antes: 36,08%.
- Atraso medio reportado: 872,5 minutos; uma associacao demorou 1.305 minutos, sinal de identidade causal insuficiente.
- 1.152 rejeicoes por modo; a maioria nao tinha futuro suficiente para avaliacao.

## 7. Capacidade de antecipacao

O motor detecta estados de compressao, ignition, early expansion, pullback, continuation e reversal forming. Isso comprova capacidade de classificar essas formas no codigo, nao capacidade preditiva.

O replay encontrou movimentos apos deteccoes, mas a identidade ainda agrupa/separa episodios por heuristica e nao reconstruiu o movimento total. Nao existe medicao confiavel de `moveBeforeDetectionPct`, lead time por oportunidade unica ou classificacao EARLY/ACCEPTABLE/LATE para uma amostra independente.

Conclusao: existe sinal tecnico de antecipacao em alguns casos, mas o beneficio medio e a vantagem sobre filtros simples permanecem **NAO COMPROVADOS**.

## 8. Controles e walk-forward

Nao foram encontrados controles implementados e reproduziveis para momentum simples, compressao simples ou aleatorio pareado por horario, mercado, liquidez, volatilidade e regime.

Tambem nao ha walk-forward atual que compare as novas rotas shadow com esses controles depois de custos. Os resultados antigos de 90 dias continuam diagnosticos e contavam repeticoes do mesmo movimento.

## 9. Comparacao com a auditoria anterior

| Item | Estado agora |
| --- | --- |
| Shadow separado do operacional | confirmado por codigo e testes |
| Pre-ignicao silenciosa | implementada somente shadow; sem dados gravados ainda |
| Reentrada de pullback | telemetria shadow implementada; sem dataset vivo ainda |
| Spot/Futures | identidade composta corrigida |
| opportunityId/snapshotId | implementados no codigo; ausentes no journal vivo atual |
| Um trade em varios episodios | corrigido; agora 2 trades = 2 episodios executados |
| XAU no ciclo cripto | removido no codigo; relatorios antigos ainda o exibem |
| Priors estaticos | identificados, mas continuam operacionais |
| Relatorios | veredito amostral melhorou; conclusoes auxiliares ainda precisam revisao |
| Sweep direcional | corrigido no Market Regime, ainda incorreto no Pre-Move |
| Micro 1m/5m | nao corrigido |

## 10. Recomendacoes priorizadas

1. Na virada de direcao, cancelar/arquivar a tese ativa e criar novo `opportunityId`, horario, preco e frozen thesis. Criar teste LONG -> SHORT e SHORT -> LONG.
2. Reutilizar `isSweepAligned()` no Pre-Move Intelligence e testar seis combinacoes direcionais, inclusive sweeps conflitantes.
3. Reiniciar/implantar o processo que grava o journal e comprovar novos IDs em dados vivos antes de recalibrar.
4. Substituir o arquivo circular de 1.000 linhas por persistencia leve de eventos minimos; registrar NO_TRADE amostrado para controles, sem duplicar candles.
5. Criar avaliadores de outcome para pre-ignicao, pullback e Autoscan 5m, preservando snapshot imutavel.
6. Retirar autoridade operacional dos priors legados ou liga-la a artefato versionado com holdout.
7. Separar no relatorio: decisao direcional, oportunidade unica, trigger, trade, resultado e blocker avaliado.
8. Implementar controles pareados e walk-forward antes de testar threshold -5%/+5%.
9. Tornar o timeframe do microtrigger explicito; usar `5m` no nome/telemetria ou coletar 1m real.

## 11. Autorrevisao da auditoria

- Nao tratei 1.000 registros do journal como 1.000 oportunidades.
- Nao tratei 13.293 snapshots shadow como resultados; todos estao pendentes.
- Nao tratei 2 wins como win rate valido nem PF infinito como edge.
- Nao tratei MFE como lucro; PnL citado vem apenas dos 2 trades simulados do replay.
- Nao atribui os 120 ativos do Andros IA ao Autoscan Nexus; o default operacional auditado e 20.
- A falha de virada direcional foi inferida diretamente do fluxo `existing -> previousPlan/frozen thesis/opportunityId`; nao foi executada contra Mongo real. Confianca alta no defeito de codigo, mas a frequencia viva e desconhecida.
- A divergencia de sweep foi confirmada em codigo; nao foi medido quantas decisoes reais ela alterou. Confianca alta no defeito, baixa na magnitude.
- O replay possui paridade parcial; conclusoes sobre CVD/OI/funding/book/noticias permanecem nao comprovadas.
- Nenhum controle simples foi encontrado; portanto nao afirmei vantagem adicional do Nexus.
- O worktree contem muitas mudancas preexistentes; a auditoria descreve o estado local atual, nao uma release limpa.

## 12. Conclusao final

1. O Nexus encontra movimentos nascendo? **Parcialmente no codigo; nao comprovado estatisticamente.**
2. Encontra apenas moedas que ja andaram? **Nao; existe lane quieta shadow, mas o operacional rapido ainda prioriza movimento.**
3. Melhor rota comprovada? **Nenhuma com amostra suficiente; os 2 trades foram pullback/continuacao LONG.**
4. Rota mais fraca? **Nao mensuravel; reversal possui a divergencia de sweep mais grave.**
5. Bugs que comprometem resultado? **Virada direcional do Radar e sweep generico no Pre-Move.**
6. Problemas que comprometem relatorios? **Journal circular/sem NO_TRADE, IDs ainda ausentes em runtime, outcomes shadow pendentes e episodios aproximados.**
7. Existe vantagem sobre filtros simples? **Nao comprovada; controles nao existem.**
8. A amostra e suficiente? **Nao.**
9. Pronto para usuarios pagantes? **Somente como analise assistiva/observacional com comunicacao clara; nao como promessa de assertividade.**
10. Pronto para execucao automatica ampliada? **Nao. Manter rollout restrito e sem afrouxar gates.**
