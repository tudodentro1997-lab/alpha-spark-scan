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

### 2026-08-03 - TP1/R, stop/ATR e entrada esticada medidos em shadow

- `planQualityShadow.js` mede plano congelado por setup com entrada, stop,
  TP1/R, stop/ATR 15m, espaco de alvo/ATR, distancia da EMA21/ATR, MFE, MAE,
  custos e resultado em R.
- A medicao e observacional e nao altera plano publicado ou executado.
- Em continuacao Hunter, o stop mediano foi 2,522 ATR e TP1 mediano 0,950R;
  isso confirma desequilibrio geometrico, mas nao prova que apertar stop ou
  exigir RR maior gera edge.
- A ablacao `TP1/R >= 1,2` reteve apenas cinco trades totais e dois no holdout,
  ambos com media negativa. A regra isolada continua reprovada para producao.
- A candidata combinada de geometria nao reteve trades no recorte; nao reduzir
  criterios apenas para fabricar amostra.

### 2026-07-11 - Contrato explicito de plano e TP matematico diagnostico

- `tradePlan.planExecutionApproved` exige entrada, stop e alvo executavel validos.
- TP matematico e marcado como `MATHEMATICAL_PROJECTION`, `diagnosticOnly=true` e nunca libera execucao sozinho.
- Validation Map executavel deixou de fabricar stop/TP percentuais quando faltam niveis reais.
- Campos legados continuam disponiveis para compatibilidade.
- Relatorio: [[auditoria_reestruturacao_motor_andros_2026_07_11]].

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

## Experimentos rejeitados em 2026-07-20

- Promover TP estrutural posterior para substituir TP1 curto piorou BTC 2025 de -8,43R/PF 0,824 para -14,75R/PF 0,780. Revertido.
- Substituir genericamente a entrada atual pela borda proxima da zona piorou para -11,60R/PF 0,768 e criou ordens nao preenchidas. Revertido.
- Filtrar apenas planos com `RR >= 1,2` deixou 32 casos e piorou para -6,10R/PF 0,679. Nao promover RR isolado a proxy de edge.
- Nao melhorar RR apenas afastando TP nem timing apenas deslocando entrada. A proxima candidata deve ser especifica por setup e medir fill, MAE, MFE, custos e walk-forward.

### 2026-08-14 - Plan builder nao foi o gargalo primario no BTC Futures 30d

- Conservador produziu 318 planos candidatos validos e o Cacador 319.
- A ausencia de trade oficial nao prova falta de stop/TP: a maioria permaneceu em `WATCH` por gates anteriores.
- Nos planos preenchidos, TP antes do stop ocorreu em 32,8% no Conservador e 29,2% no Cacador; stop antes do TP ocorreu em 34,4% e 36,5%.
- Os resultados sao brutos, sem custos, sem deduplicacao e com paridade Futures parcial.
- Nao alterar o `setupAwarePlanBuilder` nem forcar RR com base neste recorte.

### 2026-08-20 - Riscos ainda abertos no plano

- Stop invertido pode receber fallback silencioso de 1%; esse valor nao deve ser chamado de estrutural sem ancora real.
- Alvo setup-aware reconstruido em R precisa validar obstaculos de suporte, resistencia e liquidez.
- `entry` atual e `plannedEntry` da zona precisam de uma unica semantica operacional.
- Relatorio: [[auditoria_pesada_motor_analise_2026_08_20]].
