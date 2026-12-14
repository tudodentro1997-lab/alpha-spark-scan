# Proposta de pesquisa — ANDROS_INTRADAY_FAST_V1

Data: 2026-08-03  
Repositorio: `tudodentro1997-lab/alpha-spark-scan`  
PR de auditoria: `#21 — Auditoria bot automático`  
Status: `RESEARCH_ONLY_NOT_FOR_PRODUCTION`

## Objetivo

Avaliar uma configuracao intraday do Andros que use 15m e 5m para produzir oportunidades mais frequentes e entradas mais curtas, sem transformar ruido de mercado em sinal operacional.

A meta nao e simplesmente gerar mais sinais. A meta correta e:

```text
mais sinais validos por unidade de risco
+ menor latencia
+ menor movimento perdido antes da entrada
+ custos e slippage controlados
```

Nenhum valor deste documento esta autorizado para producao sem replay, walk-forward, shadow e paper trading.

# 1. Principio de arquitetura

Nao substituir a leitura de 1h por 5m/15m.

Usar autoridade separada por timeframe:

| Timeframe | Autoridade |
|---|---|
| 1h | Regime e direcao permitida |
| 15m | Formacao e qualidade do setup |
| 5m | Trigger preciso e invalidacao imediata |
| 1m / order book | Qualidade da execucao, spread, profundidade e slippage |

Fluxo proposto:

```text
1h define o que pode ser operado
→ 15m detecta a oportunidade
→ 5m confirma o gatilho
→ 1m/book valida a execucao
→ executor envia a ordem
```

O 1m e o order book nunca devem definir direcao. Eles servem apenas para decidir se a execucao e aceitavel.

# 2. Perfil separado

Criar perfil isolado:

```text
ANDROS_INTRADAY_FAST_V1
```

Nao substituir:

- perfil swing atual;
- thresholds existentes;
- contratos atuais de Manual, Autoscan ou Nexus;
- configuracao de producao.

O perfil deve possuir:

```text
profileId
profileVersion
configHash
analysisTimeframes
executionTimeframe
maxSignalAge
riskPolicyVersion
managementPolicyVersion
```

# 3. Contexto de 1h

O timeframe de 1h nao envia ordem.

Ele deve emitir somente uma politica de permissao:

```text
LONG_ALLOWED
SHORT_ALLOWED
BOTH_ALLOWED_RANGE_ONLY
BOTH_BLOCKED
```

## Regras conceituais

### Tendencia 1h de alta

- preferir LONG;
- bloquear SHORT de continuacao contra tendencia;
- SHORT somente em reversao especializada, inicialmente desativada.

### Tendencia 1h de baixa

- preferir SHORT;
- bloquear LONG de continuacao contra tendencia;
- LONG somente em reversao especializada, inicialmente desativada.

### Range 1h

- permitir apenas setups explicitos de range;
- reduzir tamanho;
- exigir stop curto e alvo proporcional aos custos;
- bloquear breakout sem confirmacao posterior.

### Conflito forte 1h × 15m

Escolher uma das politicas no laboratorio:

```text
BLOCK
SCOUT_ONLY
REDUCED_RISK
```

Nao permitir que o 5m anule silenciosamente o contexto de 1h.

# 4. Setup principal em 15m

O 15m identifica a oportunidade, mas ainda nao libera a ordem.

Estados sugeridos:

```text
NO_SETUP
SETUP_DETECTED
WAITING_5M_TRIGGER
SETUP_INVALIDATED
SETUP_EXPIRED
```

## Familias iniciais para pesquisa

- pullback em tendencia;
- rompimento com reteste;
- squeeze com expansao confirmada;
- continuacao estrutural;
- retorno a VWAP/EMA dentro de contexto valido;
- sweep de liquidez seguido de recuperacao;
- range rejection, somente em regime lateral.

Reversoes completas devem permanecer separadas e inicialmente desligadas, porque possuem comportamento e risco diferentes.

## Snapshot 15m

