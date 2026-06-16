# Verificacao da Execucao Nexus - 2026-06-12

## Objetivo

Verificar a suspeita de que o Nexus estava ha dias sem iniciar trades e separar ausencia real de sinais, bloqueios corretos de risco, falhas de execucao e falhas de observabilidade.

## Veredito

O Nexus nao esta desligado e o executor REAL esta funcionando.

Entre 2026-06-11 e 2026-06-12 foram confirmadas quatro entradas automaticas REAL Futures em modo `SCOUT`:

| Data UTC | Ativo | Estado observado | PnL/observacao |
|---|---|---|---|
| 2026-06-11 19:07 | STG/USDT:USDT | CLOSED | +9.5398 |
| 2026-06-11 21:47 | NAORIS/USDT:USDT | CLOSED | -1.3342 |
| 2026-06-12 10:06 | NOT/USDT:USDT | CLOSED | -1.0748 |
| 2026-06-12 19:24 | COAI/USDT:USDT | OPEN na verificacao | ordem REAL protegida no banco |

O problema real e composto:

1. antes de 2026-06-11, a frequencia de entrada automatica estava muito baixa;
2. muitos candidatos morrem em filtros de score, HTF, RR, timing e Quality Gate;
3. tentativas recusadas pelo executor nao entram no `signal_journal`;
4. o journal de 5.000 registros retinha apenas cerca de 8,96 horas na medicao atual;
5. rate limit e circuit breaker reduzem a cobertura do scanner;
6. o reconciler nao consegue confirmar de forma confiavel os Stops fisicos.

## Estado Operacional Confirmado

- `bot_active`: `true`.
- `MIN_SCORE_ENTRY`: `85`.
- `maxConcurrentTrades`: `2`.
- `MAX_TRADES_PER_DAY`: `5`.
- `MAX_SCOUT_TRADES_PER_DAY`: fallback atual de `3`, salvo configuracao externa.
- pausa de scout apos duas perdas seguidas: fallback atual de `4h`, salvo configuracao externa.
- O processo extra visto como `node --test ... backend/server.js` e filho normal do `node --watch`, nao um segundo scheduler independente.

## Tentativas de Execucao Observadas

Nem toda mensagem `Executando trade automatica` representa ordem aberta.

- `NOT`: ordem REAL aberta e posteriormente fechada por SL.
- `ZBT`: tres tentativas recusadas pelo bloqueio horario de risco `11:00 - 13:00 UTC`.
- `ARC`: tentativa recusada pela pausa de scout apos duas perdas.
- `COAI`: quatro tentativas recusadas pela mesma pausa; depois da pausa, uma tentativa recebeu `LATE_EXECUTION` e a tentativa seguinte abriu ordem REAL.

Isso prova que o Radar chega ao executor, mas a mensagem atual pode induzir o usuario a interpretar tentativa como trade iniciado.

## Bloqueios Dominantes

Na amostra corrente do `signal_journal`:

- 5.000 registros cobriam somente cerca de 8,96 horas;
- aproximadamente 558 registros eram gerados por hora;
- 4.757 registros estavam `REJECTED`;
- 28 estavam `EXECUTION_BLOCKED`;
- os 28 bloqueios de trigger registrados eram `QUALITY_GATE_BLOCKED`, com motivo dominante `Risco/retorno ainda apertado`;
- execucoes reais mais antigas ja tinham sido removidas da janela de 5.000 registros.

Bloqueios frequentes ja observados:

- score abaixo do minimo direcional;
- contra tendencia 4H/diaria;
- RR/alvo estrutural insuficiente;
- range;
- entrada tardia aguardando pullback;
- stop estrutural largo;
- Quality Gate.

## Falhas Encontradas

### 1. Recusas do executor nao entram no journal

Se `binanceExecutor.executeTrade()` retorna `success: false`, o Radar atualiza o documento `Radar`, mas nao chama `recordSignal`.

Tambem nao ha registro equivalente no journal para:

- `MAX_CONCURRENT_TRADES_REACHED`;
- `BOT_INACTIVE`;
- bloqueio horario;
- pausa de scout;
- `LATE_EXECUTION`;
- demais recusas do executor.

Impacto: o diagnostico baseado no journal diz apenas que nao houve execucao, sem explicar que o gatilho chegou ao executor e foi bloqueado por risco.

Arquivos:

- `backend/src/services/scanner/radarService.js`
- `backend/src/services/signalJournal.js`

### 2. Retencao do journal e insuficiente

`writeJournal()` preserva somente os ultimos 5.000 registros. No volume atual isso representa menos de um dia e, na medicao, menos de nove horas.

Impacto: execucoes reais saem rapidamente da auditoria corrente e geram falsa percepcao de inatividade.

### 3. Reconciler nao confirma Stops fisicos

Depois das entradas de STG, NOT e COAI, o log repetiu:

`Nenhum Stop Loss confirmado ... a ordem pode existir na exchange sem aparecer na consulta.`

NOT acabou fechado por SL, portanto havia mecanismo de fechamento, mas o reconciler permaneceu incapaz de confirmar a protecao.

Impacto: risco operacional alto; o sistema nao consegue provar rapidamente se a posicao esta protegida ou se o metodo de consulta nao enxerga a ordem correta.

### 4. Reprocessamento repetido de bloqueios previsiveis

O mesmo ativo voltou ao executor varias vezes em poucos minutos mesmo quando o bloqueio tinha validade conhecida:

- ZBT durante janela horaria bloqueada;
- ARC/COAI durante pausa de scout com horario de retomada conhecido.

Impacto: ruido de log, trabalho repetido e mais pressao sobre exchange/scanner.

Melhoria recomendada: cooldown por motivo, preservando retry curto apenas para bloqueios transitorios como `LATE_EXECUTION`.

### 5. Cobertura reduzida por rate limit e ciclos sobrepostos

Nos logs de 2026-06-12 foram contados:

- 198 eventos `Too many visits`;
- 1.760 eventos `CIRCUIT_BREAKER_OPEN`;
- 465 ciclos de trigger ignorados porque o ciclo anterior ainda estava executando;
- 173 ciclos de watcher ignorados pelo mesmo motivo.

Impacto: menos ativos chegam com dados completos ao motor e gatilhos rapidos podem ser perdidos.

## Prioridade Recomendada

1. Confirmar e corrigir a consulta de Stop Loss do reconciler.
2. Registrar no journal toda tentativa que chegou ao executor, inclusive bloqueios.
3. Criar trilha persistente de execucao no Mongo, sem depender apenas do arquivo circular.
4. Adicionar cooldown por motivo conhecido e horario de retomada.
5. Reduzir chamadas repetidas, aplicar cache/backoff por exchange e medir duracao de trigger/watcher.
6. Somente depois avaliar calibracao dos filtros; nao reduzir Quality Gate ou score no escuro.

## Evidencias e Validacoes

- leitura de `AGENTS.md` e notas do brain obrigatorias para Nexus/Radar;
- consulta Mongo de `Settings`, `Trade` e `Radar`;
- leitura de `backend/logs/combined.log` e `backend/logs/error.log`;
- leitura de `backend/data/signal_journal.json`;
- leitura de `radarService.js`, `signalJournal.js`, `binanceExecutor.js` e `riskGuard.js`;
- confirmacao no banco de trades automaticos REAL;
- confirmacao de COAI automatico REAL aberto em 2026-06-12 19:24 UTC.

Links:

- [[nexus_execucao]]
- [[regras_nexus]]
- [[varredura_automatica]]
- [[bugs_abertos]]
- [[auditoria_radar_nexus_2026_06_11]]
