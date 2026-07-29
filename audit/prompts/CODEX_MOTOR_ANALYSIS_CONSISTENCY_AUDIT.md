# Prompt para Codex — Auditoria de Consistência do Motor de Análise

Você atuará como auditor técnico sênior, engenheiro quantitativo e revisor de arquitetura do projeto **Andros / Alpha Spark Scan**.

## Repositório

```text
tudodentro1997-lab/alpha-spark-scan
```

## Missão

Realizar uma auditoria profunda do motor de análise atual, comparando separadamente:

1. **Análise Manual**;
2. **Autoscan / Varredura Automática**;
3. **Sinais Automáticos / feed publicado**.

O objetivo principal é descobrir se esses três caminhos realmente usam a mesma inteligência de mercado ou se existem:

- motores paralelos;
- filtros duplicados;
- thresholds diferentes para a mesma regra;
- filtros que se contradizem;
- regras aplicadas em ordem diferente;
- bônus que anulam bloqueios;
- bloqueios que anulam sinais válidos;
- diferenças entre LONG e SHORT;
- divergências entre detecção, confirmação, publicação e execução;
- decisões diferentes para o mesmo snapshot de mercado;
- lógica antiga, morta ou parcialmente substituída;
- filtros que existem no código, mas nunca são alcançados;
- filtros que aparecem mais de uma vez com nomes diferentes;
- classificações visuais confundidas com setup tradável.

A auditoria deve ser **cética, técnica, reproduzível e brutalmente honesta**.

Não procure apenas bugs de sintaxe. Procure erros que possam causar:

- direção errada;
- entrada atrasada;
- entrada antecipada;
- excesso de `NO_TRADE`;
- excesso de sinais;
- falsos rompimentos;
- perda de oportunidades;
- score inflado;
- score artificialmente reduzido;
- divergência entre abas;
- prejuízo financeiro;
- comportamento diferente entre backtest e produção.

---

# Regras de segurança

Nesta etapa, faça **somente auditoria e testes de diagnóstico**.

Não altere a `main`.

Não faça merge.

Não altere comportamento de produção.

Não altere thresholds, pesos ou scores operacionais.

Não ative execução real.

Não altere Stripe, Firebase, MongoDB, Binance, Bybit, Render, planos, créditos ou autenticação.

Não reescreva o motor do zero.

Não crie uma arquitetura paralela.

Não promova nenhuma regra de pesquisa ou backtest para produção.

Caso precise criar arquivos, testes de caracterização ou scripts de diagnóstico, use uma branch nova:

```text
audit/codex-motor-analysis-verification-2026-07-29
```

O PR draft #18 e outras auditorias existentes podem ser consultados como pistas, mas **não devem ser tratados como verdade**. Confirme ou rejeite cada conclusão diretamente no código atual da `main`.

---

# Fase 0 — Preparação e prova do ambiente

Antes da análise:

1. atualize o repositório;
2. confirme que a base é a `main` mais recente;
3. registre:
   - branch;
   - commit SHA;
   - versão do Node;
   - versão do npm;
   - sistema operacional;
   - data e horário;
   - testes existentes disponíveis;
   - variáveis obrigatórias ausentes, sem revelar segredos;
4. identifique branches de pesquisa que não estão na `main`;
5. não presuma que correções existentes em branches de pesquisa já estão em produção.

Crie:

```text
audit/motor_analysis_consistency_2026-07-29/ENVIRONMENT.md
```

---

# Fase 1 — Entender cada fluxo separadamente

Não compare os motores antes de entender cada um isoladamente.

Para cada fluxo, produza um mapa completo desde a requisição até a resposta final.

## 1.1 Análise Manual

Mapeie obrigatoriamente:

- rota HTTP;
- controller;
- normalização de símbolo e mercado;
- aquisição de ticker e candles;
- timeframes carregados;
- remoção ou não de candle aberto;
- chamada ao motor central;
- indicadores calculados;
- regime de mercado;
- estrutura de mercado;
- padrões gráficos;
- candlesticks;
- volume;
- derivativos;
- score;
- direção LONG, SHORT ou NO_TRADE;
- timing de entrada;
- plano de trade;
- bloqueios;
- resposta entregue ao frontend;
- qualquer comparação paralela com scanner;
- qualquer influência de Nexus Agents, Radar ou shadow.

