# Replay 30d e 90d

Nota especifica para resultados e metodologia de replays historicos.

## Regra central

Replay final deve ser sem lookahead e com `decisionSampleStep=1`.

## Deve registrar

- Periodo.
- Ativos.
- Timeframes.
- Modo testado.
- Custos, taxa e slippage quando avaliar execucao.
- Resultado global.
- Resultado por ativo.
- Resultado por setup.
- Oportunidades perdidas.
- Bugs/metodologia.

## Relacao com [[backtest]]

[[backtest]] guarda as regras gerais. Esta nota guarda execucoes e resumos especificos de 30/90 dias.

## Replay BTC 2025 corrigido - 2026-07-31

- Periodo: ano civil de 2025, BTCUSDT Futures.
- Fonte: Binance Vision oficial; execucao 5m, decisao/analise 1h, sample step 1.
- Integridade: 8.760 decisoes e 105.120 ticks 5m por modo, zero lookahead, Q1 reproduzivel.
- Conservador: 1.077 planos direcionais, 0 executados, PF contrafactual 0,9250.
- Cacador: 1.081 planos direcionais, 0 executados, PF contrafactual 0,9711.
- Nao houve lucro nem prejuizo operacional porque nenhum trade foi aberto.
- Os planos bloqueados, se forcados isoladamente, ficaram negativos; essa soma nao representa portfolio real.
- O gargalo e a transicao de plano valido para watcher/gatilho executavel, especialmente `ENTRY_TOO_LATE_WAIT_PULLBACK`.
- Relatorio versionado: `docs/audits/replay_btc_2025_corrigido_2026-07-31.md`.

### Revisao de validade - 2026-08-01

- A integridade de candles fechados, timeframe 1h, ticks 5m, anti-lookahead e reprodutibilidade continua aprovada.
- A validade operacional foi reprovada: watcher e microgatilho rodaram somente nos 8.760 pontos horarios, nao nos 105.120 candles de 5m.
- O replay sempre passou `previousPlan=null`, portanto nao acompanhou a maquina de estados persistente do Radar.
- Zero trades nao mede corretamente o funil real do Nexus e nao deve ser usado para calibrar blockers ou thresholds.
- O motor tambem mostrou conflito interno: 265/1.077 teses Conservadoras tinham early move e lifecycle opostos a direcao final.
- O microgatilho descartou o ultimo candle fechado do replay com `slice(0, -1)`.
- Pullbacks contrafactuais usaram `entryPrice` atual no lugar de `plannedEntry`; PF por setup nao e valido para calibracao.
- Ordens pendentes removidas sem outcome e gates finais de producao ausentes ainda precisam ser corrigidos.
- Proximo gate: replay com contexto 1h, watcher persistente e microgatilho 5m, seguido de smoke deterministico antes de repetir 90 dias.

Links: [[backtest]], [[execution_watcher]], [[oportunidades_perdidas]]

### Gate operacional Q1 refeito - 2026-08-02

- BTC/USDT Futures, 01/01/2025 a 01/04/2025.
- 2.160 decisoes 1h e 25.920 ticks 5m por modo.
- Watcher persistente, reanalise operacional 5m, microgatilho historico real 1m e semanal real 1w.
- Zero lookahead e zero erro de reanalise.
- Conservador: 21.586 microavaliacoes, 152 estados ScoutReady, zero liberados.
- Cacador: 21.622 microavaliacoes, 166 estados ScoutReady, zero liberados.
- Depois de microconfirmacao 1m e deduplicacao diagnostica de 60 minutos: 15 eventos por modo; 11 stops no Conservador e 12 no Cacador.
- O resultado comprova baixa qualidade dos scouts proximos no Q1, mas nao mede a producao com fluxo historico real nem os gates finais completos.

Relatorio: `docs/audits/replay_operacional_causa_raiz_2026-08-02.md`.

## Links

- [[backtest]]
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[regras_nexus]]
