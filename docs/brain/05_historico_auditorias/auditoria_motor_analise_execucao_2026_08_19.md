# Auditoria do Motor de Analise e Execucao - 2026-08-19

Links: [[motor_visao_geral]], [[score_e_filtros]], [[entrada_stop_tp]], [[multi_timeframe]], [[varredura_automatica]], [[execution_watcher]], [[nexus_execucao]], [[backtest]].

## 1. Veredito executivo

O Nexus possui um funil tecnicamente amplo e defensivo: avalia LONG e SHORT separadamente, classifica regime, separa observacao de execucao, usa candles fechados e exige plano, timing, confirmacao e risco antes da ordem. Os testes focados confirmam que as regras codificadas sao respeitadas.

Ainda nao existe evidencia suficiente para afirmar alta assertividade ou vantagem estatistica. No replay oficial de 7 dias, BTC/ETH/SOL Futures produziram somente 2 trades por modo. Ambos ganharam, mas uma amostra de 2 trades nao permite estimar win rate, profit factor ou calibrar thresholds.

O gargalo nao e falta de candidatos. No journal recente, o motor registrou 917 decisoes cripto em 2,35 dias, aceitou 38 para algum estado nao rejeitado e deixou 33 delas apenas em `WATCHING`. Os bloqueios dominantes sao geometria de alvo/RR, entrada tardia e stop estrutural largo.

Nao se deve aumentar trades removendo filtros em bloco. O caminho de menor risco e melhorar a descoberta silenciosa, manter uma identidade estavel ate o pullback, medir cada blocker por rota e substituir estatisticas fixas sem procedencia por calibracao walk-forward versionada.

## 2. Escopo e reproducibilidade

- Branch auditada: `feat/andros-mobile-first-simple-pro-2026-08-05`.
- Commit registrado pelos replays: `fd67638bff393d1ecfa50e41d302b82d59c6988f`.
- Worktree estava sujo antes da auditoria; nenhuma alteracao de producao foi revertida.
- Testes focados: 202 aprovados, 0 falhas.
- Replay 1 dia BTC Futures: 96 decisoes, 0 trades, 0 falhas anti-lookahead.
- Replay 7 dias BTC/ETH/SOL Futures: 672 decisoes por modo, 2 trades por modo, 0 falhas anti-lookahead.
- Custos do replay: taxa 0,05% por lado e slippage padrao 0,05%; derivativos historicos desativados.
- Limitacao: o replay nao possui paridade completa de CVD, OI, funding, order book e news guard.

Artefatos:

- `audit_results/replay_runs/futures_1d_btc_15m_5m_operational_smoke_v1/2026-08-19T08-13-04-516Z_fd67638/`
- `audit_results/replay_runs/futures_7d_3_assets_analysis15m_execution5m_v1/2026-08-19T08-13-28-239Z_fd67638/`

## 3. Fluxo real

| Etapa | Implementacao principal | Funcao operacional |
| --- | --- | --- |
| Scheduler | `schedulerService.js` | Fast Discovery Futures 5m, scan macro 15m, watcher 3m, trigger 5m |
| Universo/rotacao | `scannerV2.js` | monta master list, rotacao, fixos, Hot Lane e Fast Discovery |
| Prefiltros | `prefilter.js` | liquidez, spread, movimento, estrutura e compressao |
| Dados profundos | `scannerDeepDataCollector.js` | 5m, 15m, 1h, 4h, 1d e 1w; dados obrigatorios e opcionais separados |
| Motor unificado | `analysis/index.js::analyzeAsset()` | fecha candles, indicadores, SMC, MTF, regime, decisao, timing e plano |
| Direcao | `decisionEngine.js` | calcula familias LONG e SHORT e escolhe maior edge |
| Regime | `marketRegimeEngine.js` | trend, reversal, squeeze, breakout e range |
| Pre-movimento | `preMoveIntelligenceEngine.js`, `earlyMoveEngine.js` | compressao, pressao, ignicao e expansao inicial |
| Ciclo | `movementLifecycleEngine.js` | compression, ignition, continuation, exhaustion e reversal formation |
| Radar | `radarService.js` | persiste tese, reanalisa, prioriza e aguarda confirmacao |
| Gatilho | `entryTriggerEngine.js`, `hybridTrigger.js` | full/scout, reteste, sweep/reclaim, displacement e timing |
| Qualidade | `opportunityQualityRanker.js` | plano, RR, timing, setup e ajuste historico |
| Contrato | `autoSignalFeedService.js` | publica apenas `ENTRY`/`EXECUTABLE`, score minimo 70 e geometria valida |
| Risco/ordem | `riskGuard.js`, `binanceExecutor.js` | limites, locks, confirmacao de fill, stop/TP e reconciliacao |
| Monitor | `TradeMonitorEngine.js` | saida por estrutura com multiplas confirmacoes; nao por indicador isolado |
| Spot pessoal | `personalSpotExecutionService.js` | somente LONG, simbolos permitidos, OCO, rollout de US$10 e monitor 30s |

