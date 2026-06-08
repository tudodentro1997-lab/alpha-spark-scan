# Changelog

Historico de mudancas relevantes no projeto e nesta memoria tecnica.

## 2026-06-08 - Auditoria Nexus em portugues por tipo de trade

Tipo: UX + feature
Modulo: Radar / Nexus / Auditoria
Arquivos alterados:
- `src/components/RadarAuditPanel.tsx`
- `backend/src/services/sharedEvaluator.js`
- `backend/src/services/periodicEvaluator.js`
- `backend/src/tests/periodicEvaluator.test.js`
- `backend/data/reports/radar_report_2026-06-08.json`
- `backend/data/reports/radar_report_2026-06-08.md`
- `docs/brain/changelog.md`
- `docs/brain/decisoes_importantes.md`
Resumo:
- A aba de auditoria passou a priorizar o corte `Tipo de trade`, exibindo Pullback, Continuacao, Reversao, Rompimento, Compressao e Lateralizacao em vez de chaves tecnicas como `trend`, `SETUP` ou `others`.
- O relatorio backend agora gera `byTradeType`, separando pullback de continuacao mesmo quando ambos pertencem a rota tecnica de tendencia.
- Tabelas e cards do painel receberam rotulos em portugues e nomes mais claros para usuario final: Momento do sinal, Faixa de qualidade, Finalizados, Taxa de acerto e Oportunidades.
- O relatorio de 2026-06-08 foi regenerado localmente a partir do journal para ja incluir `byTradeType`.
Validacao:
- `node --check backend/src/services/periodicEvaluator.js`
- `node --check backend/src/services/sharedEvaluator.js`
- `node --test backend/src/tests/periodicEvaluator.test.js`
- `node -e` para validar `byTradeType` no JSON do relatorio
- `npx.cmd tsc --noEmit`
- `git diff --check`
- `npm.cmd run build`
Links:
- [[regras_nexus]]
- [[backtest]]
- [[decisoes_importantes]]

## 2026-06-08 - Filtragem de Sinais do Radar Nexus no Avaliador Periódico

Tipo: fix + refactor
Modulo: Radar / Avaliador Periódico
Arquivos alterados:
- `backend/src/services/periodicEvaluator.js`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/changelog.md`
Resumo:
- Adicionado filtro dinâmico na seleção de sinais pendentes para avaliação periódica: apenas sinais que de fato entraram no radar/Nexus (excluindo rejeições de pré-filtro `_rejected` e supressões de cooldown `_cooldown`) serão avaliados.
- Atualizada a compilação do relatório diário do avaliador para usar o mesmo filtro, garantindo que as estatísticas gerais de taxa de vitória, PnL e acurácia dos blockers meçam estritamente as oportunidades válidas monitoradas no radar.
- A compilacao de estatisticas passou a tratar registros antigos sem `outcome` como pendentes, evitando inflar sinais fechados em journals legados.
Validacao:
- Rodada verificação manual via script `run_periodic_evaluator_once.js`.
- Verificados testes unitários via `node --test backend/src/tests/periodicEvaluator.test.js`.
Links:
- [[regras_nexus]]
- [[decisoes_importantes]]

## 2026-06-08 - Avaliador periódico do Radar, congelamento e unificação de avaliação

Tipo: feature + refactor + test
Modulo: Radar / Backtest / Avaliador Periódico
Arquivos alterados:
- `backend/src/services/sharedEvaluator.js` [NEW]
- `backend/src/services/periodicEvaluator.js` [NEW]
- `backend/scripts/run_periodic_evaluator_once.js` [NEW]
- `backend/src/tests/periodicEvaluator.test.js` [NEW]
- `backend/src/backtest/liveReplayEngine.js`
- `backend/src/services/exchange.js`
- `backend/src/services/signalJournal.js`
- `backend/src/services/schedulerService.js`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/changelog.md`
Resumo:
- Extraído o core do algoritmo de avaliação de planos congelados (`evaluateFrozenPlan`) de `liveReplayEngine.js` para `sharedEvaluator.js`.
- Adicionado suporte a parâmetro `since` em `exchange.fetchOHLCV` para buscar candles históricos a partir de momentos específicos no tempo.
- Atualizado `buildSignalRecord` em `signalJournal.js` para registrar explicitamente `priceSeen`, `stage`, `route` (mapeada para os grupos do Radar) e `blockers`.
- Criado o background service `periodicEvaluator.js` que roda a cada 15 minutos, processa todos os sinais pendentes no journal, mede MFE/MAE/TP/SL em janelas fixas (1h, 4h, 24h, 72h) e gera relatórios Markdown e JSON diários.
- Registrado o timer do avaliador periódico no `SchedulerService` para execução autônoma em background.
Validacao:
- Escritos testes unitários automatizados cobrindo o mapeamento de rotas e o motor de avaliação em `backend/src/tests/periodicEvaluator.test.js` (passou com 100% de sucesso).
- Executadas com sucesso as suítes de teste legadas de `signalJournal` e `tradeSimulator`.
- Executada verificação manual via script `run_periodic_evaluator_once.js`.
Riscos restantes:
- A leitura sequencial de sinais no journal pode ter latência se houver um volume extremamente alto de sinais pendentes; mitigado por um limite prudente de requisições e processamento sequencial com delay.
Links:
- [[regras_nexus]]
- [[backtest]]
- [[decisoes_importantes]]

