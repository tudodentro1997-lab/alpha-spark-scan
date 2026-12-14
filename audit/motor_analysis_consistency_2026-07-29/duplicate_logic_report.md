# Duplicidades, contradicoes e ordem de operacoes

## P0

### Direcao recalculada depois do motor

`radarService.addToRadar()` usa a saida `nexusAgentsShadow.final` apesar de ela ser declarada `mode:shadow` e `operational:false`. Quando `sendToRadar=true`, o codigo substitui `rawSignal` e `signal`. Depois, o watcher aceita promocao de lifecycle/early move ou preserva `previousPlan.direction` quando a reanalise central volta `NO_TRADE`.

Isso nao e apenas explicacao visual. A direcao entra na maquina de estados que pode produzir scout/full execution. O contrato de sombra foi violado.

### Identidade Spot/Futures

`Radar.symbol` e unico e as queries usam somente `symbol`. A entidade possui `marketType`, mas ele nao participa da identidade. O mesmo vale para cooldown (`symbol:direction`). O sistema nao consegue manter BTC/USDT Spot e Futures simultaneamente no Radar.

### Feed publico Futures

O ramo `market=all` busca explicitamente Spot e Futures para qualquer usuario pago habilitado, sem filtrar Futures para nao-admin. Limitar quantidade por plano depois nao corrige o mercado indevido.

## P1

### Candle fechado removido duas vezes

O motor nao verifica `closeTime` nem recebe contrato `candlesAreClosed`; ele simplesmente remove o ultimo item. O prefilter repete a remocao. Em API live CCXT, remover o candle corrente pode ser correto; em snapshot fechado e replay, perde informacao legitima. O teste deterministico confirmou o atraso.

### Tres familias de score e thresholds

SMC 0-10, direcional 0-100, calibrado 0-100, opportunity/trigger/quality scores e thresholds distintos coexistem. A formula v1 soma 110% de pesos. O feed usa 70, o motor usa RiskGuard/DNA e o watcher usa thresholds proprios. Nao ha um contrato que nomeie claramente score tecnico, elegibilidade e probabilidade.

### Plano reconstruido

O plano nasce em `smartMoney.getAiSignal`, pode ser refinado por `setupAwarePlanBuilder`, substituido para mercados tradicionais e recebe faixa nova no feed. O executor recebe a faixa do feed, nao necessariamente uma faixa aprovada pelo construtor central.

### Stage contraditorio

Nos 22 snapshots, 9 mantiveram a mesma direcao e score mas Manual mostrou `LATE_ENTRY_BLOCKED`/`SCOUT_ONLY` e Autoscan `NEUTRAL`. Parte e diferenca de produto, mas `NEUTRAL` nao comunica que existe tese direcional bloqueada por timing.

### Ausente versus zero

Order flow ausente usa `available:false`; funding/OI ausentes comecam e terminam frequentemente em zero. Zero e observacao real, ausencia e falha de dados. Misturar os estados distorce score e relatorio.

## Diferencas intencionais, nao bugs por si so

- Autoscan possui prefiltros de custo e universo; Manual nao.
- Autoscan publica SETUP para observacao; Sinais Automaticos exigem ENTRY/EXECUTABLE.
- Cooldown e de publicacao, nao de risco. O problema e a falta de nome/telemetria, nao necessariamente continuar a fila atual.
- Mercados tradicionais podem ter especialistas diferentes, mas a divergencia precisa estar declarada e testada; hoje o Manual e o Autoscan usam arquiteturas diferentes sem contrato comum de saida.

## Regras mortas ou inalcançaveis

- O ramo de `validationMap` executavel testa `result.signal === 'LONG'/'SHORT'`, mas `result.signal` e `Long`/`Short`. Ele sempre cai no ramo de espera.
- A expressao `options.executeNexus === true || options.executeNexus === true` e duplicada, mas funcionalmente equivale a uma verificacao unica.
- `useMtfConfluence` e recebido em varias rotas, mas o motor define o uso como verdadeiro de forma fixa; a flag nao controla o comportamento anunciado.

