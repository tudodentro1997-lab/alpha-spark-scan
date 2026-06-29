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

## Links

- [[backtest]]
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[regras_nexus]]