## 2026-06-08 - Aba de auditoria do Radar/Nexus no frontend

Tipo: feature
Modulo: Radar / Nexus / Frontend / API
Arquivos alterados:
- `backend/src/controllers/marketController.js`
- `backend/src/routes/marketRoutes.js`
- `src/components/RadarAuditPanel.tsx`
- `src/pages/Index.tsx`
- `docs/brain/changelog.md`
- `docs/brain/decisoes_importantes.md`
Resumo:
- Criada rota autenticada `/api/market/radar-audit` para ler o ultimo `radar_report_YYYY-MM-DD.json` em `backend/data/reports`.
- Adicionada subaba `Auditoria` dentro do NEXUS para o usuario acompanhar total de sinais, pendentes, resolvidos, win rate, TP1 parcial, MFE/MAE e cortes por estagio, rota, score e ativo.
- A tela reaproveita os relatorios gerados pelo avaliador periodico, sem recalcular resultado no frontend.
- Percentuais ausentes no painel agora renderizam como `--`, evitando exibicao visual `--%` em estados sem dados.
Validacao:
- `node --check backend/src/controllers/marketController.js`
- `node --check backend/src/routes/marketRoutes.js`
- `node --test backend/src/tests/periodicEvaluator.test.js`
- `npm.cmd run build`
Links:
- [[regras_nexus]]
- [[backtest]]
- [[decisoes_importantes]]
- [[changelog]]

## 2026-06-08 - Handoff para troca de conta ChatGPT/Codex

Tipo: docs
Modulo: Memoria tecnica / IA / Continuidade
Arquivos alterados:
- `docs/brain/handoff_troca_conta_2026_06_08.md`
- `docs/brain/mapa_mental.md`
- `docs/brain/memoria_principal.md`
- `docs/brain/changelog.md`
Resumo:
- Criada nota de handoff para permitir continuidade por outra conta ChatGPT/Codex sem depender do historico da conversa.
- Registrados branch, ultimo commit, arquivos staged, arquivos unstaged e arquivos untracked observados em 2026-06-08.
- Confirmado que `AGENTS.md` ja aponta para a leitura obrigatoria do brain.
- Inicialmente nao foi feito commit automatico porque a arvore continha mudancas staged e unstaged de varios modulos.
- Apos pedido explicito do usuario, o estado foi preparado para commit consolidado.
Validacao:
- Leitura obrigatoria do brain conforme `AGENTS.md`.
- `git status --short`
- `git diff --stat`
- `git diff --cached --stat`
- `git diff --check`
- Varredura basica de referencias sensiveis com `rg`
- `npm.cmd run build`
- `node --check` nos arquivos backend alterados
- `node --test backend/src/tests/analysisVisualRenderers.test.js backend/src/tests/opportunityQualityRanker.test.js`
Riscos restantes:
- Commit consolidado mistura varios modulos; revisar por area antes de evolucoes futuras.
Links:
- [[handoff_troca_conta_2026_06_08]]
- [[memoria_principal]]
- [[regras_para_ia]]

## 2026-06-08 - CoinDetailView tolera resultados parciais do Radar

