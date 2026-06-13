# Auditoria Tecnica Completa - Aba Sinais - Alpha Spark Scan

Data: 2026-06-13  
Escopo: varredura automatica, analise manual, analise por screenshot, motor central, score, setup, risco, consistencia, anti-repaint, replay e entrega ao usuario.

## A. Resumo executivo

### Veredito

O motor **nao esta pronto para ser liberado ao publico como fonte confiavel de sinais operaveis ou para execucao automatica**.

Ele nao e apenas uma resposta bonita: existe engenharia tecnica real, uso de candles fechados, estrutura de mercado, zonas, filtros de regime, timing, risco e capacidade de dizer `NO_TRADE`. Porem, as evidencias financeiras, a calibracao e a consistencia entre modos ainda reprovam o produto para uso com dinheiro real.

O produto pode ser mantido como **radar experimental/assistente de pesquisa**, desde que:

- nao prometa edge, assertividade ou lucro;
- nao transforme score em probabilidade de acerto;
- mantenha screenshot como `VISUAL_ONLY`;
- mantenha execucao automatica real bloqueada;
- informe claramente quando o plano esta em observacao, atrasado, sem alvo ou sem protecao.

### Resultado financeiro observado

| Validacao | Melhor resultado | Veredito |
| --- | --- | --- |
| Replay Futures 30d, 10 ativos, 5m, atual | Conservador: 55 trades, PF 1,59, +3,23%, DD 1,58%, lookahead 0 | Promissor, mas curto e concentrado |
| Replay Futures 90d, 10 ativos, 5m, atual | Hunter: 132 trades, PF 0,72, -5,09%, DD 6,64%, lookahead 0 | Reprovado |
| Replay Futures 90d, conservador | 134 trades, PF 0,67, -6,02%, expectancy negativa, lookahead 0 | Reprovado |
| Radar operacional de 2026-06-13 | 280 sinais, 40 fechados, 22,5% de acerto, -19,5286R | Reprovado |
| Replay Spot 90d anterior | Melhor modo perto de PF 0,72 e retorno negativo | Reprovado |

O ganho recente de 30 dias nao sobreviveu a 90 dias. Em 90 dias, **todos os setups terminaram com PF menor que 1**.

### Principais riscos antes do lancamento

1. DNA do ativo pode inflar qualidade porque exclui trades com motivo contendo `Stop Loss`.
2. Autoaprendizado usa amostras sobrepostas para ajustar e validar pesos.
3. Replay nao representa integralmente a producao.
4. Stop pode ser recalculado para preservar R:R matematico, abandonando a invalidacao tecnica.
5. Score final soma pesos de 110% antes dos caps.
6. Ranker do Radar usa estatisticas fixas sem origem, data ou validacao fora da amostra.
7. Consistencia direcional entre manual e Nexus e baixa quando existe oportunidade.
8. Screenshot nao possui baseline real de acuracia visual.
9. Varredura completa reinclui ativos reprovados para cumprir quantidade minima.
10. Nao existe politica central robusta de blacklist, idade, profundidade e classe de ativo.

## B. Falhas criticas

### CRITICO-01 - O motor nao provou edge robusto

Evidencias:

- `audit_results/live_replay_binance_30d/live_replay_binance_30d_2026-06-13T13-27-06-840Z.md`
- Conservador 90d: PF 0,67, retorno -6,02%, expectancy negativa.
- Hunter 90d: PF 0,72, retorno -5,09%, expectancy negativa.
- Todos os setups do replay 90d tiveram PF menor que 1.
- `backend/data/reports/radar_report_2026-06-13.md`: 22,5% de acerto e -19,5286R realizado.

Impacto: o motor encontra movimentos, mas nao demonstrou que converte essa leitura em trades lucrativos liquidos.

### CRITICO-02 - DNA do ativo exclui perdas de Stop Loss

Em `backend/src/services/analysis/assetDnaProfile.js:70`, a calibracao consulta trades fechados com:

```js
closeReason: { $not: /Stop Loss/i }
```

Depois, o proprio codigo tenta calcular perdas e fakeouts. Trades reais usam motivos como `Stop Loss atingido`, portanto podem ser removidos antes da calibracao.

Em `backend/src/services/analysis/index.js:1246`, um DNA aparentemente bom pode reduzir o score minimo para 75.

Impacto: ativo perdedor pode parecer mais assertivo, com fakeout baixo, e receber permissao de entrada mais facil.