## 4. Como LONG e SHORT sao encontrados

O `decisionEngine` mantem placares separados e caps por familia:

1. Estrutura: tendencia, BOS, CHOCH e pullback.
2. Localizacao: premium/discount, order block, FVG e VWAP.
3. Fluxo: CVD/order flow quando disponivel e volume direcional.
4. Momentum: ADX, padroes, divergencia, impulso, Early Move e lifecycle.
5. HTF: tendencia 4h e 1d.
6. Penalidades: range, conflito, exaustao, chase e ausencia de edge.

LONG recebe evidencia bullish; SHORT recebe a contraparte bearish. O candidato de maior score ainda vira `NO_TRADE` se houver blocker. O minimo contextual e menor para uma tese observacional, mas a publicacao operacional continua exigindo contrato confirmado.

Assimetria de produto:

- Futures admin pode LONG e SHORT.
- Spot publico nao executa SHORT.
- Executor Spot pessoal aceita somente LONG e nao usa todo sinal do Radar como ordem.

Na janela recente, os candidatos cripto aceitos foram 29 LONG e 9 SHORT. Isso mostra vies observado de 76% para LONG, mas nao prova defeito sem replay em periodos bearish equivalentes.

## 5. Tipos de analise

| Tipo | Evidencia principal | Estado seguro atual | Risco encontrado |
| --- | --- | --- | --- |
| Continuacao | estrutura, ADX, EMA stack, MACD, volume, BOS, pullback/impulso e MTF | pode chegar a scout/full | e a rota dominante e recebe ajuste historico fixo negativo |
| Pullback | tendencia preservada, retorno a valor/EMA/VWAP, estrutura e RR | scout/full apos gatilho | pode ser marcado tarde mesmo perto da zona recalculada |
| Breakout | fechamento fora do range, aceitacao, volume, impulso, BOS e reteste | sem reteste fica limitado | confirmacao pode ocorrer depois de parte relevante do movimento |
| Squeeze | ATR/range/Bollinger contraindo, volume seco e pressao na borda | watch ate expansao | Fast Discovery exige movimento previo e reduz a descoberta silenciosa |
| Reversao | exaustao, divergencia, sweep direcional, CHOCH, reclaim e rejeicao | watch ate confirmacao dura | sweeps conflitantes sao aceitos para os dois lados no helper atual |
| Range | ADX baixo, estrutura lateral, conflito e falta de momentum | no-trade ou micro scout estrito | bloqueia muitos snapshots, mas ainda nao foi avaliado por episodio unico |

Indicadores calculados incluem EMA/SMA, RSI 14, MACD 12/26/9, ADX 14, ATR 14, Bollinger 20, OBV, CVD, volume profile, VWAP e Stochastic RSI. Eles sao contexto; nenhuma media ou oscilador deve liberar entrada sozinho.

## 6. Timeframes

- Entrada de dados: 5m, 15m, 1h, 4h, 1d e 1w.
- Futures automatico: tese principal 15m; confirmacao/execucao em 5m fechado.
- Scan macro: 15 minutos.
- Fast Discovery: 5 minutos, atualmente ate 10 ativos por ciclo pela configuracao local.
- Radar watcher: 3 minutos, padrao de ate 3 ativos por rodada.
- Radar trigger: 5 minutos, padrao de ate 3 ativos por rodada.
- Spot publico: scan 15m e trigger 5m, sem execucao publica real.
- Manual: timeframe escolhido pelo usuario; pode buscar 1m para microestrutura.

