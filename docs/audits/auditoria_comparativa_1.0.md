# Auditoria Comparativa 1.0 — Motor de Análise do Andros

**Data:** 30/07/2026  
**Status:** Auditoria técnica e pesquisa comparativa — sem alteração operacional  
**Branch:** `audit/auditoria-comparativa-1.0`  
**Motor oficial avaliado:** `backend/src/services/analysis/index.js`

> **EVIDENCIA INVALIDADA EM 30/07/2026:** os numeros BTC 2025 abaixo nao podem ser usados para calibracao ou decisao de producao. A verificacao encontrou relogio de execucao incompleto, analise declarada como 1h executada em 15m, amostragem efetiva de 4h, preenchimento de entrada presumido e resultados inconclusivos contados como bloqueios corretos. Consulte `docs/audits/correcao_auditoria_comparativa_1.0.md`. Um novo replay precisa ser executado com o instrumento corrigido.

> Este documento deve ser usado pelo Codex como base de verificação. Antes de implementar qualquer mudança, confirme cada conclusão contra o código atual, os testes e os resultados brutos do backtest. Não altere pesos, thresholds, blockers ou contratos operacionais apenas porque este relatório sugere uma hipótese.

---

## 1. Objetivo

Comparar três camadas:

1. o que o Andros afirma identificar;
2. o que o código realmente calcula e exige;
3. os padrões metodológicos encontrados em literatura técnica, pesquisas acadêmicas e estudos de microestrutura.

A intenção não é copiar regras externas. As fontes abrangem mercados e horizontes diferentes do BTC intradiário. Elas são usadas para avaliar princípios como:

- momentum e continuação;
- suporte, resistência e rompimento;
- exaustão e reversão;
- regime de mercado;
- volume, fluxo de ordens e liquidez;
- validade de backtests e risco de overfitting.

---

## 2. Resumo executivo

O Andros não é apenas um conjunto superficial de indicadores. O motor possui implementação real para:

- indicadores com validação de dados;
- estrutura, BOS, CHOCH, zonas, Order Blocks e FVGs;
- tendência, pullback, rompimento, compressão, exaustão e reversão em formação;
- análise multi-timeframe;
- classificação do momento de entrada;
- construção de stop e alvos por setup;
- watcher de oportunidades;
- proteção contra candle aberto e lookahead;
- bloqueio de entradas atrasadas e contextos frágeis.

Porém, a evidência disponível indica que o motor é atualmente mais competente em **descrever e acompanhar contextos** do que em **prever e capturar movimentos com vantagem estatística comprovada**.

O backtest detalhado do BTC em 2025 registrou:

- 2.190 pontos de decisão;
- 400 snapshots direcionais;
- 340 eventos direcionais independentes;
- 49,26% de acerto em 24 horas;
- 0 trades executados na configuração testada;
- 257 oportunidades detectadas e não capturadas;
- 125 movimentos grandes perdidos;
- 898 rejeições por ausência de plano válido de entrada, stop e alvo;
- 349 bloqueios por `ENTRY_TOO_LATE_WAIT_PULLBACK`.

A conclusão atual é:

```text
Cálculo dos dados: comprovado e tecnicamente razoável
Classificação do contexto: desenvolvida, mas com sobreposição
Previsão da direção: não comprovada
Captura da entrada: falha no replay avaliado
Rentabilidade consistente: não comprovada
```

---

## 3. Escopo de código considerado

Arquivos principais:

```text
backend/src/services/analysis/index.js
backend/src/services/analysis/indicators.js
backend/src/services/analysis/decisionEngine.js
backend/src/services/analysis/scoreCalibration.js
backend/src/services/analysis/marketRegimeEngine.js
backend/src/services/analysis/movementLifecycleEngine.js
backend/src/services/analysis/preMoveIntelligenceEngine.js
backend/src/services/analysis/earlyMoveEngine.js
backend/src/services/analysis/reversalDetector.js
backend/src/services/analysis/entryTimingEngine.js
backend/src/services/analysis/lateEntryBlocker.js
backend/src/services/analysis/patternEngine.js
backend/src/services/analysis/setupAwarePlanBuilder.js
backend/src/services/analysis/zoneEngine.js
backend/src/services/scanner/executionWatcher.js
backend/src/services/scanner/hybridTrigger.js
backend/src/backtest/noLookaheadValidator.js
```

Evidência do backtest:

