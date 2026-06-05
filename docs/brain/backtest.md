# Backtest

Regras para backtest, replay e simulacao.

## Objetivo

Validar se analise manual, varredura automatica e Nexus conseguem identificar movimentos com consistencia, sem colar no futuro.

## Obrigatorio

- Sem lookahead bias.
- Usar apenas candles fechados ate o momento da decisao.
- Nao usar maxima/minima futura para definir entrada, stop ou alvo.
- Nao usar volume futuro para confirmar sinal.
- Se TP e SL tocarem no mesmo candle sem timeframe menor, usar regra conservadora.
- Incluir taxa, spread e slippage quando o teste avaliar execucao.
- Registrar metodologia, periodo, ativos e parametros.
- Deixar claro se o motor testado e o mesmo da producao.

## Metricas Minimas

- periodo testado;
- ativos testados;
- total de trades/sinais;
- win rate;
- profit factor;
- expectancy;
- max drawdown;
- stops;
- TPs;
- desempenho por setup;
- desempenho por timeframe;
- desempenho por ativo;
- oportunidades perdidas.

## Testes Obrigatorios

### 90 dias

Usar pelo menos 10 moedas e testar:

- varredura automatica;
- analise manual;
- Nexus;
- qualidade dos sinais;
- TP/SL;
- risco-retorno;
- falso positivo;
- oportunidades perdidas.

### Walk-forward

Separar periodo de calibracao e periodo fora da amostra quando houver otimizacao.

### Comparacao com Producao

Confirmar se o motor usado no backtest e o mesmo usado no app ao vivo.

## Antes de Alterar Backtest

- Ler [[regras_nexus]].
- Verificar lookahead.
- Registrar alteracao em [[changelog]].
- Registrar decisao estrutural em [[decisoes_importantes]].

## Risco Conhecido

- A suite completa `binanceExecutor.test.js` tem falhas legadas ligadas a `ExchangeRegistry` nao inicializado em alguns testes antigos.

Melhor um backtest honesto com resultado mediano do que um backtest bonito e falso.
