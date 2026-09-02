# Auditoria Open Source: Qualidade e Observabilidade - 2026-09-02

## Escopo e leitura

Foram lidos os documentos obrigatorios de arquitetura, regras, motor, execucao, sinais, dados, seguranca, historico e manifests. A fonte oficial confirmada e `backend/src/services/analysis/index.js`; a arvore legada `server/` nao foi usada como fonte do motor. Estado inicial: branch `feat/andros-mobile-first-simple-pro-2026-08-05`, worktree ja alterada pelo usuario e preservada, Node `v24.14.1`, deploy por `backend/server.js` e Mongo por `MONGO_URI`/`MONGODB_URI`.

## Fluxo confirmado

`providers/candles -> exchange/cache -> indicadores -> analysis/index.js -> scannerV2 -> Radar -> AutoSignalFeed -> contrato -> Risk Guard -> executor -> monitor -> journal/simulacao -> REST/WebSocket -> frontend`.

- `exchange.js` centraliza CCXT/Yahoo, throttle e circuit breaker.
- Analise manual parte de `marketController.getAnalyze`; o scanner oficial e `scannerV2.runRotatingScanner`.
- Journal e simulacao sao separados em `signalJournal` e `simulatedNexusAuditService`.
- O agendador em uso e `SchedulerWorkloadCoordinator` em memoria. Tambem existe BullMQ `NexusTradeMonitor`, com attempts 3, backoff exponencial de 2 s, retencao de falhas 1000 e worker projetado com concorrencia 5/limite 10 jobs/s. O worker esta comentado no boot, portanto nao esta ativo no deploy atual.

## Classificacao de projetos

| Item | Problema real / evidencia | Beneficio, risco e custo | Licenca | Decisao |
| --- | --- | --- | --- | --- |
| Prometheus client | Havia contadores locais de provider, mas sem endpoint Prometheus, histogramas do pipeline ou metrica de fila. | Alto / baixo / contadores-histogramas em memoria. | Apache-2.0 | IMPLEMENTAR AGORA |
| Bull Board | BullMQ ja existe, sem painel administrativo; worker ainda nao sobe. | Alto / medio / dependencias Node so quando flag. | MIT | IMPLEMENTAR AGORA, leitura |
| Politica de universo | `tickerPrefilter` tem gates locais, sem contrato unico de stablecoin, token alavancado, idade, candles ou risco de contrato. | Alto / medio / CPU desprezivel. | Codigo proprio | IMPLEMENTAR AGORA |
| QuantStats | Journal existe, mas protecao invalida e amostra pequena impedem conclusoes institucionais. | Alto futuro / medio / Python separado. | Apache-2.0 | IMPLEMENTAR DEPOIS |
| TA-Lib | Nao existe oraculo independente para indicadores. | Alto para auditoria / baixo no runtime. | BSD-2-Clause | USAR SOMENTE EM AUDITORIA |
| Freqtrade | GPL-3.0 e motor paralelo. | Medio para comparacao / alto juridico. | GPL-3.0 | USAR SOMENTE EM AUDITORIA |
| Scrapling | Sem processo Python, contrato HTTP, parser testado ou termos por fonte. | Medio / medio / servico separado. | BSD-3-Clause | IMPLEMENTAR DEPOIS |
| GoPlus SDK | `icoService.js` ja chama GoPlus direto/em lote e `icoService.test.js` cobre honeypot, taxa, proxy e pendencia. | Baixo incremental / duplicacao. | Apache-2.0 | NAO IMPLEMENTAR |
| OpenTelemetry | Tracing distribuido ainda nao e necessidade comprovada apos Prometheus. | Medio futuro / medio. | Apache-2.0 | IMPLEMENTAR DEPOIS |
| OpenBB e Hummingbot | Plataforma ampla/AGPL ou motor paralelo. | Baixo imediato / alto de licenca-arquitetura. | AGPL-3.0 / Apache-2.0 | NAO IMPLEMENTAR |
| Smart Money Concepts | Swing high/low pode depender de candles posteriores. | Offline somente / alto lookahead. | MIT | USAR SOMENTE EM AUDITORIA |
| Skfolio | Pode avaliar concentracao, sem autorizar alocacao agora. | Medio futuro / medio. | BSD-3-Clause | IMPLEMENTAR DEPOIS |

## Implementado

### Metricas protegidas

- Adicionados `backend/src/services/observability/metrics.js`, `timing.js` e `metricsRoutes.js` usando `@prometheus-io/client`.
- `METRICS_ENABLED=false` por padrao; quando desligado, toda chamada e no-op. Falha de metrica nao pode quebrar caminho de trading.
- `GET /internal/metrics` so monta com metricas ligadas e `METRICS_REQUIRE_ADMIN=true`; usa `adminLimiter` e `requireAdmin`.
- Metricas: HTTP, analise, erros, providers, timeout/429, cache, ciclos/rejeicoes do scanner, sinais, circuit breaker, espera/falhas de fila, analise manual ativa, RSS e CPU.
- Labels tem listas finitas de provider, operacao, mercado, modo, timeframe, resultado, motivo e fila. Simbolo, usuario, URL com parametros, token e corpo financeiro nao entram em labels.
- Instrumentados: analise manual, OHLCV/ticker/circuit breaker, provider adapters, cache manual, scanner, journal e coordenador de workloads.