### CRITICO-03 - Autoaprendizado valida na mesma informacao usada para calibrar

Em `decisionAutoLearner.js`:

- os pesos sao ajustados com os ultimos 30 dias;
- a validacao usa os ultimos 15 dias, que estao contidos nos mesmos 30 dias;
- nao existe holdout temporal independente nem walk-forward real.

Impacto: risco de overfitting e aprovacao de pesos que funcionam apenas na amostra que os criou.

### CRITICO-04 - Replay nao representa a producao

O replay desativa:

- DNA do ativo;
- autoaprendizado;
- IA;
- ajustes live de order book, sessao e CVD real.

Tambem:

- nao aplica o `opportunityQualityRanker` do Radar;
- usa `5m_proxy` para o gatilho micro porque `TIMEFRAMES` nao inclui `1m`;
- usa alvos fallback de 1R, 1,7R e 2,5R no simulador quando nao recebe alvos;
- o fingerprint nao inclui `smartMoney.js`, `scoreCalibration.js`, `setupAwarePlanBuilder.js`, `hybridTrigger.js`, `opportunityQualityRanker.js` e outros modulos decisivos.

Impacto: `LOOKAHEAD=0` prova integridade temporal do replay, mas nao prova paridade com o sistema entregue ao usuario.

### CRITICO-05 - Stop pode ser matematicamente forçado

Em `smartMoney.js`:

- stop estrutural largo sem zona pode virar um cap arbitrario de 5%;
- quando TP matematico excede 80% do ADR, o codigo recalcula o stop para preservar R:R 3:1;
- o novo stop recebe ancora `adr_adjusted_sl`.

Impacto: o stop pode deixar de representar invalidacao estrutural e passar a representar uma distancia escolhida para fazer a matematica fechar.

### CRITICO-06 - Consistencia direcional insuficiente

Auditoria 30d Nexus versus Manual:

- 17.280 comparacoes;
- concordancia geral: 74,62%;
- 12.244 concordancias eram ambos `NO_TRADE`;
- quando ao menos um modo viu direcao, a concordancia caiu para **12,91%**;
- 2.004 casos: apenas Nexus direcional;
- 2.366 casos: apenas Manual direcional;
- 16 casos com direcoes diretamente opostas;
- diferenca absoluta media de score: 16,68 pontos.

Impacto: o usuario pode receber leituras materialmente diferentes conforme a porta de entrada usada.

### CRITICO-07 - Score e ranker possuem calibracao nao auditavel

O score final direcional soma:

```text
0,16 + 0,16 + 0,16 + 0,16 + 0,12 + 0,11 + 0,10 + 0,04 + 0,09 = 1,10
```

Os caps reduzem parte do risco, mas a nota pre-cap pode saturar.

O `opportunityQualityRanker.js` possui `SETUP_STATS` e `SYMBOL_STATS` fixos, sem:

- origem do dataset;
- periodo;
- mercado;
- versao;
- prova de separacao treino/teste;
- rotina reproduzivel que gere os numeros.

Impacto: risco de score inflado e vazamento de calibracao historica.

### CRITICO-08 - Screenshot ainda nao tem acuracia comprovada

Foram gerados cinco fixtures: tendencia de alta, tendencia de baixa, range, falso rompimento e pullback apos rompimento.

Resultado atual:

- `GEMINI_API_KEY` ausente;
- todos retornaram fallback seguro `AGUARDAR`, confianca 0;
- nenhum teste real de visao foi possivel.

O sanitizer e seguro, mas a visibilidade e declarada pelo mesmo modelo que interpreta a imagem. Se o modelo disser incorretamente que candles e escala estao visiveis, os niveis podem ser preservados.

Impacto: seguranca de fallback aprovada; capacidade visual real nao comprovada.

## C. Falhas medias e altas

### ALTA - Varredura completa prioriza quantidade minima

Em `scannerV2.js`, a varredura completa:

- reinclui ativos para atingir minimo de 80 candidatos;
- reinclui ativos que falharam estrutura para atingir minimo de 40 analises profundas.

Esses fallbacks nao liberam trade sozinhos, mas contradizem uma politica estritamente orientada a qualidade.

### ALTA - Universo de ativos incompleto

Nao foi encontrada politica central versionada para:

