# Motor de Analise - Visao Geral

Nota indice do motor tecnico de leitura grafica do Nexus.

## Fonte de verdade

- Motor oficial: `backend/src/services/analysis/index.js`.
- Adaptadores auxiliares podem existir, mas nao substituem o motor oficial.
- `server/utils/AnalysisEngine.js` pertence ao legado `server/` e nao deve ser usado para auditar o Nexus atual.

## Responsabilidade

Esta nota aponta para as regras modulares do motor:

- [[motor_reversao]]
- [[motor_continuacao]]
- [[motor_pullback]]
- [[motor_breakout_squeeze]]
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[multi_timeframe]]
- [[spot_vs_futures]]

## Regras universais

- Nao usar candle futuro.
- Nao usar candle aberto como confirmacao definitiva.
- Separar direcao provavel de entrada executavel.
- Separar contexto macro de gatilho operacional.
- Separar score/filtro por regime; nao usar metrica global unica para tudo.
- Se faltar dados 4H/1D ou candles suficientes, marcar bloqueio por dados.
- Spot publico nao executa short; short em Spot e alerta de risco/protecao.
- Futures admin pode manter LONG e SHORT.

## Onde registrar mudancas

- Mudanca de leitura de reversao: [[motor_reversao]].
- Mudanca de continuacao: [[motor_continuacao]].
- Mudanca de pullback: [[motor_pullback]].
- Mudanca de breakout/squeeze/fakeout: [[motor_breakout_squeeze]].
- Mudanca de score, caps, filtros e thresholds: [[score_e_filtros]].
- Mudanca de entrada, stop, alvo, RR: [[entrada_stop_tp]].
- Mudanca de timeframes: [[multi_timeframe]].
- Mudanca Spot/Futures: [[spot_vs_futures]].
- Mudanca executavel/Risk Guard/ordens: [[nexus_execucao]] ou [[risk_guard]].

## Links

- [[motor_de_analise]]
- [[regras_nexus]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[backtest]]
- [[memoria_principal]]
