# Motor - Reversao

Nota especifica para regras de reversao LONG/SHORT, topo, fundo, exaustao e perda de forca.

## Objetivo

Evitar que o Nexus chame qualquer repique de reversao ou venda/compra atrasada como se fosse topo/fundo real.

## Reversao LONG deve procurar

- Queda previa clara.
- Sweep de fundo ou equal lows.
- Recuperacao do nivel perdido.
- CHOCH bullish.
- BOS inicial bullish quando possivel.
- Divergencia RSI/MACD quando disponivel.
- Pavio inferior ou absorcao.
- Reclaim VWAP/EMA.
- Volume climax vendedor ou absorcao.
- Preco em zona de desconto/suporte relevante.

## Reversao SHORT deve procurar

- Alta previa clara.
- Sweep de topo ou equal highs.
- Perda do nivel recuperado.
- CHOCH bearish.
- BOS inicial bearish quando possivel.
- Divergencia RSI/MACD quando disponivel.
- Pavio superior ou rejeicao.
- Perda VWAP/EMA.
- Volume climax comprador ou absorcao vendedora.
- Preco em zona de premio/resistencia relevante.

## Nao pode

- Comprar faca caindo sem reclaim/CHOCH.
- Shortar tendencia forte apenas por RSI alto.
- Chamar pullback curto de tendencia de baixa de reversao macro.
- Chamar continuacao de queda de `REVERSAL_SHORT`.
- Entrar depois que a queda/subida principal ja aconteceu.

## Estados recomendados

- `REVERSAL_SCOUT`: reversao em formacao, ainda exige confirmacao.
- `ENTRY_READY`: reclaim/CHOCH e plano de risco estao proximos.
- `FULL_EXECUTABLE`: apenas com estrutura, stop, alvo e RR validos.

## Registro de mudancas

### 2026-07-07 - Distancia das medias como contexto de exaustao

- ReversalAgent passou a aceitar `marketContext.maContext`.
- Distancia da EMA21/EMA50 pode reforcar leitura de extensao/exaustao.
- Reversao continua exigindo sweep, reclaim, CHOCH, rejeicao ou divergencia; cruzamento de EMA nao e gatilho principal.

## Links

- [[motor_visao_geral]]
- [[entrada_stop_tp]]
- [[score_e_filtros]]
- [[multi_timeframe]]
- [[backtest]]