- blacklist de ativos problemáticos;
- idade minima de listagem;
- exclusao de leveraged tokens/stablecoins inadequados;
- profundidade minima de livro;
- impacto estimado da ordem;
- classificacao de risco por ativo;
- controle de pump/dump por classe.

Volume de 24h e spread ajudam, mas nao substituem profundidade e qualidade do mercado.

### ALTA - Spread e falhas de API podem desaparecer

- Spread so bloqueia quando esta disponivel; `null` passa.
- `fetchOHLCV` captura erro e retorna `[]`.
- Overview tambem pode retornar lista vazia apos erro.
- O scanner possui algumas travas contra falso concluido, mas a degradacao ainda pode ser silenciosa em fluxos intermediarios.

### ALTA - Exchanges e modos nao sao equivalentes

- Binance e carregada sempre.
- Bybit e OKX so sao carregadas quando existem chaves, mesmo para dados publicos.
- Analise manual procura Binance e depois Bybit; nao procura OKX.
- Manual e scanner usam o mesmo motor central, mas politicas, target timeframe, spread e universo diferem.

### ALTA - Atraso de entrada

Replay Futures 90d:

- atraso medio perto de 507 minutos;
- movimento perdido antes da entrada perto de 37%;
- casos com 100% do movimento perdido antes da entrada e fechamento em prejuizo.

O motor possui bloqueadores de timing, mas eles ainda nao resolvem o problema operacional.

### MEDIA - Indicadores declarados versus usados

- EMA 9: usada no lifecycle/replay audit.
- EMA 21, 50 e 200: usadas no motor.
- EMA 14, 24 e 100: nao encontradas no motor de decisao oficial.
- Stochastic RSI: implementado, mas nao encontrado influenciando a decisao principal.
- OBV e Bollinger: calculados e expostos; influencia decisiva nao ficou claramente rastreavel.
- Volume Profile: aproximacao OHLCV que joga todo volume do candle no preco medio.
- Bandas VWAP: variancia dos precos tipicos nao ponderada por volume.

Esses dois ultimos itens devem ser rotulados como aproximacoes, nao como leitura institucional precisa.

### MEDIA - Squeeze nao diferencia explicitamente long squeeze e short squeeze

O motor reconhece compressao/squeeze generico e direcao de breakout, mas nao foi encontrada taxonomia central explicita para `LONG_SQUEEZE` e `SHORT_SQUEEZE`.

### MEDIA - Cache manual

A analise manual usa cache de 60 segundos. Isso e aceitavel para custo, mas deve ser exibido ao usuario como dado cacheado, principalmente em 5m.

### MEDIA - Replay de auditoria pode falhar ao salvar

O replay 30d com lifecycle e auditoria manual percorreu os quatro modos, mas falhou no final com:

```text
RangeError: Invalid string length
```

O CSV de comparacao foi salvo, mas o resultado completo nao. O script 30d nao expoe opcao compacta, embora o motor suporte `compactOutput`.

## D. Pontos tecnicos aprovados

1. O motor central oficial e `backend/src/services/analysis/index.js`.
2. Manual e scanner chamam o mesmo `analyzeAsset`.
3. `safeSlice` remove o candle atual em todos os timeframes.
4. O prefilter estrutural usa `klines.slice(0, -1)`.
5. Replays 30d e 90d terminaram com `LOOKAHEAD=0`.
6. O motor reconhece `NO_TRADE`, range, pullback, continuacao, reversao, breakout, breakdown, squeeze e risco de fakeout.
7. Reversao exige sweep/CHOCH em varios caminhos.
8. Existem zonas operacionais com toques, distancia, volume, confluencia e merge; nao sao apenas linhas magicas.
9. O screenshot e sempre `VISUAL_ONLY` e nao pode executar.
10. A interface manual mostra entrada, stop, alvos, confirmacao e invalidacao.
11. O Radar agora mostra setup ideal, entrada, stop/invalidação, primeira saida e o que esperar.

Esses pontos mostram que existe um motor real. Eles nao compensam as falhas de calibracao, consistencia e edge.

## E. Auditoria por modo

### 1. Varredura automatica

**Status: Parcial para radar; reprovada para sinal forte/execucao.**

Positivos:

- pares USDT;
- volume de 24h;
- spread quando disponivel;
- filtros de baixa volatilidade, chop, range e anti-FOMO;
- lanes separadas para hot mover, descoberta rapida, compressao e turning point;
- candles fechados;
- multi-timeframe e contexto maior;
- consegue retornar apenas candidatos de radar.