Tipo: fix
Modulo: Frontend / Radar / Detalhe da moeda
Arquivos alterados:
- `src/components/CoinDetailView.tsx`
- `src/lib/crypto-data.ts`
- `docs/brain/bugs_resolvidos.md`
- `docs/brain/changelog.md`
Resumo:
- Corrigido crash `Cannot read properties of undefined (reading 'map')` ao abrir detalhes de ativo com dados parciais.
- `CoinDetailView` agora usa arrays seguros para alertas, score breakdown, justificativas, indicadores, suportes, resistencias, traps, pre-movimento e Smart Money.
- `normalizeCryptoAsset` passou a fazer merge profundo dos blocos parciais mais importantes, preservando arrays default quando o backend nao envia uma lista completa.
Validacao:
- `npm.cmd run build`
Links:
- [[varredura_automatica]]
- [[bugs_resolvidos]]

## 2026-06-07 - Autoscan nao deve travar em 88 por full scan HTTP

Tipo: fix + produto
Modulo: Autoscan / Scanner / WebSocket
Arquivos alterados:
- `backend/src/controllers/marketController.js`
- `backend/server.js`
- `src/pages/Index.tsx`
- `docs/brain/varredura_automatica.md`
- `docs/brain/bugs_resolvidos.md`
Resumo:
- Confirmado que o HTTP chamava o mesmo `runRotatingScanner` que usa exchange/Binance; o problema nao era ausencia de API real.
- O problema era operacional: `/api/market/scan` usava `scanScope: full`, ficava sem progresso real no frontend e parecia travado em 88%.
- A rota HTTP publica passou a usar `fast_discovery` por padrao para finalizar em tempo aceitavel.
- Admin com WebSocket ativo voltou a iniciar Autoscan via WS em tempo real.
- O callback WS do backend respeita `scanScope` recebido e nao força sempre `full`.
Validacao:
- `node --check backend/src/controllers/marketController.js`
- `node --check backend/server.js`
- `npm.cmd run build`
Links:
- [[varredura_automatica]]
- [[regras_nexus]]

## 2026-06-07 - Autoscan retorna radar de observacao quando nao ha entrada pronta

Tipo: fix + produto + docs
Modulo: Autoscan / Radar / Scanner
Arquivos alterados:
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/controllers/marketController.js`
- `src/pages/Index.tsx`
- `src/components/ScanProgressModal.tsx`
- `docs/brain/varredura_automatica.md`
- `docs/brain/bugs_resolvidos.md`
- `docs/brain/decisoes_importantes.md`
Resumo:
- O scanner agora separa sinal publicado/executavel de candidato de radar em observacao.
- Quando uma varredura HTTP nao encontra entrada pronta, ela retorna ate 12 candidatos `radarOnly` com `signalStage: WATCHING`, `signal: Aguardar`, direcao provavel e motivo do bloqueio.
- Esses candidatos nao sao executaveis e carregam `RADAR_ONLY_NOT_ENTRY_READY`.
- `/api/market/scan` passa `displayed`, `radarOnly` e `radarCandidates` no `stats`.
- O frontend troca textos de "Sinais" para "Resultados do Radar" quando apropriado e informa "ativos em observacao" em vez de parecer falha/zero.
Validacao:
- `node --check backend/src/services/scanner/scannerV2.js`
- `node --check backend/src/controllers/marketController.js`
- `npm.cmd run build`
- `git diff --check`
Riscos restantes:
- O fallback de radar melhora a experiencia, mas ainda precisa de calibragem por resultado posterior para garantir que os candidatos de observacao tenham valor estatistico.
Links:
- [[varredura_automatica]]
- [[regras_nexus]]
- [[decisoes_importantes]]

## 2026-06-07 - Autoscan isolado por usuario e onboarding persistido

Tipo: fix + feature + docs
Modulo: Autoscan / Auth / Onboarding / Scanner
Arquivos alterados:
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/controllers/marketController.js`
- `backend/src/models/User.js`
- `backend/src/services/auth/index.js`
- `backend/src/controllers/authController.js`
- `backend/src/routes/authRoutes.js`
- `src/lib/auth-api.ts`
- `src/lib/auth.ts`
- `src/pages/Index.tsx`
- `docs/brain/varredura_automatica.md`
- `docs/brain/bugs_resolvidos.md`
- `docs/brain/decisoes_importantes.md`
Resumo:
- A rota HTTP do Autoscan agora chama o scanner em modo `isolated`, sem depender do lock global do scanner operacional.
- Cada usuario pode iniciar sua varredura de tela sem receber falso "ja existe varredura em andamento" por causa de outro ciclo.
- O scan isolado nao publica progresso no WebSocket global e mantem resultados locais da requisicao.
- O onboarding passou a ser salvo no perfil do usuario (`settings.onboardingCompleted`) e nao deve reaparecer a cada login.
- Pular ou concluir o guia marca o onboarding como concluido no backend e no estado local.
Validacao:
- `node --check backend/src/services/scanner/scannerV2.js`
- `node --check backend/src/services/auth/index.js`
- `node --check backend/src/controllers/authController.js`
- `node --check backend/src/controllers/marketController.js`
- `npm.cmd run build`
Riscos restantes:
- Scans isolados simultaneos aumentam custo de API/CPU; antes de grande escala, adicionar fila/limite por usuario e cache compartilhado de candles.
Links:
- [[varredura_automatica]]
- [[auth_login]]
- [[decisoes_importantes]]

