# Replay BTC/USDT 2025 Corrigido

> Atualizacao de 02/08/2026: o gate operacional foi refeito com watcher persistente, reanalise 5m, microgatilho historico real de 1m e semanal real. Consulte `docs/audits/replay_operacional_causa_raiz_2026-08-02.md`. As metricas operacionais antigas desta pagina permanecem apenas como historico do instrumento defeituoso.

**Data:** 31/07/2026  
**Branch:** `fix/auditoria-comparativa-measuring-instrument-1.0`  
**Commit executado:** `304d2aabdd03f1d1f35972e527fb35fdac5f47dc`  
**Motor oficial:** `backend/src/services/analysis/index.js`  
**Veredito revisado em 01/08/2026:** instrumento aprovado apenas para integridade de candles, decisoes horarias e desfecho de posicoes ja abertas. O replay e **INVALIDO para medir a conversao operacional Radar -> watcher -> microgatilho -> entrada**. O motor continua **NO-GO para execucao automatica e recalibracao direta**.

## Revisao critica de 01/08/2026

A investigacao do resultado anormal de zero trades encontrou duas classes independentes de problema:

1. **Falha do replay operacional:** `liveReplayEngine.js` chama `simulator.onCandle()` em todo candle de 5m, mas executa `buildExecutionWatcherDecision()`, `detectRegimeMicroTrigger()` e `buildHybridTriggerDecision()` somente depois de `if (!tick.shouldAnalyze) continue`. Com decisao em 1h, o watcher e o microgatilho tambem foram avaliados apenas de hora em hora.
2. **Ausencia de estado persistente:** o replay chama `buildExecutionWatcherDecision(analysis, null, ...)` em todas as decisoes. Portanto, nao preserva `previousPlan`, nao acompanha `WAIT_PULLBACK`/`SCOUT_READY` entre candles e nao reproduz o Radar real.

Em producao, `schedulerService.js` declara watcher Futures a cada 3 minutos e Trigger Futures a cada 60 segundos. O replay testado nao reproduziu essa frequencia nem a maquina de estados persistente.

Consequencia: os 105.120 ticks de 5m provam apenas que uma posicao **ja aberta** receberia todos os candles. Eles nao provam que uma oportunidade seria reavaliada ou aberta em 5m. Logo, zero trades nao pode ser usado para concluir que o Radar real tambem executaria zero trades.

Tambem foi encontrada inconsistencia interna no motor: no modo Conservador, 265 de 1.077 teses direcionais (24,6%) tinham `earlyMove.direction` e `movementLifecycle.direction` opostos a decisao final. Alem disso, 885 de 1.077 teses (82,2%) receberam `TOO_LATE_WAIT_PULLBACK`; em 785 delas o lifecycle registrava baixo risco de atraso e o early move nao estava marcado como estendido. Esses numeros exigem auditoria do contrato entre direcao, `plannedEntry`, timing e lifecycle antes de recalibrar thresholds.

### Falhas adicionais confirmadas