Problemas:

- fast discovery comeca por ativos que ja andaram pelo menos 1,2%;
- hot mover comeca por movimentos de pelo menos 4%;
- fallbacks de quantidade minima;
- sem politica robusta de universo;
- spread opcional;
- sem profundidade/impacto;
- resultado operacional atual negativo.

### 2. Analise manual

**Status: Parcial; util como explicacao, nao como sinal confiavel.**

Positivos:

- usa o motor central;
- roda 5m, 15m, 1h, 4h e 1d;
- usa gatilho micro 1m;
- exibe equivalencia com scanner;
- consegue dizer `NO_TRADE`;
- entrega confirmacao, invalidacao e plano.

Problemas:

- politica nao e identica ao scanner;
- equivalencia manual nao inclui o mesmo spread/mercado do scanner;
- target timeframe manual pode legitimamente divergir, mas a divergencia nao e bem calibrada;
- consistencia direcional foi baixa quando existia oportunidade;
- cache de 60 segundos;
- procura Binance/Bybit, nao OKX.

### 3. Analise por screenshot

**Status: Reprovada como analisador confiavel; aprovada apenas no fallback seguro.**

Positivos:

- nao executa;
- remove niveis e indicadores quando visibilidade nao foi confirmada;
- rebaixa direcao conflitante para `AGUARDAR`;
- API oficial valida direcao/regime quando o ativo e informado;
- informa limitacoes.

Problemas:

- sem chave Gemini no ambiente auditado;
- sem baseline de acuracia;
- visibilidade e autoavaliada pelo mesmo modelo;
- API compara direcao/regime, mas nao valida numericamente entrada, stop e alvos visuais;
- nao existe prova de leitura consistente de suporte, resistencia, padroes ou falsos rompimentos.

## F. Auditoria de indicadores

| Indicador | Situacao |
| --- | --- |
| EMA | Formula padrao; 9/21/50/200 usados. 14/24/100 nao encontrados no motor principal. |
| RSI | Wilder 14 implementado corretamente. |
| MACD | 12/26/9 implementado sem deslocamento futuro evidente. |
| ADX | Wilder implementado e usado em regime/chop. |
| ATR | Implementado e usado em volatilidade, zonas e stops; uso posterior para forcar R:R deve ser corrigido. |
| Bollinger | Implementado e usado em regime/lifecycle; influencia final pouco transparente. |
| OBV | Implementado e exposto; peso decisivo nao claro. |
| Volume | Comparado com medias em varios modulos. |
| Volume Profile | Aproximacao OHLCV por preco medio do candle; nao e profile real de negocios. |
| VWAP | VWAP ponderado; bandas usam desvio nao ponderado por volume. |
| Stochastic RSI | Implementado, mas nao encontrado na decisao principal. |
| Estrutura/SMC | BOS, CHOCH, sweep, OB/FVG e lifecycle existem. |
| Padroes | Engine amplo com confirmacao/reteste; nao deve ser tratado como prova de edge. |

## G. Score, entrada, stop e alvos

### Score

**Status: Reprovado para representar confianca/probabilidade.**

O score possui componentes e caps uteis:

- tecnico;
- direcional;
- regime;
- timing;
- R:R;
- qualidade do plano;
- fluxo;
- integridade;
- lifecycle SMC.

Porem:

- pesos somam 110%;
- DNA pode ser enviesado;
- autoaprendizado nao e fora da amostra;
- ranker usa estatisticas fixas;
- score alto nao provou edge no replay 90d.

Recomendacao: exibir separadamente `score tecnico`, `timing`, `risco`, `liquidez` e `integridade`, sem chamar nenhum deles de probabilidade.

### Entrada

O motor calcula ponto atual, zona planejada, reteste, timing e bloqueio de entrada atrasada. Ainda assim, o replay mostrou atraso medio excessivo e entradas depois de grande parte do movimento.

### Stop

Existe ancora estrutural, swing, zona e ATR. A falha critica e permitir que ADR/R:R reposicione o stop. A regra correta e:

1. definir invalidacao estrutural;
2. medir risco;
3. rejeitar o trade se o alvo nao pagar o risco;
4. nunca mover o stop para fazer o R:R parecer melhor.

### Take profits

O motor prioriza zonas e liquidez, mas permite TP matematico qualificado e o simulador cria targets fallback. Qualquer resultado de replay que use fallback precisa ser separado de planos com alvo estrutural real.

