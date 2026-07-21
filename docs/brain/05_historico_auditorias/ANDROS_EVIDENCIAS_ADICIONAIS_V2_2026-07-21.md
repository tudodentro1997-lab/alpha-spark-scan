# Andros — evidências adicionais e análises alternativas

**Data:** 21 de julho de 2026  
**Escopo:** pesquisa simulada; nenhuma alteração no motor real.

## Descoberta principal

Foi adicionada uma confirmação de momentum ao setup específico já encontrado.

O sinal precisa satisfazer pelo menos **duas de três condições**:

1. ADX de 15m maior ou igual a 20;
2. RSI de 1h alinhado com a direção;
3. histograma do MACD de 1h alinhado com a direção.

## Comparação

| Versão | Trades | Acerto | PF | Média | Total |
|---|---:|---:|---:|---:|---:|
| V1 setup específico | 27 | 88.89% | 8.16 | 0.872R | 23.56R |
| V2 + momentum 2/3 | 24 | 95.83% | 23.16 | 1.019R | 24.45R |
| Núcleo PULLBACK_SHORT | 15 | 93.33% | 15.26 | 1.049R | 15.74R |

A confirmação de momentum removeu três trades da V1: dois losses e um win.

## Repetição na região de parâmetros

A confirmação `MOMENTUM_2_OF_3` foi aplicada a 120 configurações representativas da região robusta:

- repetiu os critérios de robustez em **100%** delas;
- mediana de 23 trades;
- Profit Factor mediano de aproximadamente 10,50;
- expectativa mediana de aproximadamente 0,931R;
- período posterior permaneceu positivo.

ADX 15m >= 20, isoladamente, também repetiu os critérios em 100% do painel, preservando mais trades.

## Validação por tipo de análise

### PULLBACK_SHORT

Foi o único tipo que se sustentou sozinho em calibração, validação e período posterior.

Núcleo mais forte encontrado:

- score >= 63;
- ATR 5m <= 0,30%;
- ADX 15m >= 20.

Resultado:

- 15 trades;
- 93.33% de acerto;
- PF 15.26;
- 1.049R por trade;
- quatro ativos positivos;
- validação positiva em abril–maio e junho.

Foram encontradas **66 configurações PULLBACK_SHORT** que passaram os critérios completos.

### BULLISH_CONTINUATION

Apresentou resultados fortes no conjunto combinado, mas não produziu trades em junho.

Na pesquisa isolada:

- 240 configurações ficaram positivas na calibração;
- nenhuma passou o critério completo com holdout;
- deve continuar como módulo shadow provisório.

### PULLBACK_LONG

Algumas regras ficaram positivas na calibração, mas fracassaram em abril–maio. A melhor família caiu para aproximadamente -0,643R por trade na validação.

**Reprovado.**

### BEARISH_CONTINUATION

Não apresentou configuração robusta. Algumas regras iniciais ficaram próximas do equilíbrio, mas junho caiu para aproximadamente -0,88R por trade.

**Reprovado.**

### BREAKOUT e BREAKDOWN

A amostra de trades executados é pequena demais para conclusão confiável.

**Sem evidência suficiente; não promover nem declarar definitivamente inválido.**

## Evidência estatística da V2

Bootstrap de 50 mil reamostragens:

- intervalo de 95% da expectativa: 0.649R a 1.394R;
- limite inferior do PF: 5.39;
- intervalo exato de 95% do win rate: 78.88% a 99.89%;
- nenhuma reamostragem apresentou expectativa negativa.

Controle aleatório pareado de 10 mil amostras:

- nenhuma alcançou a expectativa da V2;
- nenhuma alcançou o PF da V2;
- nenhuma alcançou o win rate da V2;
- maior expectativa aleatória encontrada: 0.901R;
- maior PF aleatório encontrado: 7.66.

Isso reduz a chance de o resultado ser somente uma seleção aleatória, mas não elimina viés de múltiplos testes.

## Walk-forward e remoções

- Todas as janelas móveis de dois meses ficaram positivas.
- Todas as janelas móveis de três meses ficaram positivas.
- A estratégia continuou positiva removendo qualquer mês individual.
- A estratégia continuou positiva removendo qualquer ativo individual.

## Gestão do trade

Na V2:

- todos os 23 winners alcançaram pelo menos 1R de excursão favorável;
- o único loss não alcançou 0,14R;
- uma saída fixa em 1R produziria aproximadamente 21.90R;
- a gestão atual produziu 24.45R.

A gestão atual com parciais e runner adicionou aproximadamente 2.55R em relação a uma saída integral fixa em 1R.

Portanto, não existe evidência para simplificar os alvos neste momento.

## Problema estrutural ainda presente

O motor detecta milhares de movimentos, mas executa uma parcela pequena e com atraso médio elevado. Nos resultados completos sem filtros:

- o PULLBACK_SHORT possui muitas oportunidades, porém expectativa negativa;
- o filtro adicional melhora a seleção, não a capacidade de detecção;
- continuam faltando replays individuais das oportunidades rejeitadas;
- BTC continua sem amostra validada.

## Veredito

A evidência adicional fortalece a existência de um **núcleo PULLBACK_SHORT** e melhora o candidato combinado com a confirmação de momentum 2/3.

A recomendação de pesquisa agora é:

1. manter V1 como referência;
2. registrar V2 em shadow separado;
3. tratar PULLBACK_SHORT como núcleo mais validado;
4. manter BULLISH_CONTINUATION como experimental;
5. não reativar PULLBACK_LONG ou BEARISH_CONTINUATION;
6. criar replay específico para BTC e para oportunidades rejeitadas.
