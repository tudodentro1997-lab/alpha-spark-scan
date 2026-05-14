# Auditoria tecnica - Bebel LONG/SHORT, reversao e continuacao

Data: 2026-05-14  
Escopo: varredura automatica, analise manual, motor de decisao, score, SMC, filtros, backtest e producao.

## Resumo executivo

A Bebel nao decide LONG/SHORT por um unico indicador. O core atual passa por `analyzeAsset`, corta candles abertos no motor principal, calcula estrutura/SMC/indicadores/fluxo, monta um score direcional e so vira executavel se passar por score minimo, bloqueios de risco e alvo estrutural.

O problema e que a parte mais importante - estrutura de mercado - ainda e fragil. `detectStructure` so marca tendencia quando o candle fechado rompe o ultimo swing confirmado. Se o ativo esta em tendencia mas apenas em pullback ou consolidacao saudavel, o motor frequentemente volta para `ranging`. Isso derruba continuacoes boas, confunde pullback com lateralizacao e faz a varredura parecer "sem trade".

Veredito curto: existe arquitetura real e varios bons guardrails, mas o edge ainda nao esta provado. O sistema esta em nivel **Intermediario**, nao institucional. Ele sabe escolher direcao melhor que um bot simples de RSI/MACD, mas ainda nao tem uma maquina estrutural robusta o bastante para separar com qualidade pullback, reversao, fakeout e continuacao.

## Evidencias principais no codigo

- Motor principal: `backend/src/services/analysis/index.js`
- Direcao LONG/SHORT: `backend/src/services/analysis/decisionEngine.js`
- Estrutura, BOS, CHOCH, SMC, TP/SL: `backend/src/services/analysis/smartMoney.js`
- Reversao: `backend/src/services/analysis/reversalDetector.js`
- Scanner: `backend/src/services/scanner/scannerV2.js`
- Prefiltros: `backend/src/services/scanner/prefilter.js`
- Ranking/executaveis: `backend/src/services/scanner/ranking.js`
- Manual: `backend/src/controllers/marketController.js`
- Backtest realista: `backend/src/services/simulation/BacktestEngineReal.js`

## Leitura operacional de hoje

No `backend/data/signal_journal.json`, em 2026-05-14, encontrei:

- 2.588 registros no dia.
- 3 sinais marcados como `EXECUTABLE`.
- 764 publicados.
- 1.821 rejeitados.

Principais motivos de bloqueio:

- `SCORE_BELOW_DIRECTIONAL_MINIMUM`: 1.155
- `TP1_MATHEMATICAL_NOT_EXECUTABLE`: 1.044
- `AGAINST_ASSET_4H_TREND`: 243
- `RANGING_STRUCTURE`: 111
- `BOS_IN_LOW_ADX_FAKEOUT_RISK`: 30
- `LATE_ENTRY_SEVERE`: 2

Conclusao operacional: a Bebel nao parece "entrando em qualquer trade"; ela esta extremamente seletiva. Mas a seletividade vem muito de bloqueios estruturais e TP, nao necessariamente de uma comprovacao estatistica de edge.

## Pontos fortes

- O core principal usa candles fechados via `safeSlice`, reduzindo repaint no motor de analise.
- A decisao nao e so RSI/MACD; ela combina estrutura, HTF, localizacao, OB/FVG, volume/OI, ADX, VWAP, padroes e guardas.
- LONG e SHORT tem um motor direcional quase simetrico: `institutionalConfluence` e `institutionalShortConfluence`, BTC guard simetrico, premium/discount e OB/FVG para os dois lados.
- Existe capacidade real de ficar fora: range, score baixo, delta direcional pequeno, ADX baixo, alvo ruim, BTC/news guard e TP estrutural bloqueiam execucao.
- O score tem caps por familia, reduzindo inflacao por empilhar indicadores parecidos.
- O backtest realista usa 1m para simular execucao, taxa, slippage e prioriza SL quando alvo e stop aparecem no mesmo candle de 1m.
- O order book nao esta inflando o score principal; ele e calculado, mas ignorado no score se o setup base nao for forte.

## Falhas criticas