```text
docs/audits/evidence/resultado_detalhado_btc_andros_2025.json
```

---

# 4. Indicadores técnicos

## O que o Andros faz

O motor implementa:

- EMA;
- RSI 14 com suavização de Wilder;
- MACD 12/26/9;
- ADX com suavização de Wilder;
- ATR;
- Bollinger Bands;
- OBV;
- VWAP.

O arquivo `indicators.js` possui validação de entrada e retorna `null` quando não há dados suficientes, evitando valores neutros inventados.

## Comparação externa

Referências técnicas tratam:

- RSI como oscilador de momentum, não como confirmação isolada de reversão;
- ADX como medida da força da tendência, não de sua direção;
- ATR como medida de volatilidade e normalização de distâncias;
- MACD como medida derivada de momentum e tendência.

## Diagnóstico

As fórmulas centrais não parecem ser o principal gargalo. O risco maior está na reutilização das mesmas evidências em diferentes módulos:

```text
RSI / MACD / ADX / volume / BOS / CHOCH
→ Decision Engine
→ Market Regime
→ Movement Lifecycle
→ Pre-Move
→ Score Calibration
→ Entry Timing
→ Watcher
```

Isso pode transformar uma única informação bruta em múltiplas contribuições correlacionadas.

### Avaliação

```text
Cálculo dos indicadores: 9/10
Uso combinado sem redundância: 5/10
```

### Ponto para o Codex verificar

Mapear cada evidência bruta e quantas vezes ela contribui para:

- direção;
- regime;
- score;
- timing;
- blockers;
- watcher.

---

# 5. Tendência e continuação

## O que o Andros usa

O módulo de tendência considera:

- estrutura direcional;
- ADX;
- empilhamento de EMAs;
- MACD favorável;
- expansão de volume;
- BOS;
- pullback ou impulso saudável;
- ausência de CHOCH contrário;
- alinhamento multi-timeframe;
- candle/padrão de continuação.

O `decisionEngine.js` tenta limitar inflação por colinearidade usando famílias:

```text
structure
location
flow
momentum
htf
```

## Comparação externa

Pesquisas clássicas encontraram informação em regras de médias móveis, rompimentos e momentum temporal em determinadas amostras. Elas também mostram que sinais de compra e venda podem ter comportamentos assimétricos.

## Resultado observado

No BTC 2025:

- LONG: 52,73% de acerto em 24h;
- SHORT: 45,98%;
- continuação bullish: 50%;
- continuação bearish: 41,67%.

## Diagnóstico

O Andros possui bons ingredientes para continuação, mas complexidade maior não garante precisão maior. Cada camada adicional precisa provar ganho incremental fora da amostra.

### Avaliação

```text
Fundamentação técnica: 8/10
Resultado LONG: parcial
Resultado SHORT: fraco
```

### Ponto para o Codex verificar

Executar ablation test por família:

```text
motor completo
motor sem flow
motor sem patterns
motor sem pre-move
motor sem lifecycle
motor somente estrutura + timing + plano
```

Medir se cada bloco melhora expectativa fora da amostra.

---

# 6. Pullbacks

## O que o Andros usa

O Pre-Move classifica pullback saudável com evidências como:

- aproximação de EMA21 ou VWAP;
- volume reduzido durante a correção;
- RSI em região neutra;
- MACD sem oposição forte;
- alinhamento com tendência maior.

O Entry Timing acrescenta:

- distância da zona operacional;
- risco já consumido;
- distância em ATR;
- proximidade de OB/FVG;
- estágio de Early Move;
- estágio de Movement Lifecycle;
- classificação entre entrada ideal, scout, tardia ou espera.

## Comparação externa

O padrão mais consistente para um pullback de continuação é:

```text
Tendência preservada
→ retorno a região de valor/suporte
→ participação menor durante a correção
→ retomada confirmada
```

## Resultado observado

No teste:

- Pullback LONG: 56,57% de acerto direcional em 24h;
- planos congelados de Pullback LONG: 59,69% de TP;
- resultado hipotético médio: aproximadamente +0,93R.

Esses planos congelados são snapshots repetidos, não trades independentes. Portanto, o resultado é promissor, mas não comprova rentabilidade.

## Diagnóstico

O Andros parece reconhecer o conceito de pullback melhor do que acompanha seu ciclo operacional.

Foram registrados 349 bloqueios por:

```text
ENTRY_TOO_LATE_WAIT_PULLBACK
```

