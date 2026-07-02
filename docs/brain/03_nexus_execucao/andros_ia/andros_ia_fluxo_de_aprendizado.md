# Andros IA - Fluxo de Aprendizado

Fluxo real de aprendizado por observacao.

```txt
Ativo monitorado
-> candles fechados
-> snapshot multi-timeframe
-> evento observado
-> outcome posterior
-> timeline antes/durante/depois
-> estatistica por indicador
-> memoria de estado completo
-> relatorio privado
```

## Snapshot

Registra o estado bruto do mercado no momento da observacao.

Inclui indicadores e contexto por timeframe.

## Observacao

Uma observacao e uma hipotese aberta.

Exemplos:

- pullback em tendencia;
- inicio de queda;
- rejeicao em resistencia;
- rompimento;
- falso rompimento;
- exaustao.

Tambem existem eventos de movimento forte observado:

- `observed_strong_up_move`;
- `observed_strong_down_move`.

Eles nao tentam prever o movimento. Eles marcam que um candle fechado deslocou forte e obrigam o cerebro a preservar o contexto dos indicadores para estudar antecedentes. Exemplo: se BTC sobe forte em 15m, a timeline deve permitir consultar o estado em T-60m, T-30m, T-15m, T0 e janelas posteriores.

Tambem existem eventos de transicao de estado. Eles comparam o snapshot atual com o snapshot anterior do mesmo ativo:

- `downtrend_weakening`: queda ainda existe, mas RSI/MACD/candle mostram perda de forca vendedora;
- `bottom_reaction_watch`: reacao perto de suporte/fundo com melhora de momentum;
- `reversal_attempt_up`: tentativa de reversao para alta depois de contexto fraco;
- `uptrend_weakening`: alta ainda existe, mas RSI/MACD/candle mostram perda de forca compradora;
- `top_reaction_watch`: rejeicao perto de resistencia/topo com piora de momentum;
- `reversal_attempt_down`: tentativa de reversao para baixa depois de contexto forte.

Esses eventos sao o elo entre monitoramento continuo e aprendizado posterior. Eles deixam registrado o "momento antes" em que os indicadores comecaram a mudar, mesmo que a reversao ainda nao esteja confirmada.

## Outcome

O outcome mede o que aconteceu depois.

Ele nao altera a observacao original.

Isso reduz risco de lookahead e repainting.

## Timeline

A timeline compara janelas:

- T-60m;
- T-30m;
- T-15m;
- T0;
- T+15m;
- T+30m;
- T+60m;
- T+240m.

## Estatistica por indicador

Responde:

- RSI antecipou?
- MACD confirmou?
- EMA atrasou?
- volume falhou?
- estrutura contradisse?

## Memoria de estado completo

Agrupa estados parecidos.

Exemplo:

```txt
BTC 15m pullback_trend_up
assetClass=crypto_btc
RSI antes=neutral
MACD antes=flat
EMA antes=bullish
volume antes=normal
1h=bullish_context
4h=bullish_context
```

Depois calcula confirmacao, falha, MFE e MAE.

Regra atual:

- `stateSignature` = assinatura macro para aprender repeticoes parecidas;
- `detailedStateSignature` = fotografia completa para auditoria;
- `sequenceVariants` = subvariantes detalhadas dentro da mesma memoria macro.

Isso evita o erro de transformar cada pequena diferenca de 1m/5m, candle exato ou nome de padrao grafico em uma memoria separada com apenas 1 ocorrencia.

O uso correto dessa memoria e estatistico. Depois de muitas timelines resolvidas, o admin pode perguntar algo como:

```txt
Em altas fortes de BTC no 15m, qual estado apareceu com mais frequencia antes do movimento?
```

A resposta esperada deve separar quantidade de ocorrencias, taxa de confirmacao/falha, RSI, MACD, volume, EMAs, ADX, ATR, candle, estrutura e contexto dos timeframes maiores. Isso e a base para recalibrar o motor de analise, mas nenhuma regra deve ser promovida sem replay, backtest e walk-forward.

Links:

- [[andros_ia_visao_geral]]
- [[andros_ia_relatorios]]
