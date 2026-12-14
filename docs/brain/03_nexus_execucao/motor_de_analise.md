# Motor de Analise

Nota central do motor tecnico de analise grafica do Nexus.

## Objetivo

Registrar como o motor deve identificar leituras de mercado, regimes, direcao, score, entrada, stop e alvos para evitar regras espalhadas, motores paralelos e confusao entre analise manual, varredura automatica, Radar, backtest e Nexus.

## Fonte de verdade atual

- Motor oficial do backend atual: `backend/src/services/analysis/index.js`.
- Nao usar `server/utils/AnalysisEngine.js` para auditar o Nexus atual; ele pertence a arvore legada `server/`.
- `src/lib/trading-brain.ts` pode ajudar UI/explicacao, mas nao substitui o motor oficial.

## Divisao modular atual

Esta nota fica como historico central. Mudancas novas devem ir primeiro na nota especifica:

- [[motor_visao_geral]]
- [[motor_reversao]]
- [[motor_continuacao]]
- [[motor_pullback]]
- [[motor_breakout_squeeze]]
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[multi_timeframe]]
- [[spot_vs_futures]]

Links:
- [[arquitetura_atual]]
- [[regras_nexus]]
- [[analise_manual]]
- [[varredura_automatica]]
- [[backtest]]
- [[auditoria_sinais_2026_06_12]]

## Auditoria 2026-06-12

- Os coeficientes direcionais somam 110%. A normalizacao operacional foi deliberadamente adiada porque mudaria o sarrafo sem replay comparativo; tratar como risco aberto de calibracao.
- `riskPlanQuality` ausente deixou de ser convertido em nota zero e de penalizar RR indevidamente.
- O modo print passou a remover niveis e indicadores que nao estejam confirmaveis pela imagem.
- Veredito atual: motor valido para radar/analise com ajustes, ainda sem edge financeiro provado para execucao automatica.

## Regras universais

- Nao usar candle futuro.
- Nao usar candle aberto como confirmacao definitiva.
- Separar contexto macro de gatilho operacional.
- Separar direcao provavel de trade executavel.
- Toda analise sem entrada liberada deve devolver plano de validacao: o que valida LONG, o que valida SHORT, invalidacao e faixa onde continua sem vantagem.
- O plano de validacao deve expor motivos em linguagem humana; codigos internos como `ENTRY_TOO_LATE_WAIT_PULLBACK` podem ser preservados como `rawWaitReason`, mas a UI deve mostrar a explicacao traduzida.
- Em mercado Spot, o cenario de queda deve ser apresentado como risco/protecao ou invalidacao da compra, nao como short executavel para publico.
- Nao usar um filtro global unico para todos os regimes.
- Cada regime precisa ter score/filtro proprio.
- Se faltar dados 4H/1D ou candles suficientes no timeframe de execucao, marcar bloqueio por dados e nao liberar execucao cheia.
- Uma leitura pode virar observacao/scout sem virar entrada executavel.
- Spot publico nao deve gerar short automatico executavel.
- Admin pode manter Futures com LONG e SHORT.

## Regimes que o motor deve diferenciar

- `LONG_CONTINUATION`
- `SHORT_CONTINUATION`
- `PULLBACK_LONG`
- `PULLBACK_SHORT`
- `REVERSAL_LONG`
- `REVERSAL_SHORT`
- `BREAKOUT_LONG`
- `BREAKDOWN_SHORT`
- `SQUEEZE_LONG`
- `SQUEEZE_SHORT`
- `RANGE_DEAD`
- `FAKEOUT`
- `MANIPULATION`
- `NO_TRADE`

## Continuidade LONG

O motor deve procurar:

- tendencia de alta previa;
- HH/HL;
- BOS bullish;
- pullback saudavel;
- preco acima ou recuperando EMAs/VWAP;
- volume retornando;
- momentum ainda saudavel;
- ausencia de exaustao forte;
- entrada perto de base/reteste, nao perseguindo candle esticado.