Arquivos iniciais obrigatórios, sem limitar a auditoria a eles:

```text
backend/src/routes/marketRoutes.js
backend/src/controllers/marketController.js
backend/src/services/analysis/index.js
backend/src/services/manualAnalysisPipeline.js
backend/src/services/scanner/hybridTrigger.js
```

Responda:

- Qual função possui a autoridade final da direção?
- Qual função possui a autoridade final de entrada?
- O Manual apenas mostra direção ou pode declarar entrada liberada?
- O `hybridTrigger` é informativo ou realmente bloqueia a saída?
- A análise de cada timeframe é independente ou contaminada por um resultado multi-timeframe paralelo?
- O cache diferencia corretamente símbolo, mercado, timeframe, modo e versão do motor?

## 1.2 Autoscan / Varredura Automática

Mapeie:

- universo inicial;
- segmentação Spot, Futures, Forex, Stock e Commodity;
- ranking inicial;
- ticker prefilter;
- structure prefilter;
- fast discovery;
- hot movers;
- seleção de finalistas;
- candles carregados;
- target timeframe real;
- chamada ao motor central;
- filtros adicionais do scanner;
- política de publicação;
- cooldown;
- envio ao Radar;
- envio ao feed;
- seleção para execução;
- diferenças entre modo safe/conservative e aggressive/hunter;
- diferenças entre scan global e scan isolado de usuário.

Arquivos iniciais obrigatórios:

```text
backend/src/services/scanner/scannerV2.js
backend/src/services/scanner/automaticScanProfile.js
backend/src/services/scanner/prefilter.js
backend/src/services/scanner/ranking.js
backend/src/services/scanner/scannerQualityPolicy.js
backend/src/services/scanner/signalCooldown.js
backend/src/services/autoSignalFeedService.js
```

Responda:

- O Autoscan chama o mesmo `analyzeAsset` do Manual?
- Com quais opções diferentes?
- O target timeframe é realmente o declarado?
- Quais filtros acontecem antes do motor?
- Quais filtros acontecem depois do motor?
- Um sinal rejeitado pelo motor pode ser republicado pelo scanner?
- Um sinal aprovado pelo motor pode ser removido por regra duplicada do scanner?
- O scanner transforma observação em direção operacional?

## 1.3 Sinais Automáticos

Trate Sinais Automáticos como um produto separado do Autoscan.

Mapeie:

- de onde o feed lê os sinais;
- como sinal e watchlist são montados;
- critérios de publicação;
- critérios de `readyToTrade`;
- contrato de execução;
- mascaramento para usuário bloqueado;
- desbloqueio por créditos;
- idade máxima do sinal;
- validação de entrada, stop, alvos e risco/retorno;
- diferenças entre Spot e Futures;
- diferenças entre sinal publicado e sinal executável;
- revalidação antes de enviar ao executor.

Arquivos iniciais obrigatórios:

```text
backend/src/services/autoSignalFeedService.js
backend/src/controllers/marketController.js
backend/src/services/scanner/scannerV2.js
backend/src/services/scanner/scannerQualityPolicy.js
backend/src/services/binanceExecutor.js
```

Responda:

- O feed publica exatamente o que o Autoscan aprovou?
- Existem filtros novos dentro do feed?
- O feed recalcula score ou direção?
- O contrato de execução pode divergir do card mostrado ao usuário?
- Um card pode aparecer como confirmado sem estar executável?
- Um sinal executável pode continuar mascarado ou ser cobrado com custo incorreto?

---

# Fase 2 — Inventário completo de filtros

Crie um inventário de **todos os filtros e modificadores** encontrados.

Inclua:

- indicadores;
- score mínimo;
- score cap;
- bônus;
- penalidades;
- bloqueios hard;
- bloqueios soft;
- regime;
- contexto multi-timeframe;
- liquidez;
- volume;
- spread;
- ATR;
- ADX;
- RSI;
- MACD;
- Bollinger;
- estrutura;
- BOS;
- CHoCH;
- pullback;
- breakout;
- reteste;
- fake breakout;
- reversão;
- exaustão;
- movimento esticado;
- timing;
- sessão;
- BTC context;
- derivativos;
- order flow;
- padrões;
- candlesticks;
- cooldown;
- data quality;
- plano estrutural;
- risco/retorno;
- risco do portfólio;
- qualquer regra específica por mercado ou timeframe.

Gere:

```text
audit/motor_analysis_consistency_2026-07-29/filter_inventory.csv
```

Colunas mínimas:

```text
filter_id
name
file
function
line_range
pipeline_stage
applies_to_manual
applies_to_autoscan
applies_to_auto_signals
market_types
timeframes
direction
condition
threshold
unit
hard_or_soft
bonus_penalty_or_block
score_effect
can_change_direction
can_change_stage
can_block_execution
source_of_truth
duplicate_of
contradicts_with
overridden_by
legacy_or_active
test_coverage
risk_level
notes
```

Não agrupe regras diferentes apenas porque possuem nome parecido.

Não considere duas regras iguais sem comparar:

- condição;
- threshold;
- unidade;
- timeframe;
- direção;
- ordem de execução;
- comportamento diante de dados ausentes.

---

# Fase 3 — Matriz de duplicidades e contradições

Procure explicitamente:

## Duplicidades

- mesmo indicador calculado em módulos diferentes;
- mesma condição com nomes diferentes;
- mesmo threshold repetido;
- filtro pré-motor repetido pós-motor;
- score recalculado em várias camadas;
- direção recalculada após o motor central;
- plano de entrada reconstruído no controller, scanner, feed ou executor;
- filtros de volume, regime, timing ou MTF duplicados;
- regras antigas mantidas junto de versões novas;
- flags diferentes representando o mesmo estado.

## Contradições

Exemplos que devem ser procurados:

- uma camada aprova LONG e outra força NO_TRADE;
- uma camada detecta SHORT, mas o fallback assume LONG;
- score alto com hard blocker ativo;
- sinal marcado `ENTRY` com `isExecutable=false`;
- `readyToTrade=true` sem plano válido;
- padrão `visualOnly=true` contribuindo como confirmação tradável;
- candlestick isolado liberando direção;
- range/chop bloqueado em um fluxo e bonificado em outro;
- breakout exigindo fechamento em um fluxo e aceitando wick em outro;
- pullback considerado continuação no Manual e reversão no Autoscan;
- ADX mínimo diferente entre fluxos;
- RSI de sobrecompra bloqueando LONG em um lugar e bonificando momentum em outro;
- ausência de volume tratada como zero em um lugar e como indisponível em outro;
- derivativos Spot aparecendo como dados válidos;
- `NO_TRADE` convertido para LONG/SHORT por agentes shadow, Radar ou fallback;
- filtros soft anulando bloqueios hard;
- cooldown impedindo publicação, mas não impedindo execução;
- sinal expirado ainda aparecendo como desbloqueável;
- Spot e Futures compartilhando identidade ou cache.

Gere:

```text
audit/motor_analysis_consistency_2026-07-29/filter_conflict_matrix.csv
audit/motor_analysis_consistency_2026-07-29/duplicate_logic_report.md
```

A matriz deve informar:

```text
rule_a
rule_b
relationship
same_input
same_stage
same_threshold
order_dependency
possible_outcome
affected_flows
severity
evidence
recommended_owner
```

---

# Fase 4 — Linhagem da decisão LONG, SHORT e NO_TRADE

Crie uma linhagem completa da decisão.

Para cada fluxo, documente:

```text
dados brutos
→ indicadores
→ regime
→ estrutura
→ setup
→ score LONG
→ score SHORT
→ diferença direcional
→ direção escolhida
→ blockers
→ timing
→ plano
→ estágio
→ publicação
→ execução
```

Gere:

```text
audit/motor_analysis_consistency_2026-07-29/direction_lineage.md
audit/motor_analysis_consistency_2026-07-29/score_lineage.md
```

Responda obrigatoriamente:

1. Qual é a fonte de verdade da direção?
2. A direção pode mudar depois da decisão principal?
3. Quais funções podem transformar `NO_TRADE` em LONG ou SHORT?
4. Quais funções podem transformar LONG ou SHORT em `NO_TRADE`?
5. LONG e SHORT possuem regras simétricas?
6. Existe viés estrutural para LONG?
7. Existem fallbacks que assumem BUY/LONG?
8. O score é apenas ordinal ou está sendo apresentado como probabilidade?
9. O score final possui dupla contagem de indicadores correlacionados?
10. O score pode continuar alto mesmo com plano inválido?
11. Qual camada possui autoridade final de entrada?
12. Qual camada possui autoridade final de publicação?
13. Qual camada possui autoridade final de execução?

---

# Fase 5 — Testes de caracterização com o mesmo snapshot

Crie testes de diagnóstico que alimentem o **mesmo snapshot fechado e determinístico** nos três caminhos.

Não use candle aberto.

Não use dados futuros.

Não use IA generativa.

Não use notícias ao vivo.

Não use order book atual para testar snapshots históricos.

Os testes devem registrar diferenças, não escondê-las.

Cenários mínimos:

1. tendência forte de alta;
2. tendência forte de baixa;
3. lateralização limpa;
4. chop;
5. breakout confirmado;
6. fake breakout;
7. pullback saudável;
8. pullback que vira reversão;
9. topo em exaustão;
10. fundo em exaustão;
11. baixa liquidez;
12. volume ausente;
13. ADX exatamente no threshold;
14. score exatamente no threshold;
15. score um ponto abaixo e um ponto acima;
16. hard blocker com score alto;
17. padrão visual não confirmado;
18. candlestick contra tendência forte;
19. conflito 15m contra 1h/4h;
20. mesmo símbolo em Spot e Futures.

Para cada cenário, compare:

```text
manual.rawSignal
autoscan.rawSignal
autoSignal.direction
manual.score
autoscan.score
autoSignal.score
manual.stage
autoscan.stage
autoSignal.stage
manual.isExecutable
autoscan.isExecutable
autoSignal.readyToTrade
blockers
warnings
entry
stop
targets
riskReward
```

Gere:

```text
audit/motor_analysis_consistency_2026-07-29/snapshot_comparison.json
audit/motor_analysis_consistency_2026-07-29/snapshot_comparison.md
```

Classifique cada divergência como:

```text
EXPECTED_PRODUCT_DIFFERENCE
UNEXPLAINED_DIVERGENCE
DUPLICATE_FILTER_EFFECT
CONTRADICTORY_FILTER_EFFECT
ORDER_OF_OPERATIONS_BUG
DIRECTION_OVERRIDE
SCORE_DRIFT
STAGE_DRIFT
PLAN_DRIFT
DATA_INPUT_DRIFT
```

---

# Fase 6 — Revisão matemática e lógica

Audite cada cálculo relevante:

- ADX e versão do indicador;
- ATR;
- RSI;
- MACD;
- médias móveis;
- Bollinger;
- volume relativo;
- normalização de score;
- caps;
- pesos;
- risco/retorno;
- stop;
- alvos;
- precisão e arredondamento;
- comparação percentual;
- candles mínimos necessários;
- índices atual/anterior;
- tratamento de divisão por zero;
- tratamento de `null`, `undefined`, `NaN` e arrays vazios.

Procure:

- off-by-one;
- índice deslocado;
- candle futuro;
- candle aberto;
- timestamp incompatível;
- timeframe rotulado diferente do timeframe analisado;
- score acima de 100 ou abaixo de 0;
- valores default que parecem dados reais;
- zero usado no lugar de indisponível;
- arredondamento que altera decisão no limite;
- unidade percentual confundida com decimal.

Qualquer lookahead ou repaint deve ser classificado como P0.

