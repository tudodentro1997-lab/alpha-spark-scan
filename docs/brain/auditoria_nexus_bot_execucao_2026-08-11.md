# Auditoria end-to-end do Nexus Bot - 2026-08-11

## Escopo e regra de seguranca

Auditoria somente leitura da triagem, scanner, Radar, gatilho 5m, contratos, Risk Guard,
executor e reconciliacao com Binance Futures. Nenhuma ordem foi enviada, cancelada ou
alterada. Os testes de falha foram executados apenas com mocks locais e removidos ao fim.

Janela operacional medida: `2026-08-11T08:11:00Z` a `2026-08-11T10:13:16Z`.

## Veredito executivo

**NO-GO para execucao REAL autonoma sem supervisao ate corrigir os itens P0.**

O bot esta ligado e varrendo. A API Binance tambem esta valida. O motivo imediato de nao
haver trades automaticos nao e chave expirada nem falha de envio: nenhum candidato chegou
ao executor. Em 200 snapshots registrados de 5m, o maior score foi 58 para um minimo de
70; todos ficaram em `NEUTRAL`, nenhum foi executavel e apenas 6 tiveram alinhamento 5m/15m.
Esses registros nao podem ser chamados de independentes por candle: a revisao posterior
confirmou que o timestamp do candle fechado estava nulo no gravador shadow.

Ao mesmo tempo, a camada de execucao possui tres falhas reproduzidas que podem comprometer
SL/TP e idempotencia quando um sinal finalmente passar. Portanto, simplesmente baixar o
score agora aumentaria risco sem demonstrar maior assertividade.

## Fluxo real

```text
Scheduler
  -> scannerV2 (universo, liquidez, estrutura e priorizacao)
  -> analysisService.analyzeAsset 15m (tese estrutural)
  -> analysisService.analyzeAsset 5m (rota rapida)
  -> autoSignalTimeframePolicy (alinhamento, timing, plano e score)
  -> Auto Signal Feed (ENTRY/EXECUTABLE)
  -> Radar WATCHER (tese ainda nao pronta)
  -> Radar TRIGGER 5m (candle fechado + microestrutura)
  -> Risk Guard + contrato oficial
  -> BinanceExecutor (intent persistido, ordem, SL e TPs)
  -> TradeMonitorEngine (posicao, protecao e reconciliacao)
  -> Binance Futures
```

Arquivos centrais:

| Etapa | Arquivo | Responsabilidade |
|---|---|---|
| Agendamento | `backend/src/services/schedulerService.js` | scan 15m, descoberta 5m, watcher 3m, trigger 5m, sync e monitor |
| Coordenacao | `backend/src/services/schedulerWorkloadCoordinator.js` | filas, prioridade e deduplicacao de ciclos |
| Triagem | `backend/src/services/scanner/scannerV2.js` | universo, liquidez, estrutura, analise 15m/5m e funil |
| Politica 5m | `backend/src/services/scanner/autoSignalTimeframePolicy.js` | exige plano, score, alinhamento 15m e timing operavel |
| Radar | `backend/src/services/scanner/radarService.js` | WATCHER, TRIGGER, slots e chamada do executor |
| Contrato | `backend/src/services/autoSignalFeedService.js` | somente `ENTRY`/`EXECUTABLE` com plano valido |
| Risco | `backend/src/services/riskGuard.js` | limites diarios, perdas, score e concorrencia |
| Execucao | `backend/src/services/binanceExecutor.js` | intent, lote, entrada, SL, TP e emergencia |
| Exchange | `backend/src/services/exchange/BinanceAdapter.js` | traducao CCXT para ordens Binance |
| Reconciliacao | `backend/src/services/TradeMonitorEngine.js` | compara banco, posicao e ordens fisicas |

## Funil observado

### Scanner Futures

| Metrica | Total |
|---|---:|
| Ciclos | 16 |
| Selecionados | 352 |
| Analises profundas concluidas | 194 |
| Falhas de dados obrigatorios | 21 |
| Publicaveis | 0 |
| Executaveis | 0 |
| Enviados ao executor | 0 |
| Executados | 0 |
| Radar rastreados | 138 |
| Radar rejeitados | 56 |

Principais eliminacoes: `SCORE_BELOW_DIRECTIONAL_MINIMUM` 201,
`RANGING_STRUCTURE` 53, timing/pullback 33, `TARGET_ZONE_RR_TOO_LOW` 24,
`AGAINST_ASSET_4H_TREND` 21 e dados 5m/15m indisponiveis 21. As contagens podem se
sobrepor porque um snapshot pode ter mais de um blocker.

