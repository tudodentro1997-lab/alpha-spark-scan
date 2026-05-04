# Auditoria Técnica Sênior — Robô SMC

## Escopo auditado
- `backend/src/services/analysis/smartMoney.js`
- `backend/src/services/analysis/index.js`
- `backend/src/services/analysis/reversalDetector.js`
- `backend/src/services/simulation/backtestEngine.js`
- `backend/src/services/analysis/backtestService.js`
- `backend/src/config/smartMoneyConfig.js`

## Achados críticos (resumo executivo)
1. Estrutura/BOS/CHoCH com atraso e ambiguidade direcional por definição de swing confirmada só após candles futuros.
2. Sweep de liquidez com janela fixa e sem contexto (tendência/volume), gerando muitos falsos positivos.
3. Order Blocks/FVGs são “desenho estático”, sem validação de deslocamento, mitigação e sem uso efetivo no gatilho.
4. Filtro ADX e exaustão praticamente não entram na decisão final de score/sinal (desacoplamento).
5. Backtest possui viés de execução: entrada no `open` da H1 após sinal calculado com fechamento H1 e sem modelagem de ordem limite/pullback real.
6. Conflito SL/TP no mesmo candle M1 resolvido sempre a favor do SL por ordem de checagem, distorcendo expectativa.
7. Serviço de backtest “estatístico” é mockado e pode induzir percepção ilusória de performance.

## Recomendações
- Integrar filtros realmente no score/gating (ADX, sweep qualificado, exaustão, candle confirmatório).
- Reescrever lógica de estrutura com estados (HH/HL/LH/LL) e CHoCH robusto por deslocamento + fechamento.
- Backtest event-driven com política OHLC explícita para ambiguidade intrabar e simulação de fill realista.