Nao deve:

- comprar topo apenas porque o candle rompeu;
- exigir confirmacao tarde demais se o setup ja esta em `SCOUT_READY`;
- bloquear compressao boa por falta de volume antes da expansao.

## Continuidade SHORT

O motor deve procurar:

- tendencia de baixa previa;
- LH/LL;
- BOS bearish;
- pullback ate resistencia/EMA/VWAP;
- rejeicao vendedora;
- volume vendedor retornando;
- momentum bearish ainda saudavel;
- ausencia de exaustao de queda.

Nao deve:

- chamar continuacao de queda de `REVERSAL_SHORT`;
- vender fundo esticado sem pullback/reteste;
- confundir repique fraco contra tendencia com reversao real.

## Pullback LONG

Pullback LONG nao e contra a tendencia principal; e compra na correcao dentro de tendencia de alta.

O motor deve validar:

- tendencia maior bullish;
- correcao ate zona tecnica;
- perda de forca vendedora;
- defesa de suporte, EMA, VWAP, OB ou FVG;
- retomada com candle/fluxo favoravel;
- stop abaixo da estrutura do pullback, nao stop aleatorio curto.

## Pullback SHORT

Pullback SHORT nao e contra a tendencia principal; e venda no repique dentro de tendencia de baixa.

O motor deve validar:

- tendencia maior bearish;
- repique ate zona tecnica;
- perda de forca compradora;
- rejeicao em resistencia, EMA, VWAP, OB ou FVG;
- retomada vendedora;
- stop acima da estrutura do pullback.

## Reversao LONG

O motor deve procurar:

- queda previa clara;
- exaustao vendedora;
- sweep de fundo / equal lows;
- recuperacao do nivel perdido;
- CHOCH bullish;
- BOS inicial bullish quando possivel;
- divergencia RSI/MACD quando disponivel;
- pavio inferior/absorção;
- reclaim VWAP/EMA;
- volume climax ou absorcao.

Nao deve:

- comprar faca caindo sem reclaim/CHOCH;
- confundir pullback curto de tendencia de baixa com reversao macro;
- exigir volume alto cedo demais antes da absorcao confirmar.

## Reversao SHORT

O motor deve procurar:

- alta previa clara;
- exaustao compradora;
- sweep de topo / equal highs;
- perda do nivel recuperado;
- CHOCH bearish;
- BOS inicial bearish quando possivel;
- divergencia RSI/MACD quando disponivel;
- pavio superior/rejeicao;
- perda VWAP/EMA;
- volume climax comprador ou absorcao vendedora.

Nao deve:

- shortar tendencia forte apenas por RSI alto;
- confundir pullback normal de alta com reversao real;
- vender fundo depois que a queda ja aconteceu.

## Breakout LONG

O motor deve validar:

- fechamento acima de resistencia/range;
- aceite acima do nivel ou reteste;
- candle de deslocamento;
- volume/fluxo coerente;
- ausencia de fakeout evidente;
- RR ainda valido.

Se o rompimento ja andou demais, classificar como `ENTRY_LATE` ou `WAIT_PULLBACK`.

## Breakdown SHORT

O motor deve validar:

- fechamento abaixo de suporte/range;
- aceite abaixo do nivel ou reteste;
- candle bearish de deslocamento;
- volume/fluxo coerente;
- ausencia de sweep/fakeout evidente;
- RR ainda valido.

Se o breakdown ja andou demais, classificar como `ENTRY_LATE` ou `WAIT_PULLBACK`.

## Squeeze LONG / SHORT

Squeeze deve ser tratado como pre-movimento/observacao forte ate confirmar expansao.

O motor deve procurar:

- ATR comprimido;
- Bollinger/Keltner comprimidos quando disponivel;
- range estreitando;
- volume seco organizado;
- preco pressionando uma borda;
- equal highs/lows proximos;
- gatilho futuro claro.

Nao deve exigir volume alto antes da expansao. Volume alto entra como confirmacao posterior.