Divergencia: `hybridTrigger.js` nomeia a entrada como `klines1m`, mas o Radar passa `klines5m`. Portanto o gatilho operacional do Radar e 5m, nao 1m. O fechamento continua protegido pela remocao do ultimo candle, mas documentacao, testes e telemetria devem refletir o timeframe real.

## 7. Funil observado

Janela do journal: 2026-08-16 23:54 UTC a 2026-08-19 08:14 UTC, 2,35 dias.

| Medida cripto | Valor |
| --- | ---: |
| Registros | 917 |
| Nao rejeitados | 38 (16,2/dia) |
| WATCHING | 33 |
| ENTRY | 3 |
| Rejeitados | 879 |
| Futures aceitos | 37 |
| Spot aceitos | 1 |
| Trend aceitos | 30 |
| Squeeze aceitos | 4 |
| Reversal aceitos | 4 |

Principais rejeicoes:

| Motivo | Registros | Participacao nas rejeicoes cripto |
| --- | ---: | ---: |
| `TARGET_ZONE_RR_TOO_LOW` | 426 | 48,5% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 170 | 19,3% |
| `STRUCTURAL_STOP_TOO_WIDE` | 134 | 15,2% |
| `TRADE_QUALITY_POOR` | 38 | 4,3% |
| `TREND_NOT_VALIDATED` | 28 | 3,2% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 24 | 2,7% |

Essas contagens sao snapshots/decisoes, nao oportunidades independentes. O journal nao persiste `opportunityId`; cada linha recente possui um `thesisId` diferente. Logo, nao se pode converter 917 registros em 917 oportunidades.

## 8. Replays

### 1 dia BTC

- 96 decisoes.
- 0 trades.
- 1 episodio favoravel nao executado, +1,34% apos deteccao.
- 59 rejeicoes.
- Principais blockers: entrada tardia 20, range 18 e score direcional 8.

### 7 dias BTC/ETH/SOL

- 672 decisoes por modo.
- Conservador: 2 trades, ambos SOL LONG, +0,30 USDT, RR medio realizado 0,60R.
- Hunter: resultado identico; o modo mais flexivel nao gerou trades adicionais.
- 50 episodios de movimento no analisador, 43 nao executados.
- 24,12% do movimento medio ja havia sido perdido antes das entradas associadas.
- atraso medio reportado: 398,6 minutos.
- zero falhas anti-lookahead.

O numero de 7 episodios “executados” no movement capture nao equivale a 7 trades: apenas 2 ordens simuladas existiram. Varias deteccoes foram associadas as mesmas entradas. Esse denominador precisa ser corrigido antes de qualquer afirmacao de taxa de captura.

## 9. Problemas encontrados

| Prioridade | Problema | Evidencia | Impacto |
| --- | --- | --- | --- |
| P0 | Ranker operacional usa taxas fixas sem dataset/periodo/commit | `opportunityQualityRanker.js::SETUP_STATS/SYMBOL_STATS` | altera score e gate com calibracao nao reproduzivel |
| P0 | Relatorio de auditoria gera notas e conclusoes por formulas fixas | `performanceReport.js` | “100%”, nota de timing e “maioria correta” podem enganar com 2 trades e 94,7% sem avaliacao futura |
| P1 | Fast Discovery exige abs(change24h) >= 1,2% | `scannerV2.js` | rota rapida privilegia movimento iniciado e perde pre-ignicao silenciosa |
| P1 | Identidade nao chega ao journal | 917 linhas e 917 thesis IDs | snapshots nao podem ser deduplicados como oportunidade unica |
| P1 | Confirmacao tardia domina o funil | 170 rejeicoes recentes; 749 por dois modos no replay | sistema detecta tese, mas frequentemente nao converte o pullback/reteste |
| P1 | Geometria domina rejeicoes | RR baixo + stop largo = 560 registros recentes | reduzir score nao resolve alvo estrutural ou ponto de entrada |
| P1 | Paridade historica incompleta | derivativos desativados no replay | nao mede valor real de CVD/OI/funding/book usado no live |
| P1 | `XAU/USDT` entra como crypto Futures | journal registra `assetClass=crypto`, `marketType=futures` | mistura instrumento/mercado e pode desperditar scanner/Radar |
| P2 | “micro 1m” recebe 5m no Radar | `radarService.js` passa `klines5m` | diagnostico e tuning podem mirar timeframe errado |
| P2 | Sweeps mistos alinham LONG e SHORT | teste atual aceita ambos | reversao pode receber evidencia ambigua sem regra de recencia/dominancia |
| P2 | Fallback do feed falha ao escrever em `data/` | log atual `UNKNOWN` | perda de resiliencia quando Mongo/feed principal falhar |

