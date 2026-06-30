# Andros IA - Visao Geral

O Andros IA Inteligente e um agente privado de estudo de mercado.

Ele observa como os ativos se movem e salva o estado dos indicadores antes, durante e depois do movimento.

## O que ele observa

- candles;
- tendencia;
- estrutura;
- RSI;
- MACD;
- ADX;
- ATR;
- EMAs;
- Bollinger;
- OBV;
- volume relativo;
- suporte e resistencia;
- padroes de candle;
- padroes graficos;
- contexto multi-timeframe.

## O que ele aprende

Ele tenta responder:

- quais estados aparecem antes de alta;
- quais estados aparecem antes de queda;
- quais indicadores antecipam;
- quais indicadores atrasam;
- quais padroes falham;
- quais padroes confirmam;
- como cada classe de ativo se comporta.

## O que ele nao faz

- nao envia sinal ao usuario;
- nao executa ordem;
- nao promete acerto;
- nao altera regra do Nexus sozinho;
- nao transforma pouca amostra em regra.

## Estado epistemico

Toda conclusao deve ter estagio:

- `initial_observation`;
- `forming_hypothesis`;
- `probable_pattern`;
- `strong_pattern`;
- `consolidated_pattern`.

Sem amostra suficiente, tudo permanece como hipotese.

Links:

- [[andros_ia_index]]
- [[andros_ia_fluxo_de_aprendizado]]
- [[andros_ia_classes_de_ativos]]
