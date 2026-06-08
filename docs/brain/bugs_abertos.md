# Bugs Abertos

Este arquivo registra problemas, suspeitas e riscos que ainda precisam de auditoria ou correcao.

## Modelo

```md
## AAAA-MM-DD - Titulo

Severidade: CRITICO | ALTO | MEDIO | BAIXO
Status: ABERTO
Modulo:
Arquivo(s):
Descricao:
Impacto:
Como reproduzir:
Evidencia:
Plano de correcao:
Links:
- nome_da_nota_relacionada
```

## Lista Atual

### 2026-06-05 - Relatorios antigos do backtest Nexus contradizem metricas reais

Severidade: CRITICO
Status: ABERTO
Modulo: Nexus / Backtest / Auditoria
Arquivo(s): `backend/src/services/simulation/generate_nexus_reports.mjs`, `trades_nexus_backtest_90d.csv`, `nexus_backtest_raw_results.json`
Descricao: O gerador antigo escreve conclusoes otimistas sobre score, aprovacao e robustez, mas o CSV real auditado mostra 424 sinais, 61 wins, 349 losses, win rate de 14,39% e expectancy de -0,499R.
Impacto: Pode induzir decisao errada sobre liberar execucao automatica ou calibrar filtros com base em narrativa falsa.
Como reproduzir: Comparar textos gerados por `generate_nexus_reports.mjs` com agregacao de `trades_nexus_backtest_90d.csv`.
Evidencia: Auditoria em `audit_results/nexus_decision_audit_2026-06-05/`.
Plano de correcao: Reescrever gerador para derivar todas as conclusoes das metricas e invalidar relatorios quando o CSV nao tiver campos suficientes.
Links:
- [[backtest]]
- [[regras_nexus]]

### 2026-06-05 - Backtest Nexus antigo mede modo agressivo com blockers ativos

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Backtest
Arquivo(s): `backend/src/services/simulation/nexus_audit_runner.mjs`, `nexus_backtest_raw_results.json`
Descricao: O backtest bruto transforma score >= 50 em trade agressivo mesmo quando o motor tinha blockers como `RANGING_STRUCTURE`, `ENTRY_TOO_LATE_WAIT_PULLBACK` e `TARGET_ZONE_RR_TOO_LOW`.
Impacto: Mistura sinal executavel com watchlist/bloqueado e distorce win rate, drawdown e expectativa.
Como reproduzir: Agregar `nexus_backtest_raw_results.json.results[*].blockers`; ha 328 ocorrencias de `RANGING_STRUCTURE`.
Evidencia: `audit_results/nexus_decision_audit_2026-06-05/nexus_decision_audit.csv`.
Plano de correcao: Backtest oficial deve usar o mesmo pipeline do Radar + Hybrid Trigger + executor paper, preservando `WATCH`, `SCOUT`, `FULL` e blockers.
Links:
- [[backtest]]
- [[regras_nexus]]

### 2026-06-05 - Suite completa do binanceExecutor possui falhas legadas de registry em testes antigos

Severidade: MEDIO
Status: ABERTO
Modulo: Nexus / Testes
Arquivo(s): `backend/src/tests/binanceExecutor.test.js`, `backend/src/services/exchange/ExchangeRegistry.js`
Descricao: O teste especifico do TEST automatico passa, mas a suite completa do arquivo possui falhas antigas quando alguns testes legados dependem de registry nao inicializado.
Impacto: Pode dificultar validacao completa do executor.
Plano de correcao: Isolar mocks do ExchangeRegistry ou inicializar registry nos testes legados.
Links:
- [[regras_nexus]]

### 2026-06-07 - Trigger Engine frequentemente perde ciclos por sobreposicao

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Radar / Scheduler
Descricao: O Trigger Engine de Futures e Spot frequentemente ainda esta executando quando o proximo ciclo inicia, gerando `Ciclo trigger ignorado`.
Impacto: Reduz a frequencia efetiva de reavaliacao e pode perder gatilhos rapidos.
Plano de correcao: Medir tempo por ativo e etapa, limitar trabalho duplicado, reutilizar candles em cache e separar prioridades Futures/Spot.
Links:
- [[nexus_execucao]]
- [[varredura_automatica]]

