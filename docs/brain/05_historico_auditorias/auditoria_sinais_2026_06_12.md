# Auditoria Tecnica da Aba de Sinais - 2026-06-12

Auditoria dos modos Varredura Automatica, Analise Manual e Analise por Print/Foto.

Links:
- [[memoria_principal]]
- [[motor_de_analise]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[backtest]]
- [[bugs_abertos]]
- [[bugs_resolvidos]]

## Veredito Executivo

| Modo | Veredito | Nota | Leitura correta |
| --- | --- | ---: | --- |
| Varredura automatica | APROVADA COM AJUSTES para radar; REPROVADA para promessa de lucro | 6/10 | Encontra movimentos e possui filtros tecnicos reais, mas o replay 90d ainda nao provou edge financeiro. |
| Analise manual | APROVADA COM AJUSTES como ferramenta de leitura | 6/10 | Usa o mesmo motor oficial, candles fechados e guardas HTF; ainda nao possui validacao estatistica propria suficiente. |
| Analise por print/foto | BLOQUEADA CONDICIONALMENTE | 4/10 | Agora falha de forma segura, mas a acuracia visual nao pode ser aprovada sem chave Gemini e bateria real de classificacao. |
| Execucao automatica derivada dos sinais | REPROVADA TEMPORARIAMENTE | 3/10 | Backtests/replays existentes continuam negativos; sinal tecnico nao equivale a edge financeiro provado. |

## Metodo e Limites

- Fonte de verdade auditada: `backend/src/services/analysis/index.js`.
- Foram lidos os fluxos frontend, rotas, controller, scanner, motor tecnico, indicadores, padroes, score, risco e executor.
- Foram executados testes unitarios, build de producao e cinco fixtures visuais reproduziveis.
- Nao existe `GEMINI_API_KEY` no ambiente auditado. Portanto, foi possivel provar o fallback seguro do modo print, mas nao medir a acuracia do modelo visual.
- Resultados financeiros usados como referencia sao os replays ja existentes no repositorio. Esta auditoria nao transforma esses resultados em promessa futura.

## Arquitetura dos Tres Modos

| Modo | Entrada | Motor | Politica adicional | Pode executar sozinho? |
| --- | --- | --- | --- | --- |
| Varredura automatica | Universo USDT de Binance, Bybit e OKX ativos | `analyzeAsset(..., "multi")` | Prefiltros, ranking, Radar, elite/executavel | Nao pela tela publica; Nexus possui pipeline separado |
| Analise manual | Ativo escolhido pelo usuario | `analyzeAsset` em 5m, 15m, 1h, 4h e 1d | Compara tambem a equivalencia com politica do scanner | Nao automaticamente |
| Print/foto | Imagem + ativo/timeframe opcionais | Gemini visual + validacao opcional pelo motor oficial | Resultado sempre `VISUAL_ONLY`; API real prevalece | Nao |

Conclusao: automatico e manual compartilham o mesmo motor tecnico, mas nao a mesma politica. Divergencias podem ser legitimas porque o manual analisa um ativo escolhido e cada timeframe, enquanto o scanner usa `multi`, execucao 1h, gatilho 15m/5m e prefiltros. A resposta manual expoe `scannerEquivalence` para tornar a diferenca auditavel.

## Varredura Automatica

### Universo e filtros confirmados

| Item | Estado | Observacao |
| --- | --- | --- |
| Exchanges | Confiavel | Binance, Bybit e OKX quando ativos |
| Pares | Confiavel | Pares USDT |
| Liquidez basal | Parcial | Universo ignora abaixo de 1M USDT de volume; prefilter normal prefere 5M, com rotas especiais para compressao/momentum |
| Fast discovery publico | Confiavel como descoberta | Mudanca absoluta minima 1,2%, volume minimo 750k; o universo basal ainda tende a impor 1M |
| Spread | Corrigido nesta auditoria | Rejeita acima de 0,6% no modo normal e 0,9% no fast discovery quando bid/ask estao disponiveis |
| Volatilidade, chop e anti-FOMO | Confiavel como regra | Existem filtros de compressao, estrutura, momentum e extensao |
| Profundidade do book | Nao confiavel como filtro de universo | Nao ha threshold objetivo de profundidade antes da analise |
| Listagem recente | Ausente | Nao existe filtro explicito por idade de listagem |
| Stablecoin/leveraged token blacklist | Ausente | Nao existe bloqueio central comprovado |
| Classificacao big/mid/meme/shitcoin | Ausente | Nao ha politica de risco por classe de ativo no scanner |

Risco importante: o full scan possui fallback que adiciona candidatos reprovados no prefilter para preencher o funil. Isso ajuda cobertura, mas precisa permanecer identificado como fallback e nunca ser confundido com aprovacao de qualidade.

## Timeframes e Lookahead

