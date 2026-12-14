# Baseline

- Base: `origin/main` em `daffaa2600c24cc3530e4c972e5a031c80470a64`
- Branch: `fix/motor-consistency-launch-blockers-2026-07-29`
- Ambiente: Windows, Node `v24.14.1`, npm `11.11.0`, timezone `America/Sao_Paulo`
- Ausentes no ambiente de teste: `MONGODB_URI`, `JWT_SECRET`, `FIREBASE_PROJECT_ID`, `BINANCE_API_KEY`, `BINANCE_API_SECRET`, `GEMINI_API_KEY`

| Verificacao | Estado | Evidencia |
|---|---|---|
| Build baseline | PASS | `npm run build` concluiu |
| Instalacao limpa baseline | FAIL_ENVIRONMENT | faltavam `@testing-library/dom` e `yahoo-finance2` no contrato de dependencias |
| Frontend amplo | FAIL_PRODUCT | 6 assercoes antigas divergentes em ManualAnalysisModal/RadarPanel |
| Backend amplo | FAIL_ENVIRONMENT / FAIL_PRODUCT | testes dependentes de Mongo/exchange e uma assercao antiga de SmartMoney |
| Execucao real | NOT_EXECUTED | proibida pelo escopo |
