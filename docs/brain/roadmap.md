<<<<<<< HEAD
# Roadmap

## Curto Prazo

- Consolidar Obsidian Brain no fluxo de toda IA.
- Corrigir testes legados do `binanceExecutor.test.js`.
- Completar executor Spot publico isolado por usuario antes de compra/venda real.
- Melhorar pre-lancamento Play Store.

## Medio Prazo

- Melhorar radar e varredura com metricas de acerto auditaveis.
- Fortalecer Live Pro e ferramentas de desenho.
- Separar melhor analise grafica, fundamentalista, ICO e radar.

## Longo Prazo

- SaaS multiusuario com isolamento de conta.
- Execucao publica Spot segura.
- Backtests robustos e reprodutiveis.
- Telemetria de qualidade para sinais, alvos, stops e oportunidades perdidas.

Links:
- [[memoria_principal]]
- [[testes_pre_lancamento]]
- [[nexus_execucao]]
=======
# Roadmap — Alpha Spark Scan

## Objetivo

Organizar as próximas melhorias do projeto por prioridade.

## Prioridade 1 — Confiabilidade antes do lançamento

- Auditar motor de análise manual.
- Auditar varredura automática.
- Auditar Nexus.
- Unificar lógica entre análise, varredura e backtest.
- Garantir candles fechados nas confirmações.
- Criar testes contra lookahead bias.
- Melhorar logs técnicos.
- Validar taxa, slippage e liquidez no backtest.

## Prioridade 2 — Produto mínimo lançável

- Login/cadastro estável.
- Recuperação de senha.
- Planos e limites claros.
- Página de análise manual.
- Página de varredura automática.
- Radar Nexus assistido para planos pagos.
- Histórico de análises.
- Avisos de risco.
- Política de privacidade e termos.

## Prioridade 3 — Monetização

- Definir planos Free, Plus e Pro.
- Definir limites de análises e varreduras.
- Definir créditos avulsos sem frustrar o usuário.
- Evitar plano anual no começo se a infraestrutura ainda não estiver validada.
- Testar preço com poucos usuários antes de escalar.

## Prioridade 4 — Infraestrutura

- Escolher VPS ou plataforma de deploy.
- Configurar ambiente de produção.
- Configurar logs e monitoramento.
- Separar ambiente dev/staging/prod.
- Proteger variáveis de ambiente.
- Criar backup do banco.

## Prioridade 5 — Evolução avançada

- Forward test do Nexus.
- Paper trading.
- Execução assistida.
- Execução automática apenas após validação.
- ICO Scanner avançado.
- Leitura por screenshot.
- Dashboard premium.
- Métricas de performance por usuário.

## Opinião estratégica

O app não deve lançar prometendo trade automático milagroso. O caminho mais inteligente é lançar como ferramenta premium de análise e radar, provar performance e só depois liberar automação controlada.
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265