```text
setupType
setupDirection
setupDetectedAt
setupExpiresAt
entryZoneLow
entryZoneHigh
structuralInvalidation
referenceLevel
atr15m
volumeContext
regime1h
```

# 5. Trigger no 5m

O 5m libera a operacao somente em candle fechado.

## Condicoes obrigatorias

```text
candle 5m fechado
+ direcao permitida pelo 1h
+ setup 15m ainda valido
+ preco dentro da zona
+ trigger objetivo
+ spread aceitavel
+ slippage esperado aceitavel
+ RR restante suficiente
+ nenhum blocker operacional
```

## Tipos de trigger pesquisaveis

- fechamento acima/abaixo do nivel de reteste;
- recuperacao de VWAP/EMA com estrutura;
- micro BOS/CHoCH alinhado ao setup 15m;
- rompimento de candle de compressao;
- rejeicao de sweep com fechamento de volta na faixa;
- expansao de volume confirmada em candle fechado.

O trigger nao deve ser uma soma aberta de muitos indicadores correlacionados.

## Validade

Hipotese inicial para laboratorio:

```text
1 a 3 candles de 5m
```

Depois disso:

```text
SETUP_EXPIRED
→ recalcular plano
```

Nunca perseguir o preco usando um contrato antigo.

# 6. Evitar score duplicado

Cada familia de informacao deve ter uma unica autoridade.

## 1h

- regime;
- direcao permitida;
- contexto macro do BTC;
- volatilidade de fundo.

## 15m

- tipo de setup;
- qualidade estrutural;
- zona de entrada;
- invalidacao;
- contexto de volume.

## 5m

- trigger;
- timing;
- invalidacao imediata;
- validade curta.

## 1m / book

- spread;
- profundidade;
- preco medio executavel;
- slippage;
- liquidez suficiente.

Nao contar RSI, MACD, EMA, tendencia e estrutura varias vezes como confirmacoes independentes.

# 7. Stop intraday

O stop nao deve ser apenas uma porcentagem menor.

Formula conceitual:

```text
stop = estrutura 5m
+ buffer por ATR 5m
+ limite maximo definido pelo setup 15m
```

## LONG

Preferir:

```text
abaixo da minima estrutural
ou abaixo do reteste confirmado
```

## SHORT

Preferir:

```text
acima da maxima estrutural
ou acima do reteste confirmado
```

## Faixas apenas para pesquisa

Testar buffers entre:

```text
0,3 ATR 5m e 0,8 ATR 5m
```

Nenhum valor deve ser promovido diretamente.

## Regras de seguranca

- stop nunca pode ficar no lado errado;
- stop nao pode ser menor que ruido minimo observado;
- stop nao pode ultrapassar o limite de risco do setup 15m;
- slippage esperado deve ser incorporado ao risco real;
- tamanho deve ser recalculado pelo stop final.

# 8. Take profits e gestao rapida

O perfil intraday nao precisa exigir TP3 distante em toda operacao.

Faixas iniciais de pesquisa:

```text
TP1: 0,7R a 1,0R
TP2: 1,2R a 1,8R
runner: 10% a 30%
```

Essas faixas sao hipoteses, nao configuracao aprovada.

## Exemplo de estrutura

```text
TP1 realizado
→ cobrir custos e reduzir risco
→ TP2 estrutural
→ runner pequeno com trailing 5m
```

## Runner explicito

Os pesos devem obedecer:

```text
tp1Weight + tp2Weight + runnerWeight = 1
```

O runner precisa de:

- stop proprio;
- trailing proprio;
- hard invalidation;
- prazo maximo ou encerramento por sessao, quando aplicavel.

# 9. Breakeven

Nao mover stop para a entrada apenas porque o trade ficou levemente positivo.

O breakeven precisa considerar:

```text
taxas
+ spread
+ slippage real
+ estrutura 5m
+ risco de ser retirado por ruido
```

Testar politicas separadas:

1. BE apos TP1;
2. BE por R;
3. BE estrutural;
4. sem BE, usando trailing estrutural.

