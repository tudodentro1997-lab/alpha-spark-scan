# Handoff Troca Conta 2026 06 08

Nota de continuidade para troca de conta ChatGPT/Codex.

## Objetivo

Preservar contexto operacional do Alpha Spark Scan caso a proxima sessao comece sem historico de conversa.

## Como Continuar

1. Ler `AGENTS.md`.
2. Ler [[README]], [[mapa_mental]], [[memoria_principal]], [[regras_para_ia]], [[arquitetura_atual]], [[regras_nexus]], [[backtest]], [[bugs_abertos]], [[changelog]] e [[decisoes_importantes]].
3. Nao usar `git reset`, `git checkout --` ou qualquer reversao sem autorizacao explicita.
4. Antes de commitar, separar escopo porque ha mudancas staged e unstaged misturadas.

## Estado Git Capturado

Data: 2026-06-08

Branch: `main`

Ultimo commit:
- `58f34b5 5`

Status geral:
- Existem mudancas staged e unstaged.
- Existem arquivos novos ainda nao rastreados.
- Esta nota registra o estado antes do commit consolidado solicitado em 2026-06-08.
- O commit mistura backend, frontend, brain, UI, produto, scanner, auth, creditos e tunel; revisar por modulo em trabalhos futuros.

## Arquivos Untracked

- `docs/brain/handoff_troca_conta_2026_06_08.md`
- `src/components/AccountPlanModal.tsx`
- `src/components/FeatureCostBadge.tsx`
- `src/components/OnboardingModal.tsx`
- `src/lib/feature-costs.ts`
- `src/lib/price-format.ts`

## Mudancas Staged Capturadas

- `docs/brain/.obsidian/graph.json`
- `docs/brain/.obsidian/workspace.json`
- `docs/brain/bugs_resolvidos.md`
- `docs/brain/changelog.md`
- `src/components/FundamentalAnalysis.tsx`
- `src/lib/exchange-hub-api.ts`
- `src/pages/Index.tsx`
- `vite.config.ts`

## Mudancas Unstaged Capturadas

Modulo backend/auth/creditos:
- `backend/src/controllers/authController.js`
- `backend/src/models/CreditTransaction.js`
- `backend/src/models/User.js`
- `backend/src/routes/authRoutes.js`
- `backend/src/services/auth/index.js`
- `backend/src/services/saasManager.js`

Modulo backend/scanner/radar/Nexus:
- `backend/server.js`
- `backend/src/controllers/marketController.js`
- `backend/src/routes/marketRoutes.js`
- `backend/src/services/analysis/index.js`
- `backend/src/services/scanner/opportunityQualityRanker.js`
- `backend/src/services/scanner/radarService.js`
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/services/schedulerService.js`
- `backend/src/tests/opportunityQualityRanker.test.js`

Modulo visual/renderizacao:
- `backend/src/services/analysis/patternChartRenderer.js`
- `backend/src/services/analysis/visualReplayGenerator.js`
- `backend/src/tests/analysisVisualRenderers.test.js`
- `backend/src/utils/formatter.js`
- `src/components/TradingChart.tsx`
- `src/modules/ChartRenderer.tsx`

Modulo frontend/produto:
- `src/LiveTrading/TradeMonitorPanel.tsx`
- `src/components/ChartScreenshotSignal.tsx`
- `src/components/CoinDetailView.tsx`
- `src/components/FundamentalAnalysis.tsx`
- `src/components/ICOScanner.tsx`
- `src/components/RadarPanel.tsx`
- `src/components/ScanProgressModal.tsx`
- `src/context/AuthContext.tsx`
- `src/lib/auth-api.ts`
- `src/lib/auth.ts`
- `src/lib/binance-api.ts`
- `src/lib/crypto-data.ts`
- `src/lib/exchange-hub-api.ts`
- `src/pages/Index.tsx`

Modulo brain:
- `docs/brain/auth_login.md`
- `docs/brain/bugs_abertos.md`
- `docs/brain/bugs_resolvidos.md`
- `docs/brain/changelog.md`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/mapa_mental.md`
- `docs/brain/memoria_principal.md`
- `docs/brain/nexus_execucao.md`
- `docs/brain/planos_e_creditos.md`
- `docs/brain/roadmap.md`
- `docs/brain/varredura_automatica.md`

## Mudancas Desta Preparacao

- Criado `docs/brain/handoff_troca_conta_2026_06_08.md`.
- Linkado [[handoff_troca_conta_2026_06_08]] em [[mapa_mental]].
- Linkado [[handoff_troca_conta_2026_06_08]] em [[memoria_principal]].
- Registrado evento em [[changelog]].
- Validado `git diff --check` restrito aos arquivos de handoff alterados.
- Apos pedido explicito do usuario, o estado foi preparado para commit consolidado.

## Contexto Tecnico Recente

- O Autoscan publico passou por ajustes de creditos, autenticacao, HTTP, isolamento por usuario e candidatos `radarOnly`.
- O Radar/Nexus passou a mostrar observacao quando nao ha entrada pronta, sem tratar isso como trade executavel.
- A tela de conta/plano e historico de Spark Credits foi adicionada.
- O helper de API do frontend foi ajustado para tunel HTTP/ngrok/xgrok, evitando `localhost:3001` no celular.
- O `AGENTS.md` ja aponta corretamente para o brain obrigatorio em `docs/brain/`.

## Validacoes Conhecidas Recentes

Consultar [[changelog]] para validacoes por entrega. Entradas recentes registram:
- `npm.cmd run build`
- `node --check` em arquivos backend alterados
- `git diff --check`

## Riscos Restantes

- Nao commitar tudo em bloco sem revisar escopo.
- O commit consolidado facilita troca de conta, mas reduz granularidade de revisao por feature.
- Alteracoes em scanner/Nexus exigem respeito a [[regras_nexus]] e [[backtest]].
- Publico continua Spot; short publico automatico nao deve ser liberado.
- Execucao real publica ainda exige isolamento por usuario antes de ordens reais.

Links:
- [[memoria_principal]]
- [[mapa_mental]]
- [[regras_para_ia]]
- [[infraestrutura]]
- [[varredura_automatica]]
- [[planos_e_creditos]]
- [[auth_login]]
- [[regras_nexus]]
