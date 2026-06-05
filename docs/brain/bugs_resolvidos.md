# Bugs Resolvidos

<<<<<<< HEAD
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

## 2026-06-05 - Falha Crítica de Parsing (JSX) no FundamentalAnalysis.tsx

Severidade: ALTO (Impedia build e renderização da aba Análise)
Modulo: UI / Fundamental Analysis
Arquivos:
- `src/components/FundamentalAnalysis.tsx`

Causa:
- Múltiplas edições via IA para adicionar flags de segurança e a sessão "Hold Assessment" corromperam a árvore JSX (tags e divs não fechados).

Correcao:
- Realizado reset via `git checkout` para estado funcional anterior.
- Modificações de layout (Hold Assessment, Reddit, Dev Stars e Wash Trading alerts) aplicadas de forma controlada utilizando replace em lote (`multi_replace_file_content`), sem corromper fechamentos.

Validacao:
- Vite Production Build validado com sucesso (`npm run build`).

Links:
- [[decisoes_importantes]]
=======
Este arquivo registra correções concluídas para evitar que o mesmo problema volte.

## Modelo de registro

```md
## [RESOLVIDO] Título do problema

- Data:
- Módulo:
- Gravidade:
- Problema:
- Correção aplicada:
- Arquivos alterados:
- Como foi testado:
- Observações futuras:
```

---

Nenhum bug resolvido registrado ainda nesta memória.
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265