| Severidade | Falha | Evidencia |
|---|---|---|
| P0 | Microgatilho remove candle fechado valido | O replay entrega somente candles fechados, mas `microSnapshot()` e `detectMicroReversalTrigger()` executam `slice(0, -1)` como se o ultimo candle estivesse aberto. |
| P0 | Contrato de direcao contraditorio | O watcher/hibrido pode promover uma direcao observacional, mas `resolvedTradeSide` prioriza a string truthy `analysis.rawSignal = NO_TRADE`, impedindo a abertura mesmo quando o hibrido permitiu o scout. |
| P0 | Entrada contrafactual de pullback incorreta | `smartMoney.js` publica `entryPrice` no preco atual e `plannedEntry` na zona. O replay prioriza `entryPrice`; o simulador de pullback cria a ordem pendente no preco atual, nao na zona aguardada. |
| P1 | BTC sem fluxo pode ser bloqueado como fluxo fraco | Replay desabilita derivativos corretamente, mas o hibrido aplica `BTC_FLOW_CONFIRMATION_REQUIRED_55` a `flowScore < 55` sem expor disponibilidade. Ausente, neutro e fraco nao ficam claramente separados no gate. |
| P1 | Motivo real do scout fica oculto | Quando FULL e SCOUT falham, o retorno mostra apenas `fullHardReason` (`EXECUTION_ENGINE_NOT_READY`), embora o scout tenha sido bloqueado por outra regra. |
| P1 | Timeframe semanal falso | `TIMEFRAMES` nao inclui `1w`, e `klines1w` recebe os candles de `1d`. |
| P1 | Expiracao mistura teses independentes | `firstDetectionTime` usa apenas `symbol + side`; novo setup na mesma direcao pode herdar a idade do anterior e expirar prematuramente. |
| P1 | Ordens pendentes desaparecem | Expiracao, stop antes do fill e TP antes do fill removem a ordem sem outcome `NOT_FILLED`; `closeAllOpen()` ignora pendentes. |
| P1 | Limite diario conta ordem nao preenchida | `daily.trades` aumenta quando a ordem pendente e criada, antes do fill, consumindo capacidade sem registrar resultado. |
| P1 | Hash do motor era incompleto | O fingerprint nao incluia `hybridTrigger`, `entryTriggerEngine`, `scoreCalibration`, `smartMoney`, `indicators`, plan builder e zone engine. Mudancas decisivas podiam manter o mesmo hash. |
| P1 | Replay omite gates finais de producao | Quality Gate, contrato de Sinais Automaticos, Risk Guard do executor e filtro de sessao nao fazem parte da decisao de abertura simulada. |
| P1 | Radar possui dois fluxos operacionais duplicados | `scanRadar()` replica centenas de linhas tambem presentes em `processRadarEntry()`, elevando o risco de WebSocket e scheduler tomarem decisoes diferentes. |

Foi adicionada telemetria diagnostica sem alterar thresholds: o replay passa a exportar `fullBlockReason`, `scoutBlockReason`, fluxo, metricas de timing, preco atual, `plannedEntry` e checks do hibrido. O fingerprint tambem passou a cobrir os modulos operacionais omitidos.

## 1. Metodologia

- Mercado: Binance Futures USDT-M, `BTCUSDT`.
- Fonte: arquivos mensais oficiais da Binance Vision.
- Periodo: 01/01/2025 00:00 UTC ate 01/01/2026 00:00 UTC.
- Warmup: 245 dias por trimestre.
- Execucao: todo candle fechado de 5m, exatamente uma vez.
- Decisao: 1h.
- Timeframe enviado ao motor: 1h.
- `decisionSampleStep=1`.
- Modos: Conservador e Cacador Standard.
- Derivativos auxiliares: desabilitados; nenhum proxy sintetico.
- Custos: fee 0,05%, slippage normal 0,03%, faixa alta 0,10%-0,25%.
- Risco: 1% por trade, maximo 2 simultaneos e 5 por dia.
- Parcial: modelo `principal`, pesos TP1 50%, TP2 25%, TP3 25%.
- Same-candle ambiguo: stop primeiro.
- `NOT_FILLED` e inconclusivos nao contam como vitoria.

O ano foi dividido em quatro trimestres apenas para caber com seguranca na execucao. As metricas foram consolidadas depois.

## 2. Integridade

| Verificacao | Resultado |
|---|---:|
| Manifestos de fonte completos | 4/4 |
| Pontos de decisao por modo | 8.760 |
| Ticks de posicao 5m por modo | 105.120 |
| Candles entregues ao simulador de posicoes | 105.120 |
| Reavaliacoes do watcher/microgatilho | 8.760 (1h, nao 5m) |
| `previousPlan` preservado | nao |
| Lookahead | 0 |
| Decisao usando dado posterior ao timestamp | 0 |
| Timeframe de decisao/analise | 1h / 1h |
| Timeframe de execucao | 5m |
| Derivativos sinteticos | nao usados |
| ADX | `WILDER_V2` |

O Q1 foi executado duas vezes. Depois de remover somente `generatedAt` e caminhos com timestamp, os dois JSONs produziram o mesmo SHA-256:

