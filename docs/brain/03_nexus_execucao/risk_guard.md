# Risk Guard

Nota especifica para protecao de capital e bloqueios operacionais.

## Responsabilidade

O Risk Guard decide se um sinal tecnicamente bom pode ou nao virar trade/teste/execucao.

## Guardas esperados

- Limite diario de perda.
- Limite diario de lucro/protecao.
- Limite de trades por dia.
- Limite de trades simultaneos.
- Cooldown apos loss.
- Cooldown apos sequencia de loss.
- Drawdown guard.
- BTC guard.
- News guard.
- Spread/slippage guard.
- Liquidity guard.
- Volatility guard.
- Correlation guard.

## Regras

- Guard deve explicar o motivo do bloqueio.
- Guard nao pode ser silencioso.
- Guard agressivo demais precisa ser medido por oportunidade perdida.
- Guard fraco demais precisa ser medido por loss evitavel.
- Sequencia de losses restaurada no boot deve considerar apenas trades fechados no dia atual. Losses antigos nao podem reativar pausa/circuit breaker por dias apos restart.
- `isPaused` deve ser booleano para evitar painel interpretar `null` como estado ambiguo.

## Onde registrar

- Mudanca de guardas: esta nota + [[nexus_execucao]].
- Mudanca de score/filtro tecnico antes do guard: [[score_e_filtros]].

## Links

- [[regras_nexus]]
- [[nexus_execucao]]
- [[entrada_stop_tp]]
- [[auditoria_simulada]]