O problema provável é:

```text
Detecta a tendência e percebe que o preço está esticado
→ manda aguardar pullback
→ não reavalia ou não promove corretamente quando o pullback chega
→ perde a retomada
```

### Avaliação

```text
Conceito: 8/10
Detecção inicial: 7/10
Acompanhamento até entrada: 4/10
Prova estatística: 5/10
```

### Ponto para o Codex verificar

Auditar cada oportunidade `WAIT_PULLBACK`:

- preço e zona na criação;
- frequência de rechecagem;
- preservação do plano anterior;
- chegada à zona;
- confirmação da retomada;
- transição de estado;
- invalidação ou expiração;
- movimento posterior.

---

# 7. Rompimentos e breakdowns

## O que o Andros verifica

O módulo de breakout considera:

- fechamento fora da faixa anterior;
- aceitação do corpo fora do range;
- volume relativo;
- reteste;
- ADX expandindo;
- Open Interest;
- aceleração do MACD;
- candle impulsivo;
- BOS;
- pavio de falso rompimento.

## Comparação externa

Estudos de suporte/resistência e regras de rompimento indicam que cruzamentos de níveis podem conter informação, mas exigem cuidado com falsos rompimentos, seleção de parâmetros e concentração de ordens.

## Resultado observado

- breakout: 43,24% de acerto em 24h;
- breakdown: 43,33%;
- retorno alinhado médio negativo nos dois grupos.

## Conflito interno provável

O Market Regime pode exigir reteste ou segundo fechamento para execução. O Watcher pode considerar o contexto confirmado por quebra estrutural, corpo aceito ou BOS.

Isso permite divergência semântica:

```text
Módulo A: rompimento detectado, aguarde reteste
Módulo B: nível engajado, contexto confirmado
```

### Avaliação

```text
Ingredientes de detecção: 8/10
Coerência entre módulos: 5/10
Resultado comprovado: 3/10
```

### Ponto para o Codex verificar

Criar uma máquina canônica de estados:

```text
NEAR_BREAK
BREAK_DETECTED
CLOSE_ACCEPTED
WAIT_RETEST
RETEST_HELD
ENTRY_READY
FAILED_BREAKOUT
```

Identificar qual módulo possui autoridade sobre cada transição.

---

# 8. Reversões e exaustão

## O que o Andros identifica

O motor procura:

- RSI extremo;
- divergência;
- perda de momentum;
- ADX enfraquecendo;
- volume alto sem progresso;
- distância excessiva de EMA/VWAP;
- pavios de rejeição;
- sweep de liquidez;
- CHOCH;
- primeira reação contrária;
- Order Block/FVG;
- padrão de reversão.

Para execução, o Market Regime exige sweep e CHOCH, mantendo a hipótese de virada como observação quando faltam confirmações.

## Problema central

A proteção de execução é melhor do que a geração da hipótese direcional.

A direção de reversão pode surgir por RSI, pavio, candlestick ou turning point em formação antes da mudança estrutural completa.

Isso gera:

```text
A tendência atual enfraqueceu
→ o motor registra direção contrária
→ blockers impedem a entrada por falta de sweep/CHOCH
→ a estatística direcional fica errada, embora a execução tenha sido protegida
```

## Comparação externa

- ADX caindo indica perda de força, não direção contrária;
- RSI extremo não confirma sozinho reversão;
- padrões gráficos fornecem informação condicional, não certeza universal.

## Padrão recomendado

```text
1. Tendência ativa
2. Tendência enfraquecendo
3. Exaustão
4. Hipótese de reversão
5. Mudança estrutural confirmada
6. Reteste/reclaim
7. Entrada contrária
```

Nos estágios 2, 3 e 4, a direção operacional não deve ser invertida automaticamente.

### Avaliação

```text
Detecção de enfraquecimento: 8/10
Separação enfraquecimento/reversão: 5/10
Proteção de execução: 7/10
Resultado direcional SHORT: 3/10
```

### Ponto para o Codex verificar

Separar contratos:

```text
CURRENT_TREND_WEAKENING
REVERSAL_HYPOTHESIS
REVERSAL_STRUCTURE_CONFIRMED
REVERSAL_ENTRY_READY
```

Medir quantos SHORTs foram criados apenas por enfraquecimento de alta.

---

# 9. Compressão, squeeze e pré-movimento

## O que o Andros usa

