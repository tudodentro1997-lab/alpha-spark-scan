<<<<<<< HEAD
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
=======
# Backtest — Regras e Memória

## Objetivo

Validar se a análise manual, varredura automática e Nexus conseguem identificar movimentos com consistência, sem colar no resultado futuro.

## Princípios obrigatórios

- O backtest deve simular tempo real.
- O motor só pode ver candles já fechados.
- O motor não pode saber se o preço vai bater TP ou SL antes de abrir a operação.
- Taxas, slippage, spread e liquidez precisam ser considerados.
- A lógica testada deve ser a mesma usada em produção, ou a diferença precisa ser registrada.

## Métricas mínimas

Registrar:

- período testado;
- ativos testados;
- quantidade de trades;
- win rate;
- profit factor;
- drawdown máximo;
- retorno líquido;
- taxa média por trade;
- slippage estimado;
- quantidade de stops;
- quantidade de TPs;
- trades que quase bateram stop e depois foram ao TP;
- trades que quase bateram TP e depois stoparam;
- desempenho por tipo de setup;
- desempenho por timeframe;
- desempenho por ativo.

## Testes obrigatórios

### 1. Backtest de 90 dias

Usar pelo menos 10 moedas e testar:

- varredura automática;
- análise manual;
- Nexus;
- qualidade dos sinais;
- TP/SL;
- risco-retorno;
- falso positivo;
- oportunidades perdidas.

### 2. Walk-forward

Separar período de calibração e período fora da amostra.

Exemplo:

- 60 dias para calibração;
- 30 dias para validação realista.

### 3. Sem lookahead bias

Verificar se:

- candle futuro não entra nos indicadores;
- máxima/mínima futura não é usada para decidir entrada;
- volume futuro não é usado para confirmar sinal;
- TP/SL não são escolhidos olhando o resultado.

### 4. Comparação com produção

Confirmar se o motor usado no backtest é o mesmo usado no app ao vivo.

## Resultado esperado

Um backtest bom não é o que mostra lucro bonito. É o que prova que a lógica não está se enganando.

Melhor um backtest honesto com resultado mediano do que um backtest lindo e falso. Backtest mentiroso é fábrica de prejuízo com interface bonita.
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265
