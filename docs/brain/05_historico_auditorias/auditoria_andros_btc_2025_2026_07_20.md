# Auditoria Andros BTC 2025 - 2026-07-20

## Escopo

Auditoria sem alteracao de producao sobre o motor oficial `backend/src/services/analysis/index.js`, usando o historico BTC/USDT 1m de 2025.

Relatorio completo:

- `audit_results/andros_btc_2025_failure_audit_2026-07-20/relatorio_auditoria_profunda.md`

## Veredito

O replay anterior e **parcialmente confiavel**:

- leitura direcional com candles fechados pode ser auditada;
- o funil de execucao nao representa a producao porque o replay oficial nao preserva o watcher, usa 5m como micro proxy, nao reproduz a cadencia do scheduler e sintetiza derivativos;
- os numeros antigos nao puderam ser certificados sem o artefato bruto original.

## Evidencias principais

- 2.005 analises apos warmup, 413 decisoes direcionais e 210 sinais finais.
- 0 planos executaveis; 8 `SCOUT_READY`; 0 `READY_TO_EXECUTE`.
- 210 planos hipoteticos: 142 TPs, 48 stops, 20 inconclusivos, mas -8,43R e PF 0,824 antes de custos.
- RR mediano do TP1: 0,159R; 178/210 planos abaixo de 1,2R.
- `PULLBACK_SHORT`: 38,33% em 24h e -6,668R.
- dados de fluxo indisponiveis viram score zero/cap; no BTC, o hard guard de fluxo torna a entrada historica impossivel.
- `WAIT_PULLBACK` e uma acao/blocker, nao um estado persistente auditavel.
- Andros IA Inteligente permaneceu isolado e nao participou do replay.

## Regra preservada

Nao afrouxar thresholds ou remover blockers antes de:

1. corrigir a paridade do replay;
2. tratar disponibilidade de fluxo em tres estados;
3. corrigir a assimetria TP curto/stop largo;
4. rastrear pullbacks como estado persistente;
5. validar tudo em walk-forward/out-of-sample.

## Links

- [[backtest]]
- [[regras_nexus]]
- [[andros_ia_inteligente]]
- [[bugs_abertos]]
- [[changelog]]

## Correcao e revalidacao

Depois da auditoria inicial, a infraestrutura de replay foi corrigida sem afrouxar score ou blocker:

- watcher anterior preservado por ativo durante o replay;
- `WAIT_PULLBACK` virou estado persistente, com alvo, invalidacao, ultima verificacao e expiracao deterministica;
- replay passou a exigir series reais de `1m` e `1w`, sem proxy 5m nem semanal derivado;
- derivativos ausentes permanecem `null/UNAVAILABLE`;
- o auditor de rejeitados deixou de inventar stop/TP de 1R e nao chama caso inconclusivo de bloqueio correto;
- a deduplicacao de movimentos passou a estender um episodio enquanto a rota continua aparecendo.

Replay final BTC 2025, apos warmup:

- 525.600 candles 1m, 2.005 analises, 413 teses e 210 planos validos;
- zero falhas de lookahead e zero participacao do Andros IA;
- 1.605 snapshots `WAIT_PULLBACK`, 356 `CONTEXT_BLOCKED`, 8 `SCOUT_READY` e 0 `READY_TO_EXECUTE`;
- 142 TPs, 48 stops e 20 inconclusivos;
- -8,43R, PF 0,824 e expectancy -0,044R antes de custos;
- 178/210 planos com TP1 abaixo de 1,2R.

Experimentos rejeitados e revertidos:

1. TP estrutural mais distante: -14,75R e PF 0,780;
2. entrada na borda proxima da zona: -11,60R e PF 0,768.

Um corte simples `RR >= 1,2` tambem foi rejeitado: restariam 32 planos, 7 wins, 19 losses, 6 inconclusivos, -6,10R e PF 0,679. RR visualmente alto nao corrige direcao ou timing ruins.

Conclusao: o gargalo nao se resolve afastando TP ou deslocando genericamente a entrada. A proxima candidata deve ser especifica por setup e validada em walk-forward. Execucao automatica continua reprovada.
