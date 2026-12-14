# Andros — busca iterativa do setup ideal no simulador

**Data:** 21 de julho de 2026  
**Status:** candidato de shadow; nenhuma alteração aplicada ao motor real.

## Setup selecionado

### PULLBACK_SHORT

- Score mínimo: **62**
- Compressão: **ATR 5m <= 0,30% OU Bollinger bandwidth 5m <= 0,60%**

### BULLISH_CONTINUATION

- Score mínimo: **68**
- Compressão: **ATR 5m <= 0,24% OU Bollinger bandwidth 5m <= 1,20%**

### Regras comuns

- Modo Conservador.
- O sinal precisa existir também no conjunto de consenso entre Conservador e Caçador.
- Candles fechados.
- Pré-movimento não executa entrada.
- Gatilho independente, pullback/reteste e plano de risco válidos.
- Uma posição por ativo.
- Máximo de três posições simultâneas.
- Máximo de cinco entradas por dia.
- Risco de 1% por trade.
- Parciais 50% / 25% / 25%.

## Resultado após corrigir o estado do portfólio

- Trades: **27**
- Wins: **24**
- Losses: **3**
- Win rate: **88.89%**
- Profit Factor: **8.16**
- Expectativa: **0.872R por trade**
- Resultado acumulado: **23.56R**
- Capital simulado: **R$ 100,00 -> R$ 126.25**
- Retorno: **26.25%**
- Drawdown máximo: **1.10%**
- Meses positivos: **6 de 6**
- Ativos positivos: **4 de 4**

## Validação temporal

- Janeiro a março: positivo.
- Abril e maio: positivo.
- Junho, usado como bloco posterior: 4 trades, 75% de acerto, PF 3,15 e +0,594R por trade.

## Resistência

- Com custo adicional de 0,20R por trade: PF **5.67** e expectativa **0.672R**.
- Com custo adicional de 0,50R: PF **2.58** e expectativa **0.372R**.
- 450 de 972 combinações próximas continuaram passando os critérios robustos.
- Bootstrap de 50 mil reamostragens: intervalo de 95% da expectativa aproximadamente **0,475R a 1,271R**.

## O que foi rejeitado

- PULLBACK_LONG.
- BEARISH_CONTINUATION.
- BREAKOUT e BREAKDOWN.
- Entrada direta por pré-movimento.
- Filtros excessivamente frouxos com ATR 5m acima de aproximadamente 0,33%.
- Uso de score único para todos os setups.

## Limitação crítica

BTC não produziu trades no replay-base usado nesta pesquisa. Portanto, o setup está validado apenas no laboratório para **ETH, SOL, LINK e AVAX**. O BTC deve permanecer em shadow/bloqueado até existir replay específico com amostra real; forçar trades nele agora pioraria a honestidade do resultado.

## Veredito

Este foi o candidato mais forte encontrado após testar filtros únicos, filtros frouxos, filtros rígidos, consenso de modos, corredores de volatilidade, momentum controlado e regras separadas por setup.

Ele é o **setup ideal do laboratório atual**, não uma autorização para alterar produção.
