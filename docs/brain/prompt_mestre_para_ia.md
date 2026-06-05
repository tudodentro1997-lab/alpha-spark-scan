<<<<<<< HEAD
# Prompt Mestre Para IA

Use este prompt ao iniciar uma IA externa no projeto:

```txt
Voce esta trabalhando no Alpha Spark Scan.

Antes de alterar qualquer coisa:
1. Leia AGENTS.md.
2. Leia docs/brain/README.md.
3. Leia docs/brain/mapa_mental.md.
4. Leia docs/brain/memoria_principal.md.
5. Leia docs/brain/regras_para_ia.md.
6. Leia a nota do modulo afetado.

Depois da alteracao:
1. Atualize docs/brain/changelog.md.
2. Atualize bugs_abertos.md ou bugs_resolvidos.md se houver bug.
3. Atualize decisoes_importantes.md se houver decisao estrutural.
4. Use links Obsidian para notas reais, por exemplo [[memoria_principal]].

Nao use candle futuro.
Nao exponha secrets.
Nao crie motor paralelo sem registrar decisao.
Nao mexa em modulo validado sem pedido explicito.
```

Links:
- [[regras_para_ia]]
- [[memoria_principal]]
=======
# Prompt Mestre para Codex / Antigravity / IA

Use este prompt no início de tarefas importantes.

```txt
Antes de alterar qualquer código, leia a pasta `docs/brain/` do projeto Alpha Spark Scan.

Prioridade de leitura:
1. `docs/brain/memoria_principal.md`
2. `docs/brain/regras_para_ia.md`
3. `docs/brain/arquitetura_atual.md`
4. `docs/brain/regras_nexus.md`
5. `docs/brain/bugs_abertos.md`
6. `docs/brain/changelog.md`

Depois execute a tarefa abaixo:

[TAREFA AQUI]

Regras obrigatórias:
- Não crie motor paralelo sem registrar decisão.
- Não altere regra crítica sem explicar impacto.
- Não use candle futuro no backtest.
- Não trate candle aberto como confirmação definitiva.
- Não remova validações de risco.
- Não exponha API keys, tokens, secrets ou dados sensíveis.
- Não mude planos, créditos ou execução sem registrar em `decisoes_importantes.md`.

Ao finalizar:
- atualize `docs/brain/changelog.md`;
- atualize o arquivo do módulo afetado;
- registre bugs novos em `bugs_abertos.md`;
- registre correções em `bugs_resolvidos.md`;
- registre decisões novas em `decisoes_importantes.md`.

No relatório final, entregue:
1. resumo do que foi feito;
2. arquivos alterados;
3. impacto técnico;
4. riscos;
5. como testar;
6. arquivos da memória atualizados.
```

## Prompt curto para tarefas simples

```txt
Leia `docs/brain/regras_para_ia.md` e `docs/brain/memoria_principal.md` antes de executar.

Tarefa:
[descrever tarefa]

Depois atualize `docs/brain/changelog.md` e informe os arquivos alterados.
```
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265
