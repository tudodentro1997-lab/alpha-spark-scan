# Changelog

Historico de mudancas relevantes no projeto e nesta memoria tecnica.

## Modelo

```md
## AAAA-MM-DD - Titulo

Tipo: feature | fix | docs | refactor | test | audit
Modulo:
Arquivos alterados:
- 
Resumo:
Validacao:
Riscos restantes:
Links:
- nome_da_nota_relacionada
```

## 2026-06-05 - Auditoria Nexus fluxo de decisao e setups

Tipo: audit
Modulo: Nexus / Varredura / Radar / Backtest
Arquivos alterados:
- `audit_results/nexus_decision_audit_2026-06-05/nexus_decision_audit.csv`
- `audit_results/nexus_decision_audit_2026-06-05/relatorio_nexus_fluxo_decisao.md`
- `audit_results/nexus_decision_audit_2026-06-05/relatorio_nexus_classificacao_setups.md`
- `audit_results/nexus_decision_audit_2026-06-05/relatorio_nexus_erros_classificacao.md`
- `audit_results/nexus_decision_audit_2026-06-05/relatorio_nexus_score.md`
- `audit_results/nexus_decision_audit_2026-06-05/relatorio_nexus_entrada_stop_tp.md`
- `audit_results/nexus_decision_audit_2026-06-05/relatorio_nexus_conflitos.md`
- `audit_results/nexus_decision_audit_2026-06-05/relatorio_nexus_cenarios_sinteticos.md`
- `audit_results/nexus_decision_audit_2026-06-05/relatorio_nexus_backtest_por_setup.md`
- `audit_results/nexus_decision_audit_2026-06-05/resumo_executivo_nexus_decisao.md`

Resumo:
- Mapeado o fluxo real: scanner -> analyzeAsset -> regime -> decision -> tradeContext -> timing -> radar -> micro trigger -> executor.
- Gerado CSV de auditoria com 424 resultados do backtest bruto e 1.072 oportunidades potenciais perdidas.
- Identificado que os relatorios antigos do backtest nao batem com as metricas reais do CSV.
- Classificacao atual: motor central com boa arquitetura, mas backtest atual reprovado temporariamente para provar edge.

Validacao:
- Leitura direta dos arquivos do motor.
- Agregacao de `trades_nexus_backtest_90d.csv` e `nexus_backtest_raw_results.json`.

Riscos restantes:
- Ainda falta backtest oficial usando o pipeline completo Radar + Hybrid Trigger + executor paper.
- Ainda faltam fixtures sinteticas por setup.

Links:
- [[regras_nexus]]
- [[backtest]]
- [[varredura_automatica]]
- [[nexus_execucao]]

## 2026-06-05 - Limpeza de conflitos no Obsidian Brain

Tipo: docs
Modulo: Memoria tecnica / IA
Arquivos alterados:
- `docs/brain/arquitetura_atual.md`
- `docs/brain/regras_nexus.md`
- `docs/brain/backtest.md`
- `docs/brain/bugs_abertos.md`
- `docs/brain/changelog.md`
- `docs/brain/decisoes_importantes.md`

Resumo:
- Removidos marcadores de conflito Git encontrados durante leitura obrigatoria do brain.
- Consolidadas as duas versoes de conteudo para manter regras novas e historico util.

Validacao:
- Leitura direta dos arquivos do brain antes da auditoria Nexus.

Riscos restantes:
- E necessario rodar checagem de links Obsidian novamente apos a auditoria.

Links:
- [[memoria_principal]]
- [[regras_para_ia]]
- [[regras_nexus]]

## 2026-06-05 - Migracao para Obsidian Brain

Tipo: docs
Modulo: Memoria tecnica / IA
Arquivos alterados:
- `AGENTS.md`
- `docs/brain/README.md`
- `docs/brain/mapa_mental.md`
- `docs/brain/memoria_principal.md`
- `docs/brain/regras_para_ia.md`
- `docs/brain/arquitetura_atual.md`
- `docs/brain/regras_nexus.md`
- `docs/brain/backtest.md`
- `docs/brain/bugs_abertos.md`
- `docs/brain/bugs_resolvidos.md`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/roadmap.md`
- `docs/brain/prompt_mestre_para_ia.md`
- notas modulares em `docs/brain/`

Resumo:
- Criada estrutura Obsidian Brain oficial para o projeto.
- Criado `AGENTS.md` obrigando IAs a ler e atualizar o cerebro tecnico.
- Migrada memoria do arquivo legado `CEREBRO_ALPHA_SPARK.md` para [[memoria_principal]].

Validacao:
- Conferida inexistencia previa de `AGENTS.md` e `docs/brain/`.
- Criados links internos para Graph View.

Riscos restantes:
- O arquivo legado `CEREBRO_ALPHA_SPARK.md` ainda existe e deve ser tratado como historico.

Links:
- [[memoria_principal]]
- [[mapa_mental]]
- [[regras_para_ia]]

## 2026-06-05 - Nexus TEST automatico alinhado ao pipeline real paper

Tipo: fix
Modulo: Nexus / Executor
Arquivos alterados:
- `backend/src/services/binanceExecutor.js`
- `backend/src/services/exchange/PaperExchangeAdapter.js`
- `backend/src/tests/binanceExecutor.test.js`

Resumo:
- TEST automatico deixou de apenas logar simulacao.
- Agora cria trade TEST monitoravel via pipeline paper.

Validacao:
- `node --check backend/src/services/binanceExecutor.js`
- `node --check backend/src/services/exchange/PaperExchangeAdapter.js`
- `node --test --test-name-pattern "TEST automatic" backend/src/tests/binanceExecutor.test.js`
- `npm.cmd run build`

Riscos restantes:
- Paper nao simula perfeitamente partial fill, rejeicao real, slippage real ou book real extremo.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[bugs_resolvidos]]

## 2026-06-05 - Auditoria e melhorias profundas na aba Analise Fundamentalista

Tipo: feature + fix + audit
Modulo: Fundamental Analysis
Arquivos alterados:
- `backend/src/services/fundamentalService.js`
- `src/lib/fundamental-api.ts`
- `src/components/FundamentalAnalysis.tsx`
- `relatorio_auditoria_aba_analise.md`
- `testes_moedas_fundamentalistas.csv`
- `fontes_usadas.md`
- `falhas_criticas.md`
- `melhorias_priorizadas.md`

Resumo:
- Melhorias na analise fundamentalista, score de L1s, fallback CoinGecko, holdAssessment, social links, flags de seguranca e classificacao.

Validacao:
- Revisao de codigo e tipos.

Riscos restantes:
- APIs pagas/opcionais ainda podem melhorar tokenomics e comparacao.

Links:
- [[arquitetura_atual]]
- [[decisoes_importantes]]
