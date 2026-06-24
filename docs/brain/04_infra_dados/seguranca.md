# Seguranca

Nota de seguranca.

## Historico Recente

### 2026-06-23 - Dev Control nao permite comando livre

- O controle local de terminal/ngrok foi limitado a acoes fixas: `build`, `dev-all` e `ngrok`.
- A API exige `requireAdmin`.
- A funcao e desabilitada em producao por padrao.
- Nao deve aceitar argumentos arbitrarios vindos do frontend.
- Nao deve registrar secrets, tokens ou credenciais de ngrok.
- A acao `build` usa script fixo `scripts/build-and-restart-dev.cmd`; ela pode parar processos nas portas locais `3001` e `8080`, mas nao aceita porta/comando arbitrario via request.

## Regras Criticas

- Nunca expor API keys, tokens, secrets, cookies ou dados sensiveis.
- Nao logar credenciais.
- Publico nao deve ter Futures automatico.
- Spot publico real exige isolamento por usuario.
- Qualquer executor real precisa de kill switch, auditoria e logs.

Links:
- [[api_exchanges]]
- [[auth_login]]
- [[nexus_execucao]]

## 2026-06-23 - Market Intelligence Sem Vazamento De Erro Interno

- `marketIntelligenceController` deixou de retornar `details: error.message` em producao.
- Mensagem interna de erro fica disponivel apenas fora de producao.
- `saasGate` passou a proteger o endpoint de Market Intelligence por plano, reduzindo bypass via chamada direta.
- Mocks de desenvolvimento passam a ser marcados como baixa confianca e sem score operacional.

Links:
- [[market_intelligence_engine]]
- [[planos_e_creditos]]