1. **Tendencia nao persiste.** Em `detectStructure`, `trend` comeca como `ranging` e so vira bullish/bearish se o ultimo fechamento romper o ultimo swing. Isso faz uma tendencia viva parecer lateral quando esta apenas corrigindo.
2. **Scanner pode ser contaminado por candle aberto no prefilter.** O core usa `safeSlice`, mas `structurePrefilter` chama `detectStructure(klines, '1h')` direto nos candles recebidos.
3. **Pullback bom pode ser bloqueado como range.** O `decisionEngine` ate tenta classificar `PULLBACK`, mas o blocker `stage1.trend === 'ranging'` pode matar o setup antes.
4. **CHOCH e parcial, nao institucional.** O CHOCH principal exige sweep + dois swings + fechamento alem do swing, o que e melhor que comparar candle solto, mas ainda nao e uma maquina HH/HL -> LH/LL com estado persistente.
5. **Reversao e fraca.** O detector de reversao usa divergencia RSI simplificada contra extremos recentes; MACD histogram e passado para o modulo, mas nao ha divergencia MACD estrutural de verdade.
6. **SMC e misto: tem codigo real, mas nao e completo.** Sweep, OB e FVG existem, mas OB/FVG mitigado ou invalidado ainda pode contar de forma fraca. Premium/discount e range de 100 candles, nao dealing range estrutural.
7. **Fluxo institucional e mais proxy que fluxo real.** OI expandindo nao diz lado sozinho. Volume momentum usa cor de candle, nao CVD real, salvo quando order flow/aggressor esta disponivel.
8. **Score nao e calibrado por PnL.** Score alto significa confluencia tecnica, nao necessariamente expectativa positiva. Nao vi calibracao robusta por resultado historico/out-of-sample.
9. **Backtests divergem.** O arquivo antigo `backend/backtest_results.json` mostra varios PF acima de 1; o `backend/backtest_results_real.json` mais recente tem BTC -59,66%, ETH -6,33%, SOL +35,63% com amostra pequena. Isso nao prova edge.
10. **Backtest nao e producao perfeita.** Ele chama o mesmo `analyzeAsset`, mas usa `backtestMode`, desliga news/session/order book e calcula BTC bias por media simples, enquanto live usa outra leitura.

## Riscos estruturais

- Risco de overfiltering: poucos executaveis demais podem perder os melhores movimentos.
- Risco de entrada atrasada: BOS so confirma depois do rompimento; se o anti-FOMO nao pegar, a entrada pode perseguir candle esticado.
- Risco de falso range: estrutura saudavel em pullback vira `ranging`.
- Risco de falso edge: score alto pode ser produto de confluencias correlacionadas e nao de estatistica validada.
- Risco de divergencia operacional: scanner, manual, ranking, executor e backtest nao passam exatamente pelos mesmos gates.
- Risco de HTF absoluto: `AGAINST_ASSET_4H_TREND` protege, mas tambem atrasa reversoes boas.

## Divergencias entre varredura e manual

O core da analise manual atual chama `analyzeAsset` com motor `multi`, o que aproxima manual e scanner. Ponto positivo.

Mas a varredura automatica ainda tem etapas extras:

- `tickerPrefilter`: volume minimo antes de baixar tudo.
- `structurePrefilter`: bloqueia range/baixa volatilidade/anti-FOMO antes do core.
- `ranking.getEliteSignals`: exige score, volume, `EXECUTABLE`, alvo estrutural e sem blockers.
- Execucao Bebel: so fila sinais `isExecutable === true` e LONG/SHORT.

A manual:

- Busca candles e derivatives.
- Chama o core.
- Enriquecimentos de backtest/sentimento/fundamento.
- Nao passa pelo mesmo prefilter/ranking do scanner.

Falha critica: o mesmo ativo pode parecer aceitavel na manual e ser descartado na varredura antes do core por prefilter. E o backtest testa o core/gate, mas nao replica integralmente scanner + ranking + executor live.

Existe ainda um analisador legado em `src/lib/binance-api.ts` com logica propria de indicadores, suporte/resistencia, trap e setup. Se alguma rota de UI voltar a usar esse arquivo, vira motor duplicado e decisao divergente.

## Como o motor decide LONG

Fluxo real:

1. `analyzeAsset` seleciona execution TF `1h` no modo `multi`.
2. Remove o candle aberto no core.
3. Calcula estrutura no TF de execucao, 4h e 1d.
4. Calcula liquidez, OB/FVG, derivatives/volume, padroes, reversao, MTF, institutional long/short.
5. `calculateFinalScore` cria score base 0-10.
6. `buildDirectionalDecision` cria placares LONG e SHORT.
7. LONG ganha pontos por:
   - tendencia/BOS/CHOCH bullish no execution TF;
   - 4h/1d bullish;
   - desconto, bullish OB, bullish FVG e VWAP favoravel;
   - institutionalFlow long;
   - ADX forte alinhado;
   - padroes bullish;
   - divergencia bullish;
   - MTF favoravel, mas aplicado conforme tendencia do stage1.
