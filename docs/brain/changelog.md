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

## 2026-06-05 - Separacao entre direcao e qualidade real do trade no Nexus

Tipo: fix + refactor
Modulo: Nexus / Motor de Analise / Score / Stop TP
Arquivos alterados:
- `backend/src/services/analysis/setupAwarePlanBuilder.js`
- `backend/src/services/analysis/smartMoney.js`
- `backend/src/services/analysis/scoreCalibration.js`
- `backend/src/services/analysis/index.js`

Resumo:
- Fortalecido o plano por setup para stop/TP: stops recebem buffer tecnico por regime, nao ficam exatamente em fundo/topo obvio, e stops estruturais largos demais deixam de ser preservados cegamente.
- Criada nota `riskPlanQuality` para avaliar se entrada, stop e alvo formam um trade bom, separada da direcao provavel.
- Resultado de analise agora carrega `directionBias` e `tradeQuality`, permitindo dizer "direcao pode estar certa" sem chamar automaticamente de trade executavel.
- Calibracao final de score passou a considerar `riskPlanQuality` e aplicar caps para `TRADE_QUALITY_POOR`/`TRADE_QUALITY_FRAGILE`.

Validacao:
- `node --check backend/src/services/analysis/setupAwarePlanBuilder.js`
- `node --check backend/src/services/analysis/smartMoney.js`
- `node --check backend/src/services/analysis/scoreCalibration.js`
- `node --check backend/src/services/analysis/index.js`
- Replay Spot curto 7d / 10 ativos / 1h / sample step 6 concluiu com `LOOKAHEAD=0`.
- Replay Spot 90d completo / 10 ativos / 1h / sample step 1 concluiu com `LOOKAHEAD=0`; melhor modo atual ficou em 98,59 USDT, PF 0,77 e win rate 45,45%.

Riscos restantes:
- O replay 90d completo ainda nao provou edge lucrativo; melhoria de PF nao basta para liberar execucao automatica real.
- CVD WS ainda reportou timeout de Mongo Settings durante replay, sem impedir a conclusao.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[backtest]]

## 2026-06-05 - Backtest realista Nexus 90d Spot com 100 USDT

Tipo: audit + test
Modulo: Nexus / Backtest / Replay
Arquivos alterados:
- `backend/src/backtest/liveReplayEngine.js`
- `backend/scripts/liveReplayBinance90d10symbols.mjs`
- `backend/scripts/generateNexusRealistic90dAudit.mjs`
- `audit_results/nexus_backtest_90d_realistic_final_2026-06-05/`

Resumo:
- Parametrizado o live replay para mercado Spot, risco 1%, maximo de 3 trades simultaneos, limite de 5 trades por dia e parciais configuraveis.
- Rodado replay 90 dias / 10 ativos / ciclo 1h / Spot / capital inicial 100 USDT.
- Resultado do melhor modo: Conservador Atual com ciclo, 36 trades, win rate 47,22%, PF 0,72, saldo final 98,72 USDT, drawdown 2,36%, anti-lookahead PASS.
- Gerados relatorios finais com os nomes solicitados pelo prompt.

Validacao:
- `node --check backend/src/backtest/liveReplayEngine.js`
- `node --check backend/scripts/liveReplayBinance90d10symbols.mjs`
- `node --check backend/scripts/generateNexusRealistic90dAudit.mjs`
- `node --use-system-ca backend/scripts/liveReplayBinance90d10symbols.mjs --days=90 --warmup-days=30 --decision-timeframe=1h --decision-sample-step=1 --modes=conservative,hunter --lifecycle-compare --opportunity-audit --audit-compare --audit-sample=24 --market=spot --risk-pct=0.01 --max-simultaneous=3 --max-trades-per-day=5 --partial-model=principal`

Riscos restantes:
- Resultado reprovou execucao automatica por PF menor que 1,20 e saldo final abaixo de 100 USDT.
- Comparacao de parciais foi pos-processada nas mesmas entradas; para teste perfeito, rodar replay completo por modelo de parcial.
- CVD WS tentou iniciar e reportou timeout de Mongo Settings, mas o replay terminou com anti-lookahead PASS.

Links:
- [[backtest]]
- [[regras_nexus]]
- [[nexus_execucao]]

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

## 2026-06-05 - Auditoria, Reestruturação e Conserto da Aba de Análise Fundamental

Tipo: feature + fix + refactor + audit
Modulo: Fundamental Analysis (Aba Fundamentalista)
Arquivos alterados:
- `backend/src/services/fundamentalService.js`
- `src/lib/fundamental-api.ts`
- `src/components/FundamentalAnalysis.tsx`
- `src/lib/i18n.tsx`

Resumo:
- Reestruturação completa do backend e frontend para separar três métricas fundamentais: Fundamental Score, Risk Score e Data Confidence Score.
- Implementação de cap de Tokenomics (máximo 50/100) quando dados críticos (vesting, holders, supply) estiverem ausentes. Isenção aplicada para L1s nativas (whitelist).
- Divisão e segregação de liquidez: CEX (Tier 1), DEX Nativa da blockchain principal, e Wrapped Tokens em outras redes.
- Tradução de códigos técnicos (como `*_unavailable`) para mensagens limpas em português.
- Adicionado Veredito Final simples e descrições personalizadas dos prós/contras das notas do projeto.
- Benchmark do GitHub: commits nas últimas 4 semanas mapeados contra benchmarks de mercado.
- Correção de erro de sintaxe e declarações de variáveis indefinidas no componente `FundamentalAnalysis.tsx`.

Validação:
- Execução bem-sucedida do script de teste de auditoria no backend: `node backend/scripts/test_fundamental_audit.js`.
- Verificação de tipos no frontend com sucesso via `npx tsc --noEmit`.

Riscos restantes:
- APIs públicas possuem limitações de dados (ex: CoinGecko sem chave paga pode dar rate limits).

Links:
- [[arquitetura_atual]]
- [[decisoes_importantes]]