### 2026-06-07 - Rate limit recorrente na Bybit reduz cobertura do Radar

Severidade: ALTO
Status: ABERTO
Modulo: Dados / Nexus / Radar
Descricao: Chamadas OHLCV da Bybit Futures atingem `Too many visits`, abrem o circuit breaker e deixam ativos sem candles suficientes.
Impacto: Parte dos ativos nao chega ao motor de analise e o Trigger Engine gasta tempo em chamadas que falham.
Plano de correcao: Aplicar rate limiter por exchange, cache compartilhado de OHLCV e backoff mais longo com exclusao temporaria da fila.
Links:
- [[api_exchanges]]
- [[nexus_execucao]]
- [[backtest]]

### 2026-06-05 - Risco de motores paralelos divergentes

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Analise manual / Varredura / Backtest
Descricao: Existe risco de logicas diferentes para analise ao vivo, varredura e backtest.
Impacto: Backtest pode validar logica diferente da usada pelo usuario real.
Plano de correcao: Auditar motores existentes e definir fonte de verdade.
Links:
- [[arquitetura_atual]]
- [[regras_nexus]]

### 2026-06-05 - Risco de lookahead bias no backtest

Severidade: CRITICO
Status: ABERTO
Modulo: Backtest
Descricao: Todo backtest precisa ser revisado para garantir que nao usa dados futuros.
Impacto: Resultado falso pode gerar confianca indevida.
Plano de correcao: Criar testes automaticos contra lookahead bias.
Links:
- [[backtest]]

### 2026-06-05 - Risco de candle aberto usado como confirmacao

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Varredura automatica
Descricao: Sinais baseados em candle aberto podem sumir ou inverter no fechamento.
Impacto: Repainting e falsos sinais.
Plano de correcao: Separar alerta em tempo real de confirmacao por candle fechado.
Links:
- [[regras_nexus]]

### 2026-06-05 - Risco de score inflado por indicadores correlacionados

Severidade: MEDIO
Status: EM TRATAMENTO
Modulo: Motor de analise
Descricao: Indicadores parecidos podem somar pontos repetidos para a mesma informacao de mercado.
Impacto: Score alto sem vantagem real.
Plano de correcao: Reestruturar score por familias independentes.
Atualizacao 2026-06-05: Adicionada camada `riskPlanQuality`, `directionBias` e `tradeQuality` no Nexus para separar direcao provavel de trade executavel. Ainda precisa replay 90d completo para confirmar melhora estatistica.
Links:
- [[regras_nexus]]
### 2026-06-08 - Avaliador periodico pode sobrescrever sinais novos durante batch longo

Severidade: ALTO
Status: ABERTO
Modulo: Radar / Avaliador Periodico / Journal
Descricao: O job periodico carrega o journal inteiro, processa um lote e salva o array inteiro ao final. Se o Radar gravar novos sinais durante a rodada, esses registros podem ser perdidos ao sobrescrever a versao antiga do arquivo.
Impacto: Pode apagar oportunidades novas e distorcer o historico do Radar.
Plano de correcao: Recarregar o journal antes de gravar, fazer merge por `id` ou criar atualizacao atomica por registro.
Links:
- [[varredura_automatica]]
- [[backtest]]

### 2026-06-08 - Avaliador periodico precisa garantir candle fechado na janela de 15m

Severidade: MEDIO
Status: ABERTO
Modulo: Radar / Avaliador Periodico / Backtest
Descricao: A medicao atual usa candles de 15m a partir do timestamp do sinal, mas ainda precisa garantir explicitamente que o candle em formacao nao entre na janela de avaliacao.
Impacto: Pode contaminar a medicao com candle ainda aberto e quebrar a regra conservadora do projeto.
Plano de correcao: Filtrar apenas candles totalmente fechados antes de calcular TP/SL e MFE/MAE.
Links:
- [[regras_nexus]]
- [[backtest]]