### Rota 5m

| Metrica | Resultado |
|---|---:|
| Snapshots registrados | 200 |
| Stage `NEUTRAL` | 200 |
| Direcao LONG/SHORT/NEUTRAL | 17 / 21 / 162 |
| Alinhados 5m/15m | 6 |
| Plano aprovado | 32 |
| Executaveis | 0 |
| Score minimo/medio/maximo | 0 / 36,07 / 58 |
| Score >= 70 | 0 |

Conclusao: a rota esta operacional por configuracao (`AUTOSCAN_5M_MODE=operational`),
mas o score produzido e o estado `NEUTRAL` tornam o gate de 70 inalcancavel nesta amostra.
Isso pode ser mercado sem edge, calibracao incompativel ou erro de composicao; ainda nao ha
evidencia para escolher uma dessas explicacoes nem para baixar o threshold.

### Radar e frequencia

- Trigger: 23 ciclos, mediana 291,9 s, 47 analises concluidas, 22 falhas de dados e zero gatilhos.
- Discovery: mediana 475,1 s e p95 717,4 s, apesar do timer de 5 minutos.
- Workload atual: fila de trigger Futures separada e sem espera; fila de discovery teve media
  global de 268 s e acumulava Spot/Watcher/mercados tradicionais.
- Radar: 24/25 slots, todos `WATCH`, 18 WATCHER e 6 TRIGGER; 24 em `OBSERVAR`.
- Existem itens com mais de 27 horas e qualidade zero cujo TTL e renovado a cada atualizacao.
  Isso ocupa slots e reduz renovacao do universo; houve 7 rejeicoes por capacidade.

## Falhas confirmadas

| Prioridade | Local | Falha | Evidencia | Impacto |
|---|---|---|---|---|
| P0 | `TradeMonitorEngine.js:1263,1307` | `expectedTargets` e declarado dentro do bloco e usado fora | Teste isolado produziu `ReferenceError: expectedTargets is not defined` | TPs divergentes nao sao reconciliados |
| P0 | `binanceExecutor.js:1028` | qualquer stop existente e aceito quando `oldStopPrice` e nulo | stop 0,80/lote 5 foi aceito para pedido 0,90/lote 10 | posicao pode ser marcada protegida pelo stop errado |
| P0 | `binanceExecutor.js:1045` | cancela stops antigos antes de confirmar o novo | leitura direta do fluxo | janela sem protecao se a criacao falhar |
| P0 | `BinanceAdapter.js:23` e `BaseExchangeAdapter.js:240` | timeout/5xx vira `EXCHANGE_ERROR` definitivo | mock de timeout retornou `EXCHANGE_ERROR`, nao `UNKNOWN` | retry futuro pode duplicar uma ordem executada |
| P0 | `BinanceAdapter.js:23` | `filled || amount` presume fill total | leitura direta do retorno | estado `ENTRY_FILLED` pode divergir de fill parcial/ACK |
| P1 | `Trade.js:94-95` | indices de `clientOrderId` e `executionLockKey` nao sao unicos | schema usa apenas `sparse: true` | duas instancias/restart podem criar intents duplicados |
| P1 | `radarService.js:205-321` | atualizacao renova `expiresAt` mesmo sem tese operacional | itens com qualidade zero persistem por muitas horas | Radar envelhecido e perda de cobertura |
| P1 | `schedulerService.js:271-325` | discovery, watcher e mercados secundarios disputam fila pesada | p50 discovery 7,9 min; media de espera global 268 s | sinal 5m pode chegar tarde |
| P1 | Radar Trigger | 22/69 coletas obrigatorias falharam | 31,9% da selecao nao chegou a analise | oportunidades nao avaliadas no candle esperado |
| P2 | Score/rota 5m | score maximo 58 para gate 70; 200/200 `NEUTRAL` | snapshot shadow operacional | rota nominalmente ativa, mas sem saida possivel na janela |

## Testes

Suite existente focada: **45/45 aprovados** (`binanceExecutor` e `nexusAgents`). Isso mostra
que as regras cobertas continuam estaveis, mas tambem revelou lacunas de cobertura.

Tres testes adversariais temporarios foram executados e falharam como esperado:

1. stop de preco/lote incorretos nao deveria provar protecao;
2. timeout apos submissao deveria permanecer `EXECUTION_STATUS_UNKNOWN`;
3. divergencia de TP deveria chamar substituicao sem erro de escopo.

