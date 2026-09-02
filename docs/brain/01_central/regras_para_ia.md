# Regras Para IA

Toda IA deve obedecer ao `AGENTS.md` e a este arquivo.

## Uso Do Codex No Projeto

- Abrir a sessao do Codex na raiz do repositorio `alpha-spark-scan`, onde estao `.git`, `AGENTS.md` e `docs/brain/`.
- Usar `$nexus-health-check` para diagnosticar atividade, bloqueios, journal, logs, Stops, rate limit e circuit breaker sem alterar producao.
- Usar `$nexus-backtest-audit` para executar ou revisar replay/backtest com baseline, metricas minimas e verificacao anti-lookahead.
- As skills locais ficam em `.agents/skills/` e devem preservar as regras deste brain.

## Antes de Alterar

- Ler [[memoria_principal]].
- Ler [[mapa_mental]].
- Ler a nota do modulo afetado.
- Verificar [[bugs_abertos]].
- Verificar [[decisoes_importantes]].

## Protocolo Obrigatorio De Validacao De Requisitos

Antes de responder ou executar qualquer tarefa complexa, a IA deve validar internamente o pedido.

Passo 1 - Compreensao:

- Identificar o objetivo principal do usuario.
- Identificar o resultado esperado.
- Identificar ambiguidades que podem mudar a entrega.
- Identificar informacoes ausentes.
- Identificar riscos de executar errado.

Passo 2 - Indice de confianca:

- Atribuir internamente uma confianca de 0% a 100% sobre o entendimento do pedido.

Passo 3 - Decisao:

- Confianca de 90% a 100%: executar diretamente.
- Confianca de 70% a 89%: fazer no maximo 3 perguntas objetivas antes de executar.
- Confianca abaixo de 70%: suspender execucao e obter as informacoes necessarias.

Passo 4 - Eficiencia:

- Nunca perguntar apenas por formalidade.
- Cada pergunta deve alterar significativamente qualidade, escopo, risco ou resultado.
- Perguntar demais atrapalha; perguntar de menos gera retrabalho.

Passo 5 - Confirmacao:

- Quando houver perguntas, apos a resposta do usuario resumir:
  - objetivo;
  - plataforma/modulo;
  - nivel desejado;
  - entrega esperada;
  - confianca atual.

Passo 6 - Autoauditoria:

- Antes de responder, verificar:
  - Entendi corretamente?
  - Estou assumindo algo importante?
  - Existe informacao critica faltando?
  - Minha resposta atende exatamente ao objetivo?
- Se alguma resposta indicar risco relevante, voltar ao passo de perguntas.

Regra de ouro:

- Pedido claro: executar sem enrolar.
- Pedido ambiguo com impacto real: perguntar pouco e bem.
- Pedido de alto risco ou com escopo incerto: nao implementar antes de confirmar.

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
- Atualizar a nota especifica do modulo afetado.
- Atualizar [[bugs_abertos]] ou [[bugs_resolvidos]].
- Atualizar [[decisoes_importantes]] somente quando houver decisao estrutural, juridica, de produto, risco ou arquitetura.
- Atualizar [[mapa_mental]] quando criar nota.
- Reportar validacoes executadas.

## Onde Registrar Cada Mudanca

- Live Pro / grafico avancado: [[live_pro]]
- Alpha News / noticias: [[alpha_news]]
- Motor de analise / visao geral: [[motor_visao_geral]]
- Reversao: [[motor_reversao]]
- Continuacao: [[motor_continuacao]]
- Pullback: [[motor_pullback]]
- Breakout / squeeze / fakeout: [[motor_breakout_squeeze]]
- Score / filtros / blockers: [[score_e_filtros]]
- Entrada / stop / take profit: [[entrada_stop_tp]]
- Multi-timeframe: [[multi_timeframe]]
- Spot vs Futures: [[spot_vs_futures]]
- Varredura automatica / Radar: [[varredura_automatica]]
- Analise manual: [[analise_manual]]
- Nexus / execucao / risco: [[regras_nexus]], [[nexus_execucao]], [[risk_guard]], [[trade_monitor]] ou [[execution_watcher]]
- Modo TEST / auditoria simulada: [[modo_test]] ou [[auditoria_simulada]]
- Backtest / replay: [[backtest]] ou [[replay_30d_90d]]
- Metricas do Radar: [[metricas_radar]]
- Oportunidades perdidas: [[oportunidades_perdidas]]
- Planos e creditos: [[planos_e_creditos]]
- Play Billing: [[play_billing]]
- Auth / login: [[auth_login]]
- Banco de dados: [[banco_de_dados]]
- Exchanges / APIs de mercado: [[api_exchanges]]
- ICO scanner: [[ico_scanner]]
- Seguranca: [[seguranca]]
- Deploy / ngrok / Render: [[deploy_ngrok_render]]

[[decisoes_importantes]] nao deve virar deposito de changelog comum.

## Links Obrigatorios

Use links Obsidian para notas reais, por exemplo:

- [[memoria_principal]]
- [[regras_nexus]]
- [[backtest]]
- [[changelog]]