## 10. Pesquisa tecnica

1. Lo, Mamaysky e Wang encontraram conteudo incremental em alguns padroes tecnicos, mas isso depende de definicao algoritmica e inferencia estatistica; nao valida qualquer padrao ou threshold isolado. Fonte: https://www.nber.org/papers/w7613
2. Moskowitz, Ooi e Pedersen documentaram momentum temporal em horizontes longos e muitos futuros, mas pesquisa posterior encontrou evidencia asset-by-asset mais fraca. Isso impede transportar diretamente um resultado mensal para 5m/15m. Fontes: https://pages.stern.nyu.edu/~lpederse/papers/TimeSeriesMomentum.pdf e https://doi.org/10.1016/j.jfineco.2019.08.004
3. Pesquisa de intraday cripto encontra momentum e reversao, com comportamento condicionado por jumps, liquidez e eventos. Isso favorece thresholds por regime/rota, nao uma regra universal. Fonte: https://papers.ssrn.com/sol3/papers.cfm?abstract_id=4080253
4. Order flow possui informacao preditiva em cripto, mas deve ser validado fora da amostra e separado do impacto mecanico contemporaneo. Fonte: https://papers.ssrn.com/sol3/papers.cfm?abstract_id=5020002
5. Novy-Marx demonstra que combinar muitos sinais aumenta severamente o risco de overfitting. O Nexus deve congelar hipoteses e corrigir multipla testagem antes de escolher a melhor variante. Fonte: https://www.nber.org/papers/w21329

## 11. Melhorias recomendadas

### Prioridade A - integridade antes de thresholds

1. Desativar a influencia operacional de `SETUP_STATS/SYMBOL_STATS` ou reconstrui-la como artefato versionado, por rota, regime, lado, ativo, periodo e holdout; usar shrinkage para amostras pequenas.
2. Remover notas prontas do relatorio. Exibir `INSUFFICIENT_SAMPLE` com menos de 100 fechados e nunca somar os dois modos como se fossem oportunidades novas.
3. Propagar `opportunityId` do Radar ao journal, evaluator e replay. Separar `snapshotId`, deteccao, trigger, trade e resultado.
4. Corrigir a classe de XAU e impedir que commodity sintetica entre no funil cripto Futures.
5. Renomear o gatilho para timeframe generico ou buscar 1m real; nunca chamar 5m de 1m.

### Prioridade B - mais oportunidades sem afrouxar risco

1. Criar lane shadow `PRE_IGNITION`: liquidez/spread + ATR/range/Bollinger contraindo + volume seco + pressao na borda; sem exigir 1,2% em 24h.
2. Manter `EARLY_EXPANSION` separado da Fast Discovery atual e `CONTINUATION_HOT` separado de ambas.
3. Preservar a mesma tese durante `WAIT_PULLBACK`; reavaliar retorno a EMA21/VWAP/zona original em vez de criar nova identidade a cada ciclo.
4. Medir atraso e cobertura da fila. Somente depois aumentar watcher/trigger de 3 ativos para um limite suportado pela API.
5. Aumentar largura de candidatos antes de baixar score: testar 10 vs 20 vs 30 ativos em shadow, medindo latencia, rate limit, cobertura e oportunidades unicas.

### Prioridade C - assertividade por rota

