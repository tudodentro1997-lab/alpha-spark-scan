# AGENTS.md - Regras obrigatorias para IAs no Nexus

Este arquivo e obrigatorio para Codex, Antigravity, Gemini, ChatGPT ou qualquer outra IA que trabalhe neste repositorio.

## Regra Principal

Antes de qualquer analise, auditoria ou alteracao de codigo, leia obrigatoriamente o cerebro tecnico em `docs/brain/`.

Leitura minima obrigatoria:

1. `docs/brain/README.md`
2. `docs/brain/mapa_mental.md`
3. `docs/brain/01_central/memoria_principal.md`
4. `docs/brain/01_central/regras_para_ia.md`
5. `docs/brain/01_central/arquitetura_atual.md`
6. `docs/brain/03_nexus_execucao/motor_de_analise.md`
7. `docs/brain/03_nexus_execucao/motor_visao_geral.md`
8. `docs/brain/03_nexus_execucao/regras_nexus.md`
9. `docs/brain/03_nexus_execucao/backtest.md`
10. `docs/brain/05_historico_auditorias/bugs_abertos.md`
11. `docs/brain/05_historico_auditorias/changelog.md`
12. `docs/brain/05_historico_auditorias/decisoes_importantes.md`

Leitura complementar obrigatoria conforme a tarefa:

- Live Pro / grafico avancado: `docs/brain/02_abas_produto/05_live_pro/live_pro.md`.
- Alpha News / noticias: `docs/brain/02_abas_produto/06_alpha_news/alpha_news.md`.
- Varredura automatica / Radar: `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`.
- Busca manual: `docs/brain/02_abas_produto/02_sinais/busca_manual.md`.
- Analise manual: `docs/brain/02_abas_produto/03_analise_manual/analise_manual.md`.
- Nexus dashboard / frontend: `docs/brain/02_abas_produto/08_nexus_dashboard/nexus_dashboard.md`.
- Nexus execucao / TEST / REAL / monitor: `docs/brain/03_nexus_execucao/nexus_execucao.md`.
- Motor de analise / regimes: comece por `docs/brain/03_nexus_execucao/motor_visao_geral.md` e depois leia a nota especifica: `motor_reversao.md`, `motor_continuacao.md`, `motor_pullback.md`, `motor_breakout_squeeze.md`, `score_e_filtros.md`, `entrada_stop_tp.md`, `multi_timeframe.md` ou `spot_vs_futures.md`.
- Risk Guard / monitor / watcher / auditoria simulada: leia `risk_guard.md`, `trade_monitor.md`, `execution_watcher.md`, `modo_test.md` ou `auditoria_simulada.md` conforme o escopo.
- Planos / creditos / assinatura: `docs/brain/04_infra_dados/planos_e_creditos.md`.
- Login / cadastro / usuario: `docs/brain/04_infra_dados/auth_login.md`.
- Banco / modelos / persistencia: `docs/brain/04_infra_dados/banco_de_dados.md`.
- Exchanges / APIs / candles / conexoes: `docs/brain/04_infra_dados/api_exchanges.md`.
- Seguranca / secrets / API keys: `docs/brain/04_infra_dados/seguranca.md`.
- ICO scanner: `docs/brain/02_abas_produto/07_ico_scanner/ico_scanner.md`.
- Infraestrutura / deploy / Play Store: `docs/brain/04_infra_dados/infraestrutura.md` e `docs/brain/04_infra_dados/testes_pre_lancamento.md`.

## Fluxo Obrigatorio

Siga sempre:

`LER CEREBRO -> ALTERAR CODIGO -> VALIDAR -> ATUALIZAR CEREBRO -> REPORTAR`

Se o usuario pedir commit:

`LER CEREBRO -> ALTERAR CODIGO -> VALIDAR -> ATUALIZAR CEREBRO -> COMMITAR NO GITHUB`

## Atualizacao Obrigatoria da Memoria

Depois de qualquer alteracao relevante:

- Atualize `docs/brain/05_historico_auditorias/changelog.md`.
- Atualize sempre a nota especifica do modulo afetado em `docs/brain/` antes de usar arquivos gerais.
- Se a nota especifica do modulo ainda nao existir, crie a nota em `docs/brain/`, conecte em `docs/brain/mapa_mental.md` e registre em `docs/brain/05_historico_auditorias/changelog.md`.
- Atualize `docs/brain/05_historico_auditorias/bugs_abertos.md` quando encontrar bug ainda nao resolvido.
- Atualize `docs/brain/05_historico_auditorias/bugs_resolvidos.md` quando corrigir bug.
- Atualize `docs/brain/05_historico_auditorias/decisoes_importantes.md` somente quando tomar decisao tecnica estrutural, juridica, produto, risco ou arquitetura que mude regra futura do projeto. Nao use este arquivo como changelog comum.
- Atualize `docs/brain/mapa_mental.md` se criar novo arquivo em `docs/brain/`.
- Use links Obsidian no formato `[[arquivo]]` ao conectar notas reais.

## Organizacao Obrigatoria da Memoria

- Cada funcao/modulo do produto Nexus deve ter sua propria nota quando tiver regras ou historico relevante.
- Mudanca de Live Pro vai em [[live_pro]].
- Mudanca de Alpha News vai em [[alpha_news]].
- Mudanca de varredura/radar vai em [[varredura_automatica]].
- Mudanca de busca manual vai em [[busca_manual]].
- Mudanca de analise manual vai em [[analise_manual]].
- Mudanca de Nexus dashboard vai em [[nexus_dashboard]].
- Mudanca de motor de analise, regimes, score tecnico, leitura grafica, reversao, pullback, continuacao, squeeze, breakout ou long/short vai em [[motor_de_analise]].
- Preferencialmente registre mudancas do motor nas notas modulares: [[motor_reversao]], [[motor_continuacao]], [[motor_pullback]], [[motor_breakout_squeeze]], [[score_e_filtros]], [[entrada_stop_tp]], [[multi_timeframe]] ou [[spot_vs_futures]].
- Mudanca de Nexus/execucao vai em [[regras_nexus]] ou [[nexus_execucao]].
- Mudanca de Risk Guard, monitor, watcher, TEST ou auditoria simulada vai em [[risk_guard]], [[trade_monitor]], [[execution_watcher]], [[modo_test]] ou [[auditoria_simulada]].
- Mudanca de backtest/replay vai em [[backtest]].
- Resultado especifico de replay 30/90 dias vai em [[replay_30d_90d]]; metricas do Radar vao em [[metricas_radar]]; oportunidades perdidas vao em [[oportunidades_perdidas]].
- Mudanca de planos/creditos vai em [[planos_e_creditos]].
- Mudanca de login/auth vai em [[auth_login]].
- Mudanca de banco vai em [[banco_de_dados]].
- Mudanca de seguranca/API keys vai em [[seguranca]].
- Mudanca de exchanges/fontes de mercado vai em [[api_exchanges]].
- Mudanca de ICO scanner vai em [[ico_scanner]].
- Mudanca de infraestrutura, deploy, Android ou Play Store vai em [[infraestrutura]] ou [[testes_pre_lancamento]].
- Mudanca de ngrok/Render/dev remoto vai em [[deploy_ngrok_render]]; Play Billing vai em [[play_billing]].

## Higiene de Trabalho

- Antes de editar, verifique o escopo e evite tocar em modulos fora do pedido.
- Se houver alteracoes do usuario no worktree, preserve-as e trabalhe em cima delas sem reverter.
- Nao misture mudanca de produto, motor, UX e infraestrutura no mesmo patch se nao for necessario para resolver a tarefa.
- Quando a tarefa envolver auditoria, cite arquivos/funcoes reais e nao invente implementacao.
- Quando a tarefa envolver backtest ou replay, registre periodo, ativos, parametros e regra anti-lookahead.
- Quando a tarefa envolver UI, valide pelo menos build; se possivel, valide visualmente no navegador local.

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