---

# Fase 7 — Pesquisa externa orientada pelas falhas

Depois de encontrar as falhas, pesquise na internet formas melhores de corrigi-las.

Não faça pesquisa genérica antes de entender o código.

Para cada achado relevante:

1. descreva o problema local;
2. identifique o princípio técnico aplicável;
3. pesquise fontes oficiais ou primárias;
4. compare pelo menos duas abordagens quando existirem alternativas;
5. explique qual abordagem se encaixa melhor no Andros;
6. não copie arquitetura externa sem justificar compatibilidade.

Priorize:

- documentação oficial Binance e Bybit sobre OHLCV, timestamps e candles fechados;
- documentação oficial CCXT;
- documentação oficial TA-Lib ou referência matemática original dos indicadores;
- documentação oficial Node.js, Express, MongoDB e bibliotecas utilizadas;
- artigos acadêmicos ou papers sobre backtesting, lookahead, data snooping e walk-forward;
- fontes primárias sobre detecção de regime, calibração de score e avaliação probabilística.

Não use blogs de trading, vídeos promocionais ou indicadores vendidos como prova científica.

Não use pesquisa externa para inventar thresholds universais.

Qualquer recomendação de threshold deve permanecer como hipótese de pesquisa, nunca como correção comprovada.

Para cada fonte, registre:

```text
título
organização/autores
URL
data de acesso
qual achado ela suporta
limitações
```

Crie:

```text
audit/motor_analysis_consistency_2026-07-29/external_research.md
```

Se o acesso à internet estiver indisponível, declare claramente:

```text
EXTERNAL_RESEARCH_NOT_EXECUTED
```

E liste as pesquisas que ficaram pendentes.

---

# Fase 8 — Classificação dos achados

Use:

```text
P0 — pode causar direção errada, execução indevida, lookahead, vazamento entre Spot/Futures, perda financeira ou divergência operacional crítica
P1 — pode alterar publicação, score, timing, plano ou frequência de forma material
P2 — inconsistência relevante, dívida técnica ou falta de teste
P3 — melhoria de clareza, documentação ou manutenção
```

Para cada achado, informe:

```text
finding_id
severity
title
flows_affected
files
functions
evidence
reproduction
current_behavior
expected_behavior
financial_risk
false_positive_risk
false_negative_risk
recommended_owner
minimal_fix
alternative_fix
tests_required
internet_sources
confidence
```

Gere:

```text
audit/motor_analysis_consistency_2026-07-29/findings.json
audit/motor_analysis_consistency_2026-07-29/FINDINGS.md
```

Não classifique como bug uma diferença intencional sem provar que ela contradiz o contrato do produto.

Quando faltar evidência, use:

```text
INCONCLUSIVE
```

---

# Fase 9 — Plano de correção sem implementar

Depois da auditoria, proponha um plano de correção em etapas.

Não implemente as correções nesta branch.

A recomendação deve priorizar:

1. uma única fonte de verdade para indicadores;
2. uma única fonte de verdade para score;
3. uma única fonte de verdade para direção;
4. uma única política de estágio;
5. uma única autoridade de liberação de entrada;
6. adaptadores específicos por produto sem duplicar inteligência;
7. separação clara entre:
   - descoberta;
   - observação;
   - setup;
   - confirmação;
   - execução;
8. diferenças explícitas por mercado e timeframe;
9. versionamento de regras;
10. testes de contrato compartilhados.

A arquitetura desejada deve seguir o princípio:

```text
Dados fechados e normalizados
→ motor central de análise
→ snapshot imutável da decisão
→ política do produto
→ Manual / Autoscan / Sinais Automáticos
→ apresentação ou execução
```

O Manual, Autoscan e Sinais Automáticos podem ter políticas de produto diferentes, mas não devem recalcular silenciosamente indicadores, score, direção ou plano central.

Crie:

```text
audit/motor_analysis_consistency_2026-07-29/REMEDIATION_PLAN.md
```

Para cada correção proposta, informe:

