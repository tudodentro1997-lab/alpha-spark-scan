# Nexus Brain

Este diretorio e o cerebro tecnico do **Nexus**. Ele organiza regras, historico e decisoes por modulo para que Codex, Antigravity, Gemini, ChatGPT ou qualquer outra IA trabalhe sem perder contexto.

---

## Estrutura

```txt
docs/brain/
  mapa_mental.md
  README.md

  01_central/
    memoria_principal.md
    regras_para_ia.md
    arquitetura_atual.md
    roadmap.md
    prompt_mestre_para_ia.md

  02_abas_produto/
    01_overview/overview.md
    02_sinais/sinais.md
    02_sinais/varredura_automatica.md
    02_sinais/busca_manual.md
    03_analise_manual/analise_manual.md
    04_analise_fundamentalista/analise_fundamentalista.md
    05_live_pro/live_pro.md
    06_alpha_news/alpha_news.md
    07_ico_scanner/ico_scanner.md
    07_ico_scanner/ico_scanner_melhorias.md
    08_nexus_dashboard/nexus_dashboard.md

  03_nexus_execucao/
    motor_de_analise.md
    motor_visao_geral.md
    motor_reversao.md
    motor_continuacao.md
    motor_pullback.md
    motor_breakout_squeeze.md
    score_e_filtros.md
    entrada_stop_tp.md
    multi_timeframe.md
    spot_vs_futures.md
    market_intelligence_engine.md
    regras_nexus.md
    nexus_execucao.md
    risk_guard.md
    trade_monitor.md
    execution_watcher.md
    modo_test.md
    auditoria_simulada.md
    backtest.md

  04_infra_dados/
    api_exchanges.md
    yahoo_finance.md
    mercado_cripto.md
    mercado_forex.md
    mercado_acoes.md
    mercado_commodities.md
    banco_de_dados.md
    planos_e_creditos.md
    auth_login.md
    seguranca.md
    infraestrutura.md
    deploy_ngrok_render.md
    play_billing.md
    testes_pre_lancamento.md

  05_historico_auditorias/
    changelog.md
    bugs_abertos.md
    bugs_resolvidos.md
    riscos_conhecidos.md
    decisoes_importantes.md
    replay_30d_90d.md
    metricas_radar.md
    oportunidades_perdidas.md
```

---

## Como usar

Antes de alterar qualquer arquivo:

1. Leia [[memoria_principal]] e [[regras_para_ia]].
2. Abra [[mapa_mental]] para encontrar a nota correta.
3. Leia a nota especifica do modulo afetado.
4. Edite o codigo/documentacao.
5. Valide.
6. Atualize a nota especifica e [[changelog]].

---

## Onde registrar mudancas

- UI/aba especifica: nota da aba em `02_abas_produto`.
- Motor de analise: nota especifica em `03_nexus_execucao`.
- Execucao/Risk Guard/monitor: [[nexus_execucao]], [[risk_guard]], [[trade_monitor]] ou [[execution_watcher]].
- Backtest/replay: [[backtest]] e [[replay_30d_90d]].
- Radar e metricas: [[varredura_automatica]], [[metricas_radar]] e [[oportunidades_perdidas]].
- Infra/Play Store/ngrok: [[infraestrutura]], [[deploy_ngrok_render]], [[play_billing]].
- Bug reproduzivel: [[bugs_abertos]] ou [[bugs_resolvidos]].
- Decisao estrutural: [[decisoes_importantes]].

[[decisoes_importantes]] nao deve virar changelog comum.

---

## Links globais

- [[mapa_mental]]
- [[memoria_principal]]
- [[regras_para_ia]]
- [[arquitetura_atual]]
- [[motor_visao_geral]]
- [[regras_nexus]]
- [[changelog]]