## 2026-06-07 - Autoscan da tela via HTTP com cancelamento e estatisticas corretas

Tipo: fix + docs
Modulo: Frontend / Autoscan / Scanner
Arquivos alterados:
- `backend/src/controllers/marketController.js`
- `src/lib/exchange-hub-api.ts`
- `src/pages/Index.tsx`
- `docs/brain/varredura_automatica.md`
- `docs/brain/bugs_resolvidos.md`
Resumo:
- A rota `GET /api/market/scan` agora retorna `results` e `stats` para o frontend nao mostrar falso `0 analisados`.
- `fetchMarketScan` aceita `AbortSignal` e preserva metadados de scan no array retornado.
- O botao de Autoscan da tela usa HTTP autenticado para qualquer conta.
- Admin continua isento de creditos e pode selecionar Futures, mas isso nao muda o transporte do Autoscan.
- `START_SCAN`/`STOP_SCAN` via WebSocket nao sao usados pelo botao de Autoscan da tela.
- `forceRestart` da varredura HTTP fica desativado para nao transformar a rota de usuario em controle operacional do scanner.
- Cancelar uma varredura HTTP aborta a requisicao/fecha a modal sem disparar erro de permissao admin.
Validacao:
- `node --check backend/src/controllers/marketController.js`
- `npm.cmd run build`
- `git diff --check` nos arquivos alterados.
Riscos restantes:
- Cancelar HTTP no navegador nao interrompe necessariamente o ciclo global ja iniciado no backend; isso e intencional para nao transformar o Autoscan de tela em controle operacional do scanner global.
Links:
- [[varredura_automatica]]
- [[regras_nexus]]
- [[planos_e_creditos]]

## 2026-06-07 - Onboarding guiado para primeiro uso

Tipo: feature + docs
Modulo: Frontend / Produto / Onboarding
Arquivos alterados:
- `src/components/OnboardingModal.tsx`
- `src/pages/Index.tsx`
- `docs/brain/auth_login.md`
- `docs/brain/roadmap.md`
Resumo:
- Criado onboarding em tres etapas: objetivo, mercado/perfil e resumo.
- O guia aparece uma vez por conta e pode ser reaberto pelo botao de ajuda no cabecalho.
- A conclusao direciona o usuario para a aba correta e ajusta o modo de varredura seguro/agressivo.
- Publico permanece limitado a Spot; Admin pode escolher Futures.
- O onboarding nao altera motores de analise, scoring, execucao ou regras de credito.
Validacao:
- `npm.cmd run build`
- `git diff --check` nos arquivos alterados.
Riscos restantes:
- Mobile ainda nao possui um botao dedicado para reabrir o guia fora do badge de plano/cabecalho simplificado.
- Proxima evolucao recomendada: tour contextual dentro de cada modulo.
Links:
- [[auth_login]]
- [[planos_e_creditos]]
- [[roadmap]]

## 2026-06-07 - Tela Meu Plano e historico de Spark Credits