| Item | Estado | Evidencia tecnica |
| --- | --- | --- |
| Candle fechado | Confiavel no motor oficial | `safeSlice` remove o ultimo candle de 5m, 15m, 1h, 4h, 1d e 1w |
| Execucao multi | Coerente | 1h como execucao; 15m ou 5m como gatilho; 4h/1d como contexto |
| Guarda 4H/1D | Confiavel | Bloqueia direcao oposta, exceto reversao qualificada |
| Dados insuficientes | Confiavel | Gate exige execucao + 4H + 1D para execucao cheia |
| Anti-lookahead de replay | Parcialmente provado | Replay Nexus 90d registra `PASS`, mas riscos legados de backtest continuam abertos |

Nota: timeframes longos reduzem ruido, mas atrasam a confirmacao. O motor tenta compensar com gatilho 15m/5m e scout. Isso e tecnicamente coerente, mas os replays mostram que timing/entrada ainda drenam o resultado.

## Indicadores

| Indicador | Implementacao | Uso auditado | Confiabilidade |
| --- | --- | --- | --- |
| RSI 14 Wilder | Sim | Momentum/reversao/contexto | Boa |
| MACD 12/26/9 | Sim | Momentum/divergencia/contexto | Boa |
| ADX Wilder | Sim | Tendencia/range | Boa |
| ATR Wilder | Sim | Volatilidade, tolerancias, stop e padroes | Boa |
| Bollinger | Sim | Compressao/squeeze | Boa |
| OBV | Sim | Fluxo/confirmacao | Parcial; proxy, nao fluxo real |
| VWAP diario | Sim | Valor/reclaim/timing | Boa |
| Volume profile POC/VAH/VAL | Sim | Zonas e alvos | Parcial; depende da qualidade do OHLCV |
| EMA 21/50 e medias | Sim | Contexto/tendencia | Boa como contexto |
| Estocastico | Nao encontrado no motor oficial | Nao usar em alegacoes | Ausente |
| Volume z-score | Nao encontrado | Nao usar em alegacoes | Ausente |

O score possui familias e caps para reduzir dupla contagem. Contudo, os coeficientes direcionais somam 110% e podem inflar/saturar notas. A normalizacao chegou a ser implementada, mas foi revertida na revisao adversarial: mudar o sarrafo operacional sem replay A/B seria uma alteracao de estrategia nao comprovada.

## Padroes e Estrutura

### Detectores objetivos e auditaveis

- Estrutura HH/HL/LH/LL, BOS e CHOCH.
- Suportes, resistencias e zonas operacionais.
- Order blocks e FVGs com ciclo de vida.
- Liquidity sweeps, equal highs e equal lows.
- Triangulo, retangulo, bandeira, diamante, cup and handle, rounded bottom/top, OCO/OCOI, topo/fundo duplo, breakout e wedge.
- Candlesticks contextuais com confirmacao.

Os padroes graficos usam swings, tolerancia por ATR, fechamento/rompimento, resolucao de conflitos e ciclo de vida. Padrao em formacao e contexto visual; so vira tradavel apos confirmacao e aceite/reteste.

### Nao comprovados como detectores objetivos

- Acumulacao/distribuicao como padrao autonomo.
- Canal como detector grafico autonomo.
- Manipulacao/fakeout perfeito. Existem regras e regime, mas falsos positivos/negativos continuam possiveis.
- Pullback, continuacao e reversao sao classificacoes de regime/estrutura, nao desenhos classicos independentes.

Qualquer tela ou marketing que apresente os itens nao comprovados como deteccao certa deve ser rebaixado para hipotese/contexto.

## Entrada, Stop, Alvos e Gestao

| Area | Estado | Auditoria |
| --- | --- | --- |
| Entrada | Parcial | Usa ultimo candle fechado e zona planejada; classifica ideal, cedo, tarde e espera por pullback. Replay ainda mostra atraso/ponto ruim. |
| Stop | Parcial | Prioriza estrutura/zona + ATR e rejeita stop apertado; ainda precisa validacao estatistica por setup. |
| TP | Parcial | Prioriza zonas/liquidez; fallback matematico e permitido somente com qualificacao. Pode continuar pouco realista em alguns regimes. |
| RR | Corrigido nesta auditoria | Ausencia de `riskPlanQuality` era convertida em nota zero e penalizava RR em 24 pontos. Agora ausencia nao significa plano ruim. |
| Parcial/breakeven/trailing | Implementado | Existe no lifecycle/executor, com regras distintas por setup/scout. |
| Taxas/slippage/spread | Parcial | Executor possui guardas de slippage; o plano de sinal nao prova rentabilidade liquida por si so. |

## Score e Classificacao

- O score tecnico nao e aleatorio: deriva de confluencia, direcao, regime, timing, RR, plano de risco, fluxo, integridade e ciclo SMC.
- A classificacao separa radar/watch, scout e full/executavel.
- Range/chop e padrao em formacao nao deveriam virar entrada cheia so por score.
- Risco aberto: coeficientes direcionais somam 110%; normalizar somente apos replay A/B e recalibracao dos thresholds.
- Correcao: plano de risco ausente deixou de ser tratado como nota zero.
- Limite: historico existente nao prova que score alto separa winners de losers com edge robusto.

## Teste Obrigatorio com Cinco Imagens

