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

1. `docs/brain/README.md`
2. `docs/brain/mapa_mental.md`
3. `docs/brain/memoria_principal.md`
4. `docs/brain/regras_para_ia.md`
5. `docs/brain/arquitetura_atual.md`
6. `docs/brain/regras_nexus.md`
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