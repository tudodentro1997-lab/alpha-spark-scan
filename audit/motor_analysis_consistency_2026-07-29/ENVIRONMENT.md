# Ambiente da auditoria

## Fonte auditada

- Repositorio: `tudodentro1997-lab/alpha-spark-scan`
- `origin/main`: `daffaa2600c24cc3530e4c972e5a031c80470a64`
- Branch de prompt: `audit/codex-motor-analysis-consistency-2026-07-29`
- Commit inicial da branch de prompt: `a6dba128a92c0b134bbb4b20f52a86c1ab9772ee`
- Branch isolada de resultados: `audit/codex-motor-analysis-verification-2026-07-29`
- Worktree: `C:\Users\rob-s\OneDrive\Desktop\Projeto titan\motor-consistency-audit`
- Base comum confirmada entre a branch solicitada e `origin/main`: `daffaa2600c24cc3530e4c972e5a031c80470a64`

O unico arquivo existente acima da `main` antes desta auditoria era o prompt. Nenhuma branch de pesquisa foi usada como fonte operacional.

## Runtime

- Node.js: `v24.14.1`
- npm: `11.11.0`
- Sistema: `Microsoft Windows NT 10.0.19045.0`
- Timezone da sessao: `America/Sao_Paulo`
- Inicio registrado: `2026-07-29T07:49:12.8219878-03:00`

## Variaveis

Nao havia `.env` na worktree isolada. Os nomes declarados em `.env.example` e ausentes nessa worktree foram:

`PORT`, `ALLOWED_ORIGIN`, `JWT_SECRET`, `EXCHANGE_CREDENTIALS_KEY`, `GMAIL_USER`, `GMAIL_PASS`, `DECISION_AUTO_LEARNER_ENABLED`, `SCORE_CALIBRATION_V2_ENABLED`, `ANDROS_INTELLIGENT_ENABLED`, `ANDROS_INTELLIGENT_INTERVAL_MINUTES`, `ANDROS_INTELLIGENT_MAX_ASSETS_PER_CYCLE`, `ANDROS_INTELLIGENT_ASSET_CONCURRENCY`, `NEXUS_SIMULATED_AUDIT_ENABLED`, `PATTERN_HUNTER_ENABLED`, `PATTERN_HUNTER_INTERVAL_MINUTES`.

Nenhum valor secreto foi lido ou registrado. Para os testes deterministas foi definido somente `CVD_DISABLE_AUTOSTART=true` dentro do runner de auditoria.

## Dependencias

O primeiro `npm.cmd install --no-save` falhou com `Exit handler never called!` e deixou a instalacao incompleta. A auditoria reutilizou por junction o `node_modules` ja instalado na copia principal, sem alterar `package.json` ou lockfile.

## Testes existentes relevantes

- `backend/src/tests/manualAnalysisPipeline.test.js`
- `backend/src/tests/scannerQualityPolicy.test.js`
- `backend/src/tests/scannerAutoSignalExecution.test.js`
- `backend/src/tests/autoSignalFeedService.test.js`
- `backend/src/tests/signalCooldown.test.js`
- `backend/src/tests/decisionEngine.test.js` nao existe.
- Nao existia teste compartilhado que passasse o mesmo snapshot pelos tres produtos.

## Comandos principais

```text
git fetch origin main audit/codex-motor-analysis-consistency-2026-07-29
git worktree add ...
node --test --test-force-exit audit/motor_analysis_consistency_2026-07-29/snapshot_characterization.test.mjs
node audit/motor_analysis_consistency_2026-07-29/run_snapshot_characterization.mjs
npm.cmd run build
git diff --check
```

