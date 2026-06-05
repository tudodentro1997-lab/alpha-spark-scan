<<<<<<< HEAD
# AGENTS.md - Regras obrigatorias para IAs no Alpha Spark Scan

Este arquivo e obrigatorio para Codex, Antigravity, Gemini, ChatGPT ou qualquer outra IA que trabalhe neste repositorio.

## Regra Principal

Antes de qualquer analise, auditoria ou alteracao de codigo, leia obrigatoriamente o cerebro tecnico em `docs/brain/`.

Leitura minima obrigatoria:
=======
# Instruções Obrigatórias para IA — Alpha Spark Scan

Este arquivo define o fluxo obrigatório para qualquer IA, agente, Codex, Antigravity, Gemini, ChatGPT ou desenvolvedor que altere este repositório.

## Regra principal

Antes de qualquer alteração no projeto, leia a memória técnica em:

```txt
docs/brain/
```

A memória do projeto é a fonte de verdade para contexto, decisões, arquitetura, riscos, bugs e histórico.

## Leitura obrigatória antes de modificar código

Sempre leia, nesta ordem:
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265

1. `docs/brain/README.md`
2. `docs/brain/mapa_mental.md`
3. `docs/brain/memoria_principal.md`
4. `docs/brain/regras_para_ia.md`
5. `docs/brain/arquitetura_atual.md`
6. `docs/brain/regras_nexus.md`
<<<<<<< HEAD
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
- Use links Obsidian no formato `[[arquivo]]` ao conectar notas.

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
=======
7. `docs/brain/bugs_abertos.md`
8. `docs/brain/changelog.md`
9. O arquivo específico do módulo que será alterado.

## Depois de modificar o projeto

Toda alteração relevante deve atualizar a memória.

Atualize obrigatoriamente:

- `docs/brain/changelog.md`
- arquivo do módulo afetado dentro de `docs/brain/`
- `docs/brain/mapa_mental.md`, se criar novo módulo importante
- `docs/brain/bugs_abertos.md`, se encontrar problema novo
- `docs/brain/bugs_resolvidos.md`, se corrigir problema
- `docs/brain/decisoes_importantes.md`, se tomar decisão técnica, de produto, arquitetura, monetização ou segurança

## Links Obsidian

Sempre que criar ou atualizar notas em `docs/brain/`, usar links internos no padrão Obsidian:

```txt
[[nome_do_arquivo]]
```

Isso mantém o Graph View visual e conectado.

## Proibições

- Não alterar código crítico sem ler a memória.
- Não criar motor paralelo sem registrar decisão.
- Não alterar Nexus sem atualizar `docs/brain/regras_nexus.md`.
- Não alterar backtest sem verificar risco de lookahead bias.
- Não usar candle futuro em simulação/backtest.
- Não tratar candle aberto como confirmação definitiva.
- Não remover validações de risco sem justificativa.
- Não expor API keys, tokens, secrets, senhas ou dados sensíveis.

## Relatório obrigatório ao finalizar

Toda IA deve finalizar a tarefa informando:

1. o que foi feito;
2. arquivos alterados;
3. impacto técnico;
4. riscos da alteração;
5. como testar;
6. quais arquivos da memória foram atualizados.

## Filosofia do projeto

O Alpha Spark Scan precisa ser confiável antes de ser bonito.

Backtest falso, sinal inflado, motor duplicado e IA mexendo sem memória são proibidos porque destroem a confiança do produto.
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265
