# Motor - Breakout, Breakdown, Squeeze e Fakeout

Nota especifica para rompimentos, compressao e manipulacao.

## Breakout LONG

Validar:

- Fechamento acima de resistencia/range.
- Aceitacao acima do nivel ou reteste.
- Candle de displacement.
- Volume/fluxo coerente.
- Ausencia de fakeout evidente.
- RR ainda valido.

## Breakdown SHORT

Validar:

- Fechamento abaixo de suporte/range.
- Aceitacao abaixo do nivel ou reteste.
- Candle bearish de displacement.
- Volume/fluxo coerente.
- Ausencia de sweep/fakeout evidente.
- RR ainda valido.

## Squeeze

Squeeze deve ser pre-movimento/observacao forte ate confirmar expansao.

Procurar:

- ATR comprimido.
- Bollinger/Keltner comprimidos quando disponivel.
- Range estreitando.
- Volume seco organizado.
- Preco pressionando uma borda.
- Equal highs/lows proximos.
- Gatilho futuro claro.

## Fakeout / manipulacao

Detectar:

- Sweep acima/abaixo do range.
- Pavio grande com fechamento de volta para dentro.
- Rompimento sem volume/aceitacao.
- Candle climatico seguido de rejeicao.
- OI/funding suspeitos quando disponiveis.

## Nao pode

- Entrar se o rompimento ja andou demais.
- Tratar rompimento por pavio como confirmacao.
- Exigir volume alto antes da compressao romper.
- Confundir range morto com squeeze.

## Registro de mudancas

### 2026-07-07 - Medias como contexto de rompimento e falso rompimento

- BreakoutRetestAgent e FalseBreakoutAgent passaram a aceitar `marketContext.maContext`.
- EMA21/EMA50 podem reforcar suporte/resistencia dinamica no contexto do rompimento, sem liberar execucao sozinhas.
- Rompimento contra EMA200 ou perto dela gera warning de rejeicao macro.
- Squeeze/compressao acima ou abaixo da EMA21 pode entrar como pre-movimento do Radar, mantendo exigencia de candle fechado, reteste/aceitacao, volume e plano de risco.

## Links

- [[motor_visao_geral]]
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[backtest]]