```text
321eaf2167fe6bf602342a7585711a9f0666e2ce6f9cc6f2f52d88cbd8f6a910
```

Conclusao: o replay e deterministico no recorte repetido, mas a paridade operacional com o Radar real falhou.

## 3. Funil anual

| Modo | Decisoes | LONG | SHORT | NO_TRADE | Planos direcionais validos | Trades executados |
|---|---:|---:|---:|---:|---:|---:|
| Conservador | 8.760 | 500 | 577 | 7.683 | 1.077 | 0 |
| Cacador | 8.760 | 502 | 579 | 7.679 | 1.081 | 0 |

O motor criou direcao e plano em aproximadamente 12,3% dos horarios. O problema nao foi ausencia completa de leitura: **todo plano direcional permaneceu `WATCH`; nenhum virou `SCOUT` ou `FULL` no gatilho final.**

### Bloqueio dos planos validos

| Motivo | Conservador | Cacador |
|---|---:|---:|
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 779 | 792 |
| `EXECUTION_ENGINE_NOT_READY` | 98 | 94 |
| `RISK_BLOCKED_UTC_11_13` | 96 | 96 |
| `EXECUTION_PLAN_CONTEXT_BLOCKED` | 52 | 48 |
| `RISK_BLOCKED_UTC_23_24` | 33 | 34 |
| Espera de padrao/reteste | 18 | 16 |
| Invalidado | 1 | 1 |

O blocker de entrada tardia respondeu por 72,3% dos planos validos no Conservador e 73,3% no Cacador. Isso deve ser auditado como ciclo de acompanhamento, nao removido globalmente.

## 4. Entrada, alvo e stop dos planos congelados

Estas metricas sao **contrafactuais e parcialmente invalidas**: perguntam o que ocorreria se cada plano bloqueado fosse tomado isoladamente. Elas nao representam carteira real, porque ha snapshots sobrepostos, limites de posicao e sinais do mesmo movimento. Nos pullbacks, o replay ainda priorizou `entryPrice` no preco atual em vez de `plannedEntry` na zona aguardada; portanto PF e R de pullbacks nao podem ser usados para calibracao.

| Modo | Planos validos | Preenchidos | Algum alvo tocado | Stop antes de alvo | Alvo e depois stop | Nao preenchidos | R total | PF |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Conservador | 1.077 | 1.075 | 606 | 266 | 91 | 2 | -21,06R | 0,9250 |
| Cacador | 1.081 | 1.079 | 597 | 277 | 95 | 2 | -8,31R | 0,9711 |

Tocar algum alvo nao significa trade final vencedor. Ha parciais seguidas de stop, expiracoes e custos. Por isso 56,27% dos planos Conservadores tocaram alvo, mas o PF ficou abaixo de 1.

### Por setup

| Setup | Planos Cons. | PF Cons. | Exp. Cons. | Planos Cac. | PF Cac. | Exp. Cac. |
|---|---:|---:|---:|---:|---:|---:|
| Pullback Short | 385 | 0,8949 | -0,0261R | 386 | 0,9719 | -0,0069R |
| Pullback Long | 344 | 1,0452 | +0,0113R | 346 | 1,0967 | +0,0238R |
| Continuacao bearish | 129 | 1,1551 | +0,0417R | 129 | 1,4698 | +0,1187R |
| Continuacao bullish | 92 | 0,6622 | -0,0907R | 92 | 0,5503 | -0,1534R |
| Breakout | 63 | 0,5463 | -0,1585R | 63 | 0,5313 | -0,1786R |
| Breakdown | 61 | 0,9102 | -0,0264R | 62 | 0,8523 | -0,0451R |

Reversoes tiveram apenas tres planos no ano e nao permitem conclusao.

Os numeros por setup ainda sao snapshots sobrepostos. Pullbacks tambem usam a entrada contrafactual errada. Servem apenas para localizar onde o instrumento precisa ser corrigido, nao para priorizar ou promover politica.

### Por trimestre

