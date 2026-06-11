# Auditoria do Radar Nexus - 2026-06-11

## Escopo

Auditoria do fluxo do Radar Nexus desde a analise do ativo ate a entrega do sinal ao usuario.

Referencia: repositorio `tudodentro1997-lab/alpha-spark-scan`, branch base `main`, commit observado `8165295adcb2a4556e2e41bdd2c94e80f670d307`.

## Conclusao executiva

O Radar Nexus tem camadas fortes para analise tecnica, scout, tendencia, pullback, quality gate, watcher e trigger. A falha principal nao e falta de motor analitico. A falha principal e rastreabilidade: a decisao nasce em varias camadas, mas chega ao usuario sem uma trilha unica que explique o que liberou, bloqueou, atrasou ou transformou a oportunidade em scout/watch/full.

Por isso, a melhoria estrutural aprovada e criar a `RadarDecisionTrace`, uma trilha unica por ativo e mercado.

## Principais falhas encontradas

1. `Radar` usava `symbol` como chave unica isolada. Isso podia misturar spot e futures quando o mesmo simbolo era monitorado em mercados diferentes.

2. `WAIT_PULLBACK` podia ficar fora da reavaliacao regular do watcher. Esse estado precisa continuar sendo vigiado, porque o momento importante e quando vira `IDEAL_PULLBACK_ENTRY`.

3. O trigger podia pular ciclos por sobreposicao. O painel atualiza em segundos, mas o motor pode nao ter reavaliado o ativo no mesmo ritmo.

4. Um erro temporario de exchange podia pausar uma fase inteira, afetando ativos que nao tinham relacao com o erro.

5. O quality ranker usava estatisticas hardcoded e existiam relatorios contraditorios sobre a performance real do score.

6. O radar podia ocupar slot com oportunidade de RR ruim, reduzindo espaco para sinais melhores.

7. Usuarios nao-admin recebiam apenas spot, enquanto parte relevante do motor Nexus roda futures. Isso pode ser correto como regra de produto, mas precisa ser explicito na entrega.

8. O painel mostrava poucas razoes e escondia thresholds, blockers e frescor real da analise.

9. O journal de sinais era vulneravel a perda de registro por escrita concorrente em arquivo JSON.

## Decisao aprovada

A correcao deve comecar por uma base estrutural:

- criar e persistir `RadarDecisionTrace`;
- montar a trace explicitamente no service, com contexto completo, e nao por middleware generico do model;
- separar identidade por `symbol + marketType`;
- reavaliar `WAIT_PULLBACK` corretamente;
- registrar skips e duracao do trigger;
- bloquear RR inoperavel antes de ocupar slot;
- versionar score/calibragem;
- melhorar entrega e explicacao no painel.

## Status inicial da correcao

Branch: `codex/radar-decision-trace`

Primeira mudanca salva:

- `backend/src/models/Radar.js` ganhou `decisionTrace`;
- `symbol` deixou de ser unico isolado;
- foi criado indice unico composto `{ symbol: 1, marketType: 1 }`;
- foi criado `backend/src/services/scanner/radarDecisionTrace.js` para montar a trace de forma explicita;
- a trace nao deve ser gerada automaticamente em updates parciais do model.

## Riscos residuais

A mudanca de indice ainda exige migracao operacional no banco para remover o indice unico antigo de `symbol`, se ele ja existir em producao.

O arquivo `radarService.js` ainda precisa ser ajustado para usar filtros explicitos por `symbol + marketType` ou `_id` em todos os updates. A base do modelo reduz parte do risco, mas nao substitui a correcao completa do service.

## Criterio de pronto

Cada correcao so deve ser considerada pronta quando tiver:

- codigo salvo no repositorio;
- teste ou validacao manual registrada;
- documentacao no `docs/brain`;
- impacto esperado descrito;
- risco residual anotado.