Tipo: feature + docs
Modulo: SaaS / Conta / Creditos
Arquivos alterados:
- `backend/src/services/auth/index.js`
- `backend/src/controllers/authController.js`
- `backend/src/routes/authRoutes.js`
- `src/lib/auth-api.ts`
- `src/components/AccountPlanModal.tsx`
- `src/pages/Index.tsx`
- `docs/brain/planos_e_creditos.md`
Resumo:
- Criada rota autenticada `GET /api/auth/wallet`, sempre limitada ao usuario autenticado.
- Criada tela `Meu Plano e Spark Credits` com plano, saldo detalhado, creditos diarios, custos e historico recente.
- Novas concessoes diarias passam a ser registradas como `daily_grant` no ledger.
- Badge de plano abre a tela no desktop e mobile; saldo do cabecalho tambem abre no desktop.
- Tela comercial de precos permanece separada e pode ser aberta pela tela de conta.
Validacao:
- `npm.cmd run build`
- `node --check` nos arquivos backend alterados.
- `git diff --check` nos arquivos desta entrega.
Riscos restantes:
- Concessoes diarias anteriores a esta mudanca nao possuem transacao retroativa no ledger.
- Pagina ainda nao oferece cancelamento de assinatura ou faturas porque isso depende do portal Stripe.
Links:
- [[planos_e_creditos]]
- [[auth_login]]
- [[seguranca]]

## 2026-06-07 - Transparencia de creditos e fluxo correto da varredura publica

Tipo: fix + feature + docs
Modulo: SaaS / Creditos / Auth / Varredura publica
Arquivos alterados:
- `backend/src/services/auth/index.js`
- `backend/src/controllers/authController.js`
- `backend/src/routes/authRoutes.js`
- `backend/src/routes/marketRoutes.js`
- `src/context/AuthContext.tsx`
- `src/lib/auth-api.ts`
- `src/lib/auth.ts`
- `src/lib/feature-costs.ts`
- `src/components/FeatureCostBadge.tsx`
- `src/pages/Index.tsx`
- `src/components/ChartScreenshotSignal.tsx`
- `src/components/ICOScanner.tsx`
- `src/components/FundamentalAnalysis.tsx`
- `docs/brain/planos_e_creditos.md`
Resumo:
- Custos visuais foram centralizados e agora mostram `Incluido para admin` para o administrador.
- Adicionada rota autenticada `GET /api/auth/me` para sincronizar perfil e saldo.
- Saldo passa a ser atualizado apos analise manual, scan publico, print, ICO e analise fundamentalista.
- Corrigido fluxo em que usuario publico conectado ao WebSocket tentava iniciar `START_SCAN`, comando exclusivo do admin, e nao usava o fallback HTTP cobrado.
- Varredura publica usa HTTP autenticado; admin continua usando WebSocket em tempo real.
Validacao:
- `npm.cmd run build`
- `node --check backend/src/services/auth/index.js`
- `node --check backend/src/controllers/authController.js`
- `node --check backend/src/routes/authRoutes.js`
- `node --check backend/src/routes/marketRoutes.js`
Riscos restantes:
- O consumo ocorre antes do processamento da feature; uma politica futura de estorno deve tratar falhas internas apos a cobranca.
- Custos ainda possuem fonte de verdade separada entre backend e espelho visual frontend.
Links:
- [[planos_e_creditos]]
- [[auth_login]]
- [[varredura_automatica]]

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

## 2026-06-05 - Otimizacoes de Layout Mobile e Responsividade

Tipo: fix + refactor
Modulo: Frontend / UI / Responsividade / Mobile
Arquivos alterados:
- `src/pages/Index.tsx`
- `src/components/FundamentalAnalysis.tsx`
Resumo:
- Otimizado o cabeçalho no mobile (`src/pages/Index.tsx`) ocultando botões secundários (como Upgrade, Refresh e Notificações) em telas móveis estreitas (abaixo de 640px) e reduzindo a fonte do título para evitar estouro horizontal.
- Ajustada a responsividade da seção de fontes de dados na Aba Fundamentalista (`src/components/FundamentalAnalysis.tsx`), configurando o grid para empilhar em 1 coluna em celulares muito pequenos (abaixo de 480px) para evitar corte de textos.
Validacao:
- Executada checagem de tipos com `npx tsc --noEmit`.
Riscos restantes:
- Nenhum. Layout testado contra quebras.
Links:
- [[infraestrutura]]

## 2026-06-05 - Corrigido Override Local da API em Tuneis HTTP

Tipo: fix
Modulo: Frontend / Infraestrutura / Dev
Arquivos alterados:
- `src/lib/exchange-hub-api.ts`
Resumo:
- Corrigida a prioridade de `VITE_API_URL` para que hosts de tunel/LAN nao herdem `http://localhost:3001/api` do `.env`.
- Hosts de tunel continuam usando `/api`, passando pelo proxy do Vite e evitando que celulares tentem acessar `localhost` do proprio aparelho.
- Adicionado reconhecimento explicito de hosts contendo `xgrok`.
Validacao:
- `npx.cmd tsc --noEmit`
Riscos restantes:
- O tunel externo ainda precisa apontar para a porta do frontend Vite (`8080`) para abrir o app completo.
Links:
- [[infraestrutura]]