| Periodo | PF Cons. | R Cons. | PF Cac. | R Cac. |
|---|---:|---:|---:|---:|
| Q1 | 0,9732 | -2,22R | 1,1587 | +12,27R |
| Q2 | 0,8268 | -9,99R | 0,7770 | -14,74R |
| Q3 | 0,4281 | -57,29R | 0,4683 | -53,72R |
| Q4 | 2,2159 | +48,45R | 2,1149 | +47,88R |

A mudanca extrema entre Q3 e Q4 comprova forte dependencia de regime. O resultado anual abaixo de 1 nao deve ser escondido por um trimestre excelente.

## 5. Oportunidades perdidas

O analisador de movimento agrupou:

- Conservador: 530 episodios, todos nao executados; 258 classificados como grandes.
- Cacador: 533 episodios, todos nao executados; 258 classificados como grandes.
- Rejeicoes avaliaveis indicaram 169 episodios de bloqueio perdido por modo.

Limitacao: o agrupador atual separa episodios apos apenas uma hora, mas avalia horizonte de 24h. Portanto os 530/533 registros ainda podem sobrepor o mesmo movimento economico e nao devem ser chamados de oportunidades totalmente independentes.

## 6. Comparacao com a evidencia antiga

A evidencia antiga tinha 2.190 pontos, porque efetivamente amostrava a cada 4h. O replay corrigido usa 8.760 pontos por modo, exatamente um por hora.

Conclusoes que permaneceram:

- zero trades executados;
- grande quantidade de movimentos detectados e nao capturados;
- plano/timing/watcher sao o gargalo operacional.

Conclusoes antigas que continuam invalidas:

- taxas direcionais de 4h/12h/24h/72h calculadas pelo instrumento defeituoso;
- utilidade de blocker que contava inconclusivo como acerto;
- qualquer afirmacao de lucro ou edge baseada no JSON antigo.

## 7. Veredito honesto

1. **O replay foi refeito corretamente:** parcialmente. Candles, timeframe, anti-lookahead e desfecho de posicoes passaram; watcher persistente e microgatilho 5m falharam.
2. **O motor detecta direcao e monta planos:** sim, em cerca de 12,3% dos horarios.
3. **O motor executa essas teses:** nao; 0 de 1.077/1.081 planos direcionais.
4. **Teria dado lucro no ano:** operacionalmente ficou em 0 porque nao executou. Forcar todos os planos bloqueados, hipotese irreal, teria resultado negativo nos dois modos.
5. **Pode afrouxar tudo:** nao. Breakout, bullish continuation e Q3 foram claramente fracos.
6. **Pode recalibrar producao agora:** nao. Primeiro e preciso corrigir e medir o acompanhamento persistente entre `WAIT_PULLBACK`/`SCOUT_READY` e o microgatilho.

## 8. Proxima validacao recomendada

Sem alterar thresholds globais, executar em shadow, de forma pareada:

1. baseline atual;
2. `WAIT_PULLBACK` persistente com zona de reentrada propria, sem usar o preco tardio como entrada contrafactual;
3. `SCOUT_READY` acompanhado em 5m ate confirmacao ou invalidacao, preservando `previousPlan`;
4. contrato de `analysis.isExecutable` versus `EXECUTION_ENGINE_NOT_READY`;
5. deduplicacao por evento economico com horizonte nao sobreposto;
6. cortes por regime e walk-forward;
7. repetir primeiro um smoke deterministico e depois o replay multiativo de 90 dias.

Nao remover `ENTRY_TOO_LATE_WAIT_PULLBACK` nem guardas de horario apenas porque bloquearam alguns vencedores. O valor liquido deve ser medido em replay de portfolio, com capacidade liberada, substituicao de trades e custos.

## Artefatos locais

- `audit_results/live_replay_btc_2025/BTC_REPLAY_2025_CONSOLIDATED.json`
- `audit_results/live_replay_btc_2025/BTC_REPLAY_2025_CONSOLIDATED.md`
- `audit_results/live_replay_btc_2025/q1..q4/cache_manifest.json`
- JSON, Markdown e CSVs trimestrais em `audit_results/live_replay_btc_2025/q1..q4/`

Os artefatos brutos ficam ignorados pelo Git por volume. Este relatorio e o registro versionado.