## Range morto

Range morto deve ser bloqueado quando houver:

- ADX baixo;
- sem pressao direcional;
- candles aleatorios;
- volume inconsistente;
- sem borda pressionada;
- sem gatilho claro.

Range morto nao e igual a squeeze bom.

## Manipulacao / fakeout

O motor deve identificar:

- sweep acima/abaixo do range;
- pavio grande com fechamento de volta para dentro;
- rompimento sem volume/aceite;
- OI/funding suspeitos quando disponiveis;
- candle climatico seguido de rejeicao.

Fakeout deve reduzir score ou exigir confirmacao extra.

## Timeframes

- 1D: contexto macro.
- 4H: tendencia/contexto forte.
- 1H: setup principal.
- 15m: confirmacao/timing curto.
- 5m/1m: micro trigger, apenas com cuidado por ruido.

Regra:

- Timeframe menor pode antecipar scout, mas nao deve sozinho invalidar contexto maior.
- 1m e muito ruidoso; usar como gatilho, nao como tese.

## Spot vs Futures

- Spot publico: somente LONG executavel. SHORT publico pode existir como alerta de risco/quebrada de estrutura, mas nao como ordem automatica.
- Futures admin: LONG e SHORT podem ser executaveis se passarem pelo funil de risco.
- Analise grafica pode mostrar direcao SHORT mesmo em spot, mas a UI deve explicar que para publico isso significa evitar compra, realizar lucro, proteger posicao ou aguardar.

## Registro de mudancas do modulo

### 2026-07-07 - Contexto central de medias moveis em modo shadow

- Criado `backend/src/services/analysis/movingAverageContext.js` para centralizar leitura de EMA/SMA por perfil sem alterar score final, sinal final ou execucao.
- Perfis criados: Radar pre-movimento, sinal confirmado, pullback, continuacao, breakout/retest, reversao, liquidity sweep, false breakout, MTF bias e macro bias.
- `result.maContext`, `result.multiTimeframeMAContext`, `stages.maContext` e `marketContext.maContext` passaram a expor contexto auditavel para Nexus Agents.
- EMAs/MAs continuam proibidas como gatilho unico de entrada; servem para tendencia, zona de valor, extensao/chase, compressao, conflito HTF e risco contra EMA200/SMA200.
- `calcSMA()` foi adicionado com a mesma regra de seguranca de `calcEMA()`: retorna `null` com dados insuficientes e nao inventa valor.
- Relatorio: `audit_results/moving_average_context_2026-07-07/moving_average_context_audit.md`.

Links:
- [[score_e_filtros]]
- [[multi_timeframe]]
- [[motor_pullback]]
- [[motor_continuacao]]
- [[motor_reversao]]
- [[motor_breakout_squeeze]]
- [[changelog]]

### 2026-06-28 - Plano de trade dedicado para varredura tradicional

- Criado `backend/src/services/analysis/traditionalTradePlanEngine.js` para impedir que Forex, Acoes e Commodities recebam entrada, stop e alvo por percentual fixo simples.
- O plano tradicional calcula stop/alvo informativos por mercado usando suporte/resistencia disponivel, distancia minima de ruido, custo estimado e RR liquido.
- Sinal tradicional com plano fraco deve permanecer em `WATCHING` com blockers, nao virar `ENTRY`.
- O plano ainda nao substitui o motor grafico oficial de cripto; ele atua como guardrail da adaptacao multi-mercado do Autoscan.
- A analise manual de mercados tradicionais tambem foi integrada ao mesmo plano dedicado em `marketController.js`.

Links:
- [[market_intelligence_engine]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[changelog]]

### 2026-06-10 - Criada nota central do motor de analise

Resumo:
- As regras de reversao, continuacao, pullback, breakout, squeeze, range, fakeout, timeframes e Spot/Futures foram centralizadas nesta nota.
- Antes disso, as regras estavam espalhadas em [[regras_nexus]], [[varredura_automatica]], [[analise_manual]], [[backtest]] e [[arquitetura_atual]].