- prioridade;
- arquivos afetados;
- mudança mínima;
- risco de regressão;
- testes necessários;
- necessidade ou não de migração;
- possibilidade de feature flag;
- possibilidade de shadow mode;
- critério objetivo de aceite.

---

# Entregáveis obrigatórios

A auditoria deve produzir:

```text
audit/motor_analysis_consistency_2026-07-29/
├── ENVIRONMENT.md
├── MANUAL_PIPELINE.md
├── AUTOSCAN_PIPELINE.md
├── AUTO_SIGNALS_PIPELINE.md
├── SHARED_ENGINE_MAP.md
├── filter_inventory.csv
├── filter_conflict_matrix.csv
├── duplicate_logic_report.md
├── direction_lineage.md
├── score_lineage.md
├── snapshot_comparison.json
├── snapshot_comparison.md
├── external_research.md
├── findings.json
├── FINDINGS.md
├── REMEDIATION_PLAN.md
├── TEST_RESULTS.md
└── FINAL_VERDICT.md
```

Também gere diagramas Mermaid dos três fluxos e um diagrama consolidado.

---

# Perguntas obrigatórias do relatório final

O relatório final deve responder diretamente:

1. Manual, Autoscan e Sinais Automáticos usam realmente o mesmo motor central?
2. Quais partes são compartilhadas?
3. Quais partes são duplicadas?
4. Quais filtros aparecem mais de uma vez?
5. Quais filtros possuem thresholds diferentes?
6. Quais filtros se contradizem?
7. A ordem dos filtros muda o resultado?
8. Qual função decide LONG ou SHORT em cada fluxo?
9. A direção pode ser sobrescrita depois?
10. Existe viés para LONG ou SHORT?
11. O Manual pode liberar uma entrada que o Autoscan rejeitaria?
12. O Autoscan pode publicar uma entrada que o Manual marcaria como aguardando?
13. O feed pode mostrar algo diferente do contrato executável?
14. Existe score inflado por dupla contagem?
15. Existem hard blockers anulados posteriormente?
16. Existem filtros rigorosos demais causando perda de oportunidades?
17. Existem filtros permissivos demais causando falsos positivos?
18. Existem regras mortas ou inalcançáveis?
19. Existem regras antigas competindo com versões novas?
20. Spot e Futures estão completamente separados?
21. Os timeframes declarados correspondem aos analisados?
22. Todos os caminhos removem candle aberto?
23. Existe lookahead ou repaint?
24. Qual fluxo é hoje o mais confiável?
25. Qual fluxo possui maior risco operacional?
26. Quais P0 devem ser corrigidos antes do lançamento?
27. Quais melhorias externas pesquisadas realmente fazem sentido para o Andros?
28. Quais recomendações são comprovadas e quais são apenas hipóteses?

---

# Veredito obrigatório

Use exatamente um dos estados:

```text
MOTOR_CONSISTENCY_PASS
MOTOR_CONSISTENCY_PARTIALLY_PASSED
MOTOR_CONSISTENCY_FAILED
MOTOR_CONSISTENCY_INCONCLUSIVE
```

Não use `PASS` se existir:

- direção divergente sem justificativa;
- filtro contraditório material;
- score recalculado sem contrato;
- hard blocker anulável;
- lookahead;
- candle aberto;
- timeframe incorreto;
- mistura Spot/Futures;
- publicação diferente do contrato executável;
- ausência de testes de caracterização.

---

# Encerramento

Ao finalizar:

1. não altere produção;
2. não faça merge;
3. faça commits pequenos e descritivos apenas dos artefatos e testes de auditoria;
4. abra PR draft separado;
5. liste todos os comandos executados;
6. liste testes aprovados e falhos;
7. informe limitações;
8. apresente os P0 primeiro;
9. separe fato comprovado, inferência e hipótese;
10. não proponha recalibração antes de eliminar duplicidades, contradições e divergências estruturais.

A prioridade desta auditoria não é aumentar a quantidade de sinais. É garantir que Manual, Autoscan e Sinais Automáticos interpretem o mesmo mercado com uma lógica coerente, rastreável e segura.