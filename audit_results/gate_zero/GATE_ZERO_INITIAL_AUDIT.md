# Gate Zero - Auditoria Inicial do Instrumento de Medicao

Data: 2026-07-22  
Branch base: `research/andros-setup-ideal-simulado-2026-07-21`  
Commit base: `90b1893`  
Escopo: replay e exportacao de pesquisa. Nenhum threshold ou comportamento publico foi alterado.

## Veredito inicial

`GATE_ZERO_FAILED`

Os resultados anteriores nao podem ser usados para promover setups antes de repetir a pesquisa com o instrumento corrigido. O problema principal nao e desempenho financeiro: e a fidelidade do relogio, do timeframe, do ADX, das fontes de derivativos e da prova exportada.

## Falhas comprovadas

### P0 - Relogio de execucao acoplado ao relogio de decisao

- Arquivo: `backend/src/backtest/liveReplayEngine.js`
- Funcao: `runLiveReplayBinance30d`
- Evidencia: `decisionsTimeline` avanca por `decisionStepMs`; `simulator.onCandle(...)` roda apenas dentro desse loop.
- Impacto: com decisao em 15m, dois de cada tres candles fechados de 5m nao chegam ao simulador. Com decisao em 1h, onze de cada doze candles de 5m nao chegam ao simulador.
- Consequencia: TP, SL, parcial, fill de pullback e conflito TP/SL podem ser detectados tarde ou nunca.

### P0 - Replay 1h chama o motor em 15m

- Arquivo: `backend/src/backtest/liveReplayEngine.js`
- Funcao: `runLiveReplayBinance30d`
- Evidencia: a chamada operacional usa `analyzeAsset(..., '15m', ...)` de forma fixa; `decisionTimeframe` altera apenas a timeline.
- Impacto: estudos rotulados 1h nao medem uma analise 1h real.

### P0 - ADX Wilder desalinhado

- Arquivo: `backend/src/services/analysis/indicators.js`
- Funcao: `calcADX`
- Evidencia: a soma inicial usa `tr[0..period-1]`, mas no primeiro passo do loop (`i === period`) a atualizacao com `tr[period]` e ignorada. A primeira atualizacao aplicada usa `tr[period + 1]`.
- Impacto: ADX atual e anterior ficam deslocados; thresholds congelados como ADX >= 20 podem mudar classificacao.
- Regra: resultados antigos permanecem historicos, mas devem ser identificados como versao anterior. O replay corrigido usara `WILDER_V2`.

### P0 - Proxies sinteticos apresentados como derivativos disponiveis

- Arquivo: `backend/src/backtest/liveReplayEngine.js`
- Funcoes: `buildReplayInput`, `buildDerivativeProxy`
- Evidencia: OHLCV fabrica funding, open interest, delta e imbalance; `orderFlow.available` fica `true`.
- Impacto: o replay principal pode receber confirmacao ou penalidade de dados que nunca existiram na fonte historica.
- Regra: modo padrao deve ser `disabled`; sintese somente em ablation explicitamente marcada.

### P0 - Completude validada antes da transformacao final

- Arquivo: `backend/src/backtest/fullDecisionExporter.js`
- Funcoes: `buildFullDecisionRows`, `exportFullReplayDataset`
- Evidencia: contagens de entrada sao conferidas antes da deduplicacao; linhas podem ser removidas depois, sem falhar a exportacao.
- Impacto: `completenessPass: true` nao prova que todas as decisoes foram preservadas.

### P1 - Exportacao nao prova fills e outcomes reais

- Arquivo: `backend/src/backtest/fullDecisionExporter.js`
- Evidencia: somente `decisions`, `opportunities` e `rejected` sao gravados. O outcome embutido usa entrada imediata congelada e deixa trigger, saida, taxas e slippage nulos.
- Impacto: nao e possivel reconciliar integralmente decisao -> fill -> resultado.

### P1 - Identidade e deduplicacao nao representam evento economico

- Arquivo: `backend/src/backtest/fullDecisionExporter.js`
- Evidencia: a chave atual usa simbolo, timeframe, modo, timestamp, setup e lado; nao conecta observacoes 15m e 1h do mesmo movimento.
- Impacto: o mesmo movimento pode ser contado varias vezes ou linhas legitimas podem ser descartadas sem relacao causal documentada.

### P1 - Manifesto insuficiente para reproducibilidade

- Arquivo: `backend/src/backtest/fullDecisionExporter.js`
- Evidencia: faltam commit, branch, Node, SO, timezone, seed, warmup, clocks separados, versoes de indicadores, modo de derivativos e hashes de janela/simbolos/configuracao/motor.
- Impacto: uma segunda execucao nao consegue provar equivalencia ambiental e logica.

## Aspectos preservados

- `TradeSimulator.evaluateExit` usa regra conservadora quando TP e SL aparecem no mesmo candle: stop primeiro.
- `validateReplayInput` e a trilha de auditoria ja fornecem base para a verificacao anti-lookahead.
- O exportador existente ja usa SHA-256 sobre linhas normalizadas, mas a cobertura e o contrato precisam ser ampliados.

## Correcoes minimas autorizadas

1. Separar `executionClock`, `decisionClock` e `analysisTargetTimeframe`.
2. Processar cada candle fechado de 5m exatamente uma vez, independentemente de nova analise.
3. Corrigir e versionar ADX como `WILDER_V2`.
4. Desligar derivativos por padrao e isolar `synthetic-ablation`.
5. Preservar todas as observacoes e apenas anotar duplicacao economica.
6. Exportar seis datasets reconciliaveis e falhar diante de truncamento, identidade invalida ou lookahead.
7. Executar smoke fixo duas vezes antes de qualquer replay longo.

## Criterio de saida

O Gate Zero so podera ser aprovado se testes e smoke confirmarem relogios independentes, timeframe real, ADX Wilder, derivativos seguros, completude, hashes deterministas e ausencia de lookahead. Metricas financeiras nao participam deste veredito.
