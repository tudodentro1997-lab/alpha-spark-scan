# Entrada, Stop Loss e Take Profit

Nota especifica para plano de trade, entrada, stop, alvos e risco-retorno.

## Objetivo

Garantir que o Nexus indique entrada, stop e take profit com base em estrutura real, nao percentual generico.

## Entrada

Entrada deve ser:

- Perto de zona tecnica, reteste, suporte/resistencia, VWAP, EMA, OB/FVG ou borda de range.
- Preferencialmente publicada como zona operacional (`entryLow`/`entryHigh`), nao apenas preco exato.
- O preco ideal (`entryPrice`/`plannedEntry`) continua existindo como referencia central, mas o Nexus pode executar dentro da faixa se stop, TP e RR ao vivo continuarem validos.
- Apos candle fechado de confirmacao quando for sinal operacional.
- Classificada como atrasada se o preco ja andou ate perto do alvo.

## Stop correto

Stop deve ficar:

- Alem da estrutura que invalida a tese.
- Fora do ruido normal do ativo.
- Coerente com ATR/spread/timeframe.
- Abaixo do fundo/reteste em LONG.
- Acima do topo/reteste em SHORT.

## Stop incorreto

- Percentual fixo sem contexto.
- Dentro de suporte/resistencia.
- Menor que spread/ruido.
- Curto demais para ativo volatil.
- Movido para fabricar RR bonito.

## Take profit correto

TP deve mirar:

- Proxima resistencia em LONG.
- Proximo suporte em SHORT.
- Liquidez anterior.
- Projecao de range/squeeze.
- ATR plausivel.
- RR liquido aceitavel.

## Validacoes obrigatorias

- LONG: TP acima da entrada e stop abaixo.
- SHORT: TP abaixo da entrada e stop acima.
- RR abaixo de 1.2 deve ser rejeitado ou fraco.
- RR acima de 3 exige validar volatilidade/estrutura.
- TP/SL publicados devem ficar versionados no historico se forem alterados.

## Registro de mudancas

### 2026-07-03 - Mapa de Validacao calcula zonas condicionais sem executar sinal

- `backend/src/services/analysis/validationMap.js` passou a montar cenarios condicionais LONG/SHORT com zona de reteste, stop tecnico, TP1/TP2/TP3 e R:R.
- O stop usa o nivel tecnico valido mais proximo da zona de entrada, com buffer de ATR, para evitar tanto stop aleatorio curto quanto stop largo artificial que destrua o R:R.
- R:R de TP1 abaixo de 1.0 invalida o cenario condicional; a camada continua sem abrir trade e apenas devolve `SETUP_FORMING` ou `NO_TRADE`.
- A funcao e pura e nao integra ainda a renderizacao visual nem a execucao automatica.

### 2026-07-03 - Mapa de Validacao usa zoneMap sem quebrar campos legados

- Quando `marketData.zoneMap.zones` existir, LONG escolhe resistencia oficial acima do preco para rompimento/reteste e SHORT escolhe suporte oficial abaixo do preco para perda/reteste.
- A zona oficial define `retestZone` com largura minima baseada em ATR e pode fornecer `invalidationPrice` para stop tecnico.
- A saida preserva `resistanceLevel` e `supportLevel`, mas adiciona `resistanceZone` e `supportZone` com `top`, `bottom`, `midpoint` e `score`.
- Se `zoneMap` nao existir, o mapa usa o fallback legado `support`/`resistance`.

## Links

- [[motor_visao_geral]]
- [[score_e_filtros]]
- [[risk_guard]]
- [[trade_monitor]]
- [[backtest]]