- ATR comprimido;
- Bollinger estreita;
- faixa contraindo;
- volume seco;
- candles pequenos;
- pressão perto da borda;
- ADX baixo;
- padrões de compressão.

O Movement Lifecycle separa compressão, ignição, expansão inicial, continuação, movimento estendido, exaustão e reversão em formação.

## Diagnóstico

A detecção de compressão é conceitualmente forte. A previsão do lado da explosão é mais fraca.

Preço próximo a uma borda indica pressão, mas não garante qual lado romperá. Os thresholds também são predominantemente heurísticos e ainda não demonstraram calibração por ativo, timeframe, regime e percentil de volatilidade.

### Avaliação

```text
Identificação de compressão: 8/10
Previsão da direção: 4/10
Validação estatística: 3/10
```

### Ponto para o Codex verificar

Separar:

```text
COMPRESSION_DETECTED
EDGE_PRESSURE_LONG
EDGE_PRESSURE_SHORT
DIRECTION_UNCONFIRMED
EXPANSION_CONFIRMED
```

Não usar pressão na borda como direção confirmada.

---

# 10. Padrões gráficos

## O que o Pattern Engine faz

Detecta:

- triângulos;
- retângulos;
- bandeiras;
- diamantes;
- xícara e alça;
- fundos/topos arredondados;
- OCO/OCOI;
- topo/fundo duplo;
- cunhas;
- rompimentos.

Também possui:

- pivôs;
- linhas e geometria;
- erro normalizado por ATR;
- proteção contra linhas atravessando corpos;
- resolução de conflitos;
- lifecycle, rompimento, reteste e invalidação;
- desenho baseado na mesma geometria do detector.

## Comparação externa

Pesquisas estatísticas de padrões mostram informação incremental em alguns formatos, mas não em todos e não de forma universal.

## Diagnóstico

A engenharia geométrica é boa, mas a confiança atribuída aos padrões ainda é uma nota heurística, não uma probabilidade calibrada.

Os pivôs precisam de candles posteriores ao próprio ponto para serem confirmados. Isso não é necessariamente lookahead se todos já estavam fechados no momento da decisão, mas introduz atraso de detecção.

### Avaliação

```text
Geometria e consistência visual: 8/10
Detecção antecipada: 5/10
Validação por padrão: 3/10
```

### Ponto para o Codex verificar

Calcular por padrão e timeframe:

- quantidade;
- taxa de confirmação;
- falso rompimento;
- MFE/MAE;
- resultado após reteste;
- atraso entre formação real e primeira detecção.

---

# 11. Regime de mercado

## O que o Andros faz

O `marketRegimeEngine.js` possui módulos concorrentes para:

- trend;
- reversal;
- squeeze;
- breakout;
- range.

Cada módulo recebe pontos, status e invalidações. O regime dominante é escolhido entre módulos elegíveis.

## Comparação externa

Modelos estatísticos de regime, como Markov switching, estimam estados não observados e probabilidades condicionais. O Andros utiliza um classificador heurístico explicável.

## Diagnóstico

Um `regimeScore` de 7,4/10 não representa 74% de probabilidade. É uma soma de regras internas.

O frontend e os contratos não devem apresentar notas heurísticas como probabilidade estatística.

### Avaliação

```text
Explicabilidade: 8/10
Estabilidade entre módulos: 5/10
Calibração probabilística: 1/10
```

### Ponto para o Codex verificar

Auditar frequência de mudança de regime e conflitos:

- quantas vezes o dominante muda em poucas velas;
- trend e reversal ativos em lados opostos;
- squeeze e breakout simultâneos;
- range suprimindo tendência válida;
- impacto no watcher e nos blockers.

---

# 12. Volume, Order Flow, CVD e Open Interest

## O que o Andros faz

O score de fluxo considera:

- fluxo institucional direcional;
- volume spike;
- OI expandindo;
- disponibilidade de Order Flow;
- absorção por CVD.

## Comparação externa

Estudos de microestrutura mostram que desequilíbrio de fluxo de ordens pode explicar movimentos de curto prazo melhor que volume bruto isolado, com impacto dependente da profundidade do livro.

## Problema crítico

No Watcher, a função de confirmação pode considerar `reasonHasVolume` quando textos de motivos contêm palavras como:

```text
volume
flow
oi
cvd
aggress
```

Isso pode marcar confirmação até em mensagens negativas, por exemplo:

```text
FLOW_ABSENT_OR_WEAK
```

