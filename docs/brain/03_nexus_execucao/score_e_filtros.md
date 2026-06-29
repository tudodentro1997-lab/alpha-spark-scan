# Score e Filtros

Nota especifica para scores, caps, thresholds, filtros hard/soft e bloqueadores.

## Principios

- Score nao pode inflar por indicadores correlacionados.
- Filtros devem ser separados por regime.
- Filtro global nao pode matar squeeze, reversao ou continuacao por exigir contexto errado.
- Score alto deve melhorar taxa de acerto em backtest; se nao melhorar, e score decorativo.

## Familias recomendadas

- Estrutura.
- Momentum.
- Volume/fluxo.
- Localizacao.
- Multi-timeframe.
- Risco/plano.
- Timing.
- Manipulacao/fakeout.

## Filtros hard

- Dados insuficientes.
- Candle futuro/lookahead.
- Candle aberto usado como confirmacao definitiva.
- Stop/TP invalidos ou invertidos.
- RR ruim sem justificativa.
- Liquidez/spread inaceitavel.
- Bloqueio Spot publico para short executavel.

## Filtros soft

- Score baixo.
- HTF parcialmente contra.
- Volume fraco.
- Entrada levemente atrasada.
- Mercado em range.
- Funding/OI suspeitos.

## Onde registrar

- Mudanca de threshold: esta nota.
- Mudanca de score por regime: esta nota + nota do regime.
- Mudanca de blocker operacional: [[regras_nexus]] ou [[nexus_execucao]].

## Links

- [[motor_visao_geral]]
- [[entrada_stop_tp]]
- [[backtest]]
- [[regras_nexus]]
