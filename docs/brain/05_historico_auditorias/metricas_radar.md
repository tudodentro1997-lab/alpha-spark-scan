# Metricas do Radar

Nota especifica para metricas de oportunidades publicadas pelo Radar/Nexus.

## Objetivo

Medir se o Radar entrega alvos, stops e direcao com consistencia.

## Metricas

- Sinais por 1h, 4h, 24h e 72h.
- TP1/TP2/TP3.
- Stop.
- Expirados.
- PnL em R.
- PnL percentual.
- Win rate.
- Acerto direcional.
- Oportunidades perdidas.
- Resultado por ativo.
- Resultado por setup.
- Resultado por score.

## Regras

- MFE mede potencial, nao lucro.
- Expirado sem TP nao e win.
- TP1 seguido de stop deve ser separado como parcial.
- Relatorio nao pode contradizer totais entre abas.
- Tese monitorada ou bloqueada nao entra em win rate, stop rate ou PnL realizado. Ela deve aparecer apenas como oportunidade perdida, corretamente evitada ou observacao.
- `THESIS_INVALIDATED` no Radar nao prova Stop Loss executado; pode ser apenas cancelamento da tese antes de entrada operacional.

## Links

- [[auditoria_simulada]]
- [[varredura_automatica]]
- [[backtest]]
- [[nexus_dashboard]]