A presença da palavra não comprova alinhamento direcional.

### Avaliação

```text
Conceito: 7/10
Semântica do Watcher: 3/10
Validação histórica: 2/10
```

### Correção conceitual a ser validada

Usar estado explícito:

```text
UNAVAILABLE
NEUTRAL
ALIGNED
OPPOSED
```

Nunca inferir fluxo por busca textual em reasons/caps.

---

# 13. Score final e confiança

## Problema matemático P0

A calibração operacional atual usa pesos:

```text
technicalConfluence  0.16
directionalEdge      0.16
regimeSpecificEdge   0.16
executionTiming      0.16
riskRewardQuality    0.12
riskPlanQuality      0.11
flowConfirmation     0.10
dataIntegrity        0.04
smcLifecycleQuality  0.09
```

Soma:

```text
1.10 = 110%
```

Existe uma calibração V2 com soma de 100%, mas permanece em shadow.

## Consequências

- confiança não é probabilidade;
- score pode ser inflado antes dos caps;
- evidências correlacionadas podem reaparecer em blocos diferentes;
- nota alta pode coexistir com execução bloqueada;
- comparação histórica entre versões pode ficar inconsistente.

### Avaliação

```text
Explicação dos componentes: 7/10
Coerência matemática: 3/10
Calibração probabilística: 1/10
```

### Ponto para o Codex verificar

1. confirmar se a V1 de 110% ainda está operacional no código atual;
2. adicionar teste que falhe quando a soma não for 1.00;
3. comparar V1 normalizada e V2 em shadow;
4. não promover V2 sem replay e walk-forward;
5. medir mudança de estados, sinais e blockers.

---

# 14. Stops, alvos e risco-retorno

## O que o Andros faz

Possui perfis por setup:

- reversal;
- pullback;
- continuation;
- breakout;
- squeeze.

Stops podem vir de:

- zona de entrada;
- zona de stop;
- topo/fundo protegido;
- extremos recentes;
- ATR.

Stops largos são bloqueados em vez de artificialmente apertados.

Alvos estruturais podem ser preservados. Quando ausentes ou inadequados, o sistema reconstrói alvos por múltiplos de R.

## Diagnóstico

A construção do plano é uma das partes mais promissoras. No backtest, a direção fixa ficou perto do acaso, mas planos congelados apresentaram resultado hipotético positivo.

Isso pode representar:

- qualidade real da geometria de risco;
- snapshots repetidos inflando o resultado;
- avaliação de TP/SL inadequada;
- diferença entre ponto da análise e ponto de entrada;
- seleção apenas de casos com plano válido.

### Avaliação

```text
Construção estrutural: 8/10
Semântica estrutural/matemática: 6/10
Validação com trades independentes: 3/10
```

### Ponto para o Codex verificar

Recalcular planos com eventos independentes e distinguir:

```text
STRUCTURAL_TARGET
MATHEMATICAL_PROJECTION
DIAGNOSTIC_ONLY
EXECUTABLE_TARGET
```

---

# 15. Watcher e captura de oportunidades

## Estados existentes

```text
WATCHING
WAIT_BREAK
WAIT_PATTERN_CONFIRMATION
WAIT_RETEST
WAIT_ACCEPTANCE
WAIT_VOLUME
WAIT_RR
WAIT_SCORE_RECOVERY
SCOUT_CANDIDATE
SCOUT_READY
READY_TO_EXECUTE
CONTEXT_BLOCKED
INVALIDATED
```

## Resultado observado

Modo conservador:

```text
CONTEXT_BLOCKED: 2129
INVALIDATED: 16
SCOUT_READY: 33
WAIT_RETEST: 3
WATCHING: 9
READY_TO_EXECUTE: 0
```

Modo hunter teve resultado quase idêntico.

## Diagnóstico

O sistema reconhece oportunidades, mas a cadeia:

```text
contexto
→ plano
→ watcher
→ microgatilho
→ scout
→ entrada
```

não evoluiu até execução no replay.

Além disso, o replay de referência avaliou análise e microgatilho em pontos de quatro horas, podendo perder eventos de 5 minutos entre as amostras.

### Avaliação

```text
Cobertura de estados: 8/10
Coerência de transição: não comprovada
Resultado operacional no replay: 1/10
```

### Ponto para o Codex verificar

Executar replay com:

```text
análise principal: 1h ou 4h
watcher/microgatilho: 5m
estado persistente
níveis e invalidação congelados no momento correto
```

