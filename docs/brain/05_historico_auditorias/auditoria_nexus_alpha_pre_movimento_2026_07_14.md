# Auditoria Nexus Alpha - Pre-Movimento

Data: 2026-07-14
Status: parcial, sem promocao operacional.

## Fluxo atual confirmado

`scannerV2.runRotatingScanner` carrega o universo e o lote rotativo; `tickerPrefilter` filtra spread/liquidez e identifica momentum quente; `structurePrefilter` usa candles fechados de 1h/15m para squeeze, estrutura, momentum e turning point. Os candidatos passam por `analysis/index.js -> analyzeAsset`, que calcula MTF, `preMoveIntelligenceEngine`, `earlyMoveEngine` e `movementLifecycleEngine`. O scanner pode chamar `radarService.addToRadar`; o Setup Watcher/Trigger Engine reanalisa Radar, usa `executionWatcher`, microgatilho e `hybridTrigger`; somente o contrato de sinal automatico pode seguir ao Nexus.

Frequencias relevantes: scheduler executa Fast Discovery e feed em ciclos agendados; Setup Watcher e Trigger Engine possuem timers proprios. O usuario ve `WATCHING/SETUP` antes de qualquer contrato executavel. Nenhuma etapa pode usar candle aberto como confirmacao; os prefilters e o motor removem o ultimo candle quando disponivel.

## Problemas encontrados

| Prioridade | Problema | Estado |
| --- | --- | --- |
| P0 | `Radar.symbol` era unico e Spot/Futures podiam sobrescrever-se. | corrigido em codigo; migracao pendente |
| P0 | `radarService` promovia direcao/score dos agentes shadow. | corrigido |
| P1 | Sweep conflitante precisava de regra direcional explicitamente testada. | corrigido |
| P1 | Nao havia classificacao separada para pre-ignicao/expansao/continuacao/reversao. | criada em shadow |
| P1 | Nao existe ainda historico metrado de oportunidade/snapshot para lead time. | pendente |
| P2 | Script legado `generate_nexus_reports.mjs` tinha conclusoes fixas e nao podia ser usado como prova. | corrigido em 2026-07-15 |

## Alteracoes desta etapa

| Arquivo | Correcao | Teste |
| --- | --- | --- |
| `models/Radar.js` | indice composto e campos de oportunidade/snapshot | `radarIdentity.test.js` |
| `scanner/radarService.js` | fronteira oficial/shadow e identidade composta no caminho de inclusao | `radarIdentity.test.js` |
| `analysis/marketRegimeEngine.js` | sweep alinhado por direcao | `marketRegimeEngine.test.js` |
| `scanner/discoveryRouteClassifier.js` | rotas observacionais | `discoveryRouteClassifier.test.js` |

## Atualizacao de integridade - 2026-07-15

| Arquivo | Correcao | Validacao |
| --- | --- | --- |
| `scanner/radarService.js` e `cvdStreamService.js` | consultas e updates usam `_id` ou identidade composta | busca estatica sem consulta Radar por simbolo isolado |
| `signalJournal.js` | normalizacao por classe e preservacao de mercados tradicionais | `signalJournal.test.js` |
| `scanner/marketDataAvailability.js` | ausencia de derivativos explicita, sem zeros fabricados | `marketDataAvailability.test.js` |
| `periodicEvaluator.js` | status de amostra, win rate `N/A` e grupos por mercado/classe | `periodicEvaluator.test.js` |
| `simulation/generate_nexus_reports.mjs` | metricas calculadas e remocao de conclusoes fixas | `legacyNexusReportGenerator.test.js` |

Validacao desta atualizacao: 85 testes focados aprovados, mais 22 testes finais focados e 2 testes CVD aprovados, checks de sintaxe aprovados e build Vite aprovado. O dry-run Mongo encontrou 25 entradas e zero duplicatas; `--apply` nao foi executado sem aprovacao explicita. A suite `npm test` parou no frontend por ausencia de `@testing-library/dom`, e a tentativa da bateria backend integral excedeu 120 segundos; os grupos relacionados ao patch passaram isoladamente. Nao houve replay novo, mudanca de threshold ou promocao operacional.

## Veredito atual

Ainda nao ha dados para responder quantas oportunidades foram precoces, se superam controles ou se uma rota e validada. O sistema nao esta pronto para execucao automatica por causa desta auditoria. A proxima etapa e executar e revisar o dry-run da migracao, aplicar o indice somente apos confirmar duplicatas, registrar snapshots metricos e rodar replay/walk-forward anti-lookahead com grupos de controle equivalentes.

Links: [[varredura_automatica]], [[motor_de_analise]], [[backtest]], [[bugs_abertos]]
