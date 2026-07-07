# Motor - Pullback

Nota especifica para pullbacks saudaveis dentro da tendencia.

## Definicao

Pullback nao e operacao contra a tendencia principal. E entrada a favor da tendencia depois de uma correcao saudavel.

## Pullback LONG

Exigir:

- Tendencia maior bullish.
- Correcao ate suporte, EMA, VWAP, OB, FVG ou zona de valor.
- Perda de forca vendedora.
- Defesa da estrutura do pullback.
- Retomada com candle/fluxo favoravel.
- Stop abaixo da estrutura do pullback.

## Pullback SHORT

Exigir:

- Tendencia maior bearish.
- Repique ate resistencia, EMA, VWAP, OB, FVG ou zona de oferta.
- Perda de forca compradora.
- Rejeicao vendedora.
- Retomada com candle/fluxo favoravel.
- Stop acima da estrutura do pullback.

## Riscos

- Confundir pullback com reversao real.
- Entrar no meio do nada, longe da zona tecnica.
- Stop curto demais dentro do ruido normal.
- Encerrar cedo demais por micro candle contra.

## Registro de mudancas

### 2026-07-07 - EMA21/EMA50 como zona de valor em shadow

- PullbackAgent passou a aceitar `marketContext.maContext`.
- EMA21/EMA50 podem marcar zona de valor e ajudar a bloquear chase quando o preco esta esticado.
- Media movel nao libera entrada sozinha; ainda exige confirmacao de retomada, volume/timing e plano de risco.

## Links

- [[motor_visao_geral]]
- [[motor_continuacao]]
- [[entrada_stop_tp]]
- [[trade_monitor]]
- [[multi_timeframe]]
