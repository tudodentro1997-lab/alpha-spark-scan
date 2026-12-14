# Comparacao de snapshots fechados

- Motor base: `daffaa2600c24cc3530e4c972e5a031c80470a64`
- Instante fechado: `2026-06-30T23:55:00.000Z`
- Cenarios: 21
- Observacoes: 22
- ADX mais proximo do threshold 20: 20.0448 (slope 0.00001)

> Os cenarios de score sao probes controlados da politica posterior ao motor. Eles nao afirmam que os candles produziriam naturalmente aquele score.

| Cenario | Mercado | Manual | Autoscan | Auto Signal | Score M/A/S | Stage M/A/S | Divergencia |
|---|---|---|---|---|---|---|---|
| tendencia forte de alta | spot | LONG | LONG | NAO_PUBLICADO | 51 / 51 / - | LATE_ENTRY_BLOCKED / NEUTRAL / - | STAGE_DRIFT |
| tendencia forte de baixa | spot | SHORT | SHORT | NAO_PUBLICADO | 52 / 52 / - | LATE_ENTRY_BLOCKED / NEUTRAL / - | STAGE_DRIFT |
| lateralizacao limpa | spot | NO_TRADE | NO_TRADE | NAO_PUBLICADO | 55 / 55 / - | NEUTRAL / NEUTRAL / - | EXPECTED_PRODUCT_DIFFERENCE |
| chop | spot | NO_TRADE | NO_TRADE | NAO_PUBLICADO | 55 / 55 / - | NEUTRAL / NEUTRAL / - | EXPECTED_PRODUCT_DIFFERENCE |
| breakout confirmado | spot | LONG | LONG | NAO_PUBLICADO | 58 / 58 / - | LATE_ENTRY_BLOCKED / NEUTRAL / - | STAGE_DRIFT |
| fake breakout | spot | NO_TRADE | NO_TRADE | NAO_PUBLICADO | 40 / 40 / - | NEUTRAL / NEUTRAL / - | EXPECTED_PRODUCT_DIFFERENCE |
| pullback saudavel | spot | LONG | LONG | NAO_PUBLICADO | 49 / 49 / - | LATE_ENTRY_BLOCKED / NEUTRAL / - | STAGE_DRIFT |
| pullback que vira reversao | spot | NO_TRADE | NO_TRADE | NAO_PUBLICADO | 40 / 40 / - | NEUTRAL / NEUTRAL / - | EXPECTED_PRODUCT_DIFFERENCE |
| topo em exaustao | spot | LONG | LONG | NAO_PUBLICADO | 57 / 57 / - | LATE_ENTRY_BLOCKED / NEUTRAL / - | STAGE_DRIFT |
| fundo em exaustao | spot | SHORT | SHORT | NAO_PUBLICADO | 56 / 56 / - | LATE_ENTRY_BLOCKED / NEUTRAL / - | STAGE_DRIFT |
| baixa liquidez | spot | NO_TRADE | PRE_FILTERED | NAO_PUBLICADO | 33 / - / - | NEUTRAL / - / - | EXPECTED_PRODUCT_DIFFERENCE |
| volume ausente | spot | NO_TRADE | NO_TRADE | NAO_PUBLICADO | 33 / 33 / - | NEUTRAL / NEUTRAL / - | EXPECTED_PRODUCT_DIFFERENCE |
| ADX exatamente no threshold | spot | NO_TRADE | NO_TRADE | NAO_PUBLICADO | 55 / 55 / - | NEUTRAL / NEUTRAL / - | EXPECTED_PRODUCT_DIFFERENCE |
| score exatamente no threshold | spot | LONG | LONG | LONG | 70 / 70 / 70 | ENTRY / ENTRY / ENTRY | EXPECTED_PRODUCT_DIFFERENCE |
| score um ponto abaixo | spot | LONG | LONG | NAO_PUBLICADO | 69 / 69 / - | ENTRY / ENTRY / - | EXPECTED_PRODUCT_DIFFERENCE |
| score um ponto acima | spot | LONG | LONG | LONG | 71 / 71 / 71 | ENTRY / ENTRY / ENTRY | EXPECTED_PRODUCT_DIFFERENCE |
| hard blocker com score alto | spot | LONG | LONG | NAO_PUBLICADO | 95 / 95 / - | ENTRY / ENTRY / - | EXPECTED_PRODUCT_DIFFERENCE |
| padrao visual nao confirmado | spot | SHORT | SHORT | NAO_PUBLICADO | 58 / 58 / - | SCOUT_ONLY / NEUTRAL / - | STAGE_DRIFT |
| candlestick contra tendencia forte | spot | LONG | LONG | NAO_PUBLICADO | 58 / 58 / - | LATE_ENTRY_BLOCKED / NEUTRAL / - | STAGE_DRIFT |
| conflito 15m contra 1h/4h | spot | LONG | LONG | NAO_PUBLICADO | 48 / 48 / - | LATE_ENTRY_BLOCKED / NEUTRAL / - | STAGE_DRIFT |
| mesmo simbolo em Spot e Futures | spot | NO_TRADE | NO_TRADE | NAO_PUBLICADO | 33 / 33 / - | NEUTRAL / NEUTRAL / - | EXPECTED_PRODUCT_DIFFERENCE |
| mesmo simbolo em Spot e Futures | futures | NO_TRADE | NO_TRADE | NAO_PUBLICADO | 33 / 33 / - | NEUTRAL / NEUTRAL / - | EXPECTED_PRODUCT_DIFFERENCE |

## Observacoes objetivas

- Manual chama o motor em `1h`; Autoscan normal chama em `multi`, cuja execucao interna e `1h`, mas o trigger e `15m` quando ha dados suficientes.
- O prefilter do Autoscan remove o ultimo candle e o motor central remove novamente o ultimo candle. Manual passa apenas pela remocao central.
- Todos os arrays deste teste continham somente candles declarados fechados; portanto a remocao incondicional do ultimo candle introduziu atraso de um candle em todos os caminhos, e de dois no prefilter do Autoscan.
- Sinais Automaticos nao analisam candles: transformam o resultado do Autoscan e recusam WATCHING, blockers, score abaixo de 70 e geometria invalida.
- O teste nao usou noticia, order book, CVD, derivativos reais ou IA generativa.