8. `getAiSignal` valida se a direcao nao esta contra 4h, monta SL/TP e define bloqueios.
9. So vira `EXECUTABLE` se: direcao LONG, score >= `MIN_SCORE_ENTRY`, sem guardas, sem blockers e com alvo estrutural/qualificado.

Resposta direta: o LONG vem mais de estrutura/HTF/localizacao/fluxo do que do ultimo candle, mas a estrutura atual ainda e muito dependente do ultimo fechamento romper swing.

## Como o motor decide SHORT

O SHORT e simetrico no desenho:

- tendencia/BOS/CHOCH bearish;
- 4h/1d bearish;
- premium, bearish OB, bearish FVG e VWAP desfavoravel;
- institutionalShortConfluence;
- ADX alinhado;
- breakdown/padroes bearish;
- divergencia bearish;
- bloqueio se BTC 1h e 4h estiverem bullish.

Nao encontrei um default explicito para LONG quando o mercado esta indefinido. Se nao ha candidato direcional, vira `NO_TRADE`. O vies pratico pode aparecer por regime de mercado, HTF do BTC, foco de ativos ou qualidade dos modulos, nao por um `default LONG` claro.

## Como detecta mudanca de tendencia

O principal CHOCH:

- procura liquidity sweep recente;
- exige pelo menos dois swings high e dois swings low;
- bullish: sweep de fundo, highs caindo antes, lows subindo e fechamento acima do ultimo lower high;
- bearish: sweep de topo, lows subindo antes, highs caindo e fechamento abaixo do ultimo higher low.

Ponto bom: usa fechamento para BOS/CHOCH principal, nao so pavio.

Ponto ruim: nao mantem um estado de tendencia externo/interno. Nao ha uma trilha persistente HH/HL/LH/LL com invalidador. Pode detectar tarde demais apos confirmacao, ou nao detectar quando a reversao nao vem precedida de sweep conforme a regra.

## Como detecta continuacao

Continuacao aparece quando ha:

- BOS novo;
- ADX suficiente;
- HTF alinhado;
- volume/OI/fluxo confirmando;
- breakout, flag/triangle/wedge ou padrao de continuacao;
- localizacao em OB/FVG ou VWAP.

Ponto forte: o motor evita muitos fakeouts de BOS com ADX baixo.

Ponto fraco: ele entra melhor em rompimento confirmado do que em pullback saudavel. O pullback existe como conceito, mas como `detectStructure` tende a voltar para `ranging`, muita continuacao em pullback morre antes de virar executavel.

## Como decide NO_TRADE

Vira `NO_TRADE` ou nao executavel quando:

- nao ha candidato LONG/SHORT;
- score bruto < 5;
- estrutura esta `ranging`;
- delta LONG vs SHORT < 8;
- placar direcional < 45;
- BOS com ADX baixo;
- contra tendencia 4h do ativo;
- contra BTC 1h+4h;
- news guard bloqueia;
- alvo estrutural ausente ou TP matematico nao qualificado;
- score final abaixo do minimo;
- entrada considerada tardia/severa.

O motor sabe ficar fora. A questao e se ele fica fora pelos motivos certos. Hoje, grande parte do bloqueio vem de score direcional baixo, TP matematico e tendencia 4h.

## SMC: real ou cosmetico?

Nao e cosmetico puro: existe sweep, swing, BOS, CHOCH, OB, FVG, premium/discount, liquidity target e invalidacao basica.

Mas tambem nao e institucional completo:

- nao diferencia bem estrutura interna vs externa;
- nao tem lifecycle robusto de OB/FVG: fresh, mitigated, invalidated, retested;
- displacement e simplificado por ATR/corpo/volume;
- premium/discount nao e ancorado em dealing range validado;
- sweep nao e sempre contextualizado por HTF/liquidity pool relevante.

Classificacao SMC: **intermediario tecnico**, nao institucional.

## Indicadores e papel na decisao

- RSI: calculo Wilder correto; entra como momentum/divergencia, mas a divergencia e simplificada.
- MACD: calculado corretamente, mas tem pouco peso direcional real; divergencia MACD nao esta implementada com qualidade.
- ADX: usado para forca e anti-chop; bom filtro, mas pode atrasar inicio de movimento.
- ATR: usado em risco, SL/TP, FVG/displacement e volatilidade; util.
- VWAP: usado como bonus/contexto; nao deve inflar score fraco, pois bonus e zerado se score bruto < 8.
- Bollinger/Keltner/squeeze: mais contexto de compressao/expansao que decisao principal.
- OBV: calculado, mas nao e decisivo.
- Volume/OI/Funding: ajudam, mas OI sem lado e perigoso. Funding extremo entra como squeeze, mas ainda simplificado.
- Order book imbalance: analisado, mas nao pontua o score principal; deve ser tratado como veto/risco, nao como edge isolado.
- Volume Momentum/CVD proxy: honesto no codigo como proxy; nao deve ser vendido como CVD real para todos os ativos.

