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
- PnL realizado separado de MFE potencial;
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
- Em 2026-06-05, o replay Spot 90d com 100 USDT reprovou execucao automatica: melhor modo terminou em 98,72 USDT, PF 0,72, win rate 47,22%, lookahead PASS.
- Apos a separacao `directionBias`/`tradeQuality` e `riskPlanQuality`, novo replay Spot 90d em 2026-06-05 ainda reprovou execucao automatica: melhor modo terminou em 98,59 USDT, PF 0,77, win rate 45,45%, lookahead PASS. Houve melhora de PF no modo atual, mas nao lucro.
- Os relatorios estao em `audit_results/nexus_backtest_90d_realistic_final_2026-06-05/`.

Melhor um backtest honesto com resultado mediano do que um backtest bonito e falso.

## Correcoes Registradas

### 2026-06-10 - Avaliador compartilhado deixa de contar MFE como lucro em expirados

- `backend/src/services/sharedEvaluator.js` foi ajustado para que `EXPIRED` sem TP retorne `pnlR = 0`.
- `potentialPnlR` preserva o maior movimento favoravel observado, mas nao entra no PnL realizado.
- Em sinais com TP tocado, o PnL realizado passa a usar o alvo atingido em R, nao o maior MFE posterior.
- O avaliador periodico do Radar recalcula agregados de forma conservadora para nao confiar em `pnl` legado inflado.
- Esta regra deve ser mantida em qualquer backtest/replay futuro: MFE mede oportunidade/potencial, nao lucro.

Links:
- [[varredura_automatica]]
- [[regras_nexus]]