## H. Repainting e lookahead bias

### Aprovado

- candles abertos removidos no motor;
- prefilter usa candles fechados;
- replay valida timestamp de fechamento;
- 30d e 90d executados com zero falhas temporais.

### Nao aprovado

`LOOKAHEAD=0` atual nao cobre:

- vazamento de calibracao das estatisticas fixas;
- overfitting do autoaprendizado;
- DNA enviesado;
- divergencia producao/replay;
- uso de componentes nao incluidos no fingerprint.

Conclusao: **nao foi encontrado lookahead temporal direto**, mas a validacao anti-vazamento e anti-overfitting e incompleta.

## I. Clareza para o usuario

### Aprovado

- Radar mostra plano para um trade bom;
- Manual mostra entrada, stop, alvos, confirmacao e invalidacao;
- screenshot informa limitacoes e validacao API;
- `NO_TRADE`, observacao, setup, entry e executable sao estados diferentes.

### Reprovado/Parcial

- `confidenceScore` ainda parece probabilidade de acerto, mas nao e;
- o usuario nao ve claramente que o score pode vir de calibracao historica enviesada;
- screenshot ainda pode mostrar plano visual antes de prova de acuracia;
- a diferenca entre manual e scanner existe, mas a explicacao nao quantifica o risco de divergencia;
- sinal bonito pode esconder que o replay 90d e o Radar operacional estao negativos.

## J. Testes obrigatorios

| Cenario | Evidencia | Status |
| --- | --- | --- |
| Tendencia forte + pullback EMA21 | Testes de estrutura, pullback, watcher e setup-aware plan | Parcial |
| Pump esticado | Anti-FOMO, lifecycle e timing late-entry testados | Parcial; excecoes de momentum exigem replay |
| Queda livre | Reversao exige confirmacao e HTF guard | Parcial; falta fixture end-to-end dedicada |
| Lateralizacao | Testes de range/chop e `NO_TRADE` | Aprovado |
| Falso rompimento | Risco de fakeout/sweep existe; fixture visual sem IA | Parcial |
| Rompimento real | Fechamento, volume e reteste cobertos em testes | Parcial |
| Print incompleto | Sanitizer e fallback retornam `AGUARDAR` sem inventar niveis | Aprovado |
| Divergencia entre modulos | 17.280 comparacoes executadas | Reprovado |

### Comandos executados

```text
npm.cmd test
npm.cmd run build
node backend\scripts\auditScreenshotVisionFixtures.mjs
node --use-system-ca backend\scripts\liveReplayBinance30d.mjs --days=30 --warmup-days=30 --decision-timeframe=5m --decision-sample-step=1 --modes=conservative,hunter --lifecycle-compare --audit-compare --audit-sample=12
node --use-system-ca backend\scripts\liveReplayBinance90d10symbols.mjs --days=30 --warmup-days=30 --decision-timeframe=5m --decision-sample-step=1 --modes=conservative,hunter --market=futures --risk-pct=0.01 --max-simultaneous=3 --max-trades-per-day=5 --partial-model=principal
node --use-system-ca backend\scripts\liveReplayBinance90d10symbols.mjs --days=90 --warmup-days=30 --decision-timeframe=5m --decision-sample-step=1 --modes=conservative,hunter --market=futures --risk-pct=0.01 --max-simultaneous=3 --max-trades-per-day=5 --partial-model=principal
```

Resultados:

- frontend: 7/7 testes passaram;
- backend: 207/207 testes passaram;
- build: passou;
- screenshot fixtures: fallback seguro, sem teste real de visao;
- replay 30d amplo: positivo;
- replay 90d amplo: negativo;
- anti-lookahead temporal: passou;
- replay com auditoria detalhada: calculou, mas falhou na serializacao final.

## K. Melhorias recomendadas

### P0 - Bloqueadores de lancamento

