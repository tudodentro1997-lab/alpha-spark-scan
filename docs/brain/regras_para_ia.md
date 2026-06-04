# Regras para IA — Alpha Spark Scan

Este arquivo deve ser lido por qualquer IA antes de alterar o projeto.

## Ordem obrigatória de leitura

Antes de mexer em código, leia:

1. `docs/brain/memoria_principal.md`
2. `docs/brain/arquitetura_atual.md`
3. `docs/brain/regras_nexus.md`
4. `docs/brain/bugs_abertos.md`
5. `docs/brain/changelog.md`
6. Arquivo específico do módulo que será alterado.

## Regras obrigatórias

- Não alterar código crítico sem explicar o impacto.
- Não criar motor paralelo sem registrar o motivo em `decisoes_importantes.md`.
- Não mudar regra do Nexus sem atualizar `regras_nexus.md`.
- Não mudar backtest sem avaliar risco de lookahead bias.
- Não usar candle futuro no backtest.
- Não usar candle aberto como confirmação definitiva.
- Não remover validações de risco sem justificativa forte.
- Não expor API keys, tokens, secrets, senhas ou dados sensíveis.
- Não misturar lógica de análise manual, varredura automática e execução real sem documentação.
- Não vender resultado como garantido. O app deve falar em probabilidade, risco e cenário.

## Ao finalizar qualquer tarefa

Atualizar obrigatoriamente:

- `changelog.md` com a mudança feita;
- arquivo do módulo afetado;
- `bugs_resolvidos.md`, se corrigiu bug;
- `bugs_abertos.md`, se encontrou problema novo;
- `decisoes_importantes.md`, se tomou decisão técnica/produto.

## Relatório final obrigatório

Toda IA deve finalizar a tarefa entregando:

1. resumo do que foi feito;
2. arquivos alterados;
3. impacto técnico;
4. riscos da mudança;
5. como testar;
6. quais arquivos da memória foram atualizados.

## Regra de segurança

Qualquer automação de trade, execução real, API key de usuário, assinatura ou pagamento precisa ser tratada como área crítica. Mudanças nessas áreas exigem teste, revisão e registro detalhado.