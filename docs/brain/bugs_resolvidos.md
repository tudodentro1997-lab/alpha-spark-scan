# Bugs Resolvidos

Modelo:

```md
## AAAA-MM-DD - Titulo

Severidade:
Modulo:
Arquivos:
Causa:
Correcao:
Validacao:
Links:
- nome_da_nota_relacionada
```

## 2026-06-05 - TEST automatico do Nexus apenas logava simulacao

Severidade: ALTO
Modulo: Nexus / Executor
Arquivos:
- `backend/src/services/binanceExecutor.js`
- `backend/src/services/exchange/PaperExchangeAdapter.js`
- `backend/src/tests/binanceExecutor.test.js`

Causa:
- Em modo TEST automatico, o executor retornava `mode: simulation` antes do funil real.

Correcao:
- TEST automatico passa pelo pipeline real usando PaperExchangeAdapter.
- PaperExchangeAdapter recebeu facade ccxt paper.

Validacao:
- `node --test --test-name-pattern "TEST automatic" backend/src/tests/binanceExecutor.test.js`
- `npm.cmd run build`

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[backtest]]