1. Corrigir imediatamente o filtro de DNA para incluir todos os Stop Loss validos.
2. Invalidar/recalibrar todos os perfis DNA existentes.
3. Desativar autoaprendizado em producao ate existir walk-forward temporal fora da amostra.
4. Remover ou versionar `SETUP_STATS`/`SYMBOL_STATS` com dataset reproduzivel e holdout.
5. Normalizar/recalibrar os pesos de score com replay A/B e thresholds novos.
6. Proibir qualquer ajuste de stop para preservar R:R; rejeitar o trade.
7. Fazer replay usar o pipeline real: DNA congelado por data, pesos por data, ranker, 1m, quality gate e fingerprint completo.
8. Separar no replay planos estruturais de planos com alvo fallback.
9. Remover fallbacks de quantidade minima da rota que pode publicar sinal.
10. Criar politica central de universo com blacklist, idade, profundidade, spread obrigatorio e risco por classe.
11. Manter execucao automatica real bloqueada.

### P1 - Qualidade e consistencia

1. Criar contrato unico de decisao entre scanner, manual e screenshot API.
2. Medir consistencia apenas quando existe direcao; nao esconder divergencia em `NO_TRADE`.
3. Validar entrada/stop/alvos do screenshot numericamente contra API.
4. Criar dataset rotulado de screenshot e medir precision/recall por regime/setup.
5. Tratar long squeeze e short squeeze explicitamente ou remover a promessa.
6. Exibir idade do dado/cache e disponibilidade de spread.
7. Rotular Volume Profile e bandas VWAP como aproximacoes.
8. Adicionar testes end-to-end dedicados para pump, queda livre e falso rompimento.
9. Corrigir serializacao do replay 30d e completar fingerprint.
10. Fazer forward paper test com logs de producao comparaveis ao replay.

## L. Checklist de aprovacao

| Criterio | Status | Evidencia |
| --- | --- | --- |
| Nao usa candle aberto para confirmar | Aprovado | `safeSlice`, prefilter fechado, replay |
| Nao possui lookahead temporal direto | Aprovado | 30d/90d com 0 falhas |
| Nao possui vazamento/overfitting de calibracao | Reprovado | Auto learner e stats fixos |
| Consegue dizer sem oportunidade | Aprovado | `NO_TRADE`, range/chop |
| Diferencia tendencia/pullback/reversao/rompimento | Parcial | Logica existe; edge nao comprovado |
| Diferencia falso rompimento | Parcial | Risco/sweep existe; validacao insuficiente |
| Diferencia long squeeze/short squeeze | Nao encontrado | Apenas squeeze generico |
| Evita compra em pump esticado | Parcial | Guardas existem, excecoes de momentum |
| Evita compra em queda livre sem confirmacao | Parcial | Reversao estrita, falta end-to-end |
| Stop sempre tecnico | Reprovado | `risk_cap_5pct` e `adr_adjusted_sl` |
| Alvo sempre estrutural | Reprovado | TP matematico e fallback do simulador |
| Score nao inflado | Reprovado | 110%, DNA e ranker |
| Scanner e manual consistentes | Reprovado | 12,91% de acordo quando ha direcao |
| Screenshot confiavel | Nao encontrado | Sem chave/baseline |
| Screenshot declara limitacao | Aprovado | Fallback e sanitizer |
| Interface explica entrada/stop/alvo/espera | Aprovado | Radar e Manual |
| Edge financeiro robusto | Reprovado | Replay 90d e Radar negativo |
| Pronto para execucao automatica | Reprovado | Falhas criticas abertas |
| Pronto para lancamento publico como sinal | Reprovado | Pode induzir risco financeiro |
| Pronto como radar beta educacional | Parcial | Somente com avisos e sem promessa |

## M. Notas finais

| Area | Nota |
| --- | ---: |
| Varredura automatica | 5/10 |
| Analise manual | 5/10 |
| Analise por foto | 3/10 |
| Motor de score | 3/10 |
| Gestao de risco | 3/10 |
| Clareza para usuario | 7/10 |
| Consistencia geral | 3/10 |
| Pronto para lancamento | 2/10 |

## N. Veredito final

**REPROVADO PARA LANCAMENTO PUBLICO COMO MOTOR DE SINAIS CONFIAVEL E REPROVADO PARA EXECUCAO AUTOMATICA REAL.**

O Alpha Spark Scan possui um motor tecnico real e uma interface de entrega melhor que uma resposta generica. Entretanto, hoje ele ainda pode transformar calibracao enviesada, atraso de entrada, score inflado e plano matematicamente ajustado em uma apresentacao convincente.

O criterio correto nao e “o motor encontra movimentos”. O criterio e “o motor entrega planos reproduziveis, coerentes entre modos e lucrativos depois de custos, fora da amostra”. Esse criterio ainda nao foi atendido.