Auditar os 33 `SCOUT_READY` individualmente.

---

# 16. Backtest e validade estatística

## Pontos positivos

O projeto possui validação para:

- candles posteriores ao momento da decisão;
- entrada anterior à saída;
- stop e alvo definidos antes da entrada.

O teste BTC 2025 registrou zero falhas de lookahead.

## Riscos restantes

Mesmo sem lookahead, ainda pode haver:

- data snooping;
- escolha de thresholds após observar os resultados;
- múltiplos setups testados até um parecer vencedor;
- reutilização do mesmo período para ajuste e validação;
- snapshots correlacionados tratados como eventos independentes;
- divulgação da melhor configuração sem registrar tentativas anteriores.

## Padrão mínimo recomendado

```text
Período de desenvolvimento
Período de validação intocado
Walk-forward
Resultados por setup/regime/ativo/timeframe
Custos e slippage
Registro de todas as configurações testadas
Correção por múltiplos testes
Probability of Backtest Overfitting
```

### Avaliação

```text
Anti-lookahead: 8/10
Simulação do ciclo operacional: 4/10
Validação fora da amostra: 3/10
Controle de múltiplos testes: 1/10
```

---

# 17. Comparativo resumido

| Área | Implementação | Alinhamento conceitual | Prova prática |
|---|---:|---:|---:|
| Indicadores | Forte | Forte | Adequada |
| Tendência | Forte | Boa | Parcial |
| Pullback LONG | Forte | Boa | Promissora |
| Pullback SHORT | Razoável | Parcial | Fraca |
| Breakout | Conceitualmente forte | Boa | Fraca |
| Breakdown | Razoável | Boa | Fraca |
| Reversão | Boa detecção de enfraquecimento | Boa | Direção fraca |
| Squeeze | Boa identificação | Parcial | Não comprovada |
| Padrões gráficos | Engenharia boa | Parcial | Não calibrada |
| Regime | Heurístico e explicável | Parcial | Não probabilístico |
| Order Flow | Conceito correto | Forte | Semântica/dados fracos |
| TP/SL | Promissor | Coerente | Precisa de eventos independentes |
| Score final | Complexo | Fraco | Matematicamente inconsistente |
| Watcher | Completo no papel | — | Travado no replay |
| Backtest | Anti-lookahead presente | Parcial | Ainda insuficiente |

---

# 18. Ranking de problemas

## P0 — Corrigir antes de confiar na nota

### P0.1 — Pesos operacionais somam 110%

Confirmar no código atual, normalizar apenas após comparação em shadow e adicionar teste de soma.

### P0.2 — Confirmação de volume por busca textual

Eliminar inferência por palavras em reasons/caps. Usar dados explícitos e direcionais.

## P1 — Afetam direção e captura

### P1.1 — Enfraquecimento contamina direção de reversão

Separar tendência enfraquecendo de reversão estrutural confirmada.

### P1.2 — Autoridades conflitantes no rompimento

Unificar lifecycle do breakout entre regime, pattern, timing, watcher e trigger.

### P1.3 — Evidências correlacionadas são contadas repetidamente

Criar catálogo canônico por família e rastrear contribuição única.

### P1.4 — `WAIT_PULLBACK` não prova evolução até retomada

Auditar rechecagem e persistência do estado.

### P1.5 — Watcher/microgatilho não representados adequadamente no replay

Separar cadence da análise principal e cadence do gatilho.

### P1.6 — Thresholds fixos em mercados e timeframes diferentes

Comparar limites percentuais com ATR, percentis de volatilidade e timeframe.

## P2 — Clareza e validação

- notas heurísticas apresentadas como confiança;
- alvo estrutural e projeção matemática com semântica próxima;
- padrões gráficos sem calibração por tipo;
- falta de ablation tests;
- falta de walk-forward e período intocado.

---

# 19. Ordem recomendada para avaliação do Codex

O Codex deve primeiro **verificar**, não corrigir automaticamente.

1. Recalcular soma da calibração operacional.
2. Localizar todos os consumidores de `hasVolumeConfirmation` e `reasonHasVolume`.
3. Criar mapa de evidências brutas e duplicações.
4. Rastrear geração de direção em reversões sem sweep/CHOCH.
5. Rastrear o ciclo de breakout entre todos os módulos.
6. Auditar os 349 `WAIT_PULLBACK`.
7. Auditar os 33 `SCOUT_READY` que não viraram entrada.
8. Reexecutar replay com microgatilho de 5m.
9. Recalcular eventos independentes e planos congelados.
10. Executar ablation tests e walk-forward.

