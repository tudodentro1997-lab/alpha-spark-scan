# AGENTS.md - Regras obrigatorias para IAs no Alpha Spark Scan

Este arquivo e obrigatorio para Codex, Antigravity, Gemini, ChatGPT ou qualquer outra IA que trabalhe neste repositorio.

## Regra Principal

Antes de qualquer analise, auditoria ou alteracao de codigo, leia obrigatoriamente o cerebro tecnico em `docs/brain/`.

Leitura minima obrigatoria:

1. `docs/brain/README.md`
2. `docs/brain/mapa_mental.md`
3. `docs/brain/memoria_principal.md`
4. `docs/brain/regras_para_ia.md`
5. `docs/brain/arquitetura_atual.md`
6. `docs/brain/regras_nexus.md`
7. `docs/brain/backtest.md`
8. `docs/brain/bugs_abertos.md`
9. `docs/brain/changelog.md`
10. `docs/brain/decisoes_importantes.md`

## Fluxo Obrigatorio

Siga sempre:

`LER CEREBRO -> ALTERAR CODIGO -> VALIDAR -> ATUALIZAR CEREBRO -> REPORTAR`

Se o usuario pedir commit:

`LER CEREBRO -> ALTERAR CODIGO -> VALIDAR -> ATUALIZAR CEREBRO -> COMMITAR NO GITHUB`

## Atualizacao Obrigatoria da Memoria

Depois de qualquer alteracao relevante:

- Atualize `docs/brain/changelog.md`.
- Atualize `docs/brain/bugs_abertos.md` quando encontrar bug ainda nao resolvido.
- Atualize `docs/brain/bugs_resolvidos.md` quando corrigir bug.
- Atualize `docs/brain/decisoes_importantes.md` quando tomar decisao tecnica, juridica, produto ou arquitetura.
- Atualize `docs/brain/mapa_mental.md` se criar novo arquivo em `docs/brain/`.
- Use links Obsidian no formato `[[arquivo]]` ao conectar notas reais.

## Proibicoes Criticas

- Nao criar motor paralelo sem decisao registrada em [[decisoes_importantes]].
- Nao usar candle futuro em analise, backtest ou replay.
- Nao usar candle aberto como confirmacao definitiva.
- Nao alterar Nexus sem atualizar [[regras_nexus]], [[nexus_execucao]] ou [[changelog]], quando aplicavel.
- Nao alterar backtest sem verificar lookahead bias e registrar em [[backtest]].
- Nao expor API keys, tokens, secrets, cookies, credenciais ou dados sensiveis.
- Nao mexer em modulo marcado como validado sem pedido explicito do usuario.
- Nao reverter alteracoes do usuario sem autorizacao clara.

## Regras de Produto Atuais

- Admin pode manter Futures com LONG e SHORT.
- Publico deve operar somente Spot; short publico nao deve ser liberado.
- Executor Spot publico real ainda exige executor isolado por usuario antes de liberar compra/venda real.
- Analise Hold/Fundamentalista ja foi validada pelo usuario; nao mexer sem pedido explicito.
- Modo TEST do Nexus automatico deve simular o funil real sem enviar ordem real.

## Saida Esperada de Toda IA

Ao finalizar tarefa, informe:

- O que foi lido no cerebro.
- O que foi alterado.
- Quais arquivos do cerebro foram atualizados.
- Quais validacoes foram executadas.
- Riscos restantes.
