# Auditoria Nexus sem trades - 2026-08-12

## Veredito

O problema nao era expiracao da API Binance nem falha da rota de ordens. Havia uma degradacao local real: cargas observacionais, processos de teste orfaos e timeouts externos menores que o timeout do CCXT congestionavam o processo. Isso atrasava o autoscan, descartava dados 5m/15m e abria o circuit breaker de Futures.

A degradacao foi removida sem alterar score, TP, SL ou gates financeiros. Depois da correcao, dois ciclos Futures consecutivos processaram 10/10 analises profundas, sem falha obrigatoria, sem erro profundo e sem circuit breaker. Nenhum trade foi aberto porque nenhum snapshot atingiu os requisitos operacionais; o maior score 5m observado na janela foi 57, abaixo dos 70 exigidos para o scout 5m.

## Evidencias

### Binance

- Acesso assinado: saldo e posicoes Futures lidos com sucesso.
- Restricoes: leitura e Futures habilitados, IP restrito aceito, saque desabilitado.
- Endpoint de teste Futures aceitou `BTCUSDT SELL MARKET 0.001`.
- Contratos BTC antes e depois do teste: zero. Nenhuma ordem real foi criada.
- Duas posicoes reais manuais ja estavam abertas em HEI e TUT. Ambas estavam sem SL/TP fisico no momento da auditoria.

### Antes da correcao

- 85 ciclos Futures na janela auditada.
- Intervalo medio entre ciclos: 413,9s; 52 intervalos acima de 5 minutos.
- 133 falhas de dados obrigatorios.
- 0 sinais enviados ao executor.
- Processo backend com aproximadamente 3,3 GB de memoria e um nucleo continuamente ocupado.
- 89 eventos de circuit breaker acumulados no log.
- Tres processos `node --test` orfaos desde o dia anterior mantinham CVD e timers vivos.
- O coletor Andros Intelligent estava configurado para ate 120 ativos, oito timeframes, concorrencia 4, a cada 2 minutos.

### Depois da correcao

- Backend reiniciado com aproximadamente 470 MB.
- Ciclo de boot: 10/10 dados 1h, 10/10 analises profundas, zero falha obrigatoria.
- Segundo ciclo 5m: mesmos 10/10, zero falha obrigatoria e zero erro profundo.
- Radar watcher e trigger: dados completos, zero erro.
- Fila: espera media aproximada de 1,6s; runtime medio aproximado de 6,5s.
- Readiness: `READY`; RiskGuard: `canTrade=true`, motivo `OK`; CVD conectado.

## Causas confirmadas

1. **Concorrencia observacional com o autoscan**

   O `Andros Intelligent` e operacionalmente observacional, mas seu scheduler executava uma coleta ampla no mesmo processo e usando os mesmos recursos de mercado. A coleta foi pausada pelo controle administrativo e por configuracao local.

2. **Timeout externo incompatível com o CCXT**

   O coletor abandonava dados obrigatorios em 12s, enquanto o cliente CCXT podia continuar por 15s. A promessa subjacente nao era cancelada e permanecia consumindo recursos. Os limites externos foram ajustados para 20s (obrigatorio) e 15s (opcional), evitando abandono prematuro.

3. **Processos de teste orfaos**

   Importar `cvdStreamService` em `node --test` iniciava WebSocket e timers persistentes. Os processos foram encerrados e o autostart agora e desativado automaticamente quando `NODE_TEST_CONTEXT` existe.

4. **Logs de teste contaminavam producao**

   Testes do executor escreviam em `backend/logs/combined.log`, fazendo uma ordem Paper parecer evento operacional. O logger agora usa transporte silencioso no runner de testes. Foi comprovado que o tamanho do log nao mudou durante 33 testes.

## Por que ainda nao houve trade

Depois da recuperacao, a ausencia de trade na amostra nao foi falha de publicacao nem da Binance:

- 20 snapshots 5m independentes;
- 5 planos aprovados;
- score maximo 57 e media 31,65;
- nenhum score >= 70;
- 15 direcoes neutras, 3 LONG e 2 SHORT;
- bloqueios dominantes: direcao insuficiente, reversao sem confirmacao, entrada atrasada e RR baixo.

O scanner acompanhou 15 teses no Radar nos dois ciclos. Nenhuma chegou a `ENTRY` ou `EXECUTABLE`, portanto nenhuma deveria ser enviada ao executor.

## Arquivos auditados e alterados

- `backend/src/services/scanner/scannerV2.js`: funil, rota 5m imediata e envio ao executor.
- `backend/src/services/scanner/scannerDeepDataCollector.js`: dados obrigatorios, opcionais e timeouts.
- `backend/src/services/schedulerService.js`: timers, prioridades e cargas.
- `backend/src/services/schedulerWorkloadCoordinator.js`: filas e lane do trigger.
- `backend/src/services/exchange.js`: CCXT, limiter e circuit breaker.
- `backend/src/services/binanceExecutor.js`: validacoes e capacidade.
- `backend/src/services/riskGuard.js`: limites e janelas de risco.
- `backend/src/services/cvdStreamService.js`: autostart corrigido em testes.
- `backend/src/utils/logger.js`: isolamento dos logs de teste.
- `.env`, `backend/.env`, `.env.example`: pausa observacional e timeouts coerentes.

## Testes

- Endpoint de ordem de teste Binance Futures aceito sem alterar posicao.
- 60 testes focados passaram na primeira bateria.
- 33 testes focados passaram depois do isolamento de logs.
- `combined.log` permaneceu com o mesmo tamanho durante a bateria final.

## Riscos e proximos passos

- Nao reduzir score ou remover blockers apenas para produzir trades. A amostra atual nao prova rigidez excessiva.
- Executar replay cronologico dos bloqueados, medindo MFE/MAE e `+1R antes de -1R`, especialmente para `SCORE_BELOW_DIRECTIONAL_MINIMUM` e `WAIT_PULLBACK`.
- Auditar a causa de `qualityScore=0` em teses antigas do Radar e expirar entradas sem plano confiavel.
- Reintroduzir o Andros Intelligent somente com lote pequeno, prioridade baixa e isolamento de recursos.
- As posicoes manuais HEI e TUT exigem revisao imediata na Binance porque estavam sem protecao fisica.

## Limite da conclusao

O caminho tecnico do bot esta operacional e a rota de ordem foi validada sem risco real. Isso nao garante que um trade ocorrera em um prazo especifico: a execucao continua condicionada a um setup 5m com direcao, plano, timing, RR e protecao aprovados. Nao ha evidencia suficiente para prometer lucro ou justificar flexibilizacao dos filtros.