Uma unica politica deve ser autoridade. Nao manter thresholds contraditorios em modulos diferentes.

# 10. Filtro de custos

Antes da entrada:

```text
potencial liquido ate TP1
>
taxas de entrada e saida
+ spread
+ slippage esperado
+ funding esperado, quando aplicavel
+ margem de seguranca
```

O executor deve calcular para o lote real:

```text
weightedAverageExecutablePrice
depthConsumedPct
estimatedEntrySlippage
estimatedExitSlippage
remainingRRNet
```

Nao usar apenas best bid/best ask.

# 11. Frequencia e protecao contra overtrading

Mais sinais nao significa sinais ilimitados.

Politicas iniciais de pesquisa:

```text
1 operacao por ativo e direcao
cooldown apos stop
sem reentrada no mesmo impulso
limite por setor correlacionado
limite total diario
pausa apos perdas consecutivas
limite de exposicao intraday separado
```

Separar budgets:

```text
INTRADAY_FAST
SWING_STANDARD
```

Eles nao devem compartilhar silenciosamente:

- vagas;
- cooldowns;
- limites diarios;
- risco por trade;
- risco total de portfolio.

# 12. Entrada mais rapida sem retirar seguranca

Arquitetura sugerida:

```text
stream barato 1m/5m
→ shortlist de ativos liquidos
→ setup 15m
→ trigger 5m
→ preflight paralelo
→ ordem
```

Nao esperar a analise profunda de todo o universo para enfileirar um contrato completo.

## Telemetria obrigatoria

```text
market_event_at
candidate_detected_at
setup_15m_confirmed_at
trigger_5m_confirmed_at
execution_queued_at
preflight_finished_at
order_sent_at
entry_fill_confirmed_at
stop_confirmed_at
```

Medir:

```text
p50
p95
p99
```

por ativo, setup, exchange e motivo de rejeicao.

# 13. Integracao com o motor atual

O novo perfil nao pode contornar:

- contrato central de direcao;
- blockers;
- Risk Guard;
- protecao fisica;
- identidade de mercado;
- limite de capacidade;
- reconciliacao de ordens;
- estado da exchange.

O `DecisionSnapshot` central deve permanecer imutavel.

A camada intraday pode produzir:

```text
intradayAction
```

mas nao alterar silenciosamente:

```text
rawSignal
technicalScore
analysisStage
structuralInvalidation
```

# 14. Bloqueadores antes de dinheiro real

Nao ativar o perfil enquanto permanecerem os P0 da auditoria do bot automatico, especialmente:

1. ordem aceita e falha do Mongo criando posicao orfa;
2. substituicao de stop removendo protecao antiga;
3. qualquer stop sendo aceito como correto;
4. fechamento virtual de trade real;
5. fechamento marcado antes de confirmar posicao zerada;
6. score ausente recebendo 100;
7. shadow alterando direcao operacional;
8. colisao Spot/Futures;
9. add-on aumentando exposicao com protecao inconsistente.

Aumentar frequencia antes dessas correcoes aumenta a frequencia potencial das falhas operacionais.

# 15. Plano de validacao

## Etapa 1 — caracterizacao

- congelar o motor atual;
- congelar o perfil `ANDROS_INTRADAY_FAST_V1`;
- registrar config hash;
- nao alterar thresholds durante o teste;
- separar historico de sintético.

## Etapa 2 — replay

Comparar:

```text
SWING_STANDARD atual
versus
ANDROS_INTRADAY_FAST_V1
```

Usar:

- candles fechados;
- execucao em 1m ou 5m, conforme integridade do instrumento;
- zero lookahead;
- taxas;
- slippage;
- funding;
- limites de portfolio;
- correlacao;
- maximo de trades por dia;
- mesma janela e ativos.

## Etapa 3 — walk-forward

Usar particao temporal, por exemplo:

```text
60% desenvolvimento
20% validacao
20% teste cego
```

Nao escolher o melhor perfil pelo mesmo periodo em que ele foi criado.

## Etapa 4 — shadow