1. Continuacao: exigir tendencia + fluxo, mas permitir entrada em pullback de valor; candle esticado continua `WAIT_PULLBACK`.
2. Breakout: comparar reteste estrito contra segundo fechamento/hold acima do nivel; medir entrada perdida e fakeout separadamente.
3. Reversao: exigir sweep direcional dominante/recente, reclaim e CHOCH; sweeps conflitantes ficam ambiguos.
4. Squeeze: medir como watchlist; nao transformar compressao em entrada antes da expansao.
5. Range: manter no-trade como padrao e testar apenas borda + sweep/reclaim em shadow.
6. HTF contrario: aplicar por rota. Deve reduzir confianca de pre-movimento, mas bloquear executavel quando a tese exigir alinhamento.

### Prioridade D - validacao

Executar walk-forward cronologico com custos, funding, spread, slippage, fill no candle seguinte, conflito intrabar conservador e dados historicos reais de derivativos. Comparar por rota com controles pareados:

- momentum simples: change24h + volume;
- compressao simples: ATR + Bollinger + volume seco;
- aleatorio pareado por horario, liquidez, volatilidade e regime.

Metricas obrigatorias: oportunidades unicas, +1R antes de -1R, MFE, MAE, fill rate, expectativa liquida, profit factor, drawdown, lead time, movimento perdido e estabilidade por fold.

## 12. Plano experimental recomendado

| Experimento | Mudanca | Operacional? | Criterio de promocao |
| --- | --- | --- | --- |
| E1 | desligar ajustes historicos fixos no replay | shadow | melhora OOS sem piorar DD/estabilidade |
| E2 | lane PRE_IGNITION 10/20/30 ativos | shadow | supera compressao simples apos custos |
| E3 | reentrada por pullback com opportunityId | shadow | mais +1R antes de -1R, sem chase |
| E4 | RR por rota e segundo alvo estrutural | shadow | melhora fill/expectativa, nao so win rate |
| E5 | breakout segundo close vs reteste | shadow | melhor expectativa liquida e fakeout controlado |
| E6 | sweep dominante/recente | shadow | reduz reversoes erradas em holdout |

Nao ha base para prometer quantos trades adicionais surgirao. O alvo inicial deve ser aumentar oportunidades unicas avaliaveis e conversao `WATCH -> TRIGGER`, mantendo expectativa liquida e risco.

## 13. Conclusao

- O motor encontra continuacao, pullback, breakout, compressao e reversao em formacao.
- Ele encontra algum pre-movimento, mas a rota rapida atual favorece ativos que ja variaram.
- LONG/SHORT sao tecnicamente simetricos no score, com restricao de produto para Spot.
- O funil encontra observacoes; ainda nao converte quantidade suficiente em trades validados.
- O resultado de 2 trades positivos nao prova edge.
- O melhor ganho imediato vem de corrigir medicao/identidade, criar descoberta silenciosa em shadow e melhorar reentrada por pullback.
- Nao recalibrar o score nem liberar mais risco antes de walk-forward por rota e controles equivalentes.
## Adendo de implementação - 2026-08-19

Após aprovação do plano, foram implementadas somente mudanças de integridade e pesquisa controlada:

- `opportunityId` e `snapshotId` no journal, com propagação da identidade do Radar;
- exclusividade trade-oportunidade no `movementCaptureAnalyzer`;
- relatório com status amostral e sem notas/conclusões fixas;
- priors legados do quality ranker identificados, com comparação neutra somente shadow;
- lane `PRE_IGNITION_SHADOW` limitada e impedida de entrar no Radar, feed ou executor;
- telemetria shadow para teses `WAIT_PULLBACK`;
- remoção de `XAU` do ciclo fixo cripto Futures.

Não foram alterados thresholds, score operacional, Auto Signals, Risk Guard, tamanho de posição ou executor. Os priors estáticos continuam operacionais e permanecem risco aberto até replay reproduzível.

Validação da implementação:

- 73 testes backend focados aprovados;
- suíte backend ampla: 437/438 aprovados; a única falha foi preexistente em `saasCreditMiddleware.test.js`, porque o mock não fornece `req.headers` ao middleware de créditos;
- import smoke de `scannerV2.js` e `radarService.js` aprovado com autostart de CVD desabilitado;
- build Vite aprovado;
- suíte completa interrompida por 5 testes preexistentes de texto/ordenação do `RadarPanel`; o backend da sequência não chegou a executar nesse comando.
