# Isolated security audit - 2026-10-25

Audit probes, not production fixes. Never import the production bootstrap, load
private dotenv files, pass a real database URI, or replace provider mocks with
live payment/exchange calls. The fixtures use `.invalid` identities.

From the repository root, on Windows with existing project dependencies:

```powershell
node --use-system-ca backend/src/tests/securityPrelaunch20261025/prepare.mjs --mongo-download
node --experimental-vm-modules backend/src/tests/securityPrelaunch20261025/run.mjs
node backend/src/tests/securityPrelaunch20261025/evidence.mjs
```

`--capture` is the initial snapshot, not a routine rerun: it refuses to overwrite
the preserved baseline. The Mongo download is about 792MB. The preparation step
verifies the official ZIP checksum and extracts only `mongod.exe`. No Windows
service is installed. Tests launch a loopback-only disposable Mongo process,
use separate connections/two workers for concurrent debit probes, and close
their resources in `finally`. Only fixture database paths inside the audit
artifact folder are allowed. A 180-second Mongo watchdog is an additional stop,
not a production load-test budget.

The script emits `CONTROL_PASS`, `VULNERABLE`, `RISK_CONDITIONED` or
`HARNESS_ERROR`. Exit0 means probes ran without harness errors, NOT that the
application is secure. Some probes deliberately demonstrate incorrect behavior.
For remediation, convert each confirmed reproduction into an assertion requiring
the secure result. `results-prior-*.json` preserves previous runs.

The Firebase SDK boundary and remote Stripe/IA/SMTP/exchange calls are mocked.
Signature tests use the real Stripe verifier with an obviously fictitious
webhook key. No secret candidate is used to authenticate anywhere.

`inspect.mjs` scans source/history/artifact signatures and outputs only redacted
locations/metadata. `dependency-audit.mjs` queries public npm advisory metadata
for the two lockfiles; it neither installs packages nor fixes vulnerabilities.
`evidence.mjs` creates HTTP/WS/scheduler matrices and checks initial file hashes
and syntax. Static inventory is not an E2E test of every route.

Raw results, baseline hashes, coverage and final report:
`audit_results/security_prelaunch_2026_10_25/` and
`docs/brain/05_historico_auditorias/auditoria_seguranca_creditos_pre_lancamento_2026_10_25.md`.

Do not run the old archive/database integration tests against the normal shell
environment. They require an independent safety review and disposable database
guard before execution. Do not publish Mongo binaries/data, private logs or
database archives as part of an audit patch.