Resultados reais: 0/3 passaram. Os testes foram removidos apos registrar a evidencia e
devem voltar como testes permanentes junto das correcoes.

## Binance e seguranca

Leitura assinada em `2026-08-11T10:13:29Z`:

- Futures e leitura habilitados;
- restricao por IP habilitada;
- saques desabilitados;
- nenhuma expiracao de autoridade informada;
- nenhuma falha sensivel de autenticacao/rate limit nos logs da janela.

Logo, a API nao esta expirada e nao explica o zero de trades.

Existe uma posicao manual REAL `TUT/USDT:USDT`, SHORT, 3.253 contratos, entrada media
0,1052288, sem qualquer ordem aberta de SL/TP na Binance e sem plano no registro local.
Como `isManual=true`, o reconciliador a ignora intencionalmente. Ela nao foi alterada nesta
auditoria. O lucro nao elimina o risco de ficar sem protecao.

O modo da conta Binance (One-way ou Hedge) nao foi confirmado nesta auditoria por falha
intermitente ao recuperar a credencial para a consulta adicional. O adaptador atual nao envia
`positionSide`; portanto, o modo deve ser validado no boot e a execucao deve bloquear se for
Hedge ate o payload estar implementado e testado.

## Comparacao com o contrato oficial

A documentacao oficial da Binance estabelece que:

- timeout e 5xx podem ter status de execucao desconhecido; deve-se consultar a ordem ou o
  User Data Stream antes de repetir;
- `newClientOrderId` identifica a ordem e deve ser usado para reconciliacao idempotente;
- `closePosition=true` em STOP_MARKET/TAKE_PROFIT_MARKET e Close-All e nao aceita quantidade;
- Hedge Mode exige `positionSide`; `reduceOnly` possui restricoes nesse modo;
- `ACCOUNT_UPDATE`/eventos de ordens devem ser preferidos para estado oportuno, com REST como
  reconciliacao;
- `/fapi/v1/order/test` permite validar payload e assinatura sem enviar ao matching engine.

Referencias:

- https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/trade#new-order
- https://developers.binance.com/en/docs/products/spot/rest-api
- https://developers.binance.com/en/docs/introduction

## Plano de correcao

### P0 - seguranca antes de liberar REAL

1. Corrigir o escopo de `expectedTargets` e cobrir TP ausente, parcial, expirado e divergente.
2. Validar stop por tipo, lado, trigger, lote/Close-All, `reduceOnly` e `positionSide`.
3. Substituir stop em duas fases: criar e confirmar o novo antes de cancelar o antigo. Se a
   exchange impedir coexistencia, manter o antigo e retornar `REVIEW_REQUIRED`, sem lacuna.
4. Criar estado `ENTRY_SUBMISSION_UNKNOWN`; consultar por `clientOrderId`, posicao e stream
   antes de marcar rejeitado ou permitir retry.
5. Nao presumir fill. Exigir status/fills/posicao confirmados e tratar parcial explicitamente.
6. Validar One-way/Hedge no boot e bloquear payload incompativel.

Gate: testes adversariais, Binance test endpoint/testnet, reinicio no meio da submissao e
shadow por 24-48 horas sem divergencia entre intent, ordem, posicao e protecao.

### P1 - cobertura e latencia

1. Separar filas Futures discovery/watcher das filas Spot e tradicionais.
2. Limitar tempo por coleta e reutilizar candles fechados com cache por timestamp do candle.
3. Medir por ciclo latencia, taxa de dados completos e idade do candle no momento do trigger.
4. Expirar Radar por idade da ultima tese valida, nao por simples atualizacao; remover itens
   sem direcao/plano/qualidade apos checks consecutivos.
5. Consumir User Data Stream para `ORDER_TRADE_UPDATE`/`ACCOUNT_UPDATE`, mantendo REST como
   verificador e mecanismo de recuperacao.
6. Tornar os indices idempotentes unicos por conta/exchange/clientOrderId.

Gate: trigger p95 menor que um candle de 5m, dados obrigatorios >=95% e Radar sem item sem
tese por mais de um TTL.

### P2 - assertividade e frequencia

1. Investigar por que `ENTRY`/direcao e score divergem e por que todos os snapshots 5m ficaram
   `NEUTRAL`.
2. Reexecutar replay com o mesmo pipeline de producao, candle seguinte, taxas e slippage.
3. Comparar gate 70 apenas em shadow com 60/65/70/75, sem promover automaticamente.
4. Separar UI e produto em Elite, Alta Confianca e Radar/Agressivo, mantendo somente sinais
   confirmados no executor.