O perfil gera decisoes, mas nao publica nem executa.

Registrar:

- sinais gerados;
- sinais expirados;
- entradas evitadas;
- entradas tardias;
- MFE;
- MAE;
- custo estimado;
- outcome contrafactual.

## Etapa 5 — paper trading

- adapter paper;
- maquina de estados real;
- fill parcial simulado;
- latencia;
- stop e TP reconciliados;
- restart e eventos duplicados.

## Etapa 6 — rollout

Somente depois:

- feature flag;
- uma conta de teste;
- risco minimo;
- poucos ativos liquidos;
- monitoramento manual;
- rollback imediato.

# 16. Metricas de aceite

Nao aprovar apenas por gerar mais sinais.

Medir:

```text
trades
expectativa em R
Profit Factor
drawdown
win rate
MFE capturado
MAE
lucro devolvido do MFE ate a saida
slippage real
custos por trade
tempo medio em trade
latencia ate entrada
percentual do movimento perdido
rejeicoes por custo
rejeicoes por late entry
estabilidade por ativo
estabilidade por regime
```

## Gate minimo

O perfil so pode avancar se:

- expectativa liquida positiva fora da amostra;
- PF aceitavel fora da amostra;
- drawdown dentro do limite;
- resultados nao concentrados em um unico ativo;
- custos nao eliminam o edge;
- nao aumenta desync operacional;
- nenhuma falha de lookahead;
- nenhuma quebra dos P0 de execucao;
- repetibilidade deterministica.

# 17. Testes obrigatorios para o Codex

## Contrato temporal

- 1h define direcao permitida;
- 15m define setup;
- 5m define trigger;
- 1m/book nao altera direcao;
- candle aberto nao entra;
- trigger expirado nao executa;
- novo candle invalida cache corretamente.

## Stop e alvos

- stop LONG abaixo da estrutura;
- stop SHORT acima da estrutura;
- buffer ATR aplicado uma vez;
- tamanho usa stop final;
- TP1/TP2/runner somam 100%;
- custos podem bloquear TP1 curto;
- RR liquido e recalculado antes da ordem.

## Frequencia

- cooldown apos stop;
- sem reentrada no mesmo impulso;
- limite por ativo/direcao;
- limite diario;
- budget intraday separado do swing;
- correlacao entre ativos.

## Operacao

- nenhuma ordem real;
- fake exchange;
- fill parcial;
- falha de Mongo;
- falha de stop;
- falha de TP;
- restart;
- eventos duplicados;
- desync REST/stream.

# 18. Instrucoes ao Codex

1. verificar se o motor atual ja possui parte desta separacao por timeframe;
2. mapear todos os pontos em que 5m/15m ja influenciam direcao, score, stop ou stage;
3. identificar duplicidade de indicadores entre timeframes;
4. propor contrato `ANDROS_INTRADAY_FAST_V1` sem alterar producao;
5. criar testes de caracterizacao;
6. implementar apenas em branch separada;
7. manter feature flag desligada;
8. gerar replay e shadow antes de qualquer habilitacao;
9. nao prometer lucro;
10. nao alterar thresholds durante a validacao cega.

## Veredito permitido

```text
INTRADAY_FAST_RESEARCH_PASSED
INTRADAY_FAST_RESEARCH_PARTIALLY_PASSED
INTRADAY_FAST_RESEARCH_FAILED
INTRADAY_FAST_RESEARCH_INCONCLUSIVE
```

`PASSED` nao significa pronto para dinheiro real. Significa apenas que a hipotese passou os criterios de pesquisa definidos.

# 19. Decisao atual

```text
PROPOSTA_APROVADA_PARA_PESQUISA
NAO_APROVADA_PARA_PRODUCAO
```

A configuracao recomendada para estudo e:

```text
1h = regime e direcao permitida
15m = setup principal
5m = trigger fechado e validade curta
1m/book = qualidade de execucao
```

A meta e reduzir atraso e capturar movimentos menores com risco controlado, nao maximizar a quantidade bruta de sinais.