## Backtest, producao e realismo

Pontos bons:

- `BacktestEngineReal` chama `analyzeAsset`, entao o core e parcialmente compartilhado.
- Usa janela deslizante historica.
- Executa no primeiro candle de 1m apos analise.
- Simula taxa, slippage, parciais, BE, TP e SL.

Problemas:

- `backtestMode` desliga news guard, session real e order book.
- BTC bias do backtest usa media simples de 20 periodos, enquanto live usa outro caminho.
- Scanner prefilters/ranking nao sao replicados integralmente.
- Os arquivos de resultado se contradizem: o antigo e otimista; o realista mais recente e fraco/pequena amostra.
- Portanto win rate/PF atuais nao sao confiaveis como prova de edge.

## Melhorias prioritarias

1. Reescrever `detectStructure` como motor persistente de swings:
   - swings internos/externos;
   - HH/HL/LH/LL;
   - BOS e CHOCH por fechamento;
   - tendencia persiste ate invalidacao;
   - pullback nao vira range automaticamente.
2. Unificar pipeline scanner/manual/backtest/executor:
   - mesmos candles;
   - mesmos filtros;
   - mesmos gates;
   - mesmo BTC guard;
   - mesmo modelo de custo.
3. Cortar candle aberto tambem no `structurePrefilter`.
4. Criar scores separados:
   - `trendContinuationScore`;
   - `reversalScore`;
   - `pullbackQualityScore`;
   - `chopRiskScore`;
   - `fakeoutRiskScore`.
5. Calibrar score com PnL real:
   - por direcao;
   - por ativo/regime;
   - por score bucket;
   - por setup type;
   - out-of-sample.
6. Melhorar SMC:
   - OB/FVG fresh/mitigated/invalidated;
   - displacement por ATR + volume;
   - premium/discount por swing range valido;
   - liquidity pool HTF.
7. Melhorar fluxo:
   - usar aggTrades/order flow real quando disponivel;
   - separar OI + preco para inferir long build, short build, short cover, long unwind.
8. Criar comparador automatico scanner vs manual:
   - mesmo simbolo, mesmo timestamp, mesma direcao, score, blockers, TP/SL.
9. Adicionar relatorio de "por que nao operou":
   - top blockers do dia;
   - ativos quase executaveis;
   - o que faltou para executar.
10. Validar executor separado:
   - se `EXECUTABLE` apareceu e nao abriu trade, auditar scheduler, cooldown, risk guard, saldo, max positions e executor.

## O que remover ou reduzir

- Remover/aposentar o analisador legado do frontend (`src/lib/binance-api.ts`) ou transformar em cliente do backend.
- Nao usar relatorios antigos de backtest como prova de edge.
- Nao chamar volume momentum de CVD real quando nao houver aggTrades.
- Remover score de order book se continuar ignorado, ou transformar em veto de risco claro.
- Reduzir peso narrativo de "institucional" onde a fonte e proxy.
- Evitar TP puramente matematico como criterio de alpha; usar apenas como fallback qualificado, como ja comecou a ser feito.

## Veredito final

1. O motor sabe escolher LONG e SHORT? **Parcialmente sim.** Nao e aleatorio nem baseado so no ultimo candle, mas depende demais de uma estrutura que nao persiste.
2. Detecta mudanca de tendencia com qualidade? **Mediana para baixa.** CHOCH e melhor que trivial, mas nao e uma maquina estrutural completa.
3. Detecta continuacao com qualidade? **Mediana.** BOS + ADX + HTF funcionam, mas pullback saudavel ainda e ponto fraco.
4. Diferencia pullback, reversao e lateralizacao? **Ainda nao com qualidade suficiente.** Este e o maior vazamento de edge.
5. Scanner automatico e manual estao alinhados? **Core sim, pipeline nao.** Scanner tem prefilters/ranking/execucao; manual nao.
6. Score e confiavel? **Como leitura de confluencia, sim. Como predictor de PnL, nao comprovado.**
7. Existe edge real? **Nao provado.** Ha uma hipotese de edge, mas os backtests atuais nao fecham a conta de forma confiavel.
8. Maior vazamento de edge: **estrutura de mercado + divergencia entre pipelines + score nao calibrado por resultado.**
9. Nivel do sistema: **Intermediario.** Arquitetura acima de basica; leitura estrutural e validacao ainda abaixo de avancado/institucional.

