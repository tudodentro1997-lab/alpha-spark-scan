# Decisoes Importantes

Este arquivo registra decisoes tecnicas, estrategicas e de produto.

## Modelo

```md
## AAAA-MM-DD - Decisao

Tipo: tecnica | produto | juridica | arquitetura | risco
Contexto:
Decisao:
Motivo:
Alternativas consideradas:
Impacto:
Riscos:
Status:
Links:
- nome_da_nota_relacionada
```

## 2026-06-05 - Obsidian Brain passa a ser memoria oficial do projeto

Tipo: arquitetura
Contexto:
- Existia `CEREBRO_ALPHA_SPARK.md`, mas nao existia `AGENTS.md` nem `docs/brain/`.

Decisao:
- Criar `AGENTS.md` e migrar a memoria tecnica para `docs/brain/`.

Motivo:
- Permitir que varias IAs trabalhem no mesmo projeto com contexto compartilhado.
- Permitir Graph View no Obsidian.
- Reduzir risco de IA alterar modulo validado sem conhecer historico.

Impacto:
- Toda IA deve ler `AGENTS.md` e `docs/brain/` antes de alterar codigo.
- Mudancas futuras devem atualizar [[changelog]] e notas relacionadas.

Status: Ativa

Links:
- [[memoria_principal]]
- [[regras_para_ia]]
- [[mapa_mental]]

## 2026-06-05 - Priorizar Spot e analise no lancamento publico inicial

Tipo: produto + risco
Contexto:
- Futures automatico publico pode gerar risco juridico e operacional.

Decisao:
- Publico deve usar analise, radar, varredura e Spot.
- Futures automatico fica reservado ao admin.

Motivo:
- Reduzir risco legal, tecnico e operacional no lancamento.

Impacto:
- UI publica nao deve prometer execucao Futures.
- Execucao Spot publica real precisa executor isolado antes de liberar.

Status: Ativa

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[seguranca]]

## 2026-06-05 - Correcao de score para L1s nativas e expansao da aba Analise Fundamentalista

Tipo: tecnica + produto
Contexto:
- Auditoria revelou que L1s nativas poderiam receber score injusto por falta de contrato EVM.
- Hold assessment existia no backend mas precisava aparecer melhor para usuario.

Decisao:
- Tratar L1s maduras com regras apropriadas.
- Exibir melhor recomendacao de hold.
- Preservar analise Hold/Fundamentalista validada pelo usuario.

Motivo:
- Proteger credibilidade da ferramenta.

Impacto:
- Nao mexer em Hold/Fundamental sem pedido explicito.

Status: Ativa

Links:
- [[changelog]]
- [[arquitetura_atual]]