5. Medir MFE, MAE, TP antes do SL, expectativa em R, drawdown e oportunidades perdidas por
   blocker. Win rate isolado nao aprova configuracao.

Gate: walk-forward/OOS, estabilidade por ativo/regime/direcao e resultado superior a controles
simples depois de custos. Nao ha edge comprovado com os dados desta auditoria.

## Ordem recomendada

1. Decidir manualmente a protecao da posicao TUT, fora de qualquer automacao silenciosa.
2. Corrigir e testar os cinco defeitos P0 da execucao.
3. Rodar preflight Binance sem matching engine e teste de recuperacao de timeout/restart.
4. Corrigir Radar envelhecido e falhas de coleta/latencia.
5. Somente depois calibrar a rota 5m em shadow/replay.
6. Promover em etapas: TEST -> shadow -> REAL com lote minimo e kill switch -> ampliacao.

## Limitacoes

- A janela quantitativa tem pouco mais de duas horas e nao prova edge nem ausencia de edge.
- Nenhuma ordem real foi usada para testar os defeitos.
- O modo Hedge/One-way ficou nao confirmado.
- Os logs de testes mockados aparecem no arquivo operacional; eles foram identificados pelo
  horario dos testes e nao foram contabilizados como execucao real.
- A posicao TUT e manual e nao deve ser atribuida ao Nexus automatico.

## Adendo apos revisao critica - 2026-08-11

O questionamento do usuario sobre ausencia total de oportunidades levou a uma segunda
auditoria focada em cobertura e apresentacao. Ela corrigiu uma conclusao anterior e encontrou
falhas adicionais:

1. `BTC` e `ETH` estao configurados como fixos em Futures, mas `XAU` nao esta. XAU aparece
   apenas nas rotas Forex/Commodity.
2. A rota tradicional tenta obter `XAUUSD=X` no Yahoo e recebe repetidamente `No data found`.
3. A Binance Futures lista `XAUUSDT` como `TRADIFI_PERPETUAL` em estado `TRADING`, mas ele
   nao e incluido entre os fixos do Nexus Futures.
4. Mesmo BTC/ETH sendo adicionados ao lote, o indicador `fixedCycleAsset` nao e repassado como
   excecao ao `structurePrefilter`. Portanto, "fixo" significa selecionado no inicio do ciclo,
   nao necessariamente analisado profundamente em 5m/15m.
5. O gravador shadow nao encontra o timestamp do candle fechado. Na amostra ampliada, 329/329
   registros tinham `candidate5m.antiRepaint.candleTimestamp=null`; IDs baseados no horario de
   captura nao provam independencia por candle.
6. Na amostra ampliada havia 59 teses direcionais 5m (30 LONG, 29 SHORT). Cinquenta tinham
   plano aprovado e estavam bloqueadas por timing, mas todas as 59 receberam stage `NEUTRAL`.
7. A rota FAST_5M e excluida do handoff operacional ao Radar. Quando nao e publicavel, vira
   apenas candidato de exibicao do ciclo.
8. O feed chama uma faixa de `AGGRESSIVE_RADAR`, mas `buildAutoSignalFeedItem` exige stage
   `SETUP`/`ENTRY`/`EXECUTABLE` e score minimo 70 para qualquer faixa. Assim, oportunidades
   antecipadas com score 35-58 nao aparecem nessa secao, mesmo quando possuem direcao e plano.

Conclusao corrigida: o mercado nao ficou literalmente sem teses. O sistema detectou teses,
mas a combinacao de cobertura incompleta, stage global baseado em score, exclusao do FAST_5M
do Radar e filtro minimo compartilhado pelo feed ocultou todas elas. Isso nao significa que as
59 eram entradas validas; significa que deveriam ter aparecido como observacao, pullback ou
confirmacao pendente, sem serem confundidas com sinais automaticos confirmados.

## Implementacao aprovada e validacao - 2026-08-11

As correcoes abaixo foram aplicadas sem reduzir os gates de execucao confirmada:

1. Timeout, erro de rede e 5xx durante submissao de ordem agora retornam
   `EXECUTION_STATUS_UNKNOWN`, sem retry automatico.
2. Resposta de ordem sem quantidade preenchida nao presume mais o lote solicitado como fill.
   O executor consulta `fetchOrder` e a posicao assinada; sem confirmacao, mantem o intent em
   `PENDING_ENTRY` e nao cria SL/TP sobre uma posicao presumida.