### Bull Board administrativo

- Novo `bullBoard.js`; `BULL_BOARD_ENABLED=false`, `BULL_BOARD_READ_ONLY=true` e rota `/admin/internal/queues` por padrao.
- Router e montado depois de `adminLimiter` e `requireAdmin`; payload e retorno sao redigidos. Read-only bloqueia retry e acoes destrutivas.
- Falha de Redis/import retorna sem derrubar backend. O painel nao sobe worker nem cria job.
- `bullmq` e `ioredis` foram adicionados ao pacote raiz porque existiam em `backend/package.json`, mas nao no `node_modules` resolvido pelo processo raiz. Este foi um erro real encontrado no teste.

### Politica central do universo

- Novo modulo puro `assetUniversePolicy.js`, versao `asset-universe-v1`.
- Rejeita stablecoin base, token alavancado, listagem explicitamente menor que 7 dias, menos de 20 candles quando informados e risco de contrato `RISK`/`SUSPICIOUS`.
- Preserva BTC, ETH, GOLD e XAU. Forex, acoes e commodities nao recebem filtros cripto por inferencia.
- Cada decisao retorna `allowed`, `reasonCode`, `humanReason`, `severity`, `source`, `evaluatedAt`, `policyVersion` e `evidence`.
- O scanner aplica a politica antes do prefilter e expone somente totais agregados por motivo. Score, thresholds, spread, TP/SL, Risk Guard e executor nao mudaram.

## Riscos e pendencias

- `prefilter.js` ainda remove o ultimo candle por posicao apesar de `isClosed`; risco ja aberto, fora do escopo.
- FAST_5M, promocoes do Radar e `INVALID_PROTECTION` contaminando metricas continuam riscos documentados. Nao foram recalibrados nem mascarados.
- Bull Board nao foi conectado a Redis de producao; o teste cobre flag, read-only, redacao e falha de bootstrap.
- QuantStats, TA-Lib, Freqtrade e Scrapling precisam de dataset congelado e contrato separado. Nenhum e runtime de decisao.
- GoPlus ausente continua pendencia/risco no ICO Scanner existente; ausencia jamais vira seguranca verde.

## Dependencias, ambiente e testes

Dependencias novas: `@prometheus-io/client@^0.16.1`, `@bull-board/api@^9.6.1`, `@bull-board/express@^9.6.1`, `bullmq@^5.77.6`, `ioredis@^5.11.0`.

Variaveis:

```env
METRICS_ENABLED=false
METRICS_ROUTE=/internal/metrics
METRICS_REQUIRE_ADMIN=true
METRICS_COLLECT_DEFAULTS=true
BULL_BOARD_ENABLED=false
BULL_BOARD_READ_ONLY=true
BULL_BOARD_ROUTE=/admin/internal/queues
```

Resultado real:

- `node --test backend/src/tests/observabilityMetrics.test.js backend/src/tests/assetUniversePolicy.test.js backend/src/tests/bullBoard.test.js`: 10/10 aprovados.
- `node --check` em modulos de observabilidade, politica, scanner, exchange, controller, journal, app e env: aprovado.
- `git diff --check`: aprovado.
- `npm audit --omit=dev --json`: 30 vulnerabilidades de producao reportadas (4 criticas, 13 altas, 11 moderadas, 2 baixas). Nenhuma biblioteca adicionada aparece como achado direto, mas o grafo atual inclui pendencias em Axios, ws, Nodemailer, React Router e transitivas; nao e base de release institucional limpa.
- `npm.cmd run build`: o sandbox bloqueou leitura exigida pelo esbuild; a repeticao fora dele iniciou Vite, mas o runner deixou subprocessos sem conclusao antes do limite. Build nao foi aprovado nesta entrega.
- `npm.cmd run lint`: ESLint iniciou e consumiu CPU, mas terminou fora do ciclo observavel do runner sem codigo de saida capturado. Lint nao foi aprovado nesta entrega; a suite completa tambem nao foi executada pelo mesmo limite operacional.
- Smoke de import: `CVD_DISABLE_AUTOSTART=true`, metricas e Bull Board desligados; `backend/src/app.js` importou com sucesso. Avisos preexistentes observados: Firebase sem service account e indice Mongoose duplicado em `canonicalUrl`.

Proximo bloco recomendado: exportador congelado do journal e relatorio independente, separando Radar, sinal publicado, simulacao, TEST e REAL. Depois, validar TA-Lib offline antes de qualquer alteracao do motor.

Links: [[infraestrutura]], [[seguranca]], [[varredura_automatica]], [[backtest]], [[ico_scanner]], [[bugs_abertos]], [[changelog]], [[memoria_principal]]