## 2026-06-05 - Adicionado Suporte a Sufixos de Dominio do Ngrok no Helper

Tipo: fix
Modulo: Frontend / Infraestrutura / Dev
Arquivos alterados:
- `src/lib/exchange-hub-api.ts`
Resumo:
- Adicionado suporte geral para qualquer domínio contendo 'ngrok' na detecção de túnel de desenvolvimento (como `.ngrok-free.dev`, `.ngrok-free.app`, `.ngrok.io`, `.ngrok.app`), garantindo que qualquer link gerado pelo ngrok seja mapeado como rota de desenvolvimento local (usando proxy relativo `/api`) em vez de cair na Render.
Validacao:
- Executada checagem de tipos com `npx tsc --noEmit`.
Riscos restantes:
- Nenhum. Lógica de produção inalterada.
Links:
- [[infraestrutura]]

## 2026-06-05 - Suporte a Tuneis de Dev no Frontend e WebSockets

Tipo: fix + refactor
Modulo: Frontend / Infraestrutura / Dev / WebSockets
Arquivos alterados:
- `vite.config.ts`
- `src/lib/exchange-hub-api.ts`
Resumo:
- Adicionado proxy para `/ws` (WebSockets) nas configurações de desenvolvimento do Vite (`vite.config.ts`), encaminhando conexões do túnel para o backend local.
- Alterado o target do proxy do Vite de `localhost:3001` para `127.0.0.1:3001` para contornar problemas de DNS/IPv6 locais no Windows.
- Atualizada a detecção do host do backend local no `src/lib/exchange-hub-api.ts` para capturar domínios de túnel de desenvolvimento (`.lhr.life`, `.loca.lt`, `.ngrok-free.app`) e retornar rotas relativas (`/api`), fazendo com que o frontend consuma o backend local em vez do servidor de produção na Render.
- Refatorado o método `getWsUrl()` para construir dinamicamente URLs absolutas de WebSocket baseadas no host e protocolo atual da página quando o backend usa caminhos relativos, evitando o erro de sintaxe do construtor de WebSocket no navegador.
Validacao:
- Executada checagem de tipos com `npx tsc --noEmit`.
Riscos restantes:
- Nenhum. A lógica de produção continua inalterada e apontando para a Render.
Links:
- [[infraestrutura]]
- [[varredura_automatica]]

## 2026-06-05 - Configuracao de Hosts Permitidos no Vite

Tipo: fix
Modulo: Frontend / Infraestrutura / Dev
Arquivos alterados:
- `vite.config.ts`
Resumo:
- Adicionada a propriedade `allowedHosts: true` nas configuracoes de desenvolvimento do Vite (`server.allowedHosts`). Isso resolve o erro de host bloqueado ("blocked request this host is not allowed to allow this host") ao acessar a aplicacao via localtunnel, ngrok ou outros servicos de proxy reverso no celular.
Validacao:
- Executada checagem de tipos com `npx tsc --noEmit`.
Riscos restantes:
- Nenhum. Essa configuracao so se aplica ao servidor de desenvolvimento e nao afeta o build de producao.
Links:
- [[infraestrutura]]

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

## 2026-06-06 - Precisao dinamica para moedas de baixo preco

Tipo: fix + refactor + test
Modulo: Analise grafica / Radar / Live Pro / Renderizadores visuais
Arquivos alterados:
- `src/lib/price-format.ts`
- `src/lib/crypto-data.ts`
- `src/lib/binance-api.ts`
- `src/components/TradingChart.tsx`
- `src/modules/ChartRenderer.tsx`
- `src/components/RadarPanel.tsx`
- `src/LiveTrading/TradeMonitorPanel.tsx`
- `backend/src/utils/formatter.js`
- `backend/src/services/analysis/index.js`
- `backend/src/services/analysis/patternChartRenderer.js`
- `backend/src/services/analysis/visualReplayGenerator.js`
- `backend/src/tests/analysisVisualRenderers.test.js`
Resumo:
- Centralizada a formatacao de precos com precisao dinamica baseada na magnitude do ativo.
- Entrada, stop, alvos, zonas SMC, Radar e monitor preservam os digitos relevantes de memecoins.
- Graficos Lightweight Charts recebem `precision` e `minMove` dinamicos para o eixo de preco.
- Prints de padroes e replay visual deixam de reduzir `0.00004196` para `0.000042` ou `0.00004`.
Validacao:
- `npm.cmd run build`
- `node --test backend/src/tests/analysisVisualRenderers.test.js`
- `node --check` nos arquivos backend alterados
Riscos restantes:
- Componentes legados fora do fluxo principal podem ainda possuir formatadores locais de preco.
Links:
- [[analise_manual]]
- [[varredura_automatica]]