3. Stop existente so e aceito quando tipo, lado, trigger e lote/Close-All correspondem. O novo
   stop e criado e confirmado antes do cancelamento do obsoleto, com tres leituras curtas para
   tolerar propagacao da exchange.
4. A reconciliacao de TP teve o erro de escopo de `expectedTargets` corrigido e ganhou teste que
   prova a substituicao dos alvos restantes.
5. Um intent pendente recuperado por posicao real tenta confirmar protecao fisica antes de seguir.
6. Futures fixos agora incluem BTC, ETH e XAU; os tres atravessam a triagem para analise profunda,
   mas nao recebem score, stage ou permissao de execucao por serem fixos.
7. O shadow 5m usa `antiRepaintLedger.timeframes[tf].lastClosedTime` e
   `marketSnapshot.asOfTime`; o ID volta a ser estavel por candle fechado.
8. O feed separa os pisos: `ENTRY/EXECUTABLE` continuam com score minimo 70; Radar aceita
   `WATCHING`, `PRE_MOVEMENT`, `WAIT_CONFIRMATION`, `SETUP` e `SCOUT_READY` a partir de 50,
   sempre com `readyToTrade=false`.
9. `feedResults` combina entradas e observacoes. Isso permite mostrar Agressivo/Radar mesmo
   quando existe uma entrada confirmada no mesmo ciclo, sem misturar os contratos.

### Primeiro ciclo real apos reinicio

O backend foi reiniciado e respondeu saudavel na porta 3001 com uptime novo. O boot confirmou
modo REAL, scheduler macro 15m, Trigger 5m e Autoscan Futures 5m/15m.

| Metrica | Resultado |
|---|---:|
| Universo Futures | 528 |
| Selecionados, incluindo fixos | 23 |
| Priorizados para analise | 20 |
| Analises profundas concluidas | 19 |
| Falhas de dado obrigatorio | 1 |
| Dados opcionais degradados | 9 |
| Entradas publicadas/executaveis/executadas | 0 / 0 / 0 |
| Radar rastreados/rejeitados | 8 / 11 |
| Duracao aproximada | 4 min 6 s |

O shadow registrou no mesmo candle fechado (`1786452000000`) ETH, XAU e BTC. Isso confirma
que XAUUSDT Futures passou a fazer parte da leitura fixa real, e nao apenas da lista declarada.

O feed persistido deixou de retornar zero absoluto:

- BMT, 5m, score 58, `WATCHING`, Agressivo/Radar;
- BTR, 5m, score 57, `WATCHING`, Agressivo/Radar;
- ambos `readyToTrade=false` e bloqueados por `STRUCTURAL_STOP_TOO_WIDE`.

Portanto, a mudanca aumentou cobertura e transparência sem transformar esses dois setups em
ordens. Neste ciclo nao existiu sinal que atendesse simultaneamente score 70, alinhamento 15m,
timing limpo, plano estrutural e Risk Guard.

### Validacao automatizada

- Regressao focada: **111/111 aprovados**.
- Backend amplo: **645 aprovados**, 2 falhas e 27 cancelamentos. As falhas/cancelamentos vieram
  de DNS/whitelist/buffering do MongoDB Atlas e testes de credito/arquivo/seguranca dependentes.
- Frontend amplo: 6 falhas preexistentes no trabalho em andamento, sendo 1 em
  `ManualAnalysisModal` e 5 em `RadarPanel`, por textos/seletores desatualizados. Nenhum arquivo
  frontend foi alterado nesta correcao.
- `git diff --check` focado: aprovado; apenas avisos de conversao LF/CRLF.

### Riscos residuais e proximos gates

1. O ciclo consumiu quase todo o candle de 5m. A coleta opcional de ativos novos ainda apresenta
   timeouts; a meta p95 menor que 5 minutos ainda nao esta comprovada por varios ciclos.
2. A capacidade do Radar rejeitou tres teses por `RADAR_CAPACITY_FULL`; a politica de expiracao
   de itens antigos precisa de uma rodada separada com testes de nao remocao de tese valida.
3. O stage bruto dos snapshots 5m continua `NEUTRAL`; a UI agora recebe a observacao normalizada,
   mas a composicao de stage deve ser auditada antes de qualquer recalibracao de score.
4. O modo Binance One-way/Hedge continuou nao confirmado. Duas consultas isoladas falharam por
   DNS/buffering do MongoDB. Nao foi feita suposicao e nenhuma ordem foi usada no teste.
5. Nao ha promessa de lucro nem edge comprovado. A aprovacao atual cobre funcionamento,
   observabilidade e protecoes de software; assertividade exige replay e walk-forward/OOS.
