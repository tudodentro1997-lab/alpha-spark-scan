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

Links: [[backtest]], [[execution_watcher]], [[oportunidades_perdidas]]

## Links

- [[backtest]]
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[regras_nexus]]
