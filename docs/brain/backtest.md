# Backtest

Regras para backtest, replay e simulacao.

## Obrigatorio

- Sem lookahead bias.
- Usar apenas candles fechados ate o momento da decisao.
- Nao usar maxima/minima futura para definir entrada, stop ou alvo.
- Se TP e SL tocarem no mesmo candle sem timeframe menor, usar regra conservadora.
- Incluir taxa e slippage quando o teste avaliar execucao.
- Registrar metodologia e parametros.

## Antes de Alterar Backtest

- Ler [[regras_nexus]].
- Verificar se producao e backtest usam o mesmo motor.
- Registrar alteracao em [[changelog]].
- Registrar decisao estrutural em [[decisoes_importantes]].

## Risco Conhecido

- A suite completa `binanceExecutor.test.js` tem falhas legadas ligadas a `ExchangeRegistry` nao inicializado em alguns testes antigos.
