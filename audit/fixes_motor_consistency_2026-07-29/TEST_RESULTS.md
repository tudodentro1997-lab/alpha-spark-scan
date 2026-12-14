# Resultados de testes

| Verificacao | Resultado |
|---|---|
| `npm ci --no-audit --no-fund` | PASS, 953 pacotes |
| Testes focados apos instalacao limpa | PASS, 58/58 |
| `npm run build` | PASS, 2657 modulos |
| Smoke deterministico | PASS, 4 casos, duas execucoes |
| Hash smoke | `1ca8c92c8e0cb2b67adbfa2213895e81b91ad1b352483251104bfed64449c635` nas duas execucoes |
| Migracao `--rollback-plan` | PASS |
| Migracao Mongo `--dry-run/apply` | NOT_EXECUTED, sem Mongo isolado |
| Suite frontend ampla | FAIL_PRODUCT, 6 expectativas antigas fora deste patch |
| Suite backend ampla | FAIL_ENVIRONMENT/FAIL_PRODUCT, dependencias externas e uma assercao SmartMoney anterior |
| CI remota | CI_NOT_EXECUTED |

Warnings de build: Browserslist desatualizado e chunks grandes; nao impedem o artefato.