Links:
- [[changelog]]
- [[regras_nexus]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[backtest]]

### 2026-06-14 - Guardrails de score, stop, alvo e aprendizado

- Asset DNA pode elevar o threshold por risco historico, mas nunca reduzir o minimo configurado.
- Stop loss deve entrar na leitura historica do ativo.
- Auto learner so pode alterar pesos depois de validacao cronologica isolada.
- Stop tecnico nao pode ser movido para fabricar risco aceitavel.
- Alvo matematico sem nivel estrutural nao qualifica execucao.
- Score v2 separado por blocos permanece candidato sombra ate provar melhora consistente.
- Replay de 90 dias reprovou edge; ver [[calibracao_motor_sinais_2026_06_14]].

### 2026-06-18 - Timing levemente atrasado nao deve ser bloqueado de forma global

- O diagnostico confirmou que `SLIGHTLY_LATE` concentra perdas no replay amplo, mas bloquear globalmente essa classe e exigir novo reteste piorou PF, expectancy e captura nos dois perfis do replay pareado de 30 dias.
- A opcao `requirePullbackForSlightlyLateScout` permanece desligada por padrao e serve apenas para experimento reproduzivel.
- A proxima hipotese precisa discriminar regime, distancia da zona, estrutura e qualidade do gatilho; nao basta bloquear uma etiqueta de timing inteira.
- Ver [[backtest]] e o relatorio `audit_results/p0_radar_2026-06-18/p0_validation.md`.

### 2026-06-18 - BTC Compass separa leitura editorial de sinal executavel

- O BTC Compass usa `backend/src/services/analysis/macroCompass.js`; ele e uma leitura macro informativa e nao substitui o motor oficial `backend/src/services/analysis/index.js`.
- 4H serve para timing. Diario, semanal e mensal continuam formando o resumo macro ponderado.
- A interface pode mostrar vies SHORT em Spot como alerta de risco, mas isso nao representa ordem executavel para o publico.
- `CENARIO_ATIVO` exige gatilho, momentum e estrutura alinhados em candle fechado. Divergencia contra HH/HL ou LH/LL deve ser descrita como movimento corretivo.
- A entrega deve apresentar regiao de interesse, confirmacao, alvo condicional, invalidacao e risco sem inventar volume profile ou dados ausentes.
- Ver [[overview]] e [[changelog]].

### 2026-07-29 - Auditoria de consistencia Manual, Autoscan e Sinais Automaticos

- O motor oficial continua sendo `backend/src/services/analysis/index.js`.
- Cripto Manual e Autoscan usam `analyzeAsset`, mas nao recebem exatamente o mesmo conjunto de candles: `safeSlice()` remove a ultima vela e o pre-filtro do Autoscan remove outra, produzindo atraso de uma vela no pre-filtro.
- A autoridade central retorna `NO_TRADE`, mas `radarService.addToRadar()` ainda pode promover a direcao usando `nexusAgentsShadow`, apesar de o agente declarar `operational: false`.
- `executionWatcher.resolveWatcherDirection()` pode preservar a direcao do plano anterior quando a analise nova retorna `NO_TRADE`.
- O mapa de validacao compara `LONG`/`SHORT`, enquanto `finalSignal` e formatado como `Long`/`Short`; essa ramificacao executavel fica inalcancavel.
- O score e heuristico, nao probabilidade calibrada. Os pesos V1 somam 1,10 e a versao de calibracao depende de variavel global sem integrar a identidade do cache.
- Ver auditoria: `audit/motor_analysis_consistency_2026-07-29/FINAL_VERDICT.md`.

Estado: **MOTOR_CONSISTENCY_FAILED**. Nao recalibrar thresholds antes de corrigir autoridade direcional, identidade de mercado e contrato de candle fechado.

Links:
- [[varredura_automatica]]
- [[analise_manual]]
- [[bugs_abertos]]
- [[changelog]]
