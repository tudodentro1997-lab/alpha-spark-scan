# Auditoria Radar Nexus 2026 06 11

Links principais: [[memoria_principal]], [[regras_para_ia]], [[regras_nexus]], [[varredura_automatica]], [[nexus_execucao]], [[bugs_abertos]], [[decisoes_importantes]], [[changelog]]

## Escopo

Auditoria do Radar Nexus desde a analise do ativo ate a entrega do sinal ao usuario.

Foram auditados os fluxos de scout, tendencia, pullback, reversao, quality gate, watcher, trigger, permissao de usuario e painel.

## Conclusao

O Radar Nexus tem camadas analiticas fortes, mas a decisao fica espalhada em muitos pontos. O maior problema nao e somente detectar oportunidade; e provar por que a oportunidade entrou no radar, por que virou watch/scout/full/bloqueado e se chegou ao usuario com mercado, timing e explicacao corretos.

A melhoria estrutural aprovada e criar uma trilha unica chamada `RadarDecisionTrace`.

## Falhas principais

1. `Radar` usava `symbol` como chave unica isolada. Isso pode misturar Spot e Futures quando o mesmo ativo existe nos dois mercados.
2. Entradas `WAIT_PULLBACK` podem ficar fora da reavaliacao regular e perder o momento em que viram `IDEAL_PULLBACK_ENTRY`.
3. Trigger Engine pode pular ciclos por sobreposicao, reduzindo a frequencia real de reavaliacao.
4. Erro temporario de exchange pode pausar fase inteira em vez de apenas o ativo com falha.
5. Score/quality usa estatisticas hardcoded e existem relatorios contraditorios sobre performance real.
6. RR ruim pode ocupar slot do radar, escondendo oportunidades melhores.
7. Publico recebe Spot; Futures fica para admin. Isso esta coerente com [[memoria_principal]], mas precisa ficar claro no painel.
8. Painel mostra pouca explicacao sobre blockers, thresholds, RR, score e frescor real da analise.
9. Journal de sinais em arquivo pode perder registro em escrita concorrente.

## Decisao tecnica

`RadarDecisionTrace` deve ser explicita.

Nao gerar a trace automaticamente por middleware generico do model, porque muitos updates do radar sao parciais e poderiam sobrescrever uma trace completa com informacao incompleta.

Forma correta:

- `Radar` model armazena `decisionTrace`.
- Helper puro monta a trace.
- `radarService.js` chama o helper quando tiver snapshot completo da decisao.
- Updates parciais nao devem rebaixar a trace existente.

## Ordem recomendada

1. Completar identidade `symbol + marketType` no `radarService.js`.
2. Integrar `RadarDecisionTrace` explicitamente nos pontos completos de decisao.
3. Corrigir reavaliacao de `WAIT_PULLBACK`.
4. Instrumentar trigger com duracao, `skippedCount` e `lastSkippedAt`.
5. Trocar pausa global de exchange por backoff por ativo.
6. Bloquear RR ruim antes de ocupar slot principal.
7. Expor trace no painel para explicar watch/scout/full/bloqueado.

## Validacao nesta auditoria

Auditoria estatica por leitura de arquivos, `AGENTS.md` e brain local. Nao houve validacao automatizada local do Alpha Spark porque a tarefa atual foi documental/auditoria e nao aplicou patch de codigo no checkout local.

## Observacao

Antes de qualquer proxima modificacao no Alpha Spark, seguir o fluxo obrigatorio: `LER CEREBRO -> ALTERAR CODIGO -> VALIDAR -> ATUALIZAR CEREBRO -> REPORTAR`.