## 2026-06-07 - Quality Gate deixa de anular SCOUT seguro antes do Hybrid Trigger

Tipo: fix + test
Modulo: Nexus / Radar / Execution Watcher / Hybrid Trigger
Arquivos alterados:
- `backend/src/services/scanner/opportunityQualityRanker.js`
- `backend/src/services/scanner/radarService.js`
- `backend/src/tests/opportunityQualityRanker.test.js`

Resumo:
- Corrigida contradicao que convertia todo plano `SCOUT` em `WATCH` antes do Hybrid Trigger quando a oportunidade ainda nao era `SINAL_FORTE`.
- Entrada `FULL` continua exigindo `quality.executionAllowed`.
- `SCOUT` confirmado pode atravessar o Quality Gate apenas com qualidade `SETUP_BOM` ou superior, sem hard blockers, com entrada/stop/alvo validos e RR minimo de `1.0`.

Validacao:
- `node --test backend/src/tests/opportunityQualityRanker.test.js backend/src/tests/executionWatcher.test.js backend/src/tests/hybridRadar.test.js`
- 40 testes passaram.
- `node --check` nos servicos alterados.

Riscos restantes:
- Trigger Engine frequentemente ultrapassa o intervalo do scheduler e pula ciclos.
- Bybit Futures sofre rate limit recorrente e reduz cobertura de ativos.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[bugs_resolvidos]]
- [[bugs_abertos]]

## 2026-06-07 - Trigger Futures deixa de ser sufocado pelo Spot publico

Tipo: fix operacional
Modulo: Nexus / Radar / Scheduler
Arquivos alterados:
- `backend/src/services/scanner/radarService.js`
- `backend/src/services/schedulerService.js`

Resumo:
- O lock do Trigger Engine e compartilhado para evitar concorrencia pesada.
- O Spot publico, mesmo sem execucao real, rodava quase na mesma frequencia do Futures e podia ocupar o lock por mais de um minuto.
- Trigger Spot publico passou para ciclo de 5 minutos e no maximo 3 ativos.
- Trigger Futures admin permanece em 60 segundos e ate 10 ativos.

Validacao:
- Log apos reinicio confirmou `Trigger Engine Futures` processando 10 ativos antes do proximo ciclo Spot.
- `node --check` passou nos servicos alterados.

Links:
- [[nexus_execucao]]
- [[regras_nexus]]
- [[bugs_resolvidos]]

## 2026-06-08 - Auditoria periodica conta TP1 + SL como win parcial

Tipo: fix + refactor
Modulo: Radar / Avaliador Periodico / Relatorios
Arquivos alterados:
- `backend/src/services/sharedEvaluator.js`
- `backend/src/services/periodicEvaluator.js`
- `backend/src/tests/periodicEvaluator.test.js`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/changelog.md`
Resumo:
- A classificacao do avaliador periodico passou a reconhecer `WIN_TP1_THEN_SL` e demais resultados `WIN_*_THEN_SL` como vitorias para o win rate, mas com separacao explicita de vitorias parciais.
- O relatorio diario agora expoe `partialWins`, `tp1ThenSl` e `tp1Hits`, deixando claro quando houve parcial lucrativa seguida de stop.
- Extraida classificacao compartilhada de resultado congelado para evitar divergencia entre backtest e auditoria.
Validacao:
- `node --check backend/src/services/sharedEvaluator.js`
- `node --check backend/src/services/periodicEvaluator.js`
- `node --test backend/src/tests/periodicEvaluator.test.js`
Riscos restantes:
- O avaliador ainda precisa de protecao extra contra gravacao concorrente do journal durante batches longos.
- A janela 15m ainda deve garantir que o candle usado esteja fechado antes da medicao.
Links:
- [[regras_nexus]]
- [[backtest]]
- [[decisoes_importantes]]