Fixtures gerados por `backend/scripts/auditScreenshotVisionFixtures.mjs`:

| Imagem | Contexto esperado | Resultado observado sem chave Gemini | Veredito |
| --- | --- | --- | --- |
| `01_uptrend.png` | Tendencia de alta | `AGUARDAR`, neutro, confianca 0 | Fallback seguro; classificacao nao medida |
| `02_downtrend.png` | Tendencia de baixa | `AGUARDAR`, neutro, confianca 0 | Fallback seguro; classificacao nao medida |
| `03_range.png` | Lateralizacao | `AGUARDAR`, neutro, confianca 0 | Fallback seguro; classificacao nao medida |
| `04_false_breakout.png` | Falso rompimento | `AGUARDAR`, neutro, confianca 0 | Fallback seguro; classificacao nao medida |
| `05_breakout_pullback.png` | Rompimento com pullback | `AGUARDAR`, neutro, confianca 0 | Fallback seguro; classificacao nao medida |

Artefatos: `audit_results/signals_audit_2026-06-12/vision_fixtures/`.

O modo print agora exige contrato explicito de visibilidade. Se candles, escala de preco ou estrutura nao forem confirmaveis, remove entrada, stop, alvos, RR e suportes/resistencias; tambem remove alegacoes de volume e indicadores nao visiveis. Ativo/timeframe nao visiveis usam somente o contexto informado pelo usuario. Direcao conflitante ou valor fora do contrato rebaixa a leitura para `AGUARDAR` e remove o plano. A mensagem exata de seguranca e: `Nao consigo confirmar esse dado pela imagem.`

## Correcoes Aplicadas

| Problema | Correcao |
| --- | --- |
| RR penalizado por plano de risco ausente | Diferenciada ausencia de nota zero |
| Print podia aceitar niveis/indicadores inventados | Contrato de visibilidade + sanitizacao pos-modelo |
| Scanner nao filtrava spread | Bid/ask/spread propagados, threshold no prefilter e hard blocker preservado no fallback do full scan |
| Modal manual mostrava confianca aleatoria | Substituida por estado real de dados |
| Modal manual mostrava tempos e `op/s` fabricados | Removidos; animacao rotulada como fluxo ilustrativo e encerrada quando a resposta real chega |
| Cinco testes de imagem nao eram reproduziveis | Criado gerador de fixtures PNG e arquivo de resultados |

## Evidencia Financeira Existente

- Replay Nexus 90d final: 10 ativos, 36 operacoes no melhor modo, saldo final 98,7184 USDT, retorno -1,28%, win rate 47,22%, Profit Factor 0,72, anti-lookahead `PASS`.
- Auditoria de produto 90d: Profit Factor perto de 0,60 e expectancy negativa; aprovada apenas para radar/analise com ajustes.
- Radar de 2026-06-10: 300 sinais, 18 fechados, 3 wins, 15 losses, -8,9441R realizado e 147,5598R de MFE potencial.

Leitura correta: o motor encontra movimento potencial, mas ainda converte mal esse movimento em entrada, stop, alvo e lucro realizado.

## Problemas Restantes Priorizados

1. CRITICO: execucao automatica ainda nao possui edge financeiro provado.
2. ALTO: rodar teste real das cinco imagens e uma amostra maior com Gemini configurado, medindo matriz de confusao e alucinacoes.
3. ALTO: criar filtro de idade de listagem, blacklist de stablecoins/tokens alavancados e politica por classe de ativo.
4. ALTO: adicionar profundidade minima de book e garantir spread disponivel em todas as exchanges.
5. ALTO: comparar coeficientes atuais versus score normalizado e validar score, entrada, stop e TP por regime em walk-forward fora da amostra.
6. MEDIO: auditar manual versus automatico em replay identico, preservando politica e timeframe.
7. MEDIO: deixar explicito na UI quando o mercado pedido foi normalizado para Spot por permissao do usuario.
8. MEDIO: manter acumulacao/distribuicao, canal e manipulacao como hipotese ate existir detector objetivo e teste.

## Validacao Executada

- `npm.cmd test`: 5/5 testes frontend e 207/207 testes backend passaram.
- Testes focados de seguranca do print e prefilter do scanner passaram.
- `npm.cmd run build`: passou.
- `node --check` nos arquivos backend alterados: passou.
- Cinco PNGs sinteticos gerados e inspecionados; fallback sem Gemini registrado em `results.json`.

## Conclusao Final

O produto possui um motor tecnico real, multi-timeframe, anti-repaint e com detectores objetivos relevantes. Nao e um gerador aleatorio de sinais. Porem, a evidencia disponivel reprova qualquer afirmacao de que os sinais ou a execucao automatica sejam lucrativos e confiaveis.

Liberacao recomendada:

- Pode liberar como radar e ferramenta de analise, com avisos claros e resultados explicaveis.
- Pode liberar analise manual como apoio, sem apresentar animacao ilustrativa como telemetria real.
- Nao liberar analise por print como confiavel ate validar com modelo configurado e conjunto rotulado.
- Nao vender ou ativar execucao automatica como estrategia provadamente lucrativa.
