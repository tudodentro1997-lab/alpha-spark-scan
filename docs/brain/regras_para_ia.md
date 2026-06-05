# Regras Para IA

Toda IA deve obedecer ao `AGENTS.md` e a este arquivo.

## Antes de Alterar

- Ler [[memoria_principal]].
- Ler [[mapa_mental]].
- Ler a nota do modulo afetado.
- Verificar [[bugs_abertos]].
- Verificar [[decisoes_importantes]].

## Durante a Alteracao

- Nao criar motor paralelo sem decisao registrada.
- Nao duplicar logica se existe modulo central.
- Nao alterar comportamento de producao sem teste.
- Nao expor segredo, API key, token, cookie ou credencial.
- Nao usar dados futuros em analise/backtest.
- Nao usar candle aberto como confirmacao definitiva.
- Nao alterar modulo validado sem pedido explicito do usuario.

## Depois da Alteracao

- Atualizar [[changelog]].
- Atualizar [[bugs_abertos]] ou [[bugs_resolvidos]].
- Atualizar [[decisoes_importantes]] quando houver decisao estrutural.
- Atualizar [[mapa_mental]] quando criar nota.
- Reportar validacoes executadas.

## Links Obrigatorios

Use links Obsidian para notas reais, por exemplo:

- [[memoria_principal]]
- [[regras_nexus]]
- [[backtest]]
- [[changelog]]