---

# 20. Critérios de aceitação

A auditoria do Codex só deve ser considerada concluída quando responder com evidências:

```text
O score operacional soma 100%?
Cada evidência contribui quantas vezes?
Enfraquecimento pode inverter direção?
Quantos SHORTs surgem sem mudança estrutural?
Qual módulo possui a palavra final no breakout?
WAIT_PULLBACK é reavaliado até o gatilho?
SCOUT_READY possui caminho possível até execução?
Ausência de fluxo é diferente de fluxo contrário?
O watcher detecta gatilhos entre análises principais?
Os planos positivos permanecem positivos com eventos independentes?
Pullback LONG mantém vantagem fora da amostra?
```

Não aceitar como prova:

- testes unitários isolados sem replay;
- aumento da quantidade de sinais;
- redução arbitrária de thresholds;
- backtest no mesmo período usado para ajuste;
- taxa de acerto sem expectativa, drawdown, custos e MFE/MAE.

---

# 21. Regras para qualquer correção futura

- Não criar outro motor paralelo.
- Não reescrever tudo.
- Não integrar o Andros IA ao motor operacional.
- Não alterar `main` diretamente.
- Não promover pesos ou thresholds sem shadow e validação fora da amostra.
- Não inventar OI, funding, CVD ou Order Flow histórico.
- Não usar candle aberto em decisão confirmada.
- Não transformar nota heurística em probabilidade.
- Não aumentar sinais sacrificando proteção.
- Implementar somente problemas comprovados.

---

# 22. Referências externas para verificação

1. **TA-Lib — Indicator Functions**, documentação de RSI, ADX, ATR, MACD e Bollinger Bands.  
   https://ta-lib.org/functions/

2. **Brock, Lakonishok & LeBaron (1992)** — *Simple Technical Trading Rules and the Stochastic Properties of Stock Returns*. Journal of Finance.  
   DOI: 10.1111/j.1540-6261.1992.tb04681.x

3. **Moskowitz, Ooi & Pedersen (2012)** — *Time Series Momentum*. Journal of Financial Economics.  
   DOI: 10.1016/j.jfineco.2011.11.003

4. **Osler (2000/2001)** — *Support for Resistance: Technical Analysis and Intraday Exchange Rates*. Federal Reserve Bank of New York Staff Report 125.  
   https://www.newyorkfed.org/research/staff_reports/sr125.html

5. **Lo, Mamaysky & Wang (2000)** — *Foundations of Technical Analysis: Computational Algorithms, Statistical Inference, and Empirical Implementation*.  
   NBER Working Paper 7613 / Journal of Finance.

6. **Hamilton (1989)** — *A New Approach to the Economic Analysis of Nonstationary Time Series and the Business Cycle*. Econometrica.  
   DOI: 10.2307/1912559

7. **Cont, Kukanov & Stoikov (2014)** — *The Price Impact of Order Book Events*. Journal of Financial Econometrics.  
   SSRN: 1712822

8. **Lee & Swaminathan (2000)** — *Price Momentum and Trading Volume*. Journal of Finance.  
   DOI: 10.1111/0022-1082.00280

9. **White (2000)** — *A Reality Check for Data Snooping*. Econometrica.  
   DOI: 10.1111/1468-0262.00152

10. **Bailey, Borwein, López de Prado & Zhu** — *The Probability of Backtest Overfitting*.  
    SSRN: 2326253

---

# 23. Conclusão

O Andros sabe calcular e descrever muitos componentes relevantes do mercado. O problema central não é ausência de indicadores.

Os maiores gargalos prováveis são:

```text
Duplicação e conflito entre módulos
Score matematicamente inconsistente
Enfraquecimento confundido com direção contrária
Rompimento sem lifecycle canônico
Watcher que não conclui o ciclo da oportunidade
Backtest que ainda não reproduz o microgatilho ao vivo
Falta de validação fora da amostra
```

O primeiro setup candidato à validação controlada é **Pullback LONG**, porque apresentou a melhor combinação de leitura direcional e plano hipotético no BTC 2025. Isso ainda deve ser confirmado com eventos independentes, gatilho de 5m, custos, walk-forward e período de validação intocado.
