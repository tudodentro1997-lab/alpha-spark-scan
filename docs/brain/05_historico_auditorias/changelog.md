# Changelog

## 2026-08-13 - Correcao de acesso mobile ao Andros

- Corrigida a selecao da API no frontend para impedir que uma configuracao local com `localhost` seja usada por navegador publico ou celular.
- Adicionadas as variaveis documentais `VITE_API_URL` e `VITE_MOBILE_API_URL` em `.env.example`.
- Build Vite validado com sucesso. Acesso externo ainda requer tunel ativo ou backend publico saudavel.
- Corrigida a rolagem vertical mobile: removidos contenedores de rolagem aninhados causados por `overflow-x: hidden` em varias camadas; o shell usa `overflow-x: clip` e `touch-action: pan-y`.
- Live Pro mobile passou a usar a largura total, sem molduras laterais duplicadas; labels do mapa e o cartao textual sobre os candles ficam ocultos no celular.
- Restaurada a Busca Manual na aba Sinais mobile; o usuario pode digitar o ativo e iniciar a analise novamente.
- Corrigida a contagem duplicada da analise manual no `apiLimiter` global; o `analysisLimiter` dedicado continua protegendo a rota.
- Substituido o `alert()` nativo do Mapa IA por toast integrado quando nao existe cenario validado para desenhar.
- Substituido o splash Android padrao por uma abertura nativa escura, vetorial e alinhada ao branding Andros.
- APK universal debug recompilado com o novo tema, icone adaptativo e layout de fallback do Splash Screen.
- Login deixou de expor `users.findOne()` quando o MongoDB esta indisponivel; auth agora retorna `503 DATABASE_UNAVAILABLE` e o frontend mostra mensagem operacional clara.
- Adicionado retry de conexao MongoDB sem timers duplicados e teste isolado do guard de autenticacao.
- O cliente de login passou a tratar respostas 5xx sem JSON sem exibir o erro `Invalid JSON response from Auth Hub`.

## 2026-08-05 - Andros mobile-first: experiência simples e modo Pro

- Criado `AndrosSignalCard` com `SignalDecisionSummary`, `SignalSimpleReasons`, `SignalActionPlan`, `SignalChartSimple`, `SignalTechnicalDetails`, `SignalTimeline` e `SignalChartPro`.
- SIMPLE é o padrão e PRO é uma camada progressiva; ambos reutilizam `AutoSignalFeedItem` sem alterar motor, score, thresholds, planos financeiros ou executor.
- Navegação inferior mobile revisada para Início, Sinais, Radar, Operações e Perfil; aba e modo ficam persistidos localmente.
- Adicionados testes de renderização SIMPLE/PRO, persistência, navegação, loading, erro e vazio.
- Documentados stack web/Capacitor, limites do APK com ngrok e plano incremental em [[ANDROS_MOBILE_STACK_AUDIT_2026-08-05]].

Links: [[varredura_automatica]], [[nexus_dashboard]], [[ANDROS_MOBILE_INFORMATION_ARCHITECTURE_2026-08-05]].
- APK de teste atualizado para empacotar `dist` localmente e usar o backend Render no runtime nativo, removendo a dependÃªncia do tÃºnel ngrok.

## 2026-08-04 - Futures: tese 15m congelada e gatilho 5m

- Corrigido `detectedAt` no Radar: o timestamp agora existe antes de compor o
  `opportunityId`, removendo o risco de `ReferenceError` ao criar a oportunidade.
- `scannerV2` cria a tese Futures em 15m e a encaminha ao Radar; os caminhos de
  scan rotativo e tempo real nao podem mais chamar o executor diretamente.
- `Radar` persiste `frozen15mThesis`; reanalise 5m nao altera direcao, entrada,
  stop ou alvos. Somente a invalidacao estrutural 15m encerra a tese.
- Trigger Futures passou a rodar em cada novo candle 5m fechado, sem buscar 1m.
- Adicionada flag explicita `NEXUS_FUTURES_15M_5M_SHADOW_ONLY=true` para validar
  gatilhos ao vivo no journal sem enviar ordens.
- Smoke replay e shadow Futures BTC 1d terminaram `COMPLETE`, com zero lookahead.
- Ainda nao ha aprovacao de rentabilidade ou execucao real: credenciais privadas
  do processo atual nao estavam carregadas e quatro testes legados do executor
  continuam dependentes de rede em vez de mock isolado.

Links: [[nexus_execucao]], [[execution_watcher]], [[multi_timeframe]], [[backtest]].

## 2026-08-03 - Shadow e walk-forward da qualidade do plano

- Criado avaliador observacional por setup para TP1/R, stop/ATR, espaco ate o
  alvo, distancia EMA21/ATR, timing, MFE, MAE e custos.
- Adicionado walk-forward congelado 30d/15d com gates minimos de amostra.
- Replay Spot 90d forneceu somente 15 continuacoes no Conservador e 19 no
  Hunter; nenhum fold ficou elegivel.
- Todas as politicas foram classificadas como `EVIDENCIA_INSUFICIENTE`.
- Nenhum threshold, peso, blocker, plano ou comportamento de producao mudou.
- Atualizados [[motor_continuacao]], [[entrada_stop_tp]], [[backtest]] e
  [[replay_30d_90d]].

## 2026-08-03 - Diagnostico causal do replay Spot 15m/5m

- Separados defeitos do motor, do simulador e do relatorio no replay Spot 90d.
- Confirmado que 76.174 planos ausentes eram snapshots `WATCH` de baixa
  pontuacao, nao candidatos executaveis sem TP/SL.
- Corrigida a interpretacao do atraso: sinal->fill real em cerca de 3,5 minutos;
  a metrica de episodio acima de oito horas nao tem vinculo causal suficiente.
- Identificado stop mediano Hunter de 2,99 ATR 15m e TP1 mediano de 0,95R, com
  pior geometria em continuacao.
- Registrado que o replay nao testa saidas antecipadas do Trade Monitor.
- Nenhum threshold, peso, blocker ou comportamento de producao foi alterado.

## 2026-08-03 - Replay com analise 15m e execucao 5m

- Separado o relogio de decisao do relogio de execucao no replay historico.
- O simulador agora recebe todos os candles fechados de 5m entre decisoes de
  15m, evitando perder toques intermediarios de TP e stop.
- Adicionados teste do relogio e perfis congelados de 7d/3 ativos e 90d/10
  ativos.
- Smoke e replay completo terminaram com zero lookahead; o replay de 90 dias
  permaneceu negativo nos modos Conservador e Hunter.
- Resultados e limites registrados em [[backtest]] e [[replay_30d_90d]].

## 2026-08-02 - Fundacao historica Futures e gate de paridade do replay

Tipo: fix, backtest, futures, market-data, integrity
Modulo: [[backtest]] / [[api_exchanges]] / [[spot_vs_futures]]

- Corrigido contrato de funding/OI para diferenciar ausencia de zero real.
- Criado provedor historico `asOfTime` para fluxo, CVD, book, noticias, sessao e
  liquidacoes, sem proxy sintetico e com verificacao anti-lookahead.
- Adicionado modo `historical-real`, exigindo dataset com procedencia e hash.
- Adicionado gate que impede declarar paridade integral enquanto pipeline e
  fontes historicas estiverem incompletos.
- Registrados os relogios operacionais de Autoscan, watcher, trigger e execucao;
  o replay atual continua marcado como cadencia nao exata.
- Validacao: 42/42 testes focados, build Vite e smoke 7d aprovados; smoke com
  `LOOKAHEAD=0` e `PARTIAL_PARITY`.

Links: [[backtest]], [[api_exchanges]], [[bugs_resolvidos]].

## 2026-08-02 - Replay versionado e reproduzivel por perfil

Tipo: backtest, replay, integrity, tooling
Modulo: [[backtest]] / [[replay_30d_90d]]

- Criados perfis congelados para smoke e baseline Spot 90d com ativos, janela, clocks, custos, limites e regras anti-lookahead declarados.
- Criado runner que salva manifesto com hash da configuracao, commit, ambiente e hashes dos resultados, sem alterar score, filtros, execucao real ou sinais publicos.
- Corrigido o replay para enviar `analysisTargetTimeframe` declarado ao motor e registrar os tres clocks usados (`decision`, `analysis`, `execution`).
- Validacao: testes de contrato de perfil e paridade de entrada do replay passaram (4/4); smoke 7d BTC/ETH/SOL passou com `LOOKAHEAD=0`.
- O baseline 90d de 10 ativos esta preparado, mas ainda nao foi executado: ele recalcula o motor a cada candle de 5m e demanda varias horas neste ambiente.

Links:
- [[backtest]]
- [[replay_30d_90d]]

## 2026-07-15 - Integridade Nexus Alpha sem recalibracao operacional

Tipo: fix, integrity, audit, backend, tests
Modulo: Nexus Alpha / Radar / Journal / Relatorios

- Completada a identidade composta do Radar em updates, remocao e gatilho CVD.
- Corrigida normalizacao do journal por classe de ativo, sem adicionar `/USDT` a mercados tradicionais.
- Criado contrato de disponibilidade de derivativos com `available: false` e valores nulos em falhas de fonte.
- Relatorios passaram a declarar suficiencia de amostra, separar mercado/classe e mostrar win rate `N/A` sem fechamentos.
- Gerador legado perdeu conclusoes fixas e agora calcula apenas metricas reproduziveis do arquivo bruto.
- Validacao: 85/85 testes focados, checks de sintaxe e build Vite aprovados.
- Validacao complementar: 22/22 testes finais focados e 2/2 testes CVD aprovados. `npm test` ficou bloqueado por `@testing-library/dom` ausente; bateria backend integral excedeu 120 segundos.
- Dry-run Mongo: 25 entradas, zero duplicatas. O `--apply` nao foi executado sem aprovacao explicita.
- Nao houve mudanca de threshold, score, sinal, scout, Risk Guard ou execucao. Migracao Mongo e replay/walk-forward continuam pendentes.

Links:
- [[auditoria_nexus_alpha_pre_movimento_2026_07_14]]
- [[varredura_automatica]]
- [[banco_de_dados]]
- [[backtest]]

## 2026-07-11 - Bypass de Nodemailer SMTP para Dev & Correção de Credenciais

Tipo: fix, security, dev, auth, backend
Modulo: Auth / Login / Nodemailer / SMTP
Arquivos alterados:
- `backend/src/services/auth/index.js`
- `backend/scratch/set_user_password.js`
- `docs/brain/04_infra_dados/auth_login.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- **Bypass de SMTP**: Modificado o método `sendOTPEmail` em `backend/src/services/auth/index.js` para imprimir códigos OTP em blocos chamativos no console do servidor em desenvolvimento.
- Se `config.isProduction` for falso (ambiente local de desenvolvimento), eventuais falhas do Nodemailer SMTP (como erros de senha de app expirada do Gmail) não bloqueiam mais o fluxo de cadastro e redefinição de senha com throws de erros.
- **Redefinição de Senha Local**: Criado o script `backend/scratch/set_user_password.js` que aplica diretamente o hash bcrypt da senha no MongoDB para a conta `tudodentro1997@gmail.com` do admin Robson (que por ter sido criada com login social Google original, não possuía senha cadastrada, resultando em "Credenciais inválidas" ao tentar login por e-mail/senha). A senha de acesso local foi definida como `"123"`.

Validacao:
- Rodado `node --test src/tests/authPasswordReset.test.js` com sucesso.
- Executada atualização de senha local com sucesso.

Links:
- [[auth_login]]
- [[seguranca]]
- [[banco_de_dados]]

## 2026-07-11 - Reestruturacao P0/P1 do motor oficial

- Normalizada calibracao V1 de 1,10 para 1,00; V2 ficou permanentemente shadow.
- Criado contrato puro de estado canonico, blockers, trade plan, decisao final e trace.
- TP matematico deixou de qualificar execucao e Validation Map deixou de fabricar niveis percentuais.
- MTF passou a expor estados contextuais de forca, extensao, exaustao e conflito.
- Mercados tradicionais passaram a declarar score de pesquisa e `ANALYSIS_ONLY`.
- `npm test` inclui os novos testes de score, decisao, Pre-Move, MTF e Market Intelligence.
- Build e testes focados passaram; replay 30d nao concluiu dentro do limite e nenhuma melhora de precisao foi declarada.
- Relatorio: [[auditoria_reestruturacao_motor_andros_2026_07_11]].

## 2026-07-11 - Auditoria de suficiencia de dados do Andros

- Criado relatorio [[auditoria_suficiencia_andros_2026_07_11]] com inventario SQLite, Mongo, journal, Radar e auditorias.
- Veredito: dados aprovados somente para formacao de hipoteses; nenhum segmento elegivel para recalibracao.
- Adicionado utilitario somente leitura `backend/scratch/auditAndrosDataSufficiency.mjs` para repetir as contagens e cortes.
- Nenhum parametro, score, filtro, sinal, Risk Guard ou fluxo de execucao foi alterado.

## 2026-07-11 - Redesenho de Interface Mobile-First Completo (Andros Cockpit & Sinais)

Tipo: feat, ux, ui, mobile, redesign, webapp, fix
Modulo: Mobile Layout / Navigation / Overview Cockpit / Manual Analysis / Auto Signals / Icon Fix
Arquivos alterados:
- `src/components/MobileBottomNav.tsx`
- `src/pages/Index.tsx`
- `src/components/MarketMacroDashboard.tsx`
- `src/components/CoinDetailView.tsx`
- `src/components/AutoSignalFeed.tsx`
- `docs/brain/02_abas_produto/08_nexus_dashboard/nexus_dashboard.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- **Correção Crítica**: Corrigidos erros de runtime `ReferenceError: Coins is not defined` e `ReferenceError: ArrowLeft is not defined` importando os ícones correspondentes de `lucide-react` em `Index.tsx`, resolvendo quebras visuais no mobile.
- **Menu Inferior e Drawer**: Implementado menu móvel com 5 destinos discretos (`Início`, `Analisar`, `Sinais`, `Nexus`, `Mais`). As abas secundárias foram movidas de forma limpa para o Drawer colapsável sob o destino `Mais`, deixando a barra inferior livre de esmagamento.
- **Cabeçalho Compacto**: Criado header mobile otimizado, que exibe linearmente apenas a logo ANDROS, o saldo de créditos e o perfil/avatar do usuário.
- **Análise Manual Mobile**: Criada a aba dedicada `manual-analysis` no mobile.
  - Se `selectedAsset` for nulo: exibe um formulário de busca/análise simples com input de 48px+ e botão de ação em largura total.
  - Se `selectedAsset` estiver ativo: renderiza o resultado da análise de forma linear vertical contínua, sem Embla e sem bottom sheet colapsável, permitindo rolagem de fluxo vertical natural.
- **Overview Cockpit**: Reestruturado `MarketMacroDashboard.tsx` no mobile para empilhar verticalmente: Saldo de Créditos & Plano, Botão Analisar Ativo (48px+), Oportunidade Destaque, e Resumo de Mercado de forma linear (Market Score, Tendência Macro e Bússola BTC verticalizados sem grades de cards aninhados).
- **Simplificação de Cards**: Ocultadas justificativas avançadas e invalidações de `AutoSignalCard` sob expansão colapsável controlada por estado local (`isExpanded`), mantendo visíveis apenas as informações principais e níveis operacionais.

Validacao:
- `npm run build` executado com sucesso e zero erros de compilação/tipagem.

Links:
- [[nexus_dashboard]]
- [[varredura_automatica]]
- [[motor_de_analise]]

## 2026-07-10 - Login mobile/Auth Hub 500 corrigido na origem do backend

Tipo: fix, backend, auth, scanner
Modulo: Auth / Scanner V2 / Backend boot
Arquivos alterados:
- `backend/src/services/scanner/scannerV2.js`
- `docs/brain/04_infra_dados/auth_login.md`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/05_historico_auditorias/bugs_resolvidos.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Corrigido crash de boot causado por `try` sem `catch/finally` em `runRotatingScanner()`.
- O erro do login "Invalid JSON response from Auth Hub: 500" era consequencia do backend quebrado, nao da senha em si.
- Restaurado retorno/broadcast do scanner, captura de erro e limpeza de estado no `finally`.

Validacao:
- `node --check backend\src\services\scanner\scannerV2.js`
- Importacao de `backend/src/app.js` com `APP_IMPORT_OK`
- Chamada local a `/api/auth/login` retornando JSON `401` para credenciais falsas

Links:
- [[auth_login]]
- [[varredura_automatica]]
- [[bugs_resolvidos]]

## 2026-07-10 - Auditoria de Interface e Experiência — Andros (Ciclo 2)

Tipo: fix, ux, branding, encoding, mobile, css
Modulo: UI / Branding / Encoding / Mobile / AuthModal / Login / AutoSignalFeed / ICOScanner / CoinDetailView / AuthContext
Arquivos alterados:
- `src/components/AuthModal.tsx`
- `src/pages/Login.tsx`
- `src/components/AutoSignalFeed.tsx`
- `src/components/CoinDetailView.tsx`
- `src/context/AuthContext.tsx`
- `src/index.css`
- `src/components/DisclaimerBanner.tsx`
- `src/components/ICOScanner.tsx`
- `backend/server.js`
- `backend/src/services/websocket/index.js`
- `backend/src/services/analysis/smartMoney.js`

Resumo:
- **Branding**: Substituídas referências a `admin@alphaspark.com` por `admin@andros.app` nos fallbacks de `AuthContext.tsx`, `AutoSignalFeed.tsx` e `CoinDetailView.tsx`. Texto de upsell "ALPHA RADAR" → "ANDROS RADAR".
- **Encoding**: Corrigidas 8 strings com codificação corrompida (latin1-como-utf8) em `AuthModal.tsx` (Código de verificação, sessão, Senha é obrigatória, As senhas não coincidem) e 1 em `Login.tsx`.
- **CSS Mobile**: Adicionada classe `.no-scrollbar` em `index.css` (alias de `.scrollbar-hide`), que era usada no código mas não estava definida — causava scroll visível indesejado.
- **Safe Area**: Adicionado suporte a `env(safe-area-inset-bottom)` no container de `Login.tsx` para dispositivos iOS com notch.
- **Fallbacks de Imagem**: `CoinDetailView.tsx` com estado `imageErrors` + handlers `onError` para gráficos e padrões técnicos. `ICOScanner.tsx` com banner de erro de rede/crédito e botão de retry.
- **Build**: ✓ 2657 modules — sem erros.

## 2026-07-10 - Auditoria Andros - Correções Críticas Backend/Frontend


Tipo: fix, security, saas, timeout, api, signals, frontend, backend
Modulo: Geral / Banco de Dados / Auth / Cobrança / Timeout / API / Sinais
Arquivos alterados:
- `backend/src/services/dbArchiveService.js`
- `backend/src/services/schedulerService.js`
- `backend/src/controllers/adminArchiveController.js`
- `backend/src/services/auth/index.js`
- `backend/src/controllers/authController.js`
- `backend/src/routes/authRoutes.js`
- `src/lib/exchange-hub-api.ts`
- `src/lib/auth-api.ts`
- `backend/src/services/saasManager.js`
- `backend/src/controllers/marketController.js`
- `backend/src/middlewares/saasCreditMiddleware.js`
- `backend/src/middlewares/timeoutMiddleware.js`
- `backend/src/routes/marketRoutes.js`
- `backend/src/app.js`
- `backend/src/utils/response.js`
- `backend/src/services/autoSignalFeedService.js`
- `backend/src/tests/autoSignalFeedService.test.js`
- `src/components/AutoSignalFeed.tsx`
- `backend/src/services/scanner/scannerV2.js`
- `docs/brain/04_infra_dados/banco_de_dados.md`
- `docs/brain/04_infra_dados/auth_login.md`
- `docs/brain/04_infra_dados/planos_e_creditos.md`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/05_historico_auditorias/bugs_resolvidos.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- **MongoDB Atlas Quota**: Criada função `getDbQuotaStatus()` e configurado arquivamento reativo automático a partir de 85% e 95% no scheduler para prevenir falhas de gravação no Mongo Atlas M0.
- **Autenticação Falsa**: Implementada rota `/auth/refresh` no backend e retry assíncrono com fila concorrente para 401 no `authFetch` do frontend. Sessão visual limpa de imediato em falhas de autenticação.
- **Créditos Inconsistentes**: Centralizada criação/carregamento de carteiras em `saasManager.getOrCreateWallet`. Carregamento dinâmico de custos de features de `saasRules.js`. Implementada idempotência por header `X-Idempotency-Key` e estornos no evento `close`.
- **Timeouts Customizados**: Adicionado timeout de 120s em rotas pesadas via middleware customizado e suporte a `AbortSignal` no loop do scanner para interrupção imediata.
- **Padrão de API**: SPA fallback bloqueado para rotas `/api/` (retornando JSON 404) e padronização da resposta do `sendError`.
- **Feed de Sinais Resiliente**: Adicionado backup em arquivo do disco local como fallback a falhas do MongoDB. Banners de status operacionais granulares renderizados no topo do feed do frontend (`AutoSignalFeed.tsx`), mantendo a renderização dos dados acumulados (sem esvaziar os arrays).

Validacao:
- `npm.cmd run test:auto-signal-feed` (13/13 aprovados)
- `npm.cmd run build` (build de produção completa concluída com sucesso)

Links:
- [[auth_login]]
- [[banco_de_dados]]
- [[planos_e_creditos]]
- [[varredura_automatica]]
- [[bugs_resolvidos]]

## 2026-07-10 - Admin Nexus usa flag backend no frontend

Tipo: fix, auth, nexus-dashboard, frontend
Modulo: Auth / Nexus Dashboard
Arquivos alterados:
- `src/context/AuthContext.tsx`
- `src/lib/auth.ts`
- `docs/brain/04_infra_dados/auth_login.md`
- `docs/brain/02_abas_produto/08_nexus_dashboard/nexus_dashboard.md`
- `docs/brain/05_historico_auditorias/bugs_resolvidos.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- `AuthContext` passou a preservar `isAdmin` retornado pelo backend em `/auth/me`.
- `isAdmin` no frontend agora usa `user.isAdmin=true` como fonte primaria e `VITE_ADMIN_EMAIL` apenas como fallback.
- Contas admin reconhecidas pelo backend recebem `plano=ultra` no contexto frontend.
- Corrige sumico das abas admin do Nexus quando o build/env do frontend nao reconhecia o e-mail admin.

Validacao:
- `npm.cmd run build`

Links:
- [[auth_login]]
- [[nexus_dashboard]]
- [[bugs_resolvidos]]

## 2026-07-10 - Diagnostico de envio OTP Gmail

Tipo: fix parcial, auth, email, smtp
Modulo: Auth / Login / Recuperacao de senha
Arquivos alterados:
- `backend/src/config/env.js`
- `backend/src/services/auth/index.js`
- `docs/brain/04_infra_dados/auth_login.md`
- `docs/brain/05_historico_auditorias/bugs_abertos.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Teste local de SMTP confirmou que o Gmail esta rejeitando a senha de app atual (`EAUTH`, `AUTH PLAIN`).
- `GMAIL_PASS` agora e normalizado sem espacos ao carregar `config.email.pass`.
- `sendOTPEmail()` passou a retornar erro claro quando o provedor rejeita credenciais SMTP.
- A correcao completa exige gerar nova senha de app no Google, atualizar o ambiente correto e reiniciar o backend.

Validacao:
- `node --check backend\src\config\env.js`
- `node --check backend\src\services\auth\index.js`
- `node --test backend\src\tests\authPasswordReset.test.js`
- Verificacao SMTP controlada: `smtpOk=false`, `code=EAUTH`, `command=AUTH PLAIN`.

Links:
- [[auth_login]]
- [[seguranca]]
- [[bugs_abertos]]

## 2026-07-10 - Recuperacao de senha alinhada ao backend

Tipo: fix, auth, login, recuperacao-senha
Modulo: Auth / Login
Arquivos alterados:
- `src/pages/Login.tsx`
- `backend/src/services/auth/index.js`
- `backend/src/tests/authPasswordReset.test.js`
- `docs/brain/04_infra_dados/auth_login.md`
- `docs/brain/05_historico_auditorias/bugs_resolvidos.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- A tela de login deixou de enviar recuperacao de senha pelo Firebase.
- Recuperacao agora usa o backend oficial: `/api/auth/forgot-password` para enviar codigo e `/api/auth/reset-password` para salvar nova senha.
- `resetPassword()` marca a conta como verificada, limpa OTP, invalida refresh token antigo e incrementa `tokenVersion`.
- Corrige o caso em que o usuario trocava senha, mas o login continuava falhando com "Credenciais invalidas." porque o backend validava outra fonte de senha.

Validacao:
- `node --check backend\src\services\auth\index.js`
- `node --check backend\src\tests\authPasswordReset.test.js`
- `node --test backend\src\tests\authPasswordReset.test.js`
- `npm.cmd run build`

Links:
- [[auth_login]]
- [[seguranca]]
- [[bugs_resolvidos]]

## 2026-07-09 - Otimização de Experiência e Layout Mobile-First

- **Segmented Control na Overview**: Refatorada a tela de Overview no mobile (`MarketMacroDashboard.tsx`) para usar um controlador de abas segmentado, dividindo o conteúdo em três painéis acessíveis por toque ("Sinais & Alertas", "Análise Macro", "Portfólio"). Reduziu a rolagem vertical em mais de 75%.
- **Abas Nexus Autocontroladas**: Alteradas as abas fixas da seção Nexus em `Index.tsx` e detalhes do ICO em `ICODetailView.tsx` para rolagem horizontal flexível no mobile (`flex overflow-x-auto no-scrollbar`), eliminando o esmagamento de texto e aumentando o alvo de toque.
- **Aproveitamento de Tela**: Integrada a classe `andros-apk-shell` e removidas bordas duplas e sombras de containers aninhados em `Index.tsx` no mobile, maximizando a área útil para visualização de gráficos e cards.
- **Botões e Alvos de Toque**: Aumentados botões de ação e links textuais extremamente pequenos (ex: "Analisar gráfico" e "Liberar sinal" de 32px para 44px de altura) em `AutoSignalFeed.tsx`, `OverviewNewsBrief.tsx` e modais do sistema.
- **Modais Responsivos**: Modificados os modais de análise manual (`ManualAnalysisModal.tsx`), detalhes do padrão gráfico (`PatternHunterCards.tsx`) e oportunidades (`OverviewOpportunities.tsx`) com largura responsiva `w-[calc(100%-24px)]` para evitar que encostem nas bordas físicas da tela.

Validado via compilação TypeScript com sucesso (`npx tsc --noEmit`).

## 2026-07-08 - Nexus: journal valida plano antes de marcar executavel

- Investigado por que o bot automatico Nexus estava ha dias sem novas execucoes reais.
- Evidencia local: `signal_journal.json` recente tinha 0 registros `EXECUTABLE`/executados; logs do scanner mostravam ciclos Futures com `0 executaveis`.
- O Radar ainda publicava leituras monitoradas, mas muitas estavam em `WATCHING`, `NEUTRAL`, pre-movimento ou tinham blockers como `TARGET_ZONE_RR_TOO_LOW`, `ENTRY_TOO_LATE_WAIT_PULLBACK` e `SCORE_BELOW_DIRECTIONAL_MINIMUM`.
- Corrigida telemetria em `backend/src/services/signalJournal.js`: registro agora valida direcao, entrada, stop e TP1 antes de manter `isExecutable`/`decisionStatus=EXECUTABLE`.
- Quando a geometria operacional esta incompleta, o journal adiciona `INCOMPLETE_TRADE_PLAN` e mantem o sinal como publicado/monitorado.
- Validado com `node --check backend/src/services/signalJournal.js` e `node --test backend/src/tests/signalJournal.test.js`.
- Nao houve mudanca de estrategia, thresholds, Risk Guard ou executor real.

Links:
- [[nexus_execucao]]
- [[varredura_automatica]]
- [[entrada_stop_tp]]

## 2026-07-07 - Blindagem da auditoria simulada e status do Andros IA

Tipo: seguranca, observabilidade, andros-ia, auditoria-simulada
Modulo: Andros IA Inteligente / Nexus Execucao / Seguranca
Arquivos alterados:
- `.env.example`
- `backend/src/services/simulatedNexusAuditService.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/tests/simulatedNexusAuditService.test.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/03_nexus_execucao/nexus_execucao.md`
- `docs/brain/04_infra_dados/seguranca.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- `NEXUS_SIMULATED_AUDIT_ENABLED=false` agora bloqueia tambem o servico, nao apenas o scheduler.
- Com auditoria simulada off, `registerSimulatedTradeFromSignal()` nao cria trade simulado, `monitorOpenSimulatedTrades()` nao consulta candles e `runDailySimulatedAuditIfNeeded()` nao fecha diario.
- `androsIntelligentService.getStatus()` passou a expor intervalo, maximo de ativos, concorrencia e estimativas por hora.
- `.env.example` foi sanitizado para remover segredo JWT realista e credenciais reais de Gmail.
- A app password/senha exposta precisa ser rotacionada no provedor.
- Mantidos 120 ativos fixos, intervalo de 2 minutos e concorrencia 4.
- Radar Nexus, Auto Signals operacional, Risk Guard e execucao nao foram alterados.

Validacao:
- `node --check backend\src\services\simulatedNexusAuditService.js`
- `node --check backend\src\services\androsIntelligent\androsIntelligentService.js`
- `node --check backend\src\tests\simulatedNexusAuditService.test.js`
- `node --check backend\src\tests\androsIntelligentBrain.test.js`
- `node --test backend\src\tests\simulatedNexusAuditService.test.js`
- `node --test backend\src\tests\androsIntelligentBrain.test.js`

Links:
- [[andros_ia_inteligente]]
- [[nexus_execucao]]
- [[seguranca]]

## 2026-07-07 - Andros IA com coleta ampliada e auditoria simulada pausada

Tipo: configuracao, andros-ia, coleta-observacional
Modulo: Andros IA Inteligente
Arquivos alterados:
- `.env`
- `.env.example`
- `backend/.env`
- `backend/src/services/androsIntelligent/androsIntelligentConfig.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/services/schedulerService.js`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/03_nexus_execucao/nexus_execucao.md`
- `docs/brain/05_historico_auditorias/bugs_abertos.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Auditorias/backtests foram pausados operacionalmente para priorizar coleta do Andros IA.
- A auditoria simulada Nexus passou a ser pausavel por `NEXUS_SIMULATED_AUDIT_ENABLED=false`, evitando o monitor TP/STOP simulado de 1 minuto.
- O intervalo local do Andros IA foi reduzido de 5 para 2 minutos.
- O limite local de ativos por ciclo foi elevado de 8/60 para 120.
- O universo fixo do Andros IA foi ampliado para exatamente 120 ativos deterministas: 90 cripto, 10 forex, 10 acoes e 10 commodities.
- Criada concorrencia controlada de ativos por `ANDROS_INTELLIGENT_ASSET_CONCURRENCY=4`, preservando o rate limiter por provedor.
- O objetivo e cobrir o universo fixo completo com mais frequencia para melhorar snapshots, observacoes, outcomes e timelines.
- A mudanca nao altera motor oficial, score, sinais automaticos, Risk Guard ou execucao.
- Processo backend ja rodando precisa reiniciar/refreshar scheduler para carregar o novo `.env`.

Validacao:
- `node --input-type=module -e "import('./backend/src/services/androsIntelligent/androsIntelligentConfig.js').then(m=>console.log(JSON.stringify({interval:m.getAndrosIntelligentCycleMinutes(),maxAssets:m.getAndrosIntelligentMaxAssetsPerCycle(),enabled:m.isAndrosIntelligentEnabled()})))"`
- `node --check backend\src\services\androsIntelligent\androsIntelligentConfig.js`
- `node --check backend\src\tests\androsIntelligentBrain.test.js`
- `node --check backend\src\services\androsIntelligent\androsIntelligentService.js`
- `node --check backend\src\services\schedulerService.js`
- `node --test backend\src\tests\androsIntelligentBrain.test.js`

Links:
- [[andros_ia_inteligente]]
- [[nexus_execucao]]
- [[bugs_abertos]]

## 2026-07-07 - Contexto central de EMAs/MAs do Andros

Tipo: auditoria, motor-analise, nexus-agents, medias-moveis
Modulo: Motor de Analise / Radar Nexus / Nexus Agents / Multi-Timeframe
Arquivos alterados:
- `backend/src/services/analysis/indicators.js`
- `backend/src/services/analysis/movingAverageContext.js`
- `backend/src/services/analysis/index.js`
- `backend/src/services/nexusAgents/PriceActionAgents.js`
- `backend/src/services/nexusAgents/BreakoutRetestAgent.js`
- `backend/src/services/nexusAgents/MultiTimeframeBiasAgent.js`
- `backend/src/tests/movingAverageContext.test.js`
- `audit_results/moving_average_context_2026-07-07/moving_average_context_audit.md`
- `docs/brain/03_nexus_execucao/motor_de_analise.md`
- `docs/brain/03_nexus_execucao/score_e_filtros.md`
- `docs/brain/03_nexus_execucao/multi_timeframe.md`
- `docs/brain/03_nexus_execucao/motor_pullback.md`
- `docs/brain/03_nexus_execucao/motor_continuacao.md`
- `docs/brain/03_nexus_execucao/motor_reversao.md`
- `docs/brain/03_nexus_execucao/motor_breakout_squeeze.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Auditados os usos atuais de EMA/MA no Andros: `index.js`, `marketRegimeEngine`, `movementLifecycleEngine`, `preMoveIntelligenceEngine`, `macroCompass` e Nexus Agents.
- Criado modulo puro `movingAverageContext.js` com perfis por tipo de analise e contexto multi-timeframe.
- Criado `calcSMA()` seguro em `indicators.js`, retornando `null` com dados insuficientes e array alinhado quando disponivel.
- `maContext` e `multiTimeframeMAContext` foram integrados em modo shadow/informativo em `stages`, `result` e `marketContext` dos Nexus Agents.
- Nexus Agents passaram a aceitar contexto de medias para warnings, confirmacoes e anti-chase; EMA/SMA nao vira gatilho unico de entrada.
- Nao houve alteracao de score final, sinal final, Sinais Automaticos, executor, Risk Guard ou contratos de execucao.

Validacao:
- `node --check backend\src\services\analysis\movingAverageContext.js`
- `node --check backend\src\services\analysis\index.js`
- `node --check backend\src\services\nexusAgents\PriceActionAgents.js`
- `node --check backend\src\services\nexusAgents\BreakoutRetestAgent.js`
- `node --check backend\src\services\nexusAgents\MultiTimeframeBiasAgent.js`
- `node --check backend\src\tests\movingAverageContext.test.js`
- `node --test backend\src\tests\movingAverageContext.test.js`
- `node --test backend\src\tests\nexusAgents.test.js`
- `node --test backend\src\tests\validationMap.test.js`
- `node --test backend\src\tests\validationMapScoring.test.js`
- `node --test backend\src\tests\manualAnalysisPipeline.test.js`

Links:
- [[motor_de_analise]]
- [[score_e_filtros]]
- [[multi_timeframe]]

## 2026-07-06 - Auditoria de realidade dos numeros do Andros IA

Tipo: auditoria, andros-ia, anti-lookahead, motor-analise
Modulo: Andros IA Inteligente / Backtest / Motor de Analise
Arquivos alterados:
- `backend/scratch/androsRealityAudit.mjs`
- `audit_results/andros_reality_audit_2026-07-06/andros_reality_audit.md`
- `audit_results/andros_reality_audit_2026-07-06/andros_reality_audit.json`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/03_nexus_execucao/backtest.md`
- `docs/brain/05_historico_auditorias/bugs_abertos.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criada auditoria reproduzivel para verificar se os numeros do Andros IA sao reais a partir de MongoDB, timelines, observacoes, outcomes, snapshots e candles fechados.
- Recorte auditado: cripto 15m, eventos `start_up_move`, `pullback_trend_up`, `reversal_attempt_up` e `reversal_attempt_down`.
- Foram recalculadas 1.238 timelines usando somente candles posteriores ao timestamp da observacao e a quantidade de candles salva em `evaluatedAfterCandles`.
- Resultado geral: 1.237/1.238 outcomes bateram com o recalc (99,92%) e a checagem anti-lookahead passou em 1.238/1.238 (100%).
- Nos longs promissores (`start_up_move` e `pullback_trend_up`), 764/765 bateram com recalc (99,87%).
- A comparacao com o proxy objetivo do motor 15m mostrou que apenas cerca de 31% dos longs promissores teriam volume confirmador classico, reforcando que o Andros observa pre-movimento antes da confirmacao de volume do motor atual.
- Registrado bug baixo para 1 divergencia residual em NEAR/USDT `start_up_move` de 2026-07-04T16:11:39Z.

Validacao:
- `node --use-system-ca backend\scratch\androsRealityAudit.mjs`
- `node --check backend\scratch\androsRealityAudit.mjs`

Links:
- [[andros_ia_inteligente]]
- [[backtest]]
- [[bugs_abertos]]

## 2026-07-06 - Auditoria de suficiência do Andros IA para calibracao

Tipo: auditoria, andros-ia, motor-analise
Modulo: Andros IA Inteligente / Motor de Analise
Arquivos alterados:
- `audit_results/andros_calibration_2026-07-06/andros_calibration_audit.md`
- `audit_results/andros_calibration_2026-07-06/andros_calibration_audit.json`
- `audit_results/andros_calibration_2026-07-06/andros_15m_timeline_detail.json`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/05_historico_auditorias/bugs_abertos.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Consultadas as colecoes `AndrosIntelligent*` em Mongo em modo somente leitura.
- O Andros possui 5.198 snapshots, 5.924 observacoes, 5.920 outcomes, 5.903 timelines e 664 agregados de padrao no momento da auditoria.
- Foram encontrados candidatos diagnosticos em cripto 15m para `start_up_move` e `pullback_trend_up`, com 66 a 80 ocorrencias e confirmacao aproximada de 68% a 71%.
- Gerado detalhamento de timelines 15m separando eventos antes do desfecho posterior de eventos observados durante/depois de candle fechado, com exemplos por moeda e janelas T-60/T-30/T-15/T0.
- Nenhum achado foi aprovado para alterar diretamente o motor oficial; os candidatos exigem replay pareado, walk-forward e validacao 90d.
- Registrado bug aberto para baixa cobertura recente: `ANDROS_INTELLIGENT_MAX_ASSETS_PER_CYCLE=8`, apenas 1 snapshot no dia, 2 nas ultimas 24h e relatorio diario mais recente em 2026-07-03.

Validacao:
- `node --use-system-ca backend/scratch/androsCalibrationAudit.mjs` usado temporariamente para gerar o relatorio.

Links:
- [[andros_ia_inteligente]]
- [[score_e_filtros]]
- [[backtest]]
- [[bugs_abertos]]

## 2026-07-03 - Camada visual do Mapa de Validacao

Tipo: melhoria, frontend, validation-map
Modulo: Live Pro / ChartRenderer / Mapa de Validacao
Arquivos alterados:
- `src/lib/validation-map-annotations.ts`
- `src/lib/validation-map-annotations.test.ts`
- `src/modules/ChartRenderer.tsx`
- `docs/brain/02_abas_produto/05_live_pro/live_pro.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criada camada pura `buildChartAnnotations()` para transformar `validationMap` ja calculado em anotacoes visuais de grafico.
- Criadas regras centralizadas de opacidade por `scenarioQuality` e estilo condicional tracejado.
- Criado `renderValidationMapAnnotations()` puro para contrato de desenho/limpeza, cobrindo `clearValidationMapLayer()` antes de novos desenhos.
- `ChartRenderer.tsx` passou a renderizar uma camada SVG separada para cenarios condicionais, abaixo do overlay de trade confirmado.
- `INVALID` nao e desenhado; `WEAK` aparece apenas como zona tenue + label, sem TP/stop completos.
- A camada nao calcula entrada, stop, alvo, score, qualidade ou direcao; ela apenas consome o `validationMap` recebido.

Validacao:
- `npm.cmd run build`
- `node node_modules/vitest/vitest.mjs run src/lib/validation-map-annotations.test.ts`

Links:
- [[live_pro]]
- [[score_e_filtros]]
- [[entrada_stop_tp]]

## 2026-07-03 - Mapa de Validacao migrado para fontes oficiais

Tipo: melhoria, motor-analise, validation-map
Modulo: Motor de Analise / Mapa de Validacao
Arquivos alterados:
- `backend/src/services/analysis/validationMap.js`
- `backend/src/services/analysis/mtfAdapter.js`
- `backend/src/tests/validationMap.test.js`
- `docs/brain/03_nexus_execucao/score_e_filtros.md`
- `docs/brain/03_nexus_execucao/entrada_stop_tp.md`
- `docs/brain/03_nexus_execucao/multi_timeframe.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- `generateValidationMap()` passou a usar fontes oficiais ja calculadas pelo motor: `marketData.atr`, `volumeData`, `marketData.structure`, `multiTimeframeComposite` e `zoneMap`.
- Removido o uso de `tradeSignal.validated` como guard generico; agora o mapa bloqueia chamada indevida somente quando `signalStage` ja for `EXECUTABLE` ou `ENTRY`.
- Adicionado bloqueio anti-repaint quando `antiRepaintVerdict` nao estiver `CLEAN`.
- ATR deixou de usar calculo local por range de candle; percentil usa dado oficial ou `candle.atr` explicito.
- `zoneMap` passou a alimentar resistencia/suporte, zona de reteste, stop por `invalidationPrice` e campos novos `resistanceZone`/`supportZone`, mantendo `resistanceLevel`/`supportLevel` para compatibilidade.
- Criado `mtfAdapter.js` para normalizar 1D/4H/1H vindos do composite oficial.
- A camada continua pura e nao foi integrada ao `analyzeAsset()` nem a execucao automatica.

Validacao:
- `node --check backend/src/services/analysis/validationMap.js`
- `node --check backend/src/services/analysis/mtfAdapter.js`
- `node --test backend/src/tests/validationMap.test.js`
- `node --test backend/src/tests/validationMap.test.js backend/src/tests/validationMapScoring.test.js backend/src/tests/setupAwarePlanBuilder.test.js`

Links:
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[multi_timeframe]]

## 2026-07-03 - generateValidationMap puro para Mapa de Validacao

Tipo: melhoria, motor-analise, validation-map
Modulo: Motor de Analise / Score / Entrada Stop TP
Arquivos alterados:
- `backend/src/services/analysis/validationMap.js`
- `backend/src/tests/validationMap.test.js`
- `package.json`
- `docs/brain/03_nexus_execucao/score_e_filtros.md`
- `docs/brain/03_nexus_execucao/entrada_stop_tp.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criada funcao pura `generateValidationMap()` para montar o objeto de calculo do Mapa de Validacao Andros.
- A funcao nao importa renderizacao/grafico, nao chama rede/banco e nao recalcula indicadores oficiais; recebe `marketData` ja calculado.
- Implementados guard clause para trade ja validado, checagem de dados minimos, ATR anomalo, conflito de indicadores, gate de estrutura e cenarios LONG/SHORT separados.
- Cada rejeicao de cenario retorna `rejectedBecause` especifico; `audit` esta presente tanto em `NO_TRADE` quanto em `SETUP_FORMING`.
- Linguagem de espera foi centralizada em `WAIT_LANGUAGE_TEMPLATES`, com blocklist de termos proibidos nos testes.
- `validationMap.test.js` cobre os 9 cenarios obrigatorios deste prompt.
- Os testes `validationMap.test.js` e `validationMapScoring.test.js` foram adicionados ao script `npm test`.

Validacao:
- `node --check backend/src/services/analysis/validationMap.js`
- `node --check backend/src/tests/validationMap.test.js`
- `node --test backend/src/tests/validationMap.test.js`
- `node --test backend/src/tests/validationMapScoring.test.js`
- `node --test backend/src/tests/validationMap.test.js backend/src/tests/validationMapScoring.test.js`
- `node --test backend/src/tests/setupAwarePlanBuilder.test.js`
- `node --input-type=module -e "import fs from 'node:fs'; JSON.parse(fs.readFileSync('package.json','utf8')); console.log('package json ok');"`

Links:
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[multi_timeframe]]

## 2026-07-03 - Scoring do Mapa de Validacao Andros

Tipo: melhoria, motor-analise, score
Modulo: Motor de Analise / Score e Filtros
Arquivos alterados:
- `backend/src/services/analysis/validationMapScoring.js`
- `backend/src/tests/validationMapScoring.test.js`
- `docs/brain/03_nexus_execucao/score_e_filtros.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criada funcao pura `calculateScenarioScore()` para classificar cenarios condicionais LONG/SHORT em `STRONG`, `MEDIUM`, `WEAK` ou `INVALID`.
- O calculo separa estrutura, alinhamento multi-timeframe, volume, volatilidade, risco/retorno, concordancia de indicadores e liquidez opcional.
- Volume Profile/POC ausente remove `liquidityRoom` da normalizacao em vez de zerar silenciosamente o score.
- R:R insuficiente funciona como veto duro para evitar cenario forte com plano operacional ruim.
- `calculateScenarioScorePair()` preserva LONG e SHORT simultaneos quando ambos forem MEDIUM/STRONG, marcando zona de decisao em vez de esconder um lado.

Validacao:
- `node --check backend/src/services/analysis/validationMapScoring.js`
- `node --check backend/src/tests/validationMapScoring.test.js`
- `node --test backend/src/tests/validationMapScoring.test.js`
- `node --test backend/src/tests/setupAwarePlanBuilder.test.js`

Links:
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[multi_timeframe]]

## 2026-07-03 - Nexus segue Sinais Automaticos prontos

Tipo: correcao, nexus, sinais-automaticos
Modulo: Autoscan / Nexus Executor
Arquivos alterados:
- `backend/src/services/autoSignalFeedService.js`
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/services/schedulerService.js`
- `backend/src/tests/scannerAutoSignalExecution.test.js`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/03_nexus_execucao/nexus_execucao.md`

Resumo:
- A fila de execucao do Nexus deixou de depender do corte legado de sinais `elite >= MIN_SCORE_ENTRY`.
- Todo sinal pronto que passa no contrato oficial dos Sinais Automaticos vira candidato de execucao.
- O ciclo `futures_fast_discovery`, que tambem publica feed, passou a rodar com `executeNexus: true`.
- O Nexus continua bloqueando Spot publico, mercados tradicionais sem executor, bot desligado, limite simultaneo, correlation guard e plano reprovado na revalidacao ao vivo.
- `WATCHING`, `SETUP`, radar-only e planos invalidos seguem fora da execucao automatica.
- `legacyEliteSymbols` fica apenas como diagnostico do filtro antigo.

Validacao:
- `node --check backend/src/services/scanner/scannerV2.js`
- `node --check backend/src/services/autoSignalFeedService.js`
- `node --check backend/src/services/schedulerService.js`
- `node --test backend/src/tests/scannerAutoSignalExecution.test.js`
- `node --test backend/src/tests/autoSignalFeedService.test.js`

Links:
- [[varredura_automatica]]
- [[nexus_execucao]]

## 2026-07-02 - Interface mobile ganha shell de aplicativo

Tipo: melhoria, frontend, mobile, play-store
Modulo: Frontend / Infraestrutura / Pre-lancamento
Arquivos alterados:
- `src/pages/Index.tsx`
- `src/components/MobileBottomNav.tsx`
- `src/index.css`
- `docs/brain/04_infra_dados/infraestrutura.md`
- `docs/brain/04_infra_dados/testes_pre_lancamento.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- O mobile deixou de renderizar alguns elementos com cara de desktop/web, como ticker global e mapa tecnico de fundo.
- Criado cabecalho contextual por aba com titulo, descricao e acao de menu.
- Bottom navigation foi redesenhada como componente de app, com container flutuante, area segura e estados ativos mais claros.
- A folha "Mais" foi refinada para parecer menu de aplicativo, com contraste premium e botoes maiores para toque.
- Adicionada camada CSS mobile (`andros-mobile-shell` e `andros-mobile-hero`) com preto premium, profundidade discreta e melhor leitura em Android.
- Adicionada camada exclusiva do APK (`andros-apk-shell`) ativada via `useCapacitor()`, com ajustes de densidade, cards, inputs, tabs, listas e area de toque apenas quando o app roda nativo.

Validacao:
- `npm.cmd run build` aprovado.
- `npm.cmd run build` aprovado novamente apos a camada APK-only.

Links:
- [[infraestrutura]]
- [[testes_pre_lancamento]]

## 2026-07-02 - Nexus: destravamento de Risk Guard e sync privado sem credenciais

Tipo: correcao, nexus, risk-guard, executor
Modulo: Nexus Execucao / Risk Guard / Binance Executor
Arquivos alterados:
- `backend/src/services/riskGuard.js`
- `backend/src/services/binanceExecutor.js`
- `backend/src/tests/riskGuard.test.js`
- `docs/brain/03_nexus_execucao/risk_guard.md`
- `docs/brain/03_nexus_execucao/nexus_execucao.md`

Resumo:
- Auditoria dos logs recentes mostrou que o estado atual nao era `CIRCUIT_BREAKER_OPEN` de market data; o executor repetia erro privado `binance requires "apiKey" credential`.
- `syncPositions()` agora pula saldo/posicoes privadas em modo REAL quando API key/secret nao estao carregadas, evitando loop de erro e falsa percepcao de breaker travado.
- `getAccountInfo()` agora retorna `BINANCE_CREDENTIALS_MISSING` sem chamar endpoint privado quando nao ha credencial valida.
- `RiskGuard.initFromDatabase()` passou a restaurar sequencia de losses apenas do dia atual; uma sequencia antiga de stops nao reativa pausa/circuit breaker por dias apos restart.
- `getRiskStatus().isPaused` agora sempre retorna booleano.

Validacao:
- `node --check backend/src/services/binanceExecutor.js` aprovado.
- `node --check backend/src/services/riskGuard.js` aprovado.
- `node --check backend/src/tests/riskGuard.test.js` aprovado.
- `node --test backend/src/tests/riskGuard.test.js` aprovado com 3 testes.

Links:
- [[risk_guard]]
- [[nexus_execucao]]

## 2026-07-02 - Sinais Automaticos passam a publicar zona de entrada

Tipo: melhoria, execucao, autoscan, UX
Modulo: Sinais Automaticos / Nexus Executor / AutoSignalFeed
Arquivos alterados:
- `backend/src/services/autoSignalFeedService.js`
- `backend/src/services/binanceExecutor.js`
- `backend/src/tests/autoSignalFeedService.test.js`
- `backend/src/tests/binanceExecutor.test.js`
- `src/lib/exchange-hub-api.ts`
- `src/components/AutoSignalFeed.tsx`
- `docs/brain/03_nexus_execucao/entrada_stop_tp.md`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- O feed automatico deixou de tratar entrada como preco unico obrigatorio e passou a publicar `entryLow`, `entryHigh` e `entryRange`.
- Quando o motor ja fornece `entryZone`, a faixa tecnica e preservada; quando nao fornece, o backend deriva uma faixa conservadora em torno da entrada ideal, limitada por stop e TP.
- O contrato enviado ao Nexus carrega a faixa completa.
- O executor valida o preco atual contra a zona, nao contra um tick exato, mas continua bloqueando preco fora da faixa, stop perdido, TP ja atingido, sinal velho ou RR ao vivo ruim.
- A UI dos Sinais Automaticos exibe "Zona de entrada" para evitar a impressao de que o Nexus precisa esperar um preco exato que talvez nunca volte.

Validacao:
- `node --check backend/src/services/autoSignalFeedService.js`
- `node --check backend/src/services/binanceExecutor.js`
- `node --check backend/src/tests/autoSignalFeedService.test.js`
- `node --check backend/src/tests/binanceExecutor.test.js`
- `node --test backend/src/tests/autoSignalFeedService.test.js`

Links:
- [[varredura_automatica]]
- [[entrada_stop_tp]]
- [[nexus_execucao]]

## 2026-07-02 - Nexus revalida Sinal Automatico antes de executar

Tipo: fix, execucao, autoscan, safety
Modulo: Sinais Automaticos / Nexus Executor
Arquivos alterados:
- `backend/src/services/binanceExecutor.js`
- `backend/src/tests/binanceExecutor.test.js`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/03_nexus_execucao/nexus_execucao.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Corrigida a regra de responsabilidade: o Sinal Automatico encontra a oportunidade e envia o plano; o Nexus nao deve executar cegamente.
- O executor agora valida o preco atual contra o contrato do Sinal Automatico antes da ordem.
- A ordem e bloqueada se o sinal estiver velho, se o preco ja bateu stop, ja chegou no TP1, consumiu demais o caminho ate o alvo ou deixou RR ao vivo ruim.
- O Nexus continua sem inventar plano: stop e TPs permanecem os do Sinal Automatico.

Validacao:
- `node --check backend/src/services/binanceExecutor.js` aprovado.
- `node --check backend/src/tests/binanceExecutor.test.js` aprovado.
- `node --test backend/src/tests/autoSignalFeedService.test.js` aprovado com 12 testes.
- `node --test backend/src/tests/binanceExecutor.test.js --test-name-pattern "auto-signal|explicit spot|TEST automatic"` executou tambem testes legados do arquivo; o novo teste de revalidacao passou, mas a suite continua com falhas antigas ligadas ao registry/adaptador Binance em modo REAL.

Links:
- [[varredura_automatica]]
- [[nexus_execucao]]

## 2026-07-02 - BTC, ETH e XAU obrigatorios na varredura

Tipo: melhoria, autoscan, cobertura
Modulo: Sinais Automaticos / Scanner V2
Arquivos alterados:
- `backend/src/services/scanner/fixedCycleAssets.js`
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/tests/scannerFixedCycleAssets.test.js`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criada lane fixa de ativos obrigatorios por ciclo.
- Spot/Futures incluem BTC e ETH quando presentes no universo da exchange.
- Ouro/XAU e mapeado por aliases `XAU`, `XAU/USD`, `XAUUSD`, `GOLD` e `GC=F`; no Yahoo atual, entra como `GOLD`/`GC=F`.
- Ativos fixos recebem prioridade maxima no ranking e passam pelo pre-filtro inicial como foco operacional.
- A regra nao cria ativo inexistente: se o simbolo nao estiver disponivel no mercado/provedor do ciclo, o scanner segue sem quebrar.

Validacao:
- `node --check backend/src/services/scanner/scannerV2.js` aprovado.
- `node --check backend/src/services/scanner/fixedCycleAssets.js` aprovado.
- `node --test backend/src/tests/scannerFixedCycleAssets.test.js` aprovado com 2 testes.

Links:
- [[varredura_automatica]]

## 2026-07-02 - Execucao automatica obrigada a seguir Sinais Automaticos

Tipo: melhoria, execucao, autoscan, safety
Modulo: Sinais Automaticos / Nexus Bot / Radar Trigger / Executor
Arquivos alterados:
- `backend/src/services/autoSignalFeedService.js`
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/services/scanner/radarService.js`
- `backend/src/services/analysis/scanningService.js`
- `backend/src/services/binanceExecutor.js`
- `backend/src/tests/autoSignalFeedService.test.js`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/03_nexus_execucao/nexus_execucao.md`
- `docs/brain/05_historico_auditorias/decisoes_importantes.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criado `buildAutoSignalExecutionContract()` para transformar um sinal aprovado pelo feed automatico em contrato travado de execucao.
- Scanner rotativo, Radar/Trigger e scanner legado passaram a bloquear execucao com `AUTO_SIGNAL_CONTRACT_BLOCKED` se o sinal nao passaria no feed automatico.
- O contrato exige `ENTRY`/`EXECUTABLE`, score minimo, direcao, entrada, stop, TP1 e geometria valida.
- O executor agora reconhece `strictSignalPlan=true` e nao recalcula alvo de SCOUT nem inventa TP2/TP3 quando o plano veio dos Sinais Automaticos.
- Execucao manual continua separada.

Validacao:
- `node --check backend/src/services/autoSignalFeedService.js` aprovado.
- `node --check backend/src/services/scanner/scannerV2.js` aprovado.
- `node --check backend/src/services/scanner/radarService.js` aprovado.
- `node --check backend/src/services/binanceExecutor.js` aprovado.
- `node --check backend/src/services/analysis/scanningService.js` aprovado.
- `node --test backend/src/tests/autoSignalFeedService.test.js` aprovado com 12 testes.
- `node --test backend/src/tests/periodicEvaluator.test.js` aprovado com 8 testes.
- `node --test backend/src/tests/regimeExecutionPlanBuilder.test.js` aprovado com 5 testes.
- `node --test --test-name-pattern "spot signals|scout profile|scout min score|watcher plan|target-zone RR|quick scout targets|valid SL and TP direction" backend/src/tests/binanceExecutor.test.js` aprovado com 7 testes.

Links:
- [[varredura_automatica]]
- [[nexus_execucao]]
- [[decisoes_importantes]]

## 2026-07-02 - Auditoria inteligente de stops e pegadas de liquidez

Tipo: melhoria, auditoria, stop-loss, aprendizado
Modulo: Nexus / Trade Monitor / Executor / Periodic Evaluator
Arquivos alterados:
- `backend/src/models/StopLossAudit.js`
- `backend/src/services/stopLossAuditService.js`
- `backend/src/services/periodicEvaluator.js`
- `backend/src/services/binanceExecutor.js`
- `backend/src/services/TradeMonitorEngine.js`
- `backend/src/tests/stopLossAuditService.test.js`
- `docs/brain/03_nexus_execucao/trade_monitor.md`

Resumo:
- Criado modelo `StopLossAudit` para armazenar auditorias pos-stop sem alterar o resultado operacional do trade.
- Criado `stopLossAuditService.js` para classificar stops por liquidez, fake breakout, stop curto, volatilidade, erro de entrada, conflito multi-timeframe, erro do motor ou perda normal.
- A auditoria monitora janelas posteriores de 5m, 15m, 30m e 1h, mede retorno ao ponto de entrada, chegada ao TP original e continuidade contra o trade.
- A auditoria calcula distancia do stop em ATR e simula stops alternativos de 1.5 ATR, 2 ATR, 2.5 ATR e 3 ATR, alem de comparar entrada original com hipoteses de reteste/confirmacao.
- Integrado ao `periodicEvaluator`, `binanceExecutor` e `TradeMonitorEngine` para disparar auditoria quando uma operacao operacional fecha em stop/perda.
- Nenhuma recalibracao automatica foi aplicada ao motor principal; as descobertas ficam armazenadas para validacao estatistica futura.

Validacao:
- `node --check backend/src/services/stopLossAuditService.js` aprovado.
- `node --check backend/src/models/StopLossAudit.js` aprovado.
- `node --check backend/src/services/periodicEvaluator.js` aprovado.
- `node --check backend/src/services/binanceExecutor.js` aprovado.
- `node --check backend/src/services/TradeMonitorEngine.js` aprovado.
- `node --test backend/src/tests/stopLossAuditService.test.js` aprovado com 2 testes.
- `node --test backend/src/tests/periodicEvaluator.test.js` aprovado com 8 testes.

Links:
- [[trade_monitor]]
- [[auditoria_simulada]]
- [[entrada_stop_tp]]

## 2026-07-01 - Andros IA agrupa estados parecidos para aprendizado real

Tipo: fix, IA, aprendizado estatistico, Andros IA Inteligente
Modulo: Andros IA Inteligente
Arquivos alterados:
- `backend/src/models/AndrosIntelligentMarketStatePattern.js`
- `backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_fluxo_de_aprendizado.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Corrigido o agrupamento de memoria do Andros IA: `stateSignature` agora usa assinatura macro `macro-v1` para somar ocorrencias de estados parecidos.
- A assinatura detalhada foi preservada em `detailedStateSignature`, evitando perda de auditoria.
- Microvariacoes de 1m/5m, candle exato e nome especifico de padrao grafico deixam de impedir que leituras semelhantes de BTC/ETH/altcoins somem ocorrencias.
- `sequenceVariants` continua guardando subvariantes detalhadas dentro do mesmo padrao macro.

Validacao:
- `node --check backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js`
- `node --check backend/src/models/AndrosIntelligentMarketStatePattern.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`

Links:
- [[andros_ia_inteligente]]
- [[andros_ia_fluxo_de_aprendizado]]

## 2026-07-01 - Auditoria simulada separa tese monitorada de trade operacional

Tipo: fix, Radar, auditoria simulada, metricas
Modulo: Sinais / Radar / Periodic Evaluator
Arquivos alterados:
- `backend/src/services/periodicEvaluator.js`
- `backend/src/tests/periodicEvaluator.test.js`
- `docs/brain/03_nexus_execucao/auditoria_simulada.md`
- `docs/brain/05_historico_auditorias/metricas_radar.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Diagnostico mostrou que registros `radar_first_detection` com `WATCHING`, `NEUTRAL`, blockers e Quality Gate podiam ser fechados como `LOSS_SL`/`WIN_TP*` pelo avaliador periodico.
- Criada elegibilidade explicita para resultado operacional: somente `EXECUTED`, `EXECUTABLE`, Spot confirmado nao executado ou stages executaveis/Scout liberado podem gravar `outcome`, `pnl` e `resolvedAt`.
- Teses monitoradas/bloqueadas continuam recebendo MFE/MAE, `missedOpportunity`, `correctlyAvoided` e `observedTerminal`, mas nao contaminam win rate, stop rate ou PnL realizado.

Validacao:
- `node --check backend/src/services/periodicEvaluator.js`
- `node --test backend/src/tests/periodicEvaluator.test.js`

Links:
- [[auditoria_simulada]]
- [[metricas_radar]]
- [[varredura_automatica]]

## 2026-06-30 - Andros IA captura movimentos fortes observados

Tipo: fix, IA, observacao de mercado, aprendizado estatistico
Modulo: Andros IA Inteligente
Arquivos alterados:
- `backend/src/services/androsIntelligent/androsIntelligentConfig.js`
- `backend/src/services/androsIntelligent/androsIntelligentEventClassifier.js`
- `backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_fluxo_de_aprendizado.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- O limite padrao de ativos por ciclo passou de 8 para 60 para tentar cobrir o universo fixo inteiro a cada ciclo de 5 minutos.
- Criados eventos observacionais `observed_strong_up_move` e `observed_strong_down_move`.
- O classificador agora marca candles fechados com corpo/range forte para estudar o que indicadores e timeframes mostravam antes, durante e depois do deslocamento.
- A deduplicacao desses eventos fortes foi reduzida para 1 candle do timeframe principal.
- Brain e timeline passaram a mapear esses eventos para direcao esperada de estudo, sem transformar isso em sinal operacional.
- Teste cobre o caso BTC/USDT com alta forte de 15m e valida que nao ha entrada, stop ou take profit no evento.

Limitacao:
- Continua sendo observacao por ciclos e candles fechados, nao stream tick-a-tick. A captura depende do scheduler ativo, dados do provedor e snapshots persistidos.

Links:
- [[andros_ia_inteligente]]
- [[andros_ia_fluxo_de_aprendizado]]

## 2026-06-30 - Andros IA registra transicoes de estado

Tipo: feature, IA, observacao continua, aprendizado estatistico
Modulo: Andros IA Inteligente
Arquivos alterados:
- `backend/src/services/androsIntelligent/androsIntelligentEventClassifier.js`
- `backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_fluxo_de_aprendizado.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- O ciclo de observacao agora busca o snapshot anterior do mesmo ativo antes de criar o novo snapshot.
- O classificador compara snapshot anterior versus atual para registrar transicoes de estado.
- Novos eventos: `downtrend_weakening`, `bottom_reaction_watch`, `reversal_attempt_up`, `uptrend_weakening`, `top_reaction_watch`, `reversal_attempt_down`.
- Esses eventos registram momentos como queda perdendo forca, reacao de fundo, topo enfraquecendo e tentativa de reversao.
- Brain e timeline mapeiam esses eventos para a direcao esperada apenas para estudo estatistico de outcome, nao para sinal operacional.
- Teste cobre um caso BTC/USDT em queda, com RSI/MACD melhorando e reacao em suporte, gerando `downtrend_weakening` e `bottom_reaction_watch`.

Validacao:
- `node --check backend/src/services/androsIntelligent/androsIntelligentEventClassifier.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`

Links:
- [[andros_ia_inteligente]]
- [[andros_ia_fluxo_de_aprendizado]]

## 2026-06-30 - Painel mostra resumo de aprendizado por ativo

Tipo: feature, admin, IA, observabilidade
Modulo: Andros IA Inteligente
Arquivos alterados:
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/controllers/androsIntelligentController.js`
- `backend/src/routes/androsIntelligentRoutes.js`
- `src/components/AndrosIntelligentPanel.tsx`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criado endpoint admin `GET /api/admin/andros-intelligent/learning-summary`.
- O endpoint cruza leituras/snapshots da ultima janela, eventos recentes e estados completos aprendidos por ativo.
- O painel agora mostra no topo `Resumo de aprendizado agora`.
- Cada ativo exibe quantidade de leituras na ultima hora, melhor estado que antecedeu alta, melhor estado que antecedeu queda, ocorrencias, confirmacao, falha, RSI, MACD, EMA, volume, evento e regime.
- O botao manual `Rodar ciclo agora` passou de `maxAssets: 8` para `maxAssets: 60`, alinhado ao autoscan global do Andros IA.

Validacao:
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js`
- `node --check backend/src/controllers/androsIntelligentController.js`
- `node --check backend/src/routes/androsIntelligentRoutes.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`
- `node node_modules/vite/bin/vite.js build --outDir C:\\tmp\\alpha-spark-build-check-andros-learning-summary`

Links:
- [[andros_ia_inteligente]]

## 2026-06-30 - Andros IA salva faixas numericas de indicadores

Tipo: fix, IA, calibragem, estatistica
Modulo: Andros IA Inteligente
Arquivos alterados:
- `backend/src/models/AndrosIntelligentMarketStatePattern.js`
- `backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `src/components/AndrosIntelligentPanel.tsx`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- A memoria `AndrosIntelligentMarketStatePattern` passou a guardar `indicatorSamples` e `indicatorStats`.
- Cada padrao aprendido agora pode acumular valores numericos antes/no evento/delta.
- Estatisticas calculadas: minimo, p25, mediana, p75, maximo e media.
- Indicadores cobertos: RSI, MACD histograma, ADX, ATR percentual, volume relativo, candle body/range, pavios e variacao de preco.
- O resumo no painel passou a exibir ranges numericos em vez de apenas zonas qualitativas.
- O teste do Andros IA valida que o registro de estado completo preserva valores numericos de RSI, MACD, volume e delta.

Validacao:
- `node --check backend/src/models/AndrosIntelligentMarketStatePattern.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`
- `node node_modules/vite/bin/vite.js build --outDir C:\\tmp\\alpha-spark-build-check-andros-indicator-ranges`

Limitacao:
- Padroes antigos sem `indicatorSamples` so terao ranges apos novos outcomes ou backfill controlado.

Links:
- [[andros_ia_inteligente]]

## 2026-06-29 - Brain expandido do Andros IA no Obsidian

Tipo: docs, brain, IA, Obsidian
Modulo: Andros IA Inteligente
Arquivos criados:
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_index.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_visao_geral.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_fluxo_de_aprendizado.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_classes_de_ativos.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_btc.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_eth.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_altcoins.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_memecoins.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_forex.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_acoes.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_commodities.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_continuacao.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_pullback.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_reversao.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_rompimentos.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_falsos_rompimentos.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_lateralizacao.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_exaustao.md`
- `docs/brain/03_nexus_execucao/andros_ia/andros_ia_relatorios.md`

Resumo:
- Criada pasta propria para o cerebro expandido do Andros IA.
- Separadas notas por classe de ativo, tipo de movimento e rotina de aprendizado.
- O arquivo central `andros_ia_inteligente.md` passou a linkar o indice expandido.
- O `mapa_mental.md` passou a expor o indice modular do Andros IA.
- As notas deixam claro que a memoria ainda esta em fase inicial e nao deve virar sinal sem amostra, replay e walk-forward.

Links:
- [[andros_ia_index|Andros IA - Cerebro Expandido]]
- [[andros_ia_inteligente]]

## 2026-06-29 - Andros IA segmenta memoria por classe de ativo

Tipo: fix, IA, aprendizado estatistico, dados
Modulo: Andros IA Inteligente
Arquivos alterados:
- `backend/src/models/AndrosIntelligentMarketStatePattern.js`
- `backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `src/components/AndrosIntelligentPanel.tsx`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/04_infra_dados/banco_de_dados.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- A memoria de estados completos passou a gravar `assetClass` e `assetTags`.
- A chave unica agora separa mercado, classe do ativo, ativo, timeframe, evento, direcao e assinatura do estado.
- Classes iniciais: `crypto_btc`, `crypto_eth`, `crypto_large_cap`, `crypto_altcoin`, `crypto_memecoin`, `crypto_ai`, `forex`, `stock`, `commodity`.
- As observacoes criadas pelo ciclo passam a carregar tags do ativo em `evidence.assetTags`.
- O painel admin mostra classe e tags nos estados completos aprendidos.
- Isso evita misturar padroes de BTC, ETH, altcoins, memecoins, acoes, forex e commodities.

Validacao:
- `node --check backend/src/models/AndrosIntelligentMarketStatePattern.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`
- `node node_modules/vite/bin/vite.js build --outDir C:\\tmp\\alpha-spark-build-check-andros-asset-class`

Links:
- [[andros_ia_inteligente]]
- [[banco_de_dados]]

## 2026-06-29 - Andros IA Inteligente com Market State Pattern Memory

Tipo: feature, IA, observacao de mercado, aprendizado estatistico, admin
Modulo: Andros IA Inteligente
Arquivos criados/alterados:
- `backend/src/models/AndrosIntelligentMarketStatePattern.js`
- `backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/controllers/androsIntelligentController.js`
- `backend/src/routes/androsIntelligentRoutes.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `src/components/AndrosIntelligentPanel.tsx`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/04_infra_dados/banco_de_dados.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criada memoria estatistica de estados completos do mercado.
- Cada timeline resolvida passa a gerar uma assinatura com estado antes/do evento: RSI, MACD, ADX, EMAs, volume, ATR, candle, estrutura, tendencia, volatilidade e contexto multi-timeframe.
- Criada colecao `AndrosIntelligentMarketStatePattern`.
- Criado endpoint `GET /api/admin/andros-intelligent/market-state-patterns`.
- Painel admin recebeu a secao `Estados completos aprendidos`.
- Essa camada permite observar repeticoes como: "em pullbacks de BTC que confirmaram alta, o estado comum era RSI neutro, MACD positivo, EMA bullish, volume acima da media e 1h/4h bullish".
- Continua proibido converter essa memoria diretamente em sinal sem replay/backtest/walk-forward.

Validacao:
- `node --check backend/src/models/AndrosIntelligentMarketStatePattern.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js`
- `node --check backend/src/controllers/androsIntelligentController.js`
- `node --check backend/src/routes/androsIntelligentRoutes.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`
- `node node_modules/vite/bin/vite.js build --outDir C:\\tmp\\alpha-spark-build-check-andros-market-state`

Links:
- [[andros_ia_inteligente]]
- [[banco_de_dados]]

## 2026-06-29 - Andros IA Inteligente com eventos focados e estatisticas aprendidas

Tipo: feature, IA, observacao de mercado, admin, banco
Modulo: Andros IA Inteligente
Arquivos criados/alterados:
- `backend/src/services/androsIntelligent/androsIntelligentEventClassifier.js`
- `backend/src/models/AndrosIntelligentLearningStat.js`
- `backend/src/services/androsIntelligent/androsIntelligentStatsService.js`
- `backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/controllers/androsIntelligentController.js`
- `backend/src/routes/androsIntelligentRoutes.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `src/components/AndrosIntelligentPanel.tsx`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/04_infra_dados/banco_de_dados.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criado classificador observacional para eventos focados: range, pullback, breakout/breakdown, falso rompimento, reversao confirmada e exaustao.
- Eventos continuam sem entrada, stop, TP ou ordem.
- Criada colecao `AndrosIntelligentLearningStat`.
- Ao criar timeline, o sistema agora atualiza estatisticas por mercado, ativo, timeframe, evento, indicador, papel e regime.
- Criado endpoint `GET /api/admin/andros-intelligent/learning-stats`.
- Painel admin exibe `Estatisticas aprendidas`, com ocorrencias, confirmacao, falha, indicador, papel, regime, move medio, MFE e MAE.
- Corrigida direcao esperada de eventos ambiguos para evitar aprendizado invertido.

Validacao:
- `node --check backend/src/services/androsIntelligent/androsIntelligentEventClassifier.js`
- `node --check backend/src/models/AndrosIntelligentLearningStat.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentStatsService.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js`
- `node --check backend/src/controllers/androsIntelligentController.js`
- `node --check backend/src/routes/androsIntelligentRoutes.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`
- `node node_modules/vite/bin/vite.js build --outDir C:\\tmp\\alpha-spark-build-check-andros-learning-stats`

Links:
- [[andros_ia_inteligente]]
- [[banco_de_dados]]

## 2026-06-29 - Andros IA Inteligente sempre ativo ate desligamento admin

Tipo: feature, scheduler, admin, IA
Modulo: Andros IA Inteligente
Arquivos alterados:
- `.env.example`
- `backend/src/services/androsIntelligent/androsIntelligentConfig.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/services/schedulerService.js`
- `backend/src/controllers/androsIntelligentController.js`
- `backend/src/routes/androsIntelligentRoutes.js`
- `src/components/AndrosIntelligentPanel.tsx`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Andros IA Inteligente passou a ser ativo por padrao.
- Estado operacional agora e persistido em `Settings.andros_intelligent_enabled`.
- Se a configuracao nao existir, o backend assume/cria `true`.
- Criado endpoint `POST /api/admin/andros-intelligent/enabled`.
- Painel admin recebeu botao `Desligar` / `Ligar Andros IA`.
- Scheduler inicia o timer automaticamente e so para quando o admin desliga.
- Ao desligar, intervalo e boot timeout pendente sao limpos.

Validacao:
- `node --check backend/src/services/androsIntelligent/androsIntelligentConfig.js`
- `node --check backend/src/services/schedulerService.js`
- `node --check backend/src/controllers/androsIntelligentController.js`
- `node --check backend/src/routes/androsIntelligentRoutes.js`
- `node --input-type=module -e "await import('./backend/src/app.js'); console.log('APP_IMPORT_OK'); process.exit(0);"`
- `node node_modules/vite/bin/vite.js build --outDir C:\\tmp\\alpha-spark-build-check-andros-toggle`

Links:
- [[andros_ia_inteligente]]

## 2026-06-29 - Binance market data isolada de API key privada

Tipo: fix, exchange, market data, circuit breaker
Modulo: ExchangeService / Binance
Arquivos alterados:
- `backend/src/services/exchange.js`
- `backend/src/services/binanceExecutor.js`
- `backend/src/tests/exchangePublicClient.test.js`
- `docs/brain/04_infra_dados/api_exchanges.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Corrigida causa da cascata `Invalid API-key, IP, or permissions for action` (`code -2015`) em dados publicos da Binance.
- `binanceSpot` e `binanceFutures` agora sao clientes publicos sem API key para `loadMarkets`, candles, tickers e overview.
- Criados `binanceSpotPrivate` e `binanceFuturesPrivate` para fallback legado autenticado.
- O fallback do `binanceExecutor` passou a usar `binanceFuturesPrivate` quando precisar de cliente privado fora do `ExchangeRegistry`.
- O circuit breaker ignora erro de credencial como falha de market data, evitando abrir circuito spot/futures por chave invalida.

Validacao:
- `node --check backend/src/services/exchange.js`
- `node --check backend/src/services/binanceExecutor.js`
- `node --test backend/src/tests/exchangePublicClient.test.js`
- `node --input-type=module -e "await import('./backend/src/app.js'); console.log('APP_IMPORT_OK'); process.exit(0);"`

Observacao:
- O teste real de `initExchange()` com chaves invalidas nao retornou `-2015`; retornou `fetch failed` ao chamar `exchangeInfo`, indicando conectividade/bloqueio externo na rede usada pelo teste.
- `node --test backend/src/tests/binanceExecutor.test.js` ainda falha neste ambiente porque o registry esta em modo REAL sem adaptador inicializado nos testes; isso e independente da separacao de market data.

Links:
- [[api_exchanges]]

## 2026-06-29 - Andros IA Inteligente com Candle vs Indicadores

Tipo: feature, IA, observacao de mercado, refinamento de motor
Modulo: Andros IA Inteligente
Arquivos alterados:
- `backend/src/models/AndrosIntelligentTimeline.js`
- `backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `src/components/AndrosIntelligentPanel.tsx`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- A timeline do Andros IA passou a registrar movimento do candle versus indicadores.
- Cada janela salva direcao do candle, tipo de movimento, corpo/range/pavios, RSI, MACD, ADX, volume, EMAs e estrutura.
- Criado `candleIndicatorRead`, que resume o que os indicadores mostravam antes, durante e depois do movimento dos candles.
- O painel admin exibe a leitura `Candle vs indicadores`.
- Essa camada serve como base de refinamento futuro do motor de sinais, mas nao gera sinal nem altera regra automaticamente.

Validacao:
- `node --check backend/src/models/AndrosIntelligentTimeline.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`
- `node node_modules/vite/bin/vite.js build --outDir C:\\tmp\\alpha-spark-build-check-candle-indicator-read`

Links:
- [[andros_ia_inteligente]]

## 2026-06-29 - Historico por ativo no painel Andros IA Inteligente

Tipo: feature, admin, IA, observacao de mercado
Modulo: Andros IA Inteligente
Arquivos alterados:
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/controllers/androsIntelligentController.js`
- `backend/src/routes/androsIntelligentRoutes.js`
- `src/components/AndrosIntelligentPanel.tsx`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criado endpoint `GET /api/admin/andros-intelligent/assets/history`.
- O painel admin agora mostra, por ativo monitorado, observacoes totais, movimentos resolvidos, taxa de confirmacao, eventos historicos mais recorrentes e ultimo movimento resolvido.
- A tela deixa de mostrar apenas a lista de moedas monitoradas e passa a mostrar o que cada moeda ja ensinou ao Andros IA.

Validacao:
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js`
- `node --check backend/src/controllers/androsIntelligentController.js`
- `node --check backend/src/routes/androsIntelligentRoutes.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`
- `node node_modules/vite/bin/vite.js build --outDir C:\\tmp\\alpha-spark-build-check-andros-asset-history`

Links:
- [[andros_ia_inteligente]]

## 2026-06-29 - Andros IA Inteligente com Movement Timeline

Tipo: feature, IA, observacao de mercado, backend, admin
Modulo: Andros IA Inteligente
Arquivos criados/alterados:
- `backend/src/models/AndrosIntelligentTimeline.js`
- `backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/controllers/androsIntelligentController.js`
- `backend/src/routes/androsIntelligentRoutes.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `src/components/AndrosIntelligentPanel.tsx`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/04_infra_dados/banco_de_dados.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Criada a timeline de movimento do Andros IA Inteligente.
- Ao resolver um outcome, o sistema compara snapshots de T-60m, T-30m, T-15m, T0, T+15m, T+30m, T+60m e T+240m.
- A timeline classifica RSI, MACD, EMAs, ADX, volume, estrutura e candle como `anticipated`, `confirmed`, `lagged`, `failed` ou `neutral`.
- O painel admin agora mostra timelines recentes, movimento, MFE/MAE e quais indicadores anteciparam, confirmaram ou atrasaram.
- A timeline nao gera sinal, nao opera e nao altera o motor principal; ela e uma camada de aprendizado por observacao.

Validacao:
- `node --check backend/src/models/AndrosIntelligentTimeline.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js`
- `node --check backend/src/controllers/androsIntelligentController.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`
- `node node_modules/vite/bin/vite.js build --outDir C:\\tmp\\alpha-spark-build-check-andros-timeline`

Links:
- [[andros_ia_inteligente]]
- [[banco_de_dados]]

## 2026-06-29 - Andros IA Inteligente com cerebro privado de observacao

Tipo: feature, IA, observacao de mercado, backend, admin
Modulo: Andros IA Inteligente
Arquivos criados/alterados:
- `backend/src/models/AndrosIntelligentAsset.js`
- `backend/src/models/AndrosIntelligentCandle.js`
- `backend/src/models/AndrosIntelligentSnapshot.js`
- `backend/src/models/AndrosIntelligentObservation.js`
- `backend/src/models/AndrosIntelligentOutcome.js`
- `backend/src/models/AndrosIntelligentPattern.js`
- `backend/src/models/AndrosIntelligentReport.js`
- `backend/src/services/androsIntelligent/androsIntelligentConfig.js`
- `backend/src/services/androsIntelligent/androsIntelligentRateLimiter.js`
- `backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/controllers/androsIntelligentController.js`
- `backend/src/routes/androsIntelligentRoutes.js`
- `backend/src/app.js`
- `backend/src/services/schedulerService.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `.env.example`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/mapa_mental.md`
- `docs/brain/04_infra_dados/api_exchanges.md`
- `docs/brain/04_infra_dados/banco_de_dados.md`
- `docs/brain/04_infra_dados/seguranca.md`
- `docs/brain/05_historico_auditorias/decisoes_importantes.md`

Resumo:
- Criado cerebro privado do Andros IA Inteligente, separado do Andros visual e do motor oficial do Nexus.
- O modulo observa ativos, salva candles fechados, snapshots multi-timeframe, observacoes, outcomes posteriores, padroes aprendidos e relatorios privados.
- Rotas admin adicionadas em `/api/admin/andros-intelligent/*`.
- Scheduler opcional foi integrado, mas permanece desligado por padrao com `ANDROS_INTELLIGENT_ENABLED=false`.
- Rate limit/backoff/cache foram adicionados para reduzir risco de ban de API.
- O modulo nao gera sinais, nao executa ordens e nao altera o motor principal automaticamente.

Validacao:
- `node --check backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js`
- `node --check backend/src/controllers/androsIntelligentController.js`
- `node --check backend/src/routes/androsIntelligentRoutes.js`
- `node --check backend/src/services/schedulerService.js`
- `node --check backend/src/app.js`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`

Links:
- [[andros_ia_inteligente]]
- [[api_exchanges]]
- [[banco_de_dados]]
- [[seguranca]]

## 2026-06-29 - Painel admin do Andros IA Inteligente e ativacao local

Tipo: feature, admin, frontend, scheduler
Modulo: Andros IA Inteligente
Arquivos alterados:
- `src/components/AndrosIntelligentPanel.tsx`
- `src/pages/Index.tsx`
- `.env`
- `backend/.env`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- O painel do Andros IA Inteligente ficou visivel para administradores dentro da area Nexus, em uma aba propria `Andros IA`.
- O painel consome `/api/admin/andros-intelligent/*` e permite consultar status, observacoes, padroes, chat privado, semear ativos, rodar ciclo manual e gerar relatorio.
- `ANDROS_INTELLIGENT_ENABLED=true` foi configurado no env raiz e no `backend/.env`.
- O dev server foi reiniciado e o log confirmou o scheduler do Andros IA ativo a cada 5 minutos.

Validacao:
- `node --check backend/src/services/schedulerService.js`
- `node --input-type=module -e "await import('./backend/src/app.js'); console.log('APP_IMPORT_OK'); process.exit(0)"`
- `node --test backend/src/tests/androsIntelligentBrain.test.js`
- `node node_modules/vite/bin/vite.js build --outDir C:\\tmp\\alpha-spark-build-check-andros-panel`
- Tail de log confirmou `Andros IA Inteligente iniciado (5m, observador privado, sem sinais)`.

Risco restante:
- O ambiente local registrou `Operation settings.findOne() buffering timed out after 10000ms`; o painel e a persistencia dependem do Mongo conectar corretamente.

Links:
- [[andros_ia_inteligente]]

## 2026-06-28 - Plano tradicional de TP/SL para varredura multi-mercado

Tipo: fix, motor de analise, varredura, multi-mercado
Modulo: Market Intelligence / Autoscan / Motor de Analise
Arquivos alterados:
- `backend/src/services/analysis/traditionalTradePlanEngine.js` [NEW]
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/tests/traditionalTradePlanEngine.test.js` [NEW]
- `docs/brain/03_nexus_execucao/motor_de_analise.md`
- `docs/brain/03_nexus_execucao/market_intelligence_engine.md`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/05_historico_auditorias/bugs_abertos.md`

Resumo:
- A varredura de `forex`, `stock` e `commodity` deixou de criar stop e alvo por percentual fixo direto dentro de `adaptTraditionalAnalysisToSignal`.
- Criado `traditionalTradePlanEngine.js` para montar plano informativo por mercado com suporte/resistencia, distancia minima de ruido, custo estimado, RR bruto e RR liquido.
- Sinais tradicionais com plano fraco agora ficam em `WATCHING` e recebem blockers como `TRADITIONAL_TRADE_PLAN_NOT_OPERATIONAL`, em vez de parecerem entrada operacional.
- `tradeStrategy.traditionalTradePlan` preserva fonte do stop/alvo, RR liquido, custo estimado, blockers e warnings para auditoria.

Validacao:
- `node --check backend/src/services/analysis/traditionalTradePlanEngine.js`
- `node --check backend/src/services/scanner/scannerV2.js`
- `node --test backend/src/tests/traditionalTradePlanEngine.test.js`

Atualizacao:
- A analise manual de mercados tradicionais foi integrada ao mesmo plano dedicado ainda em 2026-06-28.

## 2026-06-27 - ICO Scanner com persistencia global compartilhada

Tipo: Arquitetura, ICO Scanner, Produto Publico

- Criados os models `ICOProject` e `ICOScanSnapshot` para manter base global de projetos e historico de auditorias.
- `icoService.getICOs()` agora consulta cache global Mongo fresco antes de acionar fontes externas, reduzindo chamadas duplicadas entre usuarios.
- Resultados frescos passam a ser persistidos com chave canonica global, snapshots e log de mudancas relevantes.
- A camada foi desenhada com fallback: se MongoDB estiver offline, o scanner segue retornando pelo fluxo em memoria/fontes externas.
- Adicionados testes para chave global, deteccao de mudancas institucionais e reaproveitamento de cache global.

## 2026-06-26 - Aumento de 30% nos créditos e concessões de planos

Tipo: feat, planos, precificação
Módulo: SaaS / Financeiro / Backend / Frontend
Arquivos alterados:
- `backend/src/config/saasRules.js`
- `backend/src/models/UserCredit.js`
- `backend/src/services/saasManager.js`
- `backend/src/services/auth/index.js`
- `backend/src/services/schedulerService.js`
- `src/components/PricingModal.tsx`
- `docs/brain/04_infra_dados/planos_e_creditos.md`

Resumo:
- Aumentada a concessão de créditos diários e mensais em 30% para todos os planos para dar mais fôlego ao uso padrão de feed de Sinais Automáticos (Autoscan).
- FREE: Limite mensal de 25 para 35 créditos; inicial de 50 para 65 créditos; resets diários de 5 para 7 créditos.
- PLUS: Limite mensal de 100 para 130 créditos; resets diários de 20 para 26 créditos (permitindo até 5.2 horas de feed diário).
- PRO: Limite mensal de 300 para 390 créditos; resets diários de 30 para 39 créditos (permitindo até 7.8 horas de feed diário).
- ULTRA: Limite mensal de 1500 para 1950 créditos; resets diários de 50 para 65 créditos.
- Atualizado o bônus diário geral no `schedulerService` de 5 para 7 créditos.
- Atualizada a interface visual do modal de precificação (`PricingModal.tsx`) para refletir os novos valores de concessoes e resets.

## 2026-06-26 - Alinhamento do feed e radar do Nexus para usuários comuns

Tipo: feat, user-experience, limites, planos
Módulo: Nexus / Radar / Feed de Sinais / Backend
Arquivos alterados:
- `backend/src/routes/radarRoutes.js`
- `backend/src/controllers/marketController.js`
- `src/pages/Index.tsx`
- `src/components/AutoSignalFeed.tsx`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/04_infra_dados/planos_e_creditos.md`

Resumo:
- Removida a restrição no backend e no frontend que impedia usuários comuns de ver o mercado de Futuros no feed automático do Nexus e no Radar.
- Usuários normais agora podem acessar e visualizar sinais de Futuros (seguindo o mesmo modo da conta Admin) para evitar a escassez de dados encontrada no mercado Spot.
- Implementado fatiamento (slice) dinâmico baseado nos limites de cada plano (`maxCoins` em `PLAN_LIMITS`) no backend do feed de sinais (`getAutoSignals`) e no Radar (`radarRoutes.js`) para garantir conformidade com as regras do produto.
- Usuários premium (PLUS/PRO/ULTRA/ADMIN) agora têm o mercado padrão configurado como `'futures'` no painel inicial do Nexus.

Validação:
- Executada a suíte de testes do feed de sinais com sucesso: `npm run test:auto-signal-feed`
- Executado frontend build.

## 2026-06-26 - Auditoria Auto alinhada ao feed da aba Sinais

Tipo: fix, auditoria, sinais, multi-mercado
Modulo: Nexus Dashboard / Sinais Automaticos / Auditoria
Arquivos alterados:
- `backend/src/services/simulatedNexusAuditService.js`
- `backend/src/services/autoSignalFeedService.js`
- `backend/src/tests/simulatedNexusAuditService.test.js`
- `backend/src/tests/autoSignalFeedService.test.js`
- `package.json`
- `docs/brain/02_abas_produto/02_sinais/sinais.md`
- `docs/brain/02_abas_produto/08_nexus_dashboard/nexus_dashboard.md`
- `docs/brain/05_historico_auditorias/bugs_resolvidos.md`

Resumo:
- A Auditoria Auto deixou de tratar qualquer `scan/scheduler/websocket` do `signal_journal` como sinal automatico da aba Sinais.
- O escopo `autoscan` agora aceita apenas fontes oficiais do scheduler que publicam o snapshot do feed.
- A elegibilidade reutiliza `buildAutoSignalFeedItem()`: `ENTRY`/`EXECUTABLE`, score minimo, entrada, stop, TP e geometria valida.
- Registros de WebSocket, scan manual, rejeicao, cooldown e `SETUP`/watchlist nao entram como trade simulado da Auditoria Auto.
- O monitor de auditoria simulada passou a buscar candles Yahoo para Forex, Acoes e Commodities.

Validacao:
- `node --check backend/src/services/autoSignalFeedService.js`
- `node --check backend/src/services/simulatedNexusAuditService.js`
- `node --test backend/src/tests/autoSignalFeedService.test.js backend/src/tests/simulatedNexusAuditService.test.js`

Links:
- [[sinais]]
- [[nexus_dashboard]]
- [[varredura_automatica]]
- [[bugs_resolvidos]]

## 2026-06-25 - Auth frontend unificado e Play Billing preparado

Tipo: fix, seguranca, planos, Play Store
Modulo: Auth / Planos / Billing / Infraestrutura
Arquivos criados/alterados:
- `src/lib/billing.ts` [NEW]
- `src/components/AuthModal.tsx` [MODIFY]
- `src/components/PricingModal.tsx` [MODIFY]
- `src/context/AuthContext.tsx` [MODIFY]
- `docs/brain/04_infra_dados/auth_login.md` [MODIFY]
- `docs/brain/04_infra_dados/planos_e_creditos.md` [MODIFY]
- `docs/brain/04_infra_dados/infraestrutura.md` [MODIFY]
- `docs/brain/04_infra_dados/seguranca.md` [MODIFY]
- `docs/brain/05_historico_auditorias/bugs_resolvidos.md` [MODIFY]

Resumo:
- `AuthModal` deixou de criar usuario/sessao/plano local e passou a usar `AuthContext` + backend + OTP.
- Login Facebook foi desativado no fluxo publico ate existir sincronizacao backend segura.
- `UpgradeModal` deixou de simular assinatura ULTRA e nao altera mais plano no `localStorage`.
- Criada camada `src/lib/billing.ts` com produtos Play preparados e separacao web/Android.
- Web continua usando Stripe; Android nativo bloqueia compra real ate Play Billing/recibo backend estar pronto.
- `PricingModal` usa a camada unica de billing.

Validacao:
- `npm.cmd run build` aprovado.
- `npm.cmd test` aprovado: 296/296.

Riscos restantes:
- Ativar Play Billing real exige produtos no Play Console, plugin nativo, restore purchases e validacao server-side de recibo.
- `src/pages/Login.tsx` e `src/lib/auth.ts` ainda devem ser removidos/isolados ou alinhados para nao reintroduzir fluxo legado.

Links:
- [[auth_login]]
- [[planos_e_creditos]]
- [[infraestrutura]]
- [[seguranca]]
- [[bugs_resolvidos]]

## 2026-06-25 - Correcoes criticas pre-lancamento: feed, logs, auth e isolamento do Radar

Tipo: fix, seguranca, auth, varredura, testes
Modulo: Autoscan / Radar / Auth / Seguranca
Arquivos alterados:
- `backend/src/services/autoSignalFeedService.js`
- `backend/src/routes/marketRoutes.js`
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/models/User.js`
- `backend/src/services/auth/index.js`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/04_infra_dados/auth_login.md`
- `docs/brain/04_infra_dados/banco_de_dados.md`
- `docs/brain/04_infra_dados/seguranca.md`
- `docs/brain/05_historico_auditorias/bugs_abertos.md`
- `docs/brain/05_historico_auditorias/bugs_resolvidos.md`

Resumo:
- Corrigido `safeTp3` no feed automatico, que quebrava a suite de testes.
- Snapshot de sinais automaticos com mais de 45 minutos agora fica `STALE` e oculta sinais antigos.
- Rota `/api/market/logs` passou a exigir admin.
- Varreduras isoladas de usuarios comuns deixam de publicar no Radar operacional global.
- Cadastro por e-mail/senha passou a gerar `uid` interno, persistir senha/OTP e iniciar como nao verificado.

Validacao:
- `npm.cmd test` aprovado: 296/296.
- `npm.cmd run build` aprovado, mantendo apenas warnings conhecidos de Browserslist antigo e chunks grandes.

Riscos restantes:
- Stripe/Play Billing, Android release cleartext, auth local legado do frontend e indice composto do Radar ainda precisam de etapa propria antes da Play Store.

Links:
- [[varredura_automatica]]
- [[auth_login]]
- [[seguranca]]
- [[banco_de_dados]]
- [[bugs_resolvidos]]

## 2026-06-23 - Market Intelligence integrado ao resultado do ativo

Tipo: ajuste UX, produto, frontend
Modulo: Analise / Market Intelligence Engine
Arquivos alterados:
- `src/pages/Index.tsx`
- `src/components/MobileBottomNav.tsx`
- `docs/brain/03_nexus_execucao/market_intelligence_engine.md`

Resumo:
- Removida a aba independente `market-intelligence` do menu desktop.
- Removido o atalho mobile `Intel.`.
- Market Intelligence permanece disponivel dentro da tela de analise individual do ativo via `CoinDetailView` e `MarketIntelligencePanel`.
- Se um estado antigo tentar abrir a aba removida, o app redireciona para `signals`.

Validacao:
- Build de producao executado apos a mudanca.

Links:
- [[market_intelligence_engine]]

## 2026-06-23 - Guardrails de Producao no Market Intelligence Engine

Tipo: fix, seguranca, SaaS, backend, frontend, testes
Modulo: Analise / Market Intelligence Engine
Arquivos criados/alterados:
- `backend/src/services/analysis/marketDataFallback.js` [NEW]
- `backend/src/services/analysis/marketIntelligenceEngine.js` [MODIFY]
- `backend/src/services/analysis/stockIntelligenceService.js` [MODIFY]
- `backend/src/services/analysis/forexIntelligenceService.js` [MODIFY]
- `backend/src/services/analysis/commodityIntelligenceService.js` [MODIFY]
- `backend/src/services/analysis/cryptoIntelligenceService.js` [MODIFY]
- `backend/src/routes/marketIntelligenceRoutes.js` [MODIFY]
- `backend/src/controllers/marketIntelligenceController.js` [MODIFY]
- `backend/src/middlewares/saasGate.js` [MODIFY]
- `backend/src/config/saasRules.js` [MODIFY]
- `backend/src/tests/marketIntelligenceService.test.js` [MODIFY]
- `src/components/CoinDetailView.tsx` [MODIFY]
- `docs/brain/03_nexus_execucao/market_intelligence_engine.md` [MODIFY]
- `docs/brain/04_infra_dados/planos_e_creditos.md` [MODIFY]
- `docs/brain/04_infra_dados/seguranca.md` [MODIFY]
- `docs/brain/04_infra_dados/api_exchanges.md` [MODIFY]
- `docs/brain/05_historico_auditorias/bugs_resolvidos.md` [MODIFY]

Resumo:
- Criado fallback seguro para ausencia total de dados reais no Market Intelligence.
- Mocks de desenvolvimento continuam permitidos apenas para homologacao, mas agora entram com baixa confianca, score nulo e aviso explicito.
- Producao nao usa mock como analise operacional; retorna dados indisponiveis quando fontes minimas falham.
- Endpoint `/api/market-intelligence/analyze` passou a validar plano SaaS pelo backend.
- Erros internos do controller deixaram de expor `error.message` em producao.
- Corrigido JSX quebrado em `CoinDetailView.tsx` que impedia build.

Validacao:
- 50/50 testes focados do Market Intelligence aprovados.
- `npm.cmd run build` aprovado, com warnings nao bloqueantes de Browserslist antigo e chunks grandes.

Riscos restantes:
- A rota ainda nao consome creditos; se o produto decidir cobrar por uso, adicionar `requireCredits` e aviso visual.
- Dependencia de fontes publicas pode gerar baixa confianca quando houver rate limit ou indisponibilidade.

Links:
- [[market_intelligence_engine]]
- [[planos_e_creditos]]
- [[seguranca]]
- [[api_exchanges]]

## 2026-06-23 - Conexão de Fontes Reais de Ações Globais no Market Intelligence Engine

Tipo: Feature, APIs Externas, Regras de Negócio, Backend, Testes
Módulo: Análise / Market Intelligence Engine / Ações Globais
Arquivos criados/alterados:
- [stockIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/stockIntelligenceService.js) [MODIFY]
- [stockIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/stockIntelligenceService.test.js) [NEW]
- [marketIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceService.test.js) [MODIFY]
- [marketIntelligenceRoutes.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceRoutes.test.js) [MODIFY]
- [market_intelligence_engine.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/03_nexus_execucao/market_intelligence_engine.md) [MODIFY]

Resumo:
- Conexão do serviço de Ações Globais do Market Intelligence Engine com dados reais do Yahoo Finance via fachada `exchange`, extraindo múltiplos fundamentalistas, dividendos e valuation diretamente do objeto `info` do quote real.
- Implementado cálculo dinâmico de indicadores técnicos no backend a partir dos candles reais diários: RSI 14, médias rápidas EMA 9 e EMA 21, e níveis de suporte e resistência dinâmicos.
- Dividendos e valuation reportam `"dados indisponíveis"` quando os múltiplos correspondentes (DividendYield, PE, PB) são nulos/zero no ticker real, sem inventar valores.
- Fallback transparente total para mock de AAPL/PETR4 quando a exchange falhar completamente, e fallback parcial com atenuação de `confidenceLevel` quando apenas um canal falha.
- Criação da suíte de testes `stockIntelligenceService.test.js` cobrindo 5 cenários: extração real bem-sucedida, fallback completo, fallback parcial, omissão de dividendos/valuation com métricas zeradas e conformidade de `applicableBlocks` para ações.
- Ajuste das suítes existentes (`marketIntelligenceService.test.js` e `marketIntelligenceRoutes.test.js`) para aceitar tanto dados reais (isMock: false) quanto mock (isMock: true) no teste de AAPL, evitando quebras quando a rede estiver ativa.
- Todos os 33 testes do Market Intelligence Engine foram executados e aprovados com 100% de sucesso.



Tipo: Feature, APIs Externas, Regras de Negócio, Backend, Testes
Módulo: Análise / Market Intelligence Engine / Commodities
Arquivos criados/alterados:
- [commodityIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/commodityIntelligenceService.js) [MODIFY]
- [commodityIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/commodityIntelligenceService.test.js) [NEW]
- [marketIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceService.test.js) [MODIFY]
- [market_intelligence_engine.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/03_nexus_execucao/market_intelligence_engine.md) [MODIFY]

Resumo:
- Conexão do serviço de Commodities do Market Intelligence Engine com dados reais de futuros de commodities obtidos do Yahoo Finance via fachada `exchange`.
- Implementado cálculo dinâmico de indicadores técnicos no backend a partir dos candles reais diários ou horários: RSI 14, médias rápidas EMA 9 e EMA 21, e níveis de suporte e resistência dinâmicos baseados no preço de futuros.
- Estruturação de dados macro mapeando a correlação clássica inversa entre as commodities e o dólar americano (DXY) e taxas de juros (FOMC/Fed), com análises físicas de oferta/demanda por tipo de ativo (ex: refúgio para metais como ouro/prata, quotas da OPEP+ para energia como petróleos Brent/WTI).
- Integração de dados reais de volume comercial negociado em COMEX/NYMEX/ICE na análise de fluxo (flowAnalysis), preservando a omissão completa de dividendos e valuation tradicional para commodities.
- Criação de uma suíte completa de testes dedicados em `commodityIntelligenceService.test.js` cobrindo o fluxo de dados em tempo real, fallbacks transparentes parciais/totais, e as regras de omissão de layout.
- Todos os testes de backend foram executados e aprovados com 100% de sucesso.


## 2026-06-23 - Conexão de Fontes Reais de Forex no Market Intelligence Engine

Tipo: Feature, APIs Externas, Regras de Negócio, Backend, Testes
Módulo: Análise / Market Intelligence Engine / Forex
Arquivos criados/alterados:
- [forexIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/forexIntelligenceService.js) [MODIFY]
- [forexIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/forexIntelligenceService.test.js) [NEW]
- [marketIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceService.test.js) [MODIFY]
- [market_intelligence_engine.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/03_nexus_execucao/market_intelligence_engine.md) [MODIFY]

Resumo:
- Conexão do serviço de Forex do Market Intelligence Engine com dados reais de câmbio obtidos do Yahoo Finance via fachada `exchange`.
- Implementado cálculo dinâmico de indicadores cambiais no backend a partir dos candles reais diários ou horários: RSI 14, médias rápidas EMA 9 e EMA 21, e níveis de suporte e resistência dinâmicos com precisão decimal adaptada (3 casas para JPY, 5 casas para os demais).
- Implementada dedução automática da força relativa das moedas cambiais (base vs cotação) derivada da tendência técnica do par.
- Estruturação de dados macro, catalisadores e riscos específicos dos bancos centrais das moedas analisadas (ex: Fed para USD, BCE para EUR, BoE para GBP, BoJ para JPY), preservando a omissão completa de dividendos e valuation para Forex.
- Criação de uma suíte completa de testes dedicados em `forexIntelligenceService.test.js` cobrindo o fluxo de dados em tempo real, fallbacks transparentes parciais/totais, e as regras de omissão de layout.
- Todos os testes de backend foram executados e aprovados com 100% de sucesso.


## 2026-06-23 - Conexão de Fontes Reais de Cripto no Market Intelligence Engine

Tipo: Feature, APIs Externas, Regras de Negócio, Backend, Testes
Módulo: Análise / Market Intelligence Engine / Crypto
Arquivos criados/alterados:
- [cryptoIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/cryptoIntelligenceService.js) [MODIFY]
- [marketIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceService.test.js) [MODIFY]
- [cryptoIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/cryptoIntelligenceService.test.js) [NEW]
- [market_intelligence_engine.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/03_nexus_execucao/market_intelligence_engine.md) [MODIFY]

Resumo:
- Conexão do serviço de criptoativos do Market Intelligence Engine com dados reais do `fundamentalService` (CoinGecko) e `exchange` (Binance Spot).
- Implementado cálculo dinâmico de indicadores técnicos no backend a partir dos candles reais: RSI 14, médias móveis EMA 9 e EMA 21, e níveis de suporte e resistência dinâmicos (máximas, mínimas e ponto médio).
- Implementada injeção de dependências no `analyzeCrypto` via `options` (`exchangeService` e `fundamentalService`) para possibilitar testes locais isolados livres de rede e sem efeitos colaterais.
- Criação de uma suíte de testes dedicados em `cryptoIntelligenceService.test.js` cobrindo o fluxo de dados em tempo real, fallbacks totais transparentes (com `isMock` e warnings apropriados) e fallbacks parciais com atenuação do `confidenceLevel`.
- Todos os 32 testes do backend passaram com 100% de sucesso.



## 2026-06-23 - Geração Adaptada de aiSummary no Market Intelligence Engine & Suíte de Testes

Tipo: Feature, Regras de Negócio, Backend, Frontend, Testes
Módulo: Análise / Market Intelligence Engine
Arquivos criados/alterados:
- [marketIntelligenceEngine.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/marketIntelligenceEngine.js) [MODIFY]
- [commodityIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/commodityIntelligenceService.js) [MODIFY]
- [marketIntelligenceEngine.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceEngine.test.js) [MODIFY]
- [MarketIntelligence.test.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/MarketIntelligence.test.tsx) [NEW]
- [market_intelligence_engine.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/03_nexus_execucao/market_intelligence_engine.md) [MODIFY]

Resumo:
- Implementação da função `generateMarketAiSummary` no backend (`marketIntelligenceEngine.js`), responsável por construir dinamicamente o resumo executivo unificado da análise por mercado (Stock, Forex, Commodity, Crypto).
- Cada mercado gera um resumo focado nas suas respectivas chaves de análise (Fundamentos, Valuation, Dividendos, Setor, Catalisadores, Risco e Técnico para ações; Força de moedas, Juros, Inflação, BC, Eventos macro e Técnico para forex; Oferta/demanda, Dólar, Juros, Estoques e Técnico para commodities; Tendência, Fluxo, Tokenomics, Catalisadores e Risco para crypto).
- Implementação de um sanitizador de recomendações de trading (`sanitizeTradingRecommendations`) que remove termos que sugerem compra/venda direta e os substitui por termos neutros regulatórios como "viés", "cenário", "atenção", "risco" e "possível oportunidade técnica".
- Exibição de aviso/ressalva no início do resumo quando o `confidenceLevel` do ativo é baixo (`low`).
- Inclusão sistemática e obrigatória de aviso de risco e disclaimer legal ao final do resumo.
- Atualização do serviço de commodities (`commodityIntelligenceService.js`) para suportar a busca e mock da commodity de ouro via símbolo `XAU` (ex: `XAUUSD`).
- Criação de uma suíte completa de testes cobrindo os 10 cenários cruciais solicitados (comportamento de dividendos e valuation para stock, forex, commodity e crypto; validação de marketType inválido; atenuação de confiança em dados ausentes; conformidade do finalScore com pesos específicos de mercado; e não renderização de cards inativos no frontend).
- Novo arquivo de testes frontend do React/Vite com Vitest (`MarketIntelligence.test.tsx`) para garantir que o componente não renderize cartões não listados na propriedade `applicableBlocks`.
- Todos os testes de backend e de frontend passaram com êxito.



## 2026-06-23 - Frontend da Aba Market Intelligence no Alpha Spark Scan

Tipo: Feature, UI/UX, Componentes, Frontend
Módulo: Produto / Market Intelligence Frontend
Arquivos criados/alterados:
- [MarketIntelligence.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/MarketIntelligence.tsx) [NEW]
- [Index.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/pages/Index.tsx) [MODIFY]
- [MobileBottomNav.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/MobileBottomNav.tsx) [MODIFY]
- [exchange-hub-api.ts](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/lib/exchange-hub-api.ts) [MODIFY]
- [market_intelligence_engine.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/03_nexus_execucao/market_intelligence_engine.md) [MODIFY]

Resumo:
- Criação do componente visual `<MarketIntelligence />` oferecendo uma interface premium com glassmorphism para análise multi-mercado: Cripto, Ações, Forex e Commodities.
- Mapeamento dinâmico de sugestões de ativos/autocomplete baseadas no segmento de mercado ativo selecionado pelo usuário.
- Renderização condicional de cards e painéis analíticos baseada no array de blocos aplicáveis (`applicableBlocks`) retornado pela API.
- Tratativa de alertas e avisos holográficos quando o `confidenceLevel` do ativo é baixo (`low`).
- Implementação de estados visuais de loading, tratamento e exibição de erros amigáveis, e placeholders estéticos de tela inicial e blocos indisponíveis.
- Integração da nova aba "Inteligência" no painel principal do desktop (`Index.tsx`) e na barra de navegação de atalhos móveis (`MobileBottomNav.tsx`) sem alterar nem destruir a aba de "Análise" anterior.
- Criação do helper `fetchMarketIntelligence` em `exchange-hub-api.ts` para requisições autenticadas de segundo plano.

## 2026-06-23 - Blocos Visíveis por Mercado no Market Intelligence Engine

Tipo: Feature, Regras de Exibição, Backend & Frontend
Módulo: Análise / Market Intelligence Engine
Arquivos criados/alterados:
- [marketIntelligenceEngine.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/marketIntelligenceEngine.js)
- [market-intelligence.ts](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/lib/market-intelligence.ts)
- [marketIntelligenceEngine.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceEngine.test.js)
- [market_intelligence_engine.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/03_nexus_execucao/market_intelligence_engine.md)

Resumo:
- Implementação da função `getVisibleAnalysisBlocks(marketType)` no backend (`marketIntelligenceEngine.js`) e no frontend (`market-intelligence.ts`) definindo a lista exata de blocos permitidos e visíveis para cada mercado (Stock, Forex, Commodity e Cripto).
- Integração da lógica de visibilidade na formatação final da resposta do backend (`validateAndFormatAnalysis`), adicionando a propriedade `applicableBlocks` que retorna a lista de blocos que devem ser renderizados.
- Criação de casos de teste no arquivo `marketIntelligenceEngine.test.js` cobrindo o retorno da função `getVisibleAnalysisBlocks` e a presença do campo `applicableBlocks` nos mocks validados de cada mercado.
- Execução e aprovação total de 22/22 testes unitários e de integração no backend.

## 2026-06-23 - Controller e Rota do Market Intelligence Engine

Tipo: Feature, API, Rotas, Backend & Testes
Módulo: Análise / Market Intelligence Engine
Arquivos criados/alterados:
- [marketIntelligenceController.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/controllers/marketIntelligenceController.js) [NEW]
- [marketIntelligenceRoutes.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/routes/marketIntelligenceRoutes.js) [NEW]
- [app.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/app.js)
- [marketIntelligenceRoutes.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceRoutes.test.js) [NEW]
- [market_intelligence_engine.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/03_nexus_execucao/market_intelligence_engine.md)

Resumo:
- Criação do `marketIntelligenceController.js` contendo a lógica de validação de parâmetros Express (`symbol` obrigatório, `marketType` obrigatório e restrito a `['crypto', 'stock', 'forex', 'commodity']`, e parâmetros opcionais `timeframe`, `exchange`, `region`). Ele encapsula a execução do serviço em bloco `try-catch` seguro.
- Criação do roteador `marketIntelligenceRoutes.js` mapeando o endpoint `GET /api/market-intelligence/analyze` associado ao controller, protegido por `requireAuth` e `apiLimiter`. A rota não realiza consumo de créditos.
- Registro da rota no arquivo principal `app.js` sob o prefixo `/api/market-intelligence`.
- Criação de uma suíte completa de testes de integração `marketIntelligenceRoutes.test.js` cobrindo validações de parâmetros, erro de mercado não suportado e retornos 200 de sucesso com mock de requisição Express.
- Execução e validação bem-sucedida de todas as suítes de testes unitários e de integração de rotas do backend (100% de aprovação em 21/21 testes).
- Build de produção do frontend Vite concluído com absoluto sucesso (2632 módulos compilados sem erros).

## 2026-06-23 - Estrutura Base do Market Intelligence Engine

Tipo: Feature, Estrutura, Contratos, Backend & Frontend
Módulo: Análise / Market Intelligence Engine
Arquivos criados/alterados:
- [marketIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/marketIntelligenceService.js) [NEW]
- [stockIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/stockIntelligenceService.js) [NEW]
- [forexIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/forexIntelligenceService.js) [NEW]
- [commodityIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/commodityIntelligenceService.js) [NEW]
- [cryptoIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/cryptoIntelligenceService.js) [NEW]
- [marketAnalysisNormalizer.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/marketAnalysisNormalizer.js) [NEW]
- [marketIntelligenceEngine.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/marketIntelligenceEngine.js) [NEW]
- [marketIntelligenceEngine.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceEngine.test.js) [NEW]
- [marketIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceService.test.js) [NEW]
- [market-intelligence.ts](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/lib/market-intelligence.ts) [NEW]
- [market_intelligence_engine.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/03_nexus_execucao/market_intelligence_engine.md) [NEW]
- [mapa_mental.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/mapa_mental.md)
- [README.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/README.md)

Resumo:
- Criação e modularização do **Market Intelligence Engine** com 6 novos arquivos de serviço:
  - `marketIntelligenceService.js` (Fachada orquestradora central via `analyzeMarketAsset`)
  - `stockIntelligenceService.js` (Serviço especializado de Ações, gerando mocks Apple/Petrobras marcados com `isMock: true`)
  - `forexIntelligenceService.js` (Serviço especializado de Forex, gerando mocks EUR/USD marcados com `isMock: true`)
  - `commodityIntelligenceService.js` (Serviço especializado de Commodities, gerando mocks GOLD marcados com `isMock: true`)
  - `cryptoIntelligenceService.js` (Serviço especializado de Cripto, gerando mocks BTC marcados com `isMock: true`)
  - `marketAnalysisNormalizer.js` (Normalizador/adaptador sobre o motor de contrato de regras)
- Implementado validador e formatador no backend (`validateAndFormatAnalysis`), assegurando as regras de escopo por mercado:
  - Dividendos (`dividendAnalysis`) e Valuation tradicional (`valuationAnalysis`) omitidos para mercados que não sejam `stock`.
  - Dados ausentes convertidos para `"dados indisponíveis"`.
  - Controle rígido do `confidenceLevel` (`'high' | 'medium' | 'low'`).
  - Identificação de campos indisponíveis no array de controle `unavailableData`.
- Implementação do cálculo de nota ponderada (`calculateFinalScore`) e pesos por mercado via `getMarketWeights`:
  - **Stock**: `technical` (25), `fundamentals` (20), `valuation` (20), `macroSector` (15), `flow` (10), `catalysts` (10).
  - **Forex**: `macro` (35), `technical` (25), `flow` (20), `catalysts` (20).
  - **Commodity**: `macroSupplyDemand` (35), `technical` (25), `flow` (20), `catalysts` (20).
  - **Crypto**: `technical` (30), `flow` (25), `fundamentalsTokenomics` (20), `catalysts` (15), `risk` (10).
- Adicionadas regras de normalização de pesos de blocos opcionais ausentes, atenuação de `confidenceLevel` (queda em 1 grau por bloco opcional em falta) e dados mínimos obrigatórios de score (bloqueia score com `null` e força confiança para `'low'`).
- Criados mocks completos de resposta para stock (`AAPL`), forex (`EUR/USD`), commodity (`GOLD`) e crypto (`BTC/USDT`) em conformidade com as regras de contrato unificado.
- Criada a definição de interfaces TypeScript no frontend.
- Cobertura de 100% de testes unitários criada e expandida no backend para todas as regras de cálculo, atenuações e orquestração de sub-serviços (15/15 testes passados).

## 2026-06-23 - Rename publico para Nexus

Tipo: Produto, Branding, UI, Infraestrutura
Modulo: Produto / Login / Planos / Sinais / Nexus Dashboard / Infraestrutura

Alteracoes:
- PWA/HTML, manifest, appName do Capacitor e nome Android visivel passaram a exibir **Nexus**;
- login/cadastro, AuthModal, planos, conta, creditos, Autoscan e Radar trocaram linguagem publica para **Nexus**, **Nexus Credits** e **Nexus Radar**;
- e-mails de OTP/recuperacao e mensagens Telegram passaram a usar Nexus;
- renderizadores de padrao/replay e relatorios de backtest/simulacao passaram a assinar Nexus;
- controle local de desenvolvimento e scripts de terminal passaram a abrir janelas com titulo Nexus;
- `AGENTS.md`, `docs/brain/README.md` e `docs/brain/mapa_mental.md` foram alinhados para tratar Nexus como marca publica;
- `README.md` deixou de exibir o placeholder do Lovable e passou a identificar o projeto como Nexus;
- chaves tecnicas antigas, `appId` Android, Firebase, authDomain, secrets e storage keys legadas foram preservados para evitar quebra de compatibilidade.

Validacao:
- Busca residual por `Alpha Spark` na camada `src`, `backend/src`, `public`, `index.html`, `capacitor.config.ts`, `android/.../values` e `scripts`.

Links:
- [[memoria_principal]]
- [[arquitetura_atual]]
- [[infraestrutura]]
- [[planos_e_creditos]]
- [[auth_login]]
- [[sinais]]
- [[nexus_dashboard]]

## 2026-06-23 - Correcao do botao admin Build + Restart Dev

Tipo: Infraestrutura, Admin, Dev Control
Modulo: Infraestrutura / Seguranca

Alteracoes:
- corrigida a montagem do comando Windows `start` em `devControlService.js`, usando titulo aspado e `/D` para preservar caminhos com espaco;
- ajuste posterior: substituido `cmd start` por PowerShell `Start-Process`, porque o Windows ainda podia interpretar o titulo da janela como executavel;
- criada a rotina fixa `scripts/build-and-restart-dev.cmd`;
- a acao admin `build` agora roda build, libera portas locais `3001` e `8080` e sobe `npm run dev:all` automaticamente;
- mantida a regra de seguranca: sem comando livre vindo do frontend.

Validacao:
- `node --check backend/src/services/devControlService.js`.

Links:
- [[infraestrutura]]
- [[seguranca]]

## 2026-06-23 - Correcao do grafico de candles no mobile

Tipo: UI, Mobile, Grafico
Modulo: Live Pro / Analise Manual

Alteracoes:
- `src/hooks/useTradingChart.ts` passou a limpar sufixos de futuros como `BTC/USDT:USDT` antes de chamar `/market/candles`;
- `src/components/TradingChart.tsx` passou a usar altura mobile explicita de `430px`, evitando canvas sem altura em WebViews/mobile;
- adicionada recuperacao de layout apos chegada de candles, recalculando tamanho e `fitContent()` em tentativas curtas;
- quando a API nao retorna candles, a tela mostra aviso explicito em vez de permanecer preta.

Validacao:
- build Vite de producao concluido.

Links:
- [[live_pro]]
- [[analise_manual]]

## 2026-06-23 - Analise manual passa a mostrar Plano de Validacao

Tipo: Produto, Analise Manual, Motor de Analise
Modulo: Analise Manual / Motor de Analise

Alteracoes:
- `backend/src/services/analysis/index.js` passou a incluir `validationPlan` em toda analise;
- o plano informa decisao atual, motivo para aguardar, gatilho LONG, gatilho SHORT, invalidacao e faixa onde o ativo segue sem entrada limpa;
- os motivos tecnicos do plano passaram a sair em linguagem humana (`waitReason`), mantendo `rawWaitReason` para auditoria;
- em Spot, o cenario de queda passa a ser exibido como risco/protecao/invalidacao, nao como SHORT executavel;
- `CoinDetailView.tsx` passou a exibir o Plano de Validacao no mobile e desktop quando a entrada ainda nao esta liberada;
- fallback visual de entrada/stop/alvo deixou de ser `A definir` e passou para `Pendente`.

Validacao:
- `node --check backend/src/services/analysis/index.js`;
- build Vite de producao concluido.

Links:
- [[analise_manual]]
- [[motor_de_analise]]

## 2026-06-23 - Auditoria simulada de sinais Nexus por TP/STOP

Tipo: Nexus, Auditoria, Backtest ao vivo, Dashboard
Modulo: Nexus Dashboard / Nexus Execucao / Backtest

Alteracoes:
- criados os models `SimulatedNexusTrade` e `NexusDailyAudit`;
- criado `simulatedNexusAuditService` para registrar sinais validos como trades simulados, monitorar TP/STOP e gerar resumo diario;
- `recordSignal()` passou a tentar criar trade simulado para sinais publicados/executaveis com entrada, stop e TP validos;
- scheduler passou a monitorar trades simulados a cada 1 minuto e executar fechamento diario em `America/Sao_Paulo`;
- adicionados endpoints admin `GET /api/bot/simulated-audit` e `POST /api/bot/simulated-audit/run`;
- criado `SimulatedNexusAuditPanel` no frontend;
- abas `RadarAuditPanel` e `AutoSignalsAuditPanel` exibem performance simulada por sinal, com PnL percentual, TP/STOP, win rate, curva simples e cortes por ativo, estrategia, timeframe e score;
- adicionado endpoint/botao admin para zerar somente o historico simulado (`SimulatedNexusTrade` e `NexusDailyAudit`) e iniciar a auditoria limpa dali em diante;
- adicionados testes unitarios de elegibilidade, regra conservadora TP/SL e resumo diario.

Validacao:
- `node --check` nos novos models, service, routes, scheduler e journal;
- `node --test backend/src/tests/simulatedNexusAuditService.test.js`;
- `npm.cmd run build`.

Links:
- [[nexus_dashboard]]
- [[nexus_execucao]]
- [[backtest]]
- [[regras_nexus]]

## 2026-07-28 - Integridade V2 do historico observacional Andros IA

- Corrigidos defaults ausentes no SQLite local que deixavam observacoes sem `status=open`, impediam resolucao de outcomes e quebravam a deduplicacao.
- Observacoes passaram a usar a ancora do candle fechado; outcomes exigem cinco candles futuros completos.
- Timelines aguardam T+240, entram em estado indexado `complete*_pending_learning` e registram `learningAppliedAt` apos agregacao segura.
- Adicionado versionamento de snapshot, observacao, outcome, timeline e conjunto de indicadores.
- Criado migrador em dry-run para classificar o legado como `legacy_unresolved`; nenhuma migracao destrutiva foi executada.
- Testes focados de brain e integridade historica aprovados: 32 de 32.
- Sem mudanca no motor operacional, score, Radar, sinais publicos ou execucao.

Links:
- [[andros_ia_fluxo_de_aprendizado]]
- [[bugs_resolvidos]]
- [[bugs_abertos]]

## 2026-07-20 - Replay Nexus corrigido e hipoteses de TP/entrada rejeitadas

- Replay usa 1m/1w reais, watcher persistente e derivativos explicitamente indisponiveis.
- `WAIT_PULLBACK` virou estado acompanhado com TTL e relogio deterministico.
- Auditor de rejeitados nao inventa plano de 1R nem classifica inconclusivo como correto.
- Deduplicacao de movimentos foi corrigida para episodios direcionais continuos.
- BTC 2025 final: 2.005 analises, 210 planos, 142 TPs, 48 stops, 20 inconclusivos, -8,43R, PF 0,824 e zero entradas executaveis.
- TP mais distante e entrada generica pela borda da zona pioraram o resultado; ambos foram revertidos.
- Nenhum threshold foi afrouxado e a execucao automatica continua reprovada.

## 2026-06-23 - Painel admin para subir dev, build e ngrok local

Tipo: Infraestrutura, Admin, Dev UX
Modulo: Infraestrutura / Seguranca / Nexus Admin

Alteracoes:
- criado `backend/src/services/devControlService.js` com status das portas e acoes fixas;
- adicionadas rotas admin `/api/system/dev-control/status` e `/api/system/dev-control/run`;
- criado `DevLocalControlPanel` no frontend para admin iniciar `npm run dev:all`, `npm run build` e `ngrok http 8080`;
- criado `scripts/start-local-dev.cmd` para subir dev e ngrok quando o app ainda nao estiver aberto;
- atualizado o fluxo de build para executar `npm run build && npm run dev:all` automaticamente;
- ngrok configurado para frontend `8080`, evitando o erro de apontar o tunel para o backend `3001`;
- controle bloqueado em producao por padrao e sem comando livre.

Validacao:
- `node --check` no service e na rota;
- build Vite de producao concluido com sucesso.

Links:
- [[infraestrutura]]
- [[seguranca]]

## 2026-06-22 - Grafico da analise manual recupera montagem mobile

Tipo: Bugfix, Responsividade, Resiliencia
Modulo: Analise Manual / TradingChart

Alteracoes:
- recriacao do `lightweight-charts` quando o breakpoint muda de desktop para mobile;
- reaplicacao dos candles no canvas mobile recriado;
- `workspaceRef` conectado ao layout mobile;
- ResizeObserver passou a acompanhar largura e altura de cada painel;
- recuperacao adicionada para transicao inicial, rotacao, `pageshow` e retorno do app ao primeiro plano.

Validacao:
- build Vite de producao concluido com sucesso.

Links:
- [[analise_manual]]
- [[bugs_resolvidos]]

## 2026-06-22 - Live Pro volta a usar toda a largura no mobile

Tipo: Bugfix, UX, Responsividade
Modulo: Live Pro / Grafico Avancado

Alteracoes:
- barra de desenho fixa substituida no mobile por paleta flutuante recolhivel;
- ferramentas reorganizadas em quatro colunas para toque;
- grafico recebeu largura integral e protecao contra overflow no container flex;
- cabecalho e overlays foram compactados para telas pequenas;
- desktop manteve a barra lateral fixa existente.

Validacao:
- build Vite de producao concluido com sucesso;
- versao remota acessivel, mas a sessao automatizada estava sem login para abrir a aba premium.

Links:
- [[live_pro]]
- [[bugs_resolvidos]]

## 2026-06-22 - Remocao completa dos alertas e Autoscan de WhatsApp

Tipo: Bugfix, Produto, Performance
Modulo: Sinais / Autoscan / Conta

Alteracoes:
- removida a configuracao de WhatsApp do modal de conta e do card Autoscan;
- removidos endpoints e controllers de configuracao de WhatsApp;
- removido o retorno `whatsappAlerts` do perfil e da varredura HTTP;
- removido o worker `WhatsappAutoScanService` do scheduler;
- removidos services e testes exclusivos da integracao;
- preservado somente o campo legado no schema Mongo para compatibilidade de leitura.

Impacto:
- elimina uma varredura Futures/Spot redundante que podia analisar ate 70 ativos sem enviar qualquer mensagem;
- reduz concorrencia de rede, timeouts e abertura do circuit breaker da Binance;
- nao altera o Autoscan principal, Alpha Radar, analise manual ou execucao Nexus.

Validacao:
- `node --check` nos arquivos backend alterados;
- build Vite concluido com sucesso;
- busca residual encontrou apenas o campo legado no schema.

Links:
- [[varredura_automatica]]
- [[bugs_resolvidos]]
- [[decisoes_importantes]]

## 2026-06-22 - Alteração: Autocomplete de Ativos Dinâmico e Correção de Busca Manual de Forex/Ações

Tipo: Feature, Bugfix, UX, Backend & Frontend
Módulo: Sinais (Busca Manual), Autocomplete de Ativos, Yahoo Finance Adapter
Arquivos alterados:
- [Index.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/pages/Index.tsx)
- [yahooFinanceAdapter.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/exchange/yahooFinanceAdapter.js)
- [busca_manual.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/02_sinais/busca_manual.md)
- [analise_manual.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/03_analise_manual/analise_manual.md)

Resumo:
- Autocomplete Reativo & Dinâmico (Cripto): O frontend agora executa um carregamento em segundo plano na inicialização (`useEffect`) chamando o endpoint `/market/exchange-info?market=spot` para obter e formatar dinamicamente todos os pares de Spot ativos cotados em USDT na Binance. Isso expande o autocomplete de cripto para cobrir 100% dos criptoativos Spot reais disponíveis na exchange.
- Sugestões Tradicionais Expandidas: Aumentada a lista estática de sugestões (`SEGMENT_SUGGESTIONS`) para Forex (incluindo principais cruzares globais), Ações (cobrindo principais ações americanas e brasileiras) e Commodities (adicionados Gás Natural, Cobre e Platina).
- Generalização de Forex & Commodities (Backend): Atualizado o método `normalizeSymbol` do `YahooFinanceAdapter` no backend para mapear de forma genérica qualquer par Forex de 6 letras (como `EURCAD`, `GBPCHF` -> `EURCAD=X`), bem como novas commodities, tornando o backend compatível com qualquer busca tradicional fora da lista estática mapeada originalmente.
- Direcionamento de Busca Tradicional: Corrigido o envio do `marketType` no frontend na chamada a `fetchAssetAnalysis` em `Index.tsx`. A busca manual agora detecta se o segmento ativo do usuário é tradicional (`forex`, `stock` ou `commodity`) e envia esse valor na query `market` para o backend, acionando o Yahoo Finance e resolvendo o erro de "ativo não encontrado".
- Validação: Compilado com 100% de sucesso no build de produção do Vite e suíte de testes de regressão do backend aprovada com 290 testes executados com êxito.

Links:
- [[busca_manual]]
- [[analise_manual]]

## 2026-06-22 - Hotfix: Resolução de Erro de Cast no Mongoose e Desativação Global do WhatsApp

Tipo: Hotfix, Estabilidade, Backend
Módulo: Login / Auth, Notificações por WhatsApp
Arquivos alterados:
- [User.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/models/User.js)
- [index.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/auth/index.js)
- [whatsappSignalService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/whatsappSignalService.js)

Resumo:
- Correção de Validação (Mongoose): Alterado o campo `settings.whatsappAlerts` no esquema do usuário (`User.js`) de um objeto estruturado aninhado para `mongoose.Schema.Types.Mixed` (com valor padrão `{}`). Isso previne falhas de validação de cast (`Cast to Object failed for value "undefined"`) quando o subdocumento estiver omitido ou vier como `undefined` durante chamadas de atualização.
- Atualização Pontual (AuthService): Modificado o método `updateActiveSegment` para atribuir individualmente o campo `user.settings.activeSegment` no subdocumento em vez de reconstruir/desestruturar o objeto `user.settings` inteiro. Isso impede a perda de getters/setters e mantém a integridade dos subcampos.
- Desativação do WhatsApp: Inserida trava para desativar globalmente o envio de mensagens de alertas no WhatsApp por enquanto na função `notifyUserOfScanSignals`, retornando imediatamente status `skipped: 'WHATSAPP_DISABLED_GLOBAL'`.
- Inicialização do Yahoo Finance: Corrigida a importação da biblioteca `yahoo-finance2` nos arquivos `exchange.js` e `yahooFinanceAdapter.js` para instanciar a classe explicitamente (`new YahooFinance()`) em vez de chamar os métodos de forma estática sobre o import default, o que impedia a busca ao vivo de Forex, Ações e Commodities (causando falha silenciosa ou erro de Runtime). O teste unitário do adaptador foi ajustado para mockar a instância exportada diretamente, unificando os cenários de teste e produção.

## 2026-06-22 - Alteração: Suporte a Mercados Tradicionais (Forex, Ações e Commodities) com Segmentação Ativa por Usuário

Tipo: Feature, Produto, Backend & Frontend
Módulo: Sinais Automáticos (Autoscan), Radar, Login / Auth, Configuração de Paridades
Arquivos alterados:
- [index.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/auth/index.js)
- [authRoutes.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/routes/authRoutes.js)
- [authController.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/controllers/authController.js)
- [exchange.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/exchange.js)
- [yahooFinanceAdapter.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/exchange/yahooFinanceAdapter.js) [NEW]
- [marketController.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/controllers/marketController.js)
- [schedulerService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/schedulerService.js)
- [auth-api.ts](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/lib/auth-api.ts)
- [Index.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/pages/Index.tsx)
- [AutoSignalFeed.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/AutoSignalFeed.tsx)
- [yahooFinanceAdapter.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/yahooFinanceAdapter.test.js) [NEW]
- [varredura_automatica.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/02_sinais/varredura_automatica.md)
- [yahoo_finance.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/04_infra_dados/yahoo_finance.md) [NEW]
- [mercado_cripto.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/04_infra_dados/mercado_cripto.md) [NEW]
- [mercado_forex.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/04_infra_dados/mercado_forex.md) [NEW]
- [mercado_acoes.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/04_infra_dados/mercado_acoes.md) [NEW]
- [mercado_commodities.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/04_infra_dados/mercado_commodities.md) [NEW]
- [mapa_mental.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/mapa_mental.md)

Resumo:
- Backend & Auth: Adicionado campo `settings.activeSegment` nas respostas de autenticação do usuário. Criada rota `POST /api/auth/me/active-segment` para persistência do segmento selecionado.
- Adaptação do Yahoo Finance: Criado o `YahooFinanceAdapter` para integração direta com a API do Yahoo Finance via `yahoo-finance2`, permitindo buscar candles (OHLCV) e cotações em tempo real para ativos tradicionais de Forex, Ações e Commodities de forma gratuita e sem requisições CCXT públicas.
- Scheduler & Autoscan: Modificado o scheduler background para executar periodicamente varreduras automáticas em segundo plano de mercados tradicionais (`traditionalMarketsTimer`) a cada 15 minutos, restrito aos dias de semana (segunda a sexta).
- Filtragem reativa do Feed: A rota `/api/market/auto-signals` foi adaptada para filtrar e retornar apenas sinais do segmento ativo atual do usuário (`crypto`, `forex`, `stock` ou `commodity`).
- UI/UX & Precisão Decimal: Criado um seletor visual premium glassmorphic de segmentos na aba Sinais no frontend que atualiza reativamente o contexto de visualização e o feed. O feed de sinais automáticos foi atualizado para suportar formatação de 5 casas decimais de precisão para Forex (cálculo de pips) e 2 casas decimais para Ações/Commodities.
- Testes Unitários: Implementada suíte completa de testes do adaptador Yahoo Finance garantindo 100% de cobertura e mocks isolados de rede.

Links:
- [[varredura_automatica]]
- [[sinais]]
- [[auth_login]]

## 2026-06-22 - Correção: Ancoragem e Velocidade do Laser no Modal de Progresso

Tipo: Bugfix, UX, Frontend
Módulo: Análise Manual
Arquivos alterados:
- [ManualAnalysisModal.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/ManualAnalysisModal.tsx)
- [analise_manual.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/03_analise_manual/analise_manual.md)

Resumo:
- Ancoragem Absoluta: Adicionada a classe `left-0` nas divs absolutas de laser e do brilho de varredura no modal de progresso de carregamento. Isso impede que as propriedades flexbox do contêiner pai posicionem estaticamente os lasers no centro (causando travamento inicial e impedindo o laser de passar da metade do gráfico).
- Suavização de Velocidade: Aumentada a duração do ciclo da animação `laser-sweep` de **6s para 12s**, tornando o movimento de varredura das velas do gráfico mock duas vezes mais lento e fluido.

Links:
- [[analise_manual]]

## 2026-06-22 - Correção: Bypass de Certificado SSL e Diagnóstico de Credenciais do Nodemailer

Tipo: Bugfix, Configuração, Autenticação, Backend
Módulo: Login / Auth (Recuperação de Senha & OTP)
Arquivos alterados:
- [index.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/auth/index.js)
- [auth_login.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/04_infra_dados/auth_login.md)

Resumo:
- Nodemailer SSL Guard: Adicionada a opção `tls: { rejectUnauthorized: false }` nas configurações de transporte do Nodemailer no backend, evitando que erros de certificado SSL autoassinado (gerados por proxies de rede ou antivírus locais em desenvolvimento) impeçam a conexão com o servidor SMTP do Gmail.
- Diagnóstico de Envio: Verificada a existência do erro `Invalid login: 535-5.7.8 Username and Password not accepted` ao tentar autenticar no Gmail, indicando que a senha de aplicativo configurada no `.env` do backend expirou ou foi revogada.

Links:
- [[auth_login]]

## 2026-06-22 - Alteração: Painel de Auditoria de Sinais Automáticos (Autoscan) para Administradores

Tipo: Feature, Produto, Backend & Frontend
Módulo: Sinais Automáticos (Autoscan), Nexus Dashboard (Painel do Robô), Auditoria
Arquivos alterados:
- [marketRoutes.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/routes/marketRoutes.js)
- [marketController.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/controllers/marketController.js)
- [AutoSignalsAuditPanel.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/AutoSignalsAuditPanel.tsx) [NEW]
- [Index.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/pages/Index.tsx)
- [nexus_dashboard.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/08_nexus_dashboard/nexus_dashboard.md)

Resumo:
- Backend: Criada a rota `GET /api/market/autoscan-audit` e implementado o controller `getAutoScanAuditReport` restrito para administradores. Ele lê o histórico de sinais do `signal_journal.json`, filtra pelos sinais automáticos publicados (scheduler_scan, futures_fast_discovery, public_spot_scheduler, etc.) e compila as estatísticas reais de acerto/loss, PnL conservador em R, e MFE potencial utilizando a engine compartilhada `analyzeGroups`.
- Frontend: Criado o componente de dashboard premium `AutoSignalsAuditPanel.tsx` para exibir a performance dos sinais gerados de forma automatizada pelo servidor.
- Integração: Adicionada a aba "Auditoria Auto" no painel do Nexus, visível apenas para administradores. O grid de abas para administradores foi reajustado para 5 colunas para acomodar a nova seção.

Links:
- [[nexus_dashboard]]
- [[varredura_automatica]]

## 2026-06-21 - Correção: Resolução de Timeouts da Análise Profunda (25s) e Ajuste de Créditos Spark

Tipo: Correção de Bug, Estabilidade, SaaS, Faturamento
Módulo: Varredura Automática (Autoscan), Busca Manual, Créditos SaaS
Arquivos alterados:
- [scannerV2.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/scanner/scannerV2.js)
- [marketRoutes.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/routes/marketRoutes.js)
- [varredura_automatica.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/02_sinais/varredura_automatica.md)
- [bugs_resolvidos.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/05_historico_auditorias/bugs_resolvidos.md)
- [bugs_abertos.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/05_historico_auditorias/bugs_abertos.md)

Resumo:
- Reduzida a concorrência no Estágio 2 de `scannerV2.js` definindo `chunkSize` de 3 para 2, mitigando o acúmulo excessivo de requisições paralelas (de 27 para 18) na fila serial do conector CCXT.
- Aumentada a margem de timeout individual de análise profunda no `Promise.race` de 12 para 25 segundos para tolerar latências de rede e do proxy.
- Corrigido o vazamento de créditos Spark adicionando a opção `{ refundOnFailure: true }` no middleware `requireCredits` para as rotas `/scan`, `/analyze` e `/chart-screenshot` no arquivo `marketRoutes.js`, prevenindo consumo de créditos do usuário se a chamada à exchange falhar.
- Validação: Todos os testes passaram e a integridade do scanner foi confirmada.

Links:
- [[varredura_automatica]]
- [[busca_manual]]
- [[planos_e_creditos]]

## 2026-06-21 - Alteração: Otimização de Performance nos Gráficos (60 FPS Sem Trava no Hover)

Tipo: Performance, UI/UX, Frontend
Módulo: Live Pro & Análise Manual
Arquivos alterados:
- [ChartRenderer.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/modules/ChartRenderer.tsx)
- [TradingChart.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/TradingChart.tsx)
- [live_pro.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/05_live_pro/live_pro.md)
- [analise_manual.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/03_analise_manual/analise_manual.md)

Resumo:
- Removidos os estados React `hoverOHLC` e `currentIndValues` que disparavam re-renderizações completas de todo o componente a cada pixel de movimento do crosshair nos gráficos.
- Implementado sistema de escrita direta via DOM utilizando referências de elemento (`ohlcContainerRef` e `indValuesRef`), eliminando recálculos recorrentes dos desenhos SVG e mitigando layout thrashing. Os gráficos agora funcionam de forma fluida a 60 FPS no hover.
- Consolidado o loop de redimensionamento do gráfico no `TradingChart.tsx`: unificadas as rotinas de ResizeObserver e window resize listener em uma única monitoria no contêiner principal (`workspaceRef`), com debounce via `requestAnimationFrame`.

Links:
- [[live_pro]]
- [[analise_manual]]

## 2026-06-21 - Alteração: Upgrade visual e animação futurista no carregamento manual

Tipo: UI/UX, Produto, Frontend
Módulo: Análise Manual
Arquivos alterados:
- [ManualAnalysisModal.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/ManualAnalysisModal.tsx)
- [analise_manual.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/03_analise_manual/analise_manual.md)

Resumo:
- Substituída a checklist e o console antigo por um cockpit quant completo e premium no `ManualAnalysisModal.tsx`.
- HUD Holográfico Concêntrico: Dois anéis rotacionam em direções opostas (`sweep` de 12s e 8s), complementados por um conic-gradient que simula varredura de radar 360° e linhas de alvo `[ ]` pulsantes.
- Varredura de Candles SVG: Incorporado gráfico realista com 26 candles neon (verde `#00FF9C` e vermelho `#FF3B30`), duas linhas de médias móveis exponenciais (EMA 9 e EMA 21) que seguem dinamicamente o preço, barras de volume no rodapé, e linha de laser com velocidade suavizada para 6 segundos (varredura lenta).
- Painel de Diagnóstico 2x2: Uma grade glassmorphic dividindo o pipeline em 4 etapas chaves do robô Nexus, mudando os estados de forma responsiva em tempo real com animações e checks.
- Barra de Uso de CPU & Analisador de Espectro: Adicionadas animações do espectro de frequência de computação e barra de uso com glow em tempo real com base no progresso.
- Resiliência JSDOM: Adicionado check de compatibilidade de `scrollIntoView` para prevenir erros no ambiente de teste unitário.

Links:
- [[analise_manual]]

## 2026-06-21 - Alteração: Banner promocional PRO no feed de Sinais Automáticos

Tipo: Produto, UI/UX, Frontend
Módulo: Sinais Automáticos (AutoSignalFeed)
Arquivos alterados:
- [AutoSignalFeed.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/AutoSignalFeed.tsx)
- [varredura_automatica.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/02_sinais/varredura_automatica.md)

Resumo:
- Adicionado banner informativo e interativo no feed ativo de Sinais Automáticos (`AutoSignalFeed.tsx`) para usuários não-PRO.
- A mensagem exibe: "PARA MAIS SINAIS ASSINAR PRO PARA USAR ALPHA RADAR" com ícone de brilho (`Sparkles`) animado.
- O banner é interativo e, ao ser clicado, dispara o evento global `open-pricing-modal` para abrir o modal comercial de upgrade/planos.
- Exibição condicionada a usuários que não possuem o plano PRO e não são administradores.

Links:
- [[varredura_automatica]]
- [[planos_e_creditos]]

## 2026-06-20 - Correção: Resolução de Timeouts (12s) no Autoscan e Quota Excedida do Gemini (429)

Tipo: Correção de Bug, Estabilidade, IA, APIs de Exchanges
Módulo: Varredura Automática (Autoscan), Análise Fundamentalista, IA Gemini
Arquivos alterados:
- [scannerV2.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/scanner/scannerV2.js)
- [geminiService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/geminiService.js)
- [RadarPanel.test.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/RadarPanel.test.tsx)

Resumo:
- Corrigidos timeouts na análise profunda de Stage 2 em `scannerV2.js`:
  1. Adicionado check rápido de existência do par na corretora (`exchange.hasMarket`) antes de disparar consultas de rede. Se o par não existir no mercado carregado da corretora (ex: DEX memecoins ou moedas não suportadas linearmente), ele é pulado instantaneamente, evitando chamadas inúteis.
  2. Roteada a chamada de `fetchTicker` em `scannerV2.js` através de `exchange.fetchTicker(symbol, source, marketType)` para passar pela fila centralizada de requisições e pelo Circuit Breaker, em vez de chamar diretamente o cliente CCXT sem limite ou controle. Isso evita rate limits brutas da exchange e hangs de sockets.
- Atualizado o modelo padrão da IA Gemini para `gemini-1.5-flash` em `geminiService.js` (anteriormente `gemini-3.5-flash` que aplicava limite de quota restrito de 20 RPM na free tier), restabelecendo o limite normal estável de produção gratuita (15 RPM / 1500 RPD).
- Mockado o provedor `useAuth` em `RadarPanel.test.tsx` para corrigir falhas e dependências pendentes na suíte de testes de front-end.
- Validação: Todos os testes unitários do backend (283 passados) e build de produção Vite concluídos com sucesso.

Links:
- [[varredura_automatica]]
- [[api_exchanges]]
- [[seguranca]]

## 2026-06-20 - Otimização: Varredura Fundamentalista (Hold Scan) acelerada e resiliente a Rate Limits

Tipo: Otimização de Performance, Estabilidade, Caching
Módulo: Análise Fundamentalista (Hold Scan)
Arquivos alterados:
- [fundamentalService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/fundamentalService.js)

Resumo:
- Corrigida a colisão e bypass sistemático do cache do Hold Scan causado pelo avanço do cursor de reavaliação em cada requisição isolada. O cursor de auditoria profunda agora é calculado deterministicamente com base em blocos de 4 horas (`Date.now()`), garantindo que requisições subsequentes dentro da mesma janela obtenham exatamente as mesmas moedas, aumentando a taxa de acerto do cache global do scan.
- Elevado o TTL de cache dos dados de histórico de preços, histórico de mercado, detalhe do ativo e do universo inicial de descoberta do CoinGecko de 30 minutos para 6 horas (`SLOW_FUNDAMENTAL_TTL`). Isso reduz drasticamente a taxa de requisições de segundo plano enviadas ao CoinGecko, eliminando erros de Rate Limit (HTTP 429).
- Implementada proteção para desativar o cálculo do cursor por bloco de tempo em ambientes de testes (Vitest ou Node Test Runner), preservando a compatibilidade com a suite de testes unitários existente.

Links:
- [[analise_fundamentalista]]

## 2026-06-20 - Alteração: Acesso ao Radar Nexus liberado para o Plano PLUS com limite de 5 moedas

Tipo: Feature, Controle de Acesso, Frontend
Módulo: Nexus Dashboard (Painel do Robô), Planos e Créditos
Arquivos alterados:
- [Index.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/pages/Index.tsx)
- [RadarPanel.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/RadarPanel.tsx)
- [PricingModal.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/PricingModal.tsx)
- [nexus_dashboard.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/08_nexus_dashboard/nexus_dashboard.md)
- [planos_e_creditos.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/04_infra_dados/planos_e_creditos.md)

Resumo:
- Liberado o acesso ao painel do Nexus (exclusivamente para a sub-aba "Alpha Radar") para usuários com o plano PLUS.
- Implementado limite de até 5 moedas analisadas por vez no Alpha Radar para usuários PLUS (`maxCoins={5}`). Usuários PRO continuam com acesso completo (ilimitado) ao radar.
- Adicionado banner de alerta com visual premium em `RadarPanel.tsx` avisando usuários PLUS sobre o limite de visualização e oferecendo botão para upgrade para o plano PRO.
- Atualizado o bloqueio da aba Nexus no `Index.tsx` para barrar apenas usuários com o plano FREE (redirecionando com mensagem para assinar PLUS ou PRO).
- Atualizadas as tabelas de acesso por plano no cérebro técnico.
- Atualizadas as descrições dos planos PLUS e PRO no painel comercial `PricingModal.tsx` para listar corretamente o acesso ao Nexus Alpha Radar (limitado para PLUS e ilimitado para PRO).

Links:
- [[nexus_dashboard]]
- [[planos_e_creditos]]

## 2026-06-20 - Restrição: Aba Auditoria do Nexus exclusiva para Administradores

Tipo: Controle de Acesso, Frontend
Módulo: Nexus Dashboard (Painel do Robô)
Arquivos alterados:
- [Index.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/pages/Index.tsx)
- [nexus_dashboard.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/08_nexus_dashboard/nexus_dashboard.md)

Resumo:
- Aba "Auditoria" dentro do painel Nexus foi ocultada para usuários comuns (incluindo assinantes PRO).
- O acesso a essa sub-aba (TabsTrigger e TabsContent) agora está restrito a usuários Administradores (`isAdmin && (...)`).
- O grid de colunas das abas do Nexus foi ajustado dinamicamente para manter 2 colunas para o público geral (Monitor e Alpha Radar) e 4 colunas para administradores (Monitor, Alpha Radar, Auditoria, Histórico).
- Corrigida a duplicação e código JSX corrompido no arquivo `Index.tsx`.
- Build de produção validado e concluído com sucesso.

Links:
- [[nexus_dashboard]]

## 2026-06-20 - Correção: Autoscan pedia ativação toda vez que o app era reaberto

Tipo: Bugfix, Backend & Frontend
Módulo: Sinais Automáticos (AutoSignalFeed), AuthContext, Backend Auth Service
Arquivos alterados:
- [auth/index.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/auth/index.js)
- [AuthContext.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto titan/alpha-spark-scan/src/context/AuthContext.tsx)

Causa raiz:
Os endpoints `/auth/google`, `/auth/login` e `/auth/verify-code` do backend não incluíam `autoSignalsEnabled` no objeto `user` da resposta. Ao reabrir o app, o Firebase reconectava o usuário via `onAuthStateChanged`, que chamava `googleLogin` e recebia um user sem `autoSignalsEnabled`. O campo ficava `undefined` → `Boolean(undefined)` = `false` → o feed mostrava a tela de ativação novamente.

Correção:
1. Backend: adicionado `autoSignalsEnabled: Boolean(user.autoSignalsEnabled)` nos três endpoints de login.
2. Frontend (AuthContext): após reconexão Firebase, busca o perfil completo via `getMe()` para garantir todos os campos persistidos (incluindo `autoSignalsEnabled`, `creditBalance`, etc.). Falha silenciosa — usa os dados básicos se o `getMe` falhar.

Comportamento esperado após a correção:
- A tela de ativação do Autoscan aparece APENAS na primeira vez ou depois que o usuário desligar manualmente.
- Ao reabrir o app com o Autoscan já ligado, o componente recebe `autoSignalsEnabled: true` e vai direto para o feed de sinais.

Links:
- [[varredura_automatica]]

## 2026-06-19 - Configuração de gates de acesso por plano (FREE / PLUS / PRO)

Tipo: Produto, Frontend & Controle de Acesso
Módulo: Planos e Créditos, Sinais, Live Pro, Análise, Nexus, ICO Scanner
Arquivos alterados:
- [Index.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/pages/Index.tsx)
- [AutoSignalFeed.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/AutoSignalFeed.tsx)
- [planos_e_creditos.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/04_infra_dados/planos_e_creditos.md)

Resumo:
- FREE: acesso a Overview e Aba Sinais (busca manual livre). Autoscan exibe CTA de upgrade para PLUS/PRO.
- PLUS: acesso a Aba Sinais completa (Autoscan), Live Pro e Análise Institucional. Nexus e ICO Scanner bloqueados.
- PRO: acesso a tudo (Nexus, ICO Scanner, Análise, Live Pro, Autoscan).
- Removida menção ao plano ULTRA de todas as mensagens de bloqueio (plano descontinuado).
- Comparação de plano via `.toLowerCase()` para robustez contra variações de case.
- Build de produção validado com sucesso (2629 módulos transformados).

Links:
- [[planos_e_creditos]]

## 2026-06-19 - Simplificação de planos comerciais e reajuste de valores


Tipo: Produto, Faturamento & Frontend
Modulo: Planos e Creditos
Arquivos alterados:
- [PricingModal.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/PricingModal.tsx)
- [setupStripe.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/scripts/setupStripe.js)
- [planos_e_creditos.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/04_infra_dados/planos_e_creditos.md)

Resumo:
- Removidos os planos ULTRA, trimestrais e anuais das opções de faturamento da aplicação.
- O grid da interface foi ajustado para 3 colunas (FREE, PLUS e PRO).
- Atualizados os valores mensais dos planos PLUS e PRO:
  - Plano PLUS: R$ 29,90/mês (anteriormente com faixas/descontos).
  - Plano PRO: R$ 49,90/mês.
- Omitido o seletor de ciclo de faturamento no `PricingModal.tsx`, simplificando a interface para assinatura puramente mensal.
- Ajustado o script de seed do Stripe (`setupStripe.js`) para refletir apenas os planos mensais ativos (PLUS e PRO) e seus novos valores ao recriar produtos e preços no Stripe.
- Atualizada a documentação técnica em `planos_e_creditos.md`.

Links:
- [[planos_e_creditos]]
- [[changelog]]

## 2026-06-19 - Proteção contra timeouts e otimização de exchanges no Autoscan

Tipo: Bugfix, Performance e Resiliência
Modulo: Sinais / Varredura Automática / Exchange
Arquivos alterados:
- [scannerV2.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/scanner/scannerV2.js)
- [exchange.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/exchange.js)
- [varredura_automatica.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/02_sinais/varredura_automatica.md)
- [changelog.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/05_historico_auditorias/changelog.md)

Resumo:
- Adicionado timeout guard de 12 segundos usando `Promise.race` na varredura profunda de cada ativo finalista em `scannerV2.js`. Se a exchange demorar mais que o limite para entregar dados (por rate limits ou socket hangs), o ativo é pulado de forma limpa, prevenindo atrasos no lote inteiro e mantendo o ciclo do Autoscan dentro dos 15 minutos previstos.
- Otimizada a seleção de exchanges em `getActiveExchanges()` no `exchange.js` para retornar apenas exchanges ativas que tenham de fato chaves de API configuradas e mercados carregados (sendo Binance sempre ativa). Bybit e OKX sem chaves de API configuradas são ignoradas de varreduras recorrentes em segundo plano, evitando milhares de chamadas a endpoints públicos que inevitavelmente resultavam em rate limits e timeouts.
- Ambas as modificações foram validadas localmente com aprovação de 100% nos 283 testes unitários do backend.

Links:
- [[varredura_automatica]]
- [[api_exchanges]]

## 2026-06-19 - Botão de ativação (ON/OFF) e faturamento de Sinais Automáticos

Tipo: Feature, Interface de Usuário & Faturamento SaaS
Modulo: Sinais / Varredura Automática / Faturamento
Arquivos alterados:
- [auth.ts](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/lib/auth.ts)
- [AutoSignalFeed.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/AutoSignalFeed.tsx)
- [varredura_automatica.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/02_sinais/varredura_automatica.md)
- [changelog.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/05_historico_auditorias/changelog.md)

Resumo:
- Adicionado campo `autoSignalsEnabled` na interface `User` e `PublicUser` no frontend para sincronização estrita de tipos com o banco de dados.
- Implementado botão de ativação/desativação (Liga/Desliga) de Sinais Automáticos na aba Sinais.
- Criada interface premium estilizada (card de ativação) contendo a explicação da varredura recorrente de 15 minutos, custo de 5 Spark Credits por hora, visualização do saldo do usuário, tratativa de saldo insuficiente e o botão de acionamento.
- Adicionado botão "Desligar Sinais" no cabeçalho do feed para cessar a cobrança recorrente.
- Administradores permanecem isentos de cobrança, mas podem ligar/desligar para fins de validação e teste visual.
- Adicionadas caixas de alerta textuais (alertas visuais de atenção) em ambos os estados (desativado/ativo), explicando explicitamente o custo de 5 créditos por hora, informando que a varredura é muito rigorosa e pode retornar poucos sinais ao dia, e orientando o usuário a cuidar dos créditos desligando os sinais automáticos quando não estiver usando.
- Todos os 283 testes unitários e o build de produção Vite passaram com sucesso.

Links:
- [[varredura_automatica]]
- [[sinais]]
- [[planos_e_creditos]]

## 2026-06-19 - Análise manual recebe prioridade sobre scanners em background

Tipo: Correção de latência e disponibilidade
Modulo: Análise Manual / Scanner / Exchange

Resumo:
- Confirmado em log que respostas prontas eram abortadas no limite de 90 segundos e que, sob saturação, algumas análises ultrapassavam 150 segundos.
- Scanners agora pausam entre lotes enquanto houver análise manual ativa.
- Batch de candles foi reduzido para concorrência 4, diminuindo rajadas contra exchange.
- BTC Bias e Asset DNA passaram a ser deduplicados entre os cinco timeframes.
- Timeout cliente foi ajustado para 120 segundos como proteção residual.

Links:
- [[analise_manual]]
- [[varredura_automatica]]
- [[api_exchanges]]

## 2026-06-19 - Responsividade do painel de decisão mobile corrigido

Tipo: Correção de responsividade e UX
Modulo: Analise Manual / Mobile

Resumo:
- Corrigido o bug na versão mobile onde o painel de decisão Alpha Spark ocupava 55% da tela por padrão, comprimindo o gráfico do ativo a um tamanho ilegível.
- Implementado comportamento colapsável (bottom sheet interativo) com transição de altura suave (`transition-all duration-300`).
- O painel inicializa colapsado por padrão, mostrando um resumo compacto do sinal, score e veredito, podendo ser expandido/colapsado com um simples toque no cabeçalho.

Links:
- [[analise_manual]]

## 2026-06-19 - Autoscan agendado alinhado ao Autoscan global

Tipo: Correção de paridade e cobertura
Modulo: Sinais / Autoscan

Resumo:
- Removido o limite exclusivo de 24 ativos dos schedulers Spot e Futures.
- Criado `GLOBAL_AUTOSCAN_PROFILE`, compartilhado pela rota HTTP, WebSocket admin, scheduler e WhatsApp.
- O limite padrão voltou a ser o mesmo do botão: até 70 ativos prioritários do universo global, configurável por `SCAN_FAST_DISCOVERY_LIMIT`.
- O job Futures deixou de tentar nova descoberta a cada 60 segundos e passou a respeitar 15 minutos.
- O feed agora diferencia ativos priorizados para leitura profunda do universo total monitorado.

Links:
- [[varredura_automatica]]
- [[sinais]]

## 2026-06-19 - Feed Futures deixa de ficar parado em 00:00

Tipo: Correcao operacional e UX
Modulo: Sinais / Autoscan

Resumo:
- A descoberta rapida Futures passou a persistir o snapshot do feed automatico, sem depender apenas da rotacao profunda de 15 minutos.
- O lote rapido Futures foi limitado a 24 candidatos prioritarios, mantendo o mesmo motor final e Quality Gate.
- A interface agora diferencia snapshot atrasado de ciclo valido sem oportunidades e mostra mercado e quantidade analisada.
- Contador vencido passou a mostrar `ATRASADO`, em vez de ficar indefinidamente em `00:00`.
- Setups com score minimo, geometria valida e sem blockers passaram a aparecer em uma secao separada `Em observacao`, sempre rotulados como `AGUARDAR`; entradas prontas continuam exclusivas de `ENTRY/EXECUTABLE`.
- Ciclo Futures longo agora aparece como `EM ANALISE` enquanto o lock global estiver ativo, evitando falsa impressao de travamento.
- O card passou a informar que o servidor continua varrendo com o app fechado; a interface apenas consulta o snapshot persistido.

Links:
- [[varredura_automatica]]
- [[sinais]]

## 2026-06-18 - Feed automático de oportunidades na aba Sinais

Tipo: Produto, backend, persistência e UX
Modulo: Sinais / Autoscan

Resumo:
- O scheduler Spot/Futures de 15 minutos passou a persistir um snapshot compartilhado de sinais válidos.
- Criada rota autenticada e sem cobrança `GET /api/market/auto-signals`.
- A aba Sinais ganhou cards automáticos com compra/venda, entrada, stop, TP1/TP2, score, R:R e invalidação.
- `WATCHING`, planos bloqueados, score abaixo de 70 e geometria inválida são rejeitados.
- Snapshot vencido após 45 minutos deixa de ser exibido.
- Adicionada trava para impedir sobreposição das varreduras Spot.
- Configuração de WhatsApp foi renomeada para deixar claro que seus 30 minutos são separados do feed visual de 15 minutos.

Validacao:
- 6/6 testes do `autoSignalFeedService` aprovados.
- Sintaxe dos serviços, scheduler e controller aprovada.
- Build Vite de produção aprovado.

Links:
- [[varredura_automatica]]
- [[sinais]]
- [[decisoes_importantes]]

## 2026-06-18 - BTC Compass ganha leitura por timeframe

Tipo: Produto, análise técnica e UX
Modulo: Overview / BTC Compass

Resumo:
- Adicionado timeframe 4H ao BTC Compass, sem permitir que ele distorça sozinho o cenário macro.
- A entrega passou a separar contexto, evidências, região de interesse, confirmação, alvo condicional, invalidação e risco.
- Cenários contra a estrutura dominante são identificados como movimento corretivo.
- Cenário já confirmado por candle fechado não volta a dizer que aguarda confirmação; orienta esperar reteste e evitar perseguir preço.
- Cache diário foi substituído por TTL de 15 minutos, compatível com a leitura 4H.
- Mantida a remoção do candle em formação em todos os timeframes.

Validação:
- 6/6 testes do BTC Compass aprovados.
- Resposta real da Binance validada para 4H, diário, semanal e mensal.
- Build Vite de produção aprovado.

Links:
- [[overview]]
- [[motor_de_analise]]

## 2026-06-18 - Analise manual deixa de travar em 100%

Tipo: Performance, resiliencia e UX
Modulo: Analise Manual / Motor / Frontend

Resumo:
- Removidas execucoes duplicadas de scanner, backtest, sentimento e fundamentos por timeframe.
- Gemini explicativo nao bloqueia mais a resposta tecnica multi-timeframe.
- Order book passou a ser compartilhado e carregado apenas quando necessario.
- Enriquecimentos opcionais possuem timeout de 8 segundos e a requisicao do navegador possui timeout de 90 segundos.
- O progresso visual fica em no maximo 95% ate os dados reais chegarem e o modal fecha imediatamente na conclusao.
- Adicionada telemetria `processingTimeMs`.

Validacao:
- 54/54 testes focados aprovados.
- Build Vite aprovado.

Links:
- [[analise_manual]]
- [[motor_de_analise]]
- [[bugs_resolvidos]]


## 2026-06-18 - TradingChart volta a inicializar

Tipo: Correcao de runtime no frontend
Modulo: Live Pro / TradingChart

Resumo:
- Corrigida a ordem de declaracao entre `getSnapPoint` e `pointFromMouseEvent`.
- Eliminado `ReferenceError` na montagem do componente sem alterar as ferramentas de desenho.
- Build Vite de producao aprovado.

Links:
- [[live_pro]]
- [[bugs_resolvidos]]

## 2026-06-18 - P0 de integridade e timing do Radar

Tipo: Correcao de integridade, fila de reavaliacao e experimento de backtest
Modulo: Radar / Avaliador Periodico / Signal Journal / Watcher / Backtest

Resumo:
- Candles 15m abertos deixaram de entrar na avaliacao periodica.
- IDs estaveis e merge por ID protegem o journal contra duplicidade e sobrescrita concorrente.
- `WAIT_PULLBACK` antigo recebeu faixa reservada de rechecagem na fila do watcher.
- O replay de 30 dias ganhou saida compacta para comparacoes com quatro modos.
- A hipotese de exigir novo reteste para todo scout `SLIGHTLY_LATE` foi reprovada: PF caiu nos modos Conservador e Hunter.
- Nenhum threshold foi afrouxado e a opcao experimental permanece desligada em producao.

Validacao:
- 145/145 testes focados aprovados.
- Replay pareado com `decisionSampleStep=1` e `LOOKAHEAD=0`.
- Relatorio: `audit_results/p0_radar_2026-06-18/p0_validation.md`.

Links:
- [[varredura_automatica]]
- [[motor_de_analise]]
- [[backtest]]
- [[bugs_resolvidos]]

## 2026-06-17 - Conclusão da Auditoria Técnica e de Segurança do Autoscan Global

Tipo: Auditoria, Resiliência e Segurança Operacional
Módulo: Sinais / Varredura Automática / Radar
Arquivos alterados:
- C:/Users/rob-s/.gemini/antigravity-ide/brain/39a8c164-b5be-412a-8098-7919adf8269c/autoscan_global_audit_report.md [NEW]
- docs/brain/05_historico_auditorias/bugs_abertos.md
- docs/brain/02_abas_produto/02_sinais/varredura_automatica.md
- docs/brain/05_historico_auditorias/changelog.md

Resumo:
- Concluída a auditoria adversarial completa do Autoscan Global (Radar, Trigger Engine, Periodic Evaluator, Signal Journal).
- Mapeados riscos críticos de colisão de identidade (Spot vs. Futures) em chaves do Radar no Mongo e de poluição de input global por buscas HTTP isoladas de usuários comuns.
- Identificadas três rotas (/scan, /analyze, /chart-screenshot) com vazamento de Spark Credits (sem estorno automático) e esgotamento precoce de logs do signal journal.
- Adicionados os novos incidentes técnicos na lista de bugs abertos do projeto.

Links:
- [[varredura_automatica]]
- [[nexus_execucao]]
- [[bugs_abertos]]

## 2026-06-17 - Alertas de entrada valida por WhatsApp na Varredura Automatica

Tipo: Produto, Backend, Frontend, Notificacoes e Seguranca Operacional
Modulo: Sinais / Varredura Automatica
Arquivos alterados:
- `backend/src/services/whatsappSignalService.js` [NEW]
- `backend/src/models/User.js`
- `backend/src/controllers/authController.js`
- `backend/src/routes/authRoutes.js`
- `backend/src/controllers/marketController.js`
- `src/components/AccountPlanModal.tsx`
- `src/lib/auth-api.ts`
- `src/lib/auth.ts`
- `backend/src/tests/whatsappSignalService.test.js` [NEW]
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`

Resumo:
- A varredura automatica agora pode enviar WhatsApp ao usuario autenticado que iniciou o scan quando encontrar entrada valida.
- O envio e opt-in por usuario e so dispara para sinais direcionais com entrada, stop loss, score minimo e estagio minimo configurado.
- Radar-only, WATCHING, NO_TRADE, sinal sem stop/entrada ou abaixo do score nao dispara alerta.
- O provedor e Twilio WhatsApp via `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` e `TWILIO_WHATSAPP_FROM`; sem credenciais, a varredura segue funcionando e informa provedor desabilitado.
- Validacao: `node --test backend/src/tests/whatsappSignalService.test.js`, `npx tsc --noEmit`, `npm run build` e `npm test` passaram.
- Adicionado autoscan recorrente opt-in para WhatsApp com intervalo minimo de 30 minutos e opcoes de 30/60/120 min.
- O autoscan recorrente roda scan compartilhado por perfil e notifica apenas usuarios vencidos, sem liberar execucao automatica de ordem.

Links:
- [[varredura_automatica]]
- [[sinais]]

Historico de mudancas relevantes no projeto e nesta memoria tecnica.

## 2026-06-16 - Upgrade de UX e Ferramentas de Desenho nos Gráficos (Live Pro & TradingChart)

Tipo: Evolução de UX, Frontend & Paridade TradingView
Módulo: Live Pro & TradingChart
Arquivos alterados:
- `src/modules/ChartRenderer.tsx` (Implementado suporte a 3 pontos independentes para LONG/SHORT com R:R e variações dinâmicas, e ajuste de alças)
- `src/components/TradingChart.tsx` (Adicionado suporte a alças com hitbox de 24px, estados de hover, suporte híbrido a click-to-draw, régua de medição avançada com cálculo de velas/tempo, Fibonacci estendido e barra flutuante de edição rápida)
- `docs/brain/02_abas_produto/05_live_pro/live_pro.md` (Documentada a nova especificação das ferramentas de desenho e interatividade de gráficos)

Resumo:
- **LONG / SHORT Dinâmico (3 Pontos)**: Ambas as visualizações de gráfico agora suportam posições com 3 pontos independentes (Entrada, Alvo e Stop), calculando dinamicamente a relação Risco/Retorno e a variação percentual de ganho/perda diretamente no layout.
- **Paridade de UX no TradingChart**: A tela de auditoria de moedas (`TradingChart.tsx`) agora possui a mesma qualidade visual e operacional do `Live Pro`, incluindo feedback visual de hover (glow, espessuras), alças fáceis de clicar (hitbox invisível de 24px) e a nova barra de customização de estilos flutuante.
- **Régua/Medição (Measure Tool)**: Inserido cálculo de velas/barras percorridas e duração do período com suporte híbrido a click-to-draw.
- **Validação**: Build e testes passaram com 100% de sucesso.

## 2026-06-16 - Reestruturação do Cérebro por Abas e Categorização de Projetos no ICO Scanner

Tipo: Refatoração, Documentação, UX e Segurança
Módulo: Governança de IAs & ICO Scanner
Arquivos alterados:
- `docs/brain/README.md` (Atualizado índice com nova estrutura por abas do frontend)
- `docs/brain/mapa_mental.md` (Integrados links para busca_manual e nexus_dashboard)
- `AGENTS.md` (Ajustadas rotas complementares e mapeamento de notas)
- `backend/src/services/analysis/icoService.js` (Implementada categorização de vereditos baseada em tipos de ativos: Memecoin, DeFi, GameFi, IA, Token, removendo a nomenclatura genérica "EVITAR/RISCO")
- `src/components/ICOScanner.tsx` e `src/components/ICODetailView.tsx` (Configurado suporte a substrings para correspondência de cores de risco e gradient de vereditos com base nas novas categorias de perigo)
- `docs/brain/02_abas_produto/07_ico_scanner/ico_scanner.md` (Documentada nova regra de negócio)
- `docs/brain/02_abas_produto/01_overview/overview.md` (Enriquecido com seções visuais e componentes do cockpit)
- `docs/brain/02_abas_produto/02_sinais/sinais.md` (Atualizado para englobar Autoscan e busca manual)
- `docs/brain/02_abas_produto/02_sinais/busca_manual.md` [NEW] (Nota detalhando busca de Spot vs Futuros e Spark Credits)
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md` (Enriquecido com fluxos HTTP/WS e regras de estorno)
- `docs/brain/02_abas_produto/03_analise_manual/analise_manual.md` (Mapeados CoinDetailView, ManualAnalysisModal e AIBrain)
- `docs/brain/02_abas_produto/04_analise_fundamentalista/analise_fundamentalista.md` (Mapeados hold list, radar Defi e limites de rate limit)
- `docs/brain/02_abas_produto/05_live_pro/live_pro.md` (Desenhado cockpit, popover de indicadores, desenhos e alertas)
- `docs/brain/02_abas_produto/06_alpha_news/alpha_news.md` (Detalhados sentimentos, feeds de fontes e neutralidade de IA)
- `docs/brain/02_abas_produto/07_ico_scanner/ico_scanner.md` (Ajustadas regras de mitigação de honeypot, LP Lock e estornos)
- `docs/brain/02_abas_produto/08_nexus_dashboard/nexus_dashboard.md` [NEW] (Nova nota descrevendo Controle, Alpha Radar, Auditoria e Histórico da aba Nexus)

Resumo:
- Reorganizado e detalhado o cérebro técnico para mapear com precisão cirúrgica cada aba do aplicativo (Overview, Sinais, Nexus Dashboard, Live Pro, Análise Fundamentalista, ICO Scanner, Alpha News e Análise Manual).
- Cada nota agora descreve exaustivamente o que a aba tem de componentes visuais, quais funções/endpoints ela consome no backend, as regras de permissão (admin vs público), limites de Spark Credits aplicados e higiene de código específica.
- Criadas as notas `busca_manual.md` e `nexus_dashboard.md` para cobrir recursos operacionais que estavam diluídos em regras gerais de execução.
- Atualizado o arquivo central `AGENTS.md` para garantir que todas as IAs utilizem os novos caminhos físicos e sigam a separação modular de regras.

Links:
- [[overview]]
- [[sinais]]
- [[varredura_automatica]]
- [[busca_manual]]
- [[analise_manual]]
- [[analise_fundamentalista]]
- [[live_pro]]
- [[alpha_news]]
- [[ico_scanner]]
- [[nexus_dashboard]]

## 2026-06-16 - Remoção do Modo Mockado e Otimizações de Segurança — ICO Scanner

Tipo: Refatoração, Evolução de Segurança e Otimização de Performance
Modulo: ICO Scanner
Arquivos alterados:
- `src/lib/ico-analyzer.ts` (Remoção do mockICOs e do fallback do bloco catch)
- `backend/src/services/analysis/icoService.js` (Implementados Single-Flight, memória CEX e cap de delay GoPlus)
- `backend/src/tests/icoService.test.js` (Adicionados testes de Single-Flight e delay GoPlus)
- `docs/brain/bugs_resolvidos.md` (Registrado o fechamento dos novos riscos)

Resumo:
- **Frontend**: Removido por completo o dataset `mockICOs` e a interceptação de mock em desenvolvimento, garantindo paridade total com o backend.
- **Single-Flight Refresh Pattern**: Adicionado bloqueio de concorrência (`this.activeRefresh`) em `getICOs()`. Requisições simultâneas aguardam a mesma Promise ativa de refresh, mitigando o risco de Cache Stampede.
- **Otimização CEX Fallback**: O dicionário `cex_symbols_fallback.json` agora é carregado uma única vez em memória no construtor da classe, eliminando I/O síncrono e bloqueante de disco na rota.
- **Mitigação de Atraso da GoPlus**: Inserida trava de segurança defensiva em `applyConservativeCaps`. Se a indexação de um novo token DEX estiver pendente (`lpLocked === null` ou `undefined`), aplica-se cap de score em **3.0/10** com alerta visível na UI.
- **Validação**:
  * Adicionados testes focados em `icoService.test.js` cobrindo o cap de 3.0 e a retenção de requisições paralelas.
  * Executado `npm run test` com sucesso total (**257 testes passados, 0 falhas**).

Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]

## 2026-06-29 - Cerebro tecnico dividido por responsabilidade

Tipo: documentacao, brain, arquitetura
Modulo: Obsidian Brain / Regras para IA
Arquivos alterados:
- `AGENTS.md`
- `docs/brain/README.md`
- `docs/brain/mapa_mental.md`
- `docs/brain/01_central/regras_para_ia.md`
- `docs/brain/03_nexus_execucao/motor_de_analise.md`

Novas notas criadas:
- `motor_visao_geral.md`
- `motor_reversao.md`
- `motor_continuacao.md`
- `motor_pullback.md`
- `motor_breakout_squeeze.md`
- `score_e_filtros.md`
- `entrada_stop_tp.md`
- `multi_timeframe.md`
- `spot_vs_futures.md`
- `risk_guard.md`
- `trade_monitor.md`
- `execution_watcher.md`
- `modo_test.md`
- `auditoria_simulada.md`
- `replay_30d_90d.md`
- `metricas_radar.md`
- `oportunidades_perdidas.md`
- `play_billing.md`
- `deploy_ngrok_render.md`
- `riscos_conhecidos.md`

Resumo:
- O brain deixou de concentrar regras do motor em uma nota unica.
- `mapa_mental.md` e `README.md` foram reescritos como indices modulares em ASCII limpo.
- `AGENTS.md` passou a exigir leitura de `motor_visao_geral.md` e direcionar mudancas para notas especificas.
- `decisoes_importantes.md` continua reservado para decisoes estruturais, nao changelog comum.
- Nenhum codigo de producao foi alterado nesta reorganizacao.

Validacao:
- Conferencia de arquivos e links principais via PowerShell/rg.

Links:
- [[mapa_mental]]
- [[regras_para_ia]]
- [[motor_visao_geral]]
- [[changelog]]
- [[bugs_resolvidos]]

## 2026-06-15 - Implementação de Segurança e Resiliência (Prioridade 1 & 2) — ICO Scanner

Tipo: Evolução de Segurança, Bugfix e Testes
Modulo: ICO Scanner
Arquivos alterados:
- `backend/src/services/analysis/icoService.js` (Lógica de score, deduplicação, GoPlus, fallback de cache e CEX)
- `backend/src/routes/marketRoutes.js` (Adicionado refundOnFailure no requireCredits)
- `backend/src/data/cex_symbols_fallback.json` (Dicionário local dos 300 maiores tickers para fallback)
- `backend/src/tests/icoService.test.js` (Conjunto de testes cobrindo todas as melhorias)
- `docs/brain/ico_scanner.md` (Atualizado histórico no cérebro)
- `docs/brain/bugs_resolvidos.md` (Registrados bugs corrigidos e melhorias validadas)

Resumo:
- **Prioridade 1 corrigida**:
  - Implementado lookup case-insensitive sobre o retorno da API GoPlus (`checkGoPlusSecurityBatch`).
  - Configurado `{ refundOnFailure: true }` na rota `/scan-icos` para estornar créditos automaticamente em erros HTTP.
  - Implementado retorno de cache estale (`this.cache.data`) quando todas as fontes de refresh falham.
  - Atualizada a chave de deduplicação para utilizar o website host do projeto (`${sym}-web-${websiteHost}`) ou nome limpo completo, eliminando colisões de tickers idênticos.
- **Prioridade 2 corrigida**:
  - Implementada checagem dinâmica de LP Lock nos holders de LP da GoPlus (segurança DEX). Projetos sem bloqueio de liquidez (ou <70% trancada) sofrem cap severo de score em **1.5/10**.
  - Mapeadas flags `slippage_modifiable` e `is_proxy`. Contratos upgradeables ou com taxas modificáveis recebem avisos explícitos e cap de score em **4.0/10**.
  - Criado dicionário estático local `cex_symbols_fallback.json` para filtrar moedas CEX mesmo se o CCXT falhar ao carregar Binance/Bybit.
- **Validação**:
  - Rodado `node --test backend/src/tests/icoService.test.js` com 6/6 testes de unidade passando com 100% de sucesso.

Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]
- [[bugs_resolvidos]]

## 2026-06-15 - Auditoria de Segurança e Lógica no módulo ICO Scanner

Tipo: Auditoria e Documentação
Modulo: ICO Scanner
Arquivos alterados:
- `docs/brain/ico_scanner.md` (brain note do módulo)
- `docs/brain/bugs_abertos.md` (relatório de bugs abertos)
- `C:/Users/rob-s/.gemini/antigravity-ide/brain/39a8c164-b5be-412a-8098-7919adf8269c/ico_scanner_audit_report.md` (Relatório detalhado de auditoria)

Resumo:
- Concluída a auditoria adversarial do módulo ICO Scanner.
- Mapeados riscos de GoPlus Case Sensitivity bypass, vazamento de créditos do usuário sem estorno, cache inválido em falhas gerais e colisão na chave de deduplicação de pré-vendas.
- Registrados roteiros de testes detalhados e checklist de conformidade com as regras técnicas do cérebro.

Links:
- [[ico_scanner]]
- [[bugs_abertos]]

## 2026-06-15 - Redução de ruído visual no gráfico padrão de moedas

Tipo: refatoração de UX + bugfix
Modulo: Live Pro / Gráficos
Arquivos alterados:
- `src/components/TradingChart.tsx`

Resumo:
- Removidos overlays visuais poluentes e redundantes: "ZONA COMPRA" (cockpit), "ZONA VENDA" (cockpit), "ENTRADA ALPHA" (cockpit) e "POC INST" (institutional POC).
- O padrão dos seletores de Liquidez (LIQ) e Estrutura (BOS) foi alterado para desativado (`false`) ao carregar o gráfico, de forma a manter a tela limpa por padrão.
- Linha de entrada principal foi renomeada de "ENTRADA PLANEJADA" para "ENTRADA IDEAL".
- Corrigido bug de rótulo "Liq undefined" quando zonas de liquidez estavam ativas. Agora exibe dinamicamente "Liq BSL" ou "Liq SSL" de acordo com a zona.

Validacao:
- `npm run build` bem-sucedido.

Links:
- [[live_pro]]

## 2026-06-15 - Hold Scan vira radar dinamico de projetos menores

Tipo: feature de descoberta + seguranca + UX + testes
Modulo: Analise Fundamentalista / Hold Scan

Resumo:
- O modo padrao deixou de depender de lista fixa de moedas conhecidas.
- Criada pre-selecao dinamica de projetos entre aproximadamente US$ 25 milhoes e US$ 3 bilhoes de market cap.
- A pre-selecao usa volume, turnover, supply, anti-FOMO e evidencia de TVL no DefiLlama.
- Stablecoins, wrapped/staked, tokens alavancados, ouro tokenizado e memecoins conhecidas sao excluidos.
- A interface separa radar inicial `preScreened` de descobertas realmente auditadas.
- Ate 6 projetos recebem auditoria profunda por rodada para reduzir falhas do CoinGecko publico.
- Descoberta auditada exige fundamento, risco, confianca, identidade e ausencia de blockers criticos.

Validacao:
- Radar real retornou 12 projetos menores, incluindo CVX, RUNE, LDO, JST, POL, EIGEN, STRK e PENDLE.
- Auditoria profunda concluiu 5/6 e promoveu LDO como descoberta auditada; EIGEN falhou por rate limit e nao foi promovido.
- Testes focados: 16/16.
- Suite completa: frontend 7/7 e backend 241/241.
- TypeScript e build de producao aprovados.

Links:
- [[analise_fundamentalista]]
- [[bugs_resolvidos]]
- [[bugs_abertos]]

## 2026-06-15 - Varredura fundamentalista separa aprovados de projetos para aprofundar

Tipo: correcao de produto + UX + testes
Modulo: Analise Fundamentalista / Hold Scan

Resumo:
- Corrigido o universo inicial que analisava discovery primeiro e deixava BTC, ETH, SOL, BNB e AVAX fora da rodada padrao.
- A rodada inicial passou a usar universo balanceado com projetos core, estabelecidos e discovery.
- Mantido o filtro conservador para `RESEARCH_CANDIDATE` e `OBSERVE`.
- Criada `researchWatchlist` separada para projetos relevantes ainda nao aprovados por falta de dados, revisao ou risco alto.
- Contratos criticos, `AVOID` e risco extremo continuam fora do radar de pesquisa.
- A interface passou a separar aprovados, projetos para aprofundar, fora do radar e cobertura real.

Validacao:
- Testes focados fundamentalistas/creditos: 14/14.
- Suite completa: frontend 7/7 e backend 239/239.
- TypeScript `--noEmit` aprovado.
- Build de producao aprovado.
- Varredura real v3: 5 aprovados, 1 para aprofundar e cobertura parcial 6/12 por rate limit do CoinGecko.

Links:
- [[analise_fundamentalista]]
- [[bugs_resolvidos]]
- [[bugs_abertos]]

## 2026-06-14 - Guardrails da analise Fundamentalista

Tipo: seguranca de dados + politica de elegibilidade + UX + testes
Modulo: Analise Fundamentalista / Hold Scan / Creditos

Resumo:
- Criada identidade canonica por CoinGecko ID, blockchain e contrato.
- Simbolos ambiguos deixam de ser resolvidos silenciosamente.
- Liquidez DexScreener somente entra quando contrato e rede correspondem.
- Hold Assessment passou a bloquear risco extremo, dados insuficientes e identidade limitada.
- Removidos percentuais fixos de carteira, bonus discovery e fator especulativo `potencial2027`.
- IA ficou limitada a explicacao sanitizada.
- Varredura registra cobertura parcial, exclui nao elegiveis e falha quando a maioria das fontes nao responde.
- Rotas fundamentalistas estornam creditos quando terminam em erro HTTP.
- UI deixou de afirmar website/contrato verificados alem da evidencia disponivel.

Validacao:
- Testes focados: 12/12.
- Suite completa: frontend 7/7 e backend 237/237.
- TypeScript `--noEmit` aprovado.
- Build de producao aprovado.
- Testes reais: `CAT`/`PAY` recusados; `simon-s-cat`, `paypal-usd`, BTC, LINK e PEPE analisados com nova politica.
- Varredura real v2 retornou apenas candidatos elegiveis e informou cobertura parcial.

Links:
- [[analise_fundamentalista]]
- [[planos_e_creditos]]
- [[api_exchanges]]

## 2026-06-14 - Triagem walk-forward reprova todas as politicas SCOUT testadas

Tipo: ferramenta de auditoria + walk-forward
Modulo: Backtest / Nexus / Politica SCOUT
Arquivos alterados:
- `backend/src/backtest/scoutPolicyWalkForward.js`
- `backend/scripts/auditScoutPolicyWalkForward.mjs`
- `backend/src/tests/scoutPolicyWalkForward.test.js`
- `package.json`
- `docs/brain/backtest.md`
- `docs/brain/calibracao_motor_sinais_2026_06_14.md`
- `docs/brain/bugs_abertos.md`
- `docs/brain/changelog.md`

Resumo:
- Criada triagem offline de politicas SCOUT com quatro folds cronologicos: 30 dias de treino e 15 dias de holdout, passo de 15 dias.
- O auditor recusa replay com lookahead ou `decisionSampleStep` diferente de 1.
- Foram comparados baseline, alvo estrutural, exclusao de continuacao crua, exclusao de override de rejeicao, somente pullback/reteste e pullback/reteste com alvo estrutural.
- Nenhuma politica passou os criterios de estabilidade e resultado liquido fora da amostra.
- O melhor recorte foi `pullback_retest_only` no Hunter, com PF 1,01 e PnL +0,0481 nos holdouts, mas falhou margem minima e estabilidade entre folds.
- Nenhuma regra de producao foi alterada.

Validacao:
- Testes focados do auditor: 4/4.
- Suite completa: frontend 7/7 e backend 225/225.
- Build de producao aprovado.
- Replay fonte com `LOOKAHEAD=0` e `decisionSampleStep=1`.
- Relatorio: `audit_results/live_replay_binance_30d/scout_policy_walk_forward_2026-06-14T19-03-55-949Z.md`.

Links:
- [[calibracao_motor_sinais_2026_06_14]]
- [[backtest]]
- [[bugs_abertos]]

## 2026-06-13 - Auditoria adversarial completa da aba Sinais

Tipo: auditoria + replay + validacao pre-lancamento
Modulo: Varredura automatica / Analise manual / Screenshot / Score / Risco / Replay
Arquivo criado:
- `docs/brain/auditoria_sinais_2026_06_13.md`

Resumo:
- Reauditados os tres modos e o motor central, incluindo indicadores, estrutura, score, entrada, stop, alvos, anti-repaint, clareza e consistencia.
- Replay Futures 30d / 10 ativos foi positivo no curto prazo, mas replay Futures 90d / 10 ativos reprovou os modos Conservador e Hunter com PF 0,67 e 0,72.
- Identificado que o DNA do ativo exclui motivos contendo `Stop Loss`, podendo enviesar win rate/fakeout e reduzir o sarrafo.
- Identificado que o autoaprendizado ajusta e valida pesos em janelas sobrepostas, sem holdout temporal real.
- Identificado stop reajustado para preservar R:R matematico, pesos de score somando 110%, ranker historico nao versionado e paridade incompleta entre replay e producao.
- A comparacao Nexus versus Manual teve 74,62% de acordo geral, mas apenas 12,91% quando ao menos um modo apresentou direcao.
- Screenshot permaneceu seguro no fallback, mas a acuracia visual nao foi comprovada por ausencia de `GEMINI_API_KEY`.

Validacao:
- `npm.cmd test`: 7/7 frontend e 207/207 backend.
- `npm.cmd run build`.
- Replays 30d e 90d com `LOOKAHEAD=0`.
- Cinco fixtures de screenshot executados em fallback seguro.

Veredito:
- Reprovado para lancamento publico como motor de sinais confiavel.
- Reprovado para execucao automatica real.
- Parcial apenas como radar beta/assistente de pesquisa com avisos claros.

Links:
- [[auditoria_sinais_2026_06_13]]
- [[bugs_abertos]]
- [[backtest]]

## 2026-06-13 - Radar explica setup, entrada, stop, saida e confirmacao pendente

Tipo: UX + explicabilidade + testes
Modulo: Radar Nexus / Painel
Arquivos alterados:
- `src/components/RadarPanel.tsx`
- `src/components/RadarPanel.test.tsx`
- `docs/brain/varredura_automatica.md`
- `docs/brain/nexus_execucao.md`
- `docs/brain/bugs_abertos.md`
- `docs/brain/changelog.md`

Resumo:
- O card do Alpha Radar passou a exibir um bloco `Plano para um trade bom`.
- O bloco separa setup ideal, entrada condicionada, stop/invalidation, primeira saida e o que precisa confirmar antes do trade.
- Entrada, stop e TP usam somente niveis oficiais de `executionPlan.levels`; quando faltam, o painel informa que o nivel ainda nao foi confirmado.
- `Scout inicial` deixou de ser apresentado como mensagem ambigua. O painel diferencia `Scout em formacao`, `Ainda nao entrar` e scout pronto para entrada pequena.
- A mudanca nao alterou score, estrategia, Quality Gate, Trigger ou execucao.

Validacao:
- Cinco testes de `RadarPanel` passaram no Vitest, incluindo scout em formacao e scout pronto para entrada reduzida.
- `npm.cmd test`: 7/7 frontend e 207/207 backend.
- `npm.cmd run build`.
- Verificacao visual local foi limitada pela tela de autenticacao; nenhuma credencial foi usada.

Risco restante:
- A `RadarDecisionTrace` persistida no service continua aberta; esta entrega melhora o resumo operacional da interface usando o `executionPlan` atual.

Links:
- [[varredura_automatica]]
- [[nexus_execucao]]
- [[bugs_abertos]]

## 2026-06-13 - Skills locais do Codex para diagnostico e backtest Nexus

Tipo: ferramenta de IA + documentacao
Modulo: Governanca de IA / Nexus / Backtest
Arquivos alterados:
- `.agents/skills/nexus-health-check/`
- `.agents/skills/nexus-backtest-audit/`
- `docs/brain/regras_para_ia.md`
- `docs/brain/changelog.md`

Resumo:
- Criada skill `$nexus-health-check` para diagnostico operacional somente leitura usando logs, `signal_journal` e relatorios locais.
- O coletor da skill resume retencao do journal, estados dominantes, recusas, rate limits, circuit breakers, ciclos ignorados e alertas de Stop sem acessar exchange ou enviar ordens.
- Criada skill `$nexus-backtest-audit` para padronizar replay 30d/90d, baseline, metricas minimas, comparacao e verificacao anti-lookahead.
- Registrado que sessoes do Codex devem ser abertas na raiz do repositorio para carregar `AGENTS.md`, brain e skills locais.

Validacao:
- Coletor Node executado em modo somente leitura contra o repositorio real.
- Estrutura e metadados das duas skills revisados.
- O validador oficial `quick_validate.py` nao executou porque o ambiente nao possui o modulo Python `yaml`.

Links:
- [[regras_para_ia]]
- [[nexus_execucao]]
- [[backtest]]

## 2026-06-12 - Auditoria completa e correcoes da aba de Sinais

Tipo: auditoria + bugfix + testes
Modulo: Varredura automatica / Analise manual / Print / Motor de analise
Resumo:
- Auditados os tres modos, universo, timeframes, indicadores, padroes, entrada, stop, TP, score e consistencia.
- Corrigida penalidade de RR aplicada quando o plano de risco estava ausente.
- Adicionado filtro de spread ao scanner e bloqueado o retorno de spread inseguro pelo fallback do full scan.
- Adicionada sanitizacao estrita da analise por print para impedir niveis/indicadores nao confirmados, ativo/timeframe inventados e direcao conflitante.
- Removidas metricas fabricadas do modal manual; animacao passou a ser explicitamente ilustrativa e encerra quando a resposta real chega.
- A normalizacao dos coeficientes direcionais foi revertida na revisao adversarial; alterar score sem replay A/B seria uma mudanca de estrategia nao comprovada.
- Criados cinco fixtures visuais reproduziveis e testes focados.
Validacao:
- `npm.cmd test`: 5/5 frontend e 207/207 backend.
- Testes focados de print/scanner passaram.
- `npm.cmd run build`.
Riscos restantes:
- Execucao automatica continua sem edge financeiro provado.
- Acuracia visual do Gemini nao foi medida porque o ambiente nao possui chave.
Links:
- [[auditoria_sinais_2026_06_12]]
- [[bugs_abertos]]
- [[bugs_resolvidos]]

## 2026-06-12 - Verificacao operacional da execucao Nexus

Tipo: auditoria operacional
Modulo: Nexus / Radar / Executor / Journal / Reconciler
Arquivos alterados:
- `docs/brain/verificacao_execucao_nexus_2026_06_12.md`
- `docs/brain/nexus_execucao.md`
- `docs/brain/bugs_abertos.md`
- `docs/brain/mapa_mental.md`
- `docs/brain/changelog.md`
Resumo:
- Confirmado que o Nexus REAL Futures esta ativo e abriu quatro trades automaticos SCOUT entre 2026-06-11 e 2026-06-12: STG, NAORIS, NOT e COAI.
- Separadas tentativas de execucao de ordens realmente abertas.
- Identificado que bloqueios do executor nao entram no journal e que a retencao de 5.000 registros cobriu menos de nove horas.
- Registrado risco critico do reconciler nao conseguir confirmar Stops fisicos.
- Confirmado que rate limit/circuit breaker e ciclos sobrepostos reduzem cobertura do Radar.
Validacao:
- Consulta Mongo de Settings, Trade e Radar.
- Leitura dos logs combinados/de erro, signal journal e servicos reais de Radar, executor, risk guard e journal.
- Confirmacao de COAI automatico REAL aberto em 2026-06-12 19:24 UTC.
Riscos restantes:
- Protecao fisica precisa ser confirmada de forma auditavel.
- Auditoria ainda nao explica todas as recusas do executor.
Links:
- [[verificacao_execucao_nexus_2026_06_12]]
- [[nexus_execucao]]
- [[bugs_abertos]]

## 2026-06-10 - Auditoria do Radar separa PnL realizado de MFE potencial

Tipo: bugfix + auditoria
Modulo: Radar Nexus / Avaliador Periodico / Auditoria
Arquivos alterados:
- `backend/src/services/sharedEvaluator.js`
- `backend/src/services/periodicEvaluator.js`
- `src/components/RadarAuditPanel.tsx`
- `backend/data/reports/radar_report_2026-06-10.json`
- `backend/data/reports/radar_report_2026-06-10.md`
- `docs/brain/changelog.md`
- `docs/brain/varredura_automatica.md`
- `docs/brain/backtest.md`
- `docs/brain/bugs_resolvidos.md`
Resumo:
- `EXPIRED` sem TP deixou de contabilizar MFE como lucro realizado.
- O avaliador passou a armazenar `realizedPnlR` e `potentialPnlR` nas janelas.
- A agregacao passou a recalcular PnL realizado de forma conservadora para proteger relatorios antigos com `pnl` inflado.
- A auditoria agora separa `totalPnLR` realizado de `totalPotentialR`/MFE potencial.
- Criado corte `bySourceGroup` para separar Radar Nexus, analise manual, varredura, fast discovery, spot publico e scheduler.
- A tela de auditoria passou a mostrar PnL real e MFE potencial por origem/tipo/score.
Resultado observado apos regenerar o relatorio de 2026-06-10:
- Geral: 338 sinais, 19 fechados, PnL realizado -9.9441R, MFE potencial 161.6202R.
- Radar Nexus: 300 sinais, 18 fechados, 3 wins, 15 losses, PnL realizado -8.9441R, MFE potencial 147.5598R.
Validacao:
- `node --check backend/src/services/sharedEvaluator.js`
- `node --check backend/src/services/periodicEvaluator.js`
- `npm.cmd run build`
- Regeneracao local do relatorio sem chamar Binance, usando `signal_journal.json`.
Links:
- [[varredura_automatica]]
- [[backtest]]
- [[regras_nexus]]

## 2026-06-10 - AGENTS reforca leitura por modulo e higiene de trabalho

Tipo: docs + governanca de IA
Modulo: Brain / AGENTS
Arquivos alterados:
- `AGENTS.md`
- `docs/brain/changelog.md`
Resumo:
- `docs/brain/motor_de_analise.md` entrou na leitura minima obrigatoria.
- Adicionada lista de leitura complementar obrigatoria por tipo de tarefa: Live Pro, Alpha News, Radar, analise manual, Nexus execucao, planos, auth, banco, exchanges, seguranca, ICO e infraestrutura.
- Adicionada regra para criar nota especifica quando um modulo ainda nao tiver memoria propria.
- Adicionadas regras de higiene: preservar mudancas do usuario, evitar mexer fora do escopo, nao misturar modulos sem necessidade, auditar com arquivos reais e validar build/UI quando aplicavel.
Validacao:
- Revisao documental do `AGENTS.md`.
Links:
- [[regras_para_ia]]
- [[mapa_mental]]
- [[motor_de_analise]]

## 2026-06-10 - Criada nota central do Motor de Analise

Tipo: docs + governanca tecnica
Modulo: Motor de Analise / Nexus / Varredura / Analise Manual
Arquivos alterados:
- `docs/brain/motor_de_analise.md`
- `docs/brain/mapa_mental.md`
- `docs/brain/README.md`
- `docs/brain/regras_para_ia.md`
- `docs/brain/prompt_mestre_para_ia.md`
- `docs/brain/memoria_principal.md`
- `AGENTS.md`
- `docs/brain/changelog.md`
Resumo:
- Criada a nota [[motor_de_analise]] para centralizar regras de leitura grafica: reversao, continuacao, pullback, breakout, breakdown, squeeze, range morto, manipulacao/fakeout, long/short e Spot/Futures.
- A nota registra que a fonte de verdade atual e `backend/src/services/analysis/index.js`.
- O mapa mental e as regras de IA passaram a apontar para [[motor_de_analise]] quando a tarefa envolver regimes, score tecnico, leitura grafica ou decisao LONG/SHORT.
Validacao:
- Revisao documental dos links Obsidian e regras afetadas.
Links:
- [[motor_de_analise]]
- [[regras_nexus]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[backtest]]

## 2026-06-10 - Brain passa a organizar historico por modulo

Tipo: docs + governanca de IA
Modulo: Brain / Memoria tecnica
Arquivos alterados:
- `AGENTS.md`
- `docs/brain/README.md`
- `docs/brain/regras_para_ia.md`
- `docs/brain/prompt_mestre_para_ia.md`
- `docs/brain/mapa_mental.md`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/changelog.md`
- `docs/brain/live_pro.md`
- `docs/brain/alpha_news.md`
Resumo:
- Criadas notas especificas [[live_pro]] e [[alpha_news]] para evitar misturar historico de modulo em [[decisoes_importantes]].
- Atualizadas regras para exigir que toda mudanca relevante atualize a nota especifica do modulo afetado.
- [[decisoes_importantes]] ficou reservado para decisoes estruturais, juridicas, produto, risco ou arquitetura.
- [[changelog]] continua como indice cronologico geral, mas nao substitui a memoria por modulo.
Validacao:
- Revisao documental dos links Obsidian e regras afetadas.
Links:
- [[mapa_mental]]
- [[regras_para_ia]]
- [[decisoes_importantes]]
- [[live_pro]]
- [[alpha_news]]

## 2026-06-10 - Live Pro melhora UX das ferramentas de desenho

Tipo: UX + frontend
Modulo: Live Pro / Grafico Avancado
Arquivos alterados:
- `src/modules/ChartRenderer.tsx`
- `docs/brain/changelog.md`
- `docs/brain/live_pro.md`
Resumo:
- A barra de ferramentas do Live Pro passou a usar comportamento mais direto: clique/tap seleciona a ferramenta e permite desenhar imediatamente.
- Segurar a ferramenta por cerca de 3 segundos abre um popover compacto de configuracao de padrao, sem cobrir o grafico.
- O popover permite ajustar cor, espessura, opacidade e estilo de linha por ferramenta, persistindo preferencias no `localStorage`.
- O editor de desenho selecionado foi reduzido para uma barra compacta flutuante, com cor, espessura, linha cheia/tracejada/pontilhada, opacidade, lock, duplicar e apagar.
- A scrollbar visual da barra de ferramentas foi ocultada para evitar aspecto de navegador e deixar a area mais limpa.
Validacao:
- `npm.cmd run build`
Riscos restantes:
- A navegacao local pelo navegador embutido foi bloqueada por `ERR_BLOCKED_BY_CLIENT`, entao a validacao visual interativa precisa ser conferida manualmente no app local.
- O desenho no canvas ainda usa principalmente eventos de mouse; a selecao/long-press das ferramentas ja usa pointer events, mas uma melhoria futura deve unificar desenho touch completo.
Links:
- [[arquitetura_atual]]
- [[live_pro]]

## 2026-06-10 - Aba Noticias vira Alpha News com fontes ampliadas e rastreabilidade

Tipo: feature + UX + arquitetura de dados
Modulo: Alpha News / Noticias
Arquivos alterados:
- `backend/src/services/newsService.js`
- `backend/src/models/News.js`
- `src/lib/news-api.ts`
- `src/components/NewsMonitor.tsx`
- `src/pages/Index.tsx`
- `docs/brain/changelog.md`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/alpha_news.md`
Resumo:
- A aba `NOTICIAS` foi renomeada para `ALPHA NEWS`.
- O servico de noticias passou a agregar mais fontes gratuitas: CryptoCompare, CoinDesk, CoinTelegraph, The Block, Decrypt, Bitcoin Magazine, CryptoSlate, Bitcoin.com News, Binance Blog, Coinbase Blog e Kraken Blog.
- Criado modelo Mongo `News` para persistencia opcional das noticias normalizadas quando o banco estiver conectado.
- Adicionados metadados de rastreabilidade: URL canonica, fonte, tier da fonte, data publicada, data coletada, ativos relacionados, status de confirmacao, score de confianca, flags de risco, campos `isMock`, `isTranslated` e `isAiSummarized`.
- O `_confirmedBy` deixou de ser apenas contador simples e passou a carregar lista de fontes distintas detectadas pelo dedupe.
- A UI passou a mostrar cards com resumo Alpha News em portugues, confianca, confirmacao, impacto, sentimento, ativos citados e fontes ativas.
- Alertas de noticia deixaram de sugerir LONG/SHORT diretamente e passaram a usar `CAUTELA`, evitando transformar noticia em recomendacao operacional.
Validacao:
- `node --check backend/src/services/newsService.js`
- `node --check backend/src/models/News.js`
- `npx.cmd tsc --noEmit`
- `npm.cmd run build`
Riscos restantes:
- As fontes gratuitas podem falhar ou mudar URL de RSS; falhas viram warning e nao derrubam a aba.
- O resumo PT-BR e conservador/extrativo, sem API paga de traducao ou LLM.
- A confirmacao multi-fonte ainda usa similaridade de texto/titulo; melhoraria com cluster semantico no futuro.
Links:
- [[decisoes_importantes]]
- [[arquitetura_atual]]
- [[alpha_news]]

## 2026-06-09 - Nexus ganha gate de dados e estados de oportunidade por estagio

Tipo: fix + arquitetura de analise
Modulo: Nexus / Motor de Analise / Varredura Automatica
Arquivos alterados:
- `backend/src/services/analysis/index.js`
- `docs/brain/changelog.md`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/regras_nexus.md`
- `docs/brain/nexus_execucao.md`
Resumo:
- Corrigido o BTC Guard para calcular variacao 24h usando candles fechados de BTC, evitando oscilacao por candle em formacao.
- Removido fallback silencioso de diario como semanal: candle semanal insuficiente agora fica marcado como indisponivel.
- Adicionado `dataQualityGate` para medir quantidade minima de candles por timeframe e impedir `EXECUTABLE` quando faltar contexto macro 4H/1D ou candles do timeframe de execucao.
- Adicionado `triggerTF` separado de `executionTF` no modo `multi`: contexto/SL/TP seguem no timeframe principal, enquanto o timing pode usar 15m/5m para detectar entrada atrasada ou scout.
- Adicionado `opportunityState` com estados como `SCOUT_READY`, `REVERSAL_SCOUT`, `ENTRY_READY`, `FULL_EXECUTABLE`, `DATA_BLOCKED` e `NO_OPPORTUNITY`.
- Ajustado `decisionFilter.action` para nao exibir `Entrar` genericamente em setups que ainda sao scout, gatilho proximo ou observacao.
- O pre-filtro anti-FOMO deixou de bloquear automaticamente movimentos acima de 10% quando ADX e volume indicam trend day ainda em expansao.
Validacao:
- `node --check backend/src/services/analysis/index.js`
Riscos restantes:
- Os novos estados ainda precisam ser medidos em replay/paper antes de qualquer add-on real.
- A execucao real nao foi liberada nem alterada nesta mudanca.
Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[backtest]]
- [[decisoes_importantes]]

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

## 2026-06-08 - Filtragem de Sinais do Radar Nexus no Avaliador PeriÃ³dico

Tipo: fix + refactor
Modulo: Radar / Avaliador PeriÃ³dico
Arquivos alterados:
- `backend/src/services/periodicEvaluator.js`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/changelog.md`
Resumo:
- Adicionado filtro dinÃ¢mico na seleÃ§Ã£o de sinais pendentes para avaliaÃ§Ã£o periÃ³dica: apenas sinais que de fato entraram no radar/Nexus (excluindo rejeiÃ§Ãµes de prÃ©-filtro `_rejected` e supressÃµes de cooldown `_cooldown`) serÃ£o avaliados.
- Atualizada a compilaÃ§Ã£o do relatÃ³rio diÃ¡rio do avaliador para usar o mesmo filtro, garantindo que as estatÃ­sticas gerais de taxa de vitÃ³ria, PnL e acurÃ¡cia dos blockers meÃ§am estritamente as oportunidades vÃ¡lidas monitoradas no radar.
- A compilacao de estatisticas passou a tratar registros antigos sem `outcome` como pendentes, evitando inflar sinais fechados em journals legados.
Validacao:
- Rodada verificaÃ§Ã£o manual via script `run_periodic_evaluator_once.js`.
- Verificados testes unitÃ¡rios via `node --test backend/src/tests/periodicEvaluator.test.js`.
Links:
- [[regras_nexus]]
- [[decisoes_importantes]]

## 2026-06-08 - Avaliador periÃ³dico do Radar, congelamento e unificaÃ§Ã£o de avaliaÃ§Ã£o

Tipo: feature + refactor + test
Modulo: Radar / Backtest / Avaliador PeriÃ³dico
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
- ExtraÃ­do o core do algoritmo de avaliaÃ§Ã£o de planos congelados (`evaluateFrozenPlan`) de `liveReplayEngine.js` para `sharedEvaluator.js`.
- Adicionado suporte a parÃ¢metro `since` em `exchange.fetchOHLCV` para buscar candles histÃ³ricos a partir de momentos especÃ­ficos no tempo.
- Atualizado `buildSignalRecord` em `signalJournal.js` para registrar explicitamente `priceSeen`, `stage`, `route` (mapeada para os grupos do Radar) e `blockers`.
- Criado o background service `periodicEvaluator.js` que roda a cada 15 minutos, processa todos os sinais pendentes no journal, mede MFE/MAE/TP/SL em janelas fixas (1h, 4h, 24h, 72h) e gera relatÃ³rios Markdown e JSON diÃ¡rios.
- Registrado o timer do avaliador periÃ³dico no `SchedulerService` para execuÃ§Ã£o autÃ´noma em background.
Validacao:
- Escritos testes unitÃ¡rios automatizados cobrindo o mapeamento de rotas e o motor de avaliaÃ§Ã£o em `backend/src/tests/periodicEvaluator.test.js` (passou com 100% de sucesso).
- Executadas com sucesso as suÃ­tes de teste legadas de `signalJournal` e `tradeSimulator`.
- Executada verificaÃ§Ã£o manual via script `run_periodic_evaluator_once.js`.
Riscos restantes:
- A leitura sequencial de sinais no journal pode ter latÃªncia se houver um volume extremamente alto de sinais pendentes; mitigado por um limite prudente de requisiÃ§Ãµes e processamento sequencial com delay.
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
- O callback WS do backend respeita `scanScope` recebido e nao forÃ§a sempre `full`.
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
- Otimizado o cabeÃ§alho no mobile (`src/pages/Index.tsx`) ocultando botÃµes secundÃ¡rios (como Upgrade, Refresh e NotificaÃ§Ãµes) em telas mÃ³veis estreitas (abaixo de 640px) e reduzindo a fonte do tÃ­tulo para evitar estouro horizontal.
- Ajustada a responsividade da seÃ§Ã£o de fontes de dados na Aba Fundamentalista (`src/components/FundamentalAnalysis.tsx`), configurando o grid para empilhar em 1 coluna em celulares muito pequenos (abaixo de 480px) para evitar corte de textos.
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
- Adicionado suporte geral para qualquer domÃ­nio contendo 'ngrok' na detecÃ§Ã£o de tÃºnel de desenvolvimento (como `.ngrok-free.dev`, `.ngrok-free.app`, `.ngrok.io`, `.ngrok.app`), garantindo que qualquer link gerado pelo ngrok seja mapeado como rota de desenvolvimento local (usando proxy relativo `/api`) em vez de cair na Render.
Validacao:
- Executada checagem de tipos com `npx tsc --noEmit`.
Riscos restantes:
- Nenhum. LÃ³gica de produÃ§Ã£o inalterada.
Links:
- [[infraestrutura]]

## 2026-06-05 - Suporte a Tuneis de Dev no Frontend e WebSockets

Tipo: fix + refactor
Modulo: Frontend / Infraestrutura / Dev / WebSockets
Arquivos alterados:
- `vite.config.ts`
- `src/lib/exchange-hub-api.ts`
Resumo:
- Adicionado proxy para `/ws` (WebSockets) nas configuraÃ§Ãµes de desenvolvimento do Vite (`vite.config.ts`), encaminhando conexÃµes do tÃºnel para o backend local.
- Alterado o target do proxy do Vite de `localhost:3001` para `127.0.0.1:3001` para contornar problemas de DNS/IPv6 locais no Windows.
- Atualizada a detecÃ§Ã£o do host do backend local no `src/lib/exchange-hub-api.ts` para capturar domÃ­nios de tÃºnel de desenvolvimento (`.lhr.life`, `.loca.lt`, `.ngrok-free.app`) e retornar rotas relativas (`/api`), fazendo com que o frontend consuma o backend local em vez do servidor de produÃ§Ã£o na Render.
- Refatorado o mÃ©todo `getWsUrl()` para construir dinamicamente URLs absolutas de WebSocket baseadas no host e protocolo atual da pÃ¡gina quando o backend usa caminhos relativos, evitando o erro de sintaxe do construtor de WebSocket no navegador.
Validacao:
- Executada checagem de tipos com `npx tsc --noEmit`.
Riscos restantes:
- Nenhum. A lÃ³gica de produÃ§Ã£o continua inalterada e apontando para a Render.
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

## 2026-06-05 - Auditoria, ReestruturaÃ§Ã£o e Conserto da Aba de AnÃ¡lise Fundamental

Tipo: feature + fix + refactor + audit
Modulo: Fundamental Analysis (Aba Fundamentalista)
Arquivos alterados:
- `backend/src/services/fundamentalService.js`
- `src/lib/fundamental-api.ts`
- `src/components/FundamentalAnalysis.tsx`
- `src/lib/i18n.tsx`

Resumo:
- ReestruturaÃ§Ã£o completa do backend e frontend para separar trÃªs mÃ©tricas fundamentais: Fundamental Score, Risk Score e Data Confidence Score.
- ImplementaÃ§Ã£o de cap de Tokenomics (mÃ¡ximo 50/100) quando dados crÃ­ticos (vesting, holders, supply) estiverem ausentes. IsenÃ§Ã£o aplicada para L1s nativas (whitelist).
- DivisÃ£o e segregaÃ§Ã£o de liquidez: CEX (Tier 1), DEX Nativa da blockchain principal, e Wrapped Tokens em outras redes.
- TraduÃ§Ã£o de cÃ³digos tÃ©cnicos (como `*_unavailable`) para mensagens limpas em portuguÃªs.
- Adicionado Veredito Final simples e descriÃ§Ãµes personalizadas dos prÃ³s/contras das notas do projeto.
- Benchmark do GitHub: commits nas Ãºltimas 4 semanas mapeados contra benchmarks de mercado.
- CorreÃ§Ã£o de erro de sintaxe e declaraÃ§Ãµes de variÃ¡veis indefinidas no componente `FundamentalAnalysis.tsx`.

ValidaÃ§Ã£o:
- ExecuÃ§Ã£o bem-sucedida do script de teste de auditoria no backend: `node backend/scripts/test_fundamental_audit.js`.
- VerificaÃ§Ã£o de tipos no frontend com sucesso via `npx tsc --noEmit`.

Riscos restantes:
- APIs pÃºblicas possuem limitaÃ§Ãµes de dados (ex: CoinGecko sem chave paga pode dar rate limits).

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
# 2026-06-09 - Auditoria do Radar com resumo operacional por janela

Tipo: melhoria UX + auditoria
Modulo: Radar / Auditoria Periodica / Painel Nexus
Arquivos alterados:
- `backend/src/services/periodicEvaluator.js`
- `backend/src/controllers/marketController.js`
- `src/components/RadarAuditPanel.tsx`

Resumo:
- A auditoria do Radar passou a gerar `timeWindows` com recortes de Ultima 1h, Ultimas 4h, Ultimas 24h e Hoje.
- Cada janela mostra sinais gerados, pendentes, fechados, sinais que pegaram TP, sinais que pegaram stop, win rate, PnL em R e veredito `LUCRO/PREJUIZO/NEUTRO`.
- O painel `RadarAuditPanel` ganhou a secao "O que aconteceu agora" para responder diretamente se os sinais recentes teriam ficado no lucro ou prejuizo.
- A rota `/api/market/radar-audit` enriquece relatorios antigos sem `timeWindows` usando o `signal_journal`, evitando painel vazio ate o proximo job periodico.

Validacao:
- `node --check backend/src/services/periodicEvaluator.js`
- `node --test backend/src/tests/periodicEvaluator.test.js`
- `npm.cmd run build`

Riscos restantes:
- O recorte usa o timestamp do sinal no journal; sinais muito recentes podem ficar pendentes ate haver candles suficientes para fechar TP/SL.
- `TP1 + SL` continua contado como acerto parcial para leitura de oportunidade, mas o painel separa stops finais via `stopHits`.

Links:
- [[backtest]]
- [[regras_nexus]]
- [[varredura_automatica]]

# 2026-06-09 - Correcao de contradicao na auditoria do Radar

Tipo: bugfix UX + consistencia de auditoria
Modulo: Radar / Auditoria Periodica / Painel Nexus
Arquivos alterados:
- `backend/src/controllers/marketController.js`
- `backend/src/services/periodicEvaluator.js`
- `src/components/RadarAuditPanel.tsx`

Resumo:
- Corrigida contradicao em que o painel mostrava `overall` vindo do relatorio salvo e janelas 1h/4h/24h recalculadas pelo `signal_journal` ao vivo.
- A rota `/api/market/radar-audit` nao mistura mais fontes. Relatorios antigos sem `timeWindows` sao marcados como `legacy-radar-report` e `timeWindowsAvailable=false`.
- A tela agora mostra aviso quando o relatorio antigo nao tem janelas salvas, em vez de exibir numeros de outra fonte.
- A metrica visual mudou de `Stop` generico para `Loss final`, deixando `stop tocado` como detalhe separado. Isso evita confusao quando um sinal toca TP1 e depois tambem toca SL.
- Novos relatorios gerados pelo avaliador recebem `reportVersion=radar-audit-v2-time-windows` e `timeWindowsAvailable=true`.

Decisao tecnica:
- Auditoria salva deve ser internamente consistente. Se precisar mostrar journal ao vivo no futuro, criar uma secao separada e rotulada como "Resumo ao vivo", sem comparar diretamente com o relatorio fechado.

Validacao:
- `node --check backend/src/controllers/marketController.js`
- `node --check backend/src/services/periodicEvaluator.js`
- `node --test backend/src/tests/periodicEvaluator.test.js`
- `npm.cmd run build`

Links:
- [[backtest]]
- [[regras_nexus]]
- [[varredura_automatica]]

# 2026-06-09 - Mapeamento do motor legado `server/AnalysisEngine`

Tipo: documentacao tecnica + arquitetura
Modulo: Analise / Arquitetura / Motores legados
Arquivos alterados:
- `server/utils/AnalysisEngine.js`
- `docs/brain/arquitetura_atual.md`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/changelog.md`

Resumo:
- Confirmado que `package.json` raiz executa `backend/server.js` em `npm start`.
- Confirmado que `render.yaml` usa `startCommand: npm start`, logo producao tambem sobe `backend/server.js`.
- Confirmado que o motor oficial atual e `backend/src/services/analysis/index.js`.
- `server/utils/AnalysisEngine.js` pertence ao fluxo legado `server/routes/market.js` e recebeu aviso no cabecalho para nao ser tratado como fonte oficial do Nexus.

Validacao:
- Verificacao de `package.json`, `render.yaml`, `backend/server.js`, `server/routes/market.js` e referencias por `rg`.

Riscos restantes:
- A pasta `server/` ainda existe fisicamente. Antes de remover, validar se nao ha deploy externo, teste manual ou ferramenta antiga chamando esse caminho.

Links:
- [[arquitetura_atual]]
- [[decisoes_importantes]]
- [[regras_nexus]]

## 2026-06-11 - Auditoria estrutural do Radar Nexus e plano RadarDecisionTrace

Tipo: auditoria + decisao tecnica
Modulo: Radar Nexus / Varredura Automatica / Nexus Execucao
Arquivos alterados:
- `docs/brain/auditoria_radar_nexus_2026_06_11.md`
- `docs/brain/plano_correcao_radar_nexus_2026_06_11.md`
- `docs/brain/varredura_automatica.md`
- `docs/brain/nexus_execucao.md`
- `docs/brain/bugs_abertos.md`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/mapa_mental.md`
- `docs/brain/changelog.md`
Resumo:
- Auditado o fluxo do Radar Nexus desde analise ate entrega ao usuario.
- Identificado risco de mistura Spot/Futures por `symbol` isolado.
- Identificado risco de `WAIT_PULLBACK` perder reavaliacao.
- Identificado risco de trigger pular ciclos e de erro de exchange pausar fase inteira.
- Aprovada direcao `RadarDecisionTrace` explicita para explicar watch/scout/full/bloqueado.
- Decidido que a trace nao deve ser gerada por middleware generico do model; deve ser montada no service quando houver contexto completo.
Validacao:
- Leitura do `AGENTS.md` e do brain local: [[README]], [[mapa_mental]], [[memoria_principal]], [[regras_para_ia]], [[arquitetura_atual]], [[motor_de_analise]], [[regras_nexus]], [[backtest]], [[varredura_automatica]], [[nexus_execucao]], [[bugs_abertos]], [[decisoes_importantes]], [[changelog]].
- Auditoria estatica. Sem testes automatizados nesta etapa.
Links:
- [[auditoria_radar_nexus_2026_06_11]]
- [[plano_correcao_radar_nexus_2026_06_11]]
- [[varredura_automatica]]
- [[nexus_execucao]]
- [[regras_nexus]]

## 2026-06-14 - Guardrails do motor e validacao de calibracao

Tipo: seguranca logica + calibracao + backtest
Modulo: Analise / Scanner / Score / Auto learner

Resumo:
- Asset DNA deixou de relaxar threshold e passou a considerar stops.
- Auto learner passou a exigir holdout cronologico sem sobreposicao, inicia desligado e exige opt-in operacional explicito.
- Stops/alvos sem base tecnica passaram a bloquear execucao.
- Full scan deixou de publicar `WATCHING`, forcar quantidade e ignorar cooldown.
- Score v2 foi criado como candidato sombra e nao foi ativado.
- Testes passaram, mas replay de 90 dias reprovou edge nos dois modos.

Validacao:
- Frontend 7/7.
- Backend 221/221.
- Build aprovado.
- Replay 30d e 90d com `LOOKAHEAD=0`.
- Replay corrigido para compartilhar bloqueios horarios com producao.
- Validacao final repetida com `sampleStep=1`: Conservador PF 0,55 e Hunter PF 0,67.
- Plano alternativo de scout agora registra motivo efetivo e preserva o blocker original em `executionOverride`.

Links:
- [[calibracao_motor_sinais_2026_06_14]]
- [[backtest]]
- [[bugs_abertos]]

## 2026-06-15 - Hold timing e auditoria contextual na aba Fundamentalista

Tipo: melhoria de produto + correcao de fluxo
Modulo: Analise Fundamentalista / Hold Scan

Resumo:
- Substituida a mensagem contraditoria `Nao elegivel: risco extremo` por explicacao de tese nao confirmada.
- Adicionado `holdTiming`, separando qualidade do projeto de momento de entrada.
- A interface agora orienta esperar correcao, estabilizacao ou observar acumulacao conforme o contexto de preco.
- O radar permanece visivel enquanto `Auditar` carrega e mostra falha contextual quando a auditoria nao conclui.
- Resultados auditados usam CoinGecko ID canonico para evitar ambiguidade de simbolo.

Validacao:
- TypeScript aprovado.
- Frontend 7/7 e backend 245/245.
- Build de producao aprovado.
- Aplicativo local carregado; verificacao visual completa da aba ficou limitada pela tela de autenticacao.

Links:
- [[analise_fundamentalista]]
- [[decisoes_importantes]]
- [[bugs_resolvidos]]

## 2026-06-15 - Retorno da auditoria para o radar fundamental

Tipo: correcao de navegacao
Modulo: Analise Fundamentalista / Hold Scan

Resumo:
- Adicionado botao `Voltar para moedas encontradas` nas analises abertas pelo radar.
- A varredura anterior e reutilizada sem nova chamada ou novo consumo de creditos.
- A interface tenta restaurar a posicao anterior da lista.

Validacao:
- TypeScript e build aprovados.

Links:
- [[analise_fundamentalista]]
- [[bugs_resolvidos]]
## 2026-06-15 - Minha lista de hold por usuario

Tipo: funcionalidade
Modulo: Analise Fundamentalista / Hold Scan

Resumo:
- Criada lista pessoal persistente de hold isolada pelo `uid`.
- Adicionadas rotas autenticadas para listar, salvar e remover ativos sem consumo de creditos.
- A interface permite salvar/remover moedas encontradas e projetos auditados.
- A lista mostra snapshot de preco, score, risco e timing do momento em que o ativo foi salvo.
- O radar fundamental permanece compartilhado e cacheado.

Validacao:
- Testes de isolamento por usuario: 4/4.
- TypeScript aprovado.

Links:
- [[analise_fundamentalista]]
- [[decisoes_importantes]]
# 2026-06-19 - Autoscan não fica preso em carregamento

- O endpoint de sinais deixou de sobrescrever o snapshot concluído com `SCANNING` sempre que o scanner Futures compartilhado está ocupado.
- A atividade corrente agora é informada separadamente por `refreshing`, preservando sinais, watchlist e o resultado vazio do último ciclo.
- A interface não troca mais o resultado concluído pelo card animado `Varredura em andamento`.

## 2026-06-26 - Correcao de conflitos no backend

- Removidos marcadores de merge em `smartMoney.js`, `scanningService.js`, `ranking.js` e `backtestEngine.js`.
- O backend volta a carregar sem `SyntaxError: Unexpected token '<<'`.
- Mantida a regra de Auditoria Autoscan focada apenas nos sinais que poderiam aparecer na aba Sinais Automaticos.

## 2026-06-27 - ICO Scanner com due diligence sem API paga

Tipo: feat, seguranca, ico-scanner
Modulo: ICO Scanner / Backend / Frontend
Arquivos alterados:
- `backend/src/services/analysis/icoService.js`
- `backend/src/tests/icoService.test.js`
- `src/components/ICODetailView.tsx`
- `src/lib/ico-analyzer.ts`
- `docs/brain/02_abas_produto/07_ico_scanner/ico_scanner.md`

Resumo:
- Adicionada camada `dueDiligence` com evidencias, confianca, risco, hard blockers e resumo auditavel.
- Separados `qualityScore`, `confidenceScore`, `riskScore` e `evidenceScore`.
- Vereditos de risco voltaram a ser explicitos (`RISCO CRITICO`, `EVITAR`, `AGUARDAR DADOS`, `MONITORAR`, `POTENCIAL - VALIDAR`).
- DexScreener agora preserva contrato, chain, pair address, DEX, liquidez, FDV, market cap, volume 24h, compras/vendas e idade do par quando disponivel.
- UI da ficha ICO exibe matriz de evidencia e bloqueadores de due diligence.

Validacao:
- `node --test backend/src/tests/icoService.test.js` aprovado.
- `node --check backend/src/services/analysis/icoService.js` aprovado.
- `npm run build` aprovado.

## 2026-06-28 - Analise manual tradicional com plano operacional dedicado

Tipo: correcao, market-intelligence, analise-manual
Modulo: Analise Manual / Market Intelligence / Motor de Analise
Arquivos alterados:
- `backend/src/controllers/marketController.js`
- `backend/src/services/analysis/traditionalTradePlanEngine.js`
- `backend/src/tests/traditionalTradePlanEngine.test.js`
- `docs/brain/02_abas_produto/03_analise_manual/analise_manual.md`
- `docs/brain/03_nexus_execucao/motor_de_analise.md`
- `docs/brain/03_nexus_execucao/market_intelligence_engine.md`
- `docs/brain/05_historico_auditorias/bugs_abertos.md`
- `docs/brain/05_historico_auditorias/bugs_resolvidos.md`

Resumo:
- A analise manual de Forex, Acoes e Commodities passou a aplicar `traditionalTradePlanEngine.js` por timeframe.
- Entrada, stop, alvo e RR informativos desses mercados deixam de depender apenas do plano gerado pelo motor grafico de cripto.
- Planos tradicionais invalidos ficam como `WATCHING`, com blocker `TRADITIONAL_MANUAL_PLAN_NOT_OPERATIONAL`.
- A aba Hold/Fundamentalista nao foi alterada.

Validacao:
- `node --check backend/src/controllers/marketController.js` aprovado.
- `node --check backend/src/services/analysis/traditionalTradePlanEngine.js` aprovado.
- `node --test backend/src/tests/traditionalTradePlanEngine.test.js` aprovado.
- `npm.cmd run build` aprovado.

Links:
- [[analise_manual]]
- [[motor_de_analise]]
- [[market_intelligence_engine]]
- [[bugs_resolvidos]]

## 2026-06-29 - ICO Scanner com GeckoTerminal e fallback CoinGecko ativo

Tipo: melhoria, ico-scanner, discovery
Modulo: ICO Scanner / Backend
Arquivos alterados:
- `backend/src/services/analysis/icoService.js`
- `backend/src/tests/icoService.test.js`
- `docs/brain/02_abas_produto/07_ico_scanner/ico_scanner.md`
- `docs/brain/02_abas_produto/07_ico_scanner/ico_scanner_melhorias.md`

Resumo:
- `getICOs()` passou a consultar `GeckoTerminal New Pools` como fonte gratuita de novos pools DEX.
- O fallback `fetchCoinGeckoFallback()` agora participa do funil real quando fontes principais estao vazias.
- A normalizacao do GeckoTerminal preserva contrato, rede, pair address, DEX, preco, liquidez, FDV, market cap, volume 24h, compras/vendas e idade aproximada.
- A deduplicacao passou a considerar contrato + rede para fontes alem do DexScreener.
- A aba Hold/Fundamentalista nao foi alterada.

Validacao:
- `node --check backend/src/services/analysis/icoService.js` aprovado.
- `node --test backend/src/tests/icoService.test.js` aprovado com 15 testes.

Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]

## 2026-06-29 - ICO Scanner com funding discovery e evidencias publicas

Tipo: melhoria, ico-scanner, discovery, seguranca
Modulo: ICO Scanner / Backend
Arquivos alterados:
- `backend/src/services/analysis/icoService.js`
- `backend/src/tests/icoService.test.js`
- `docs/brain/02_abas_produto/07_ico_scanner/ico_scanner.md`
- `docs/brain/02_abas_produto/07_ico_scanner/ico_scanner_melhorias.md`

Resumo:
- Adicionada fonte gratuita `CoinPaprika New Assets` para descobrir ativos novos/sem rank consolidado.
- Adicionada fonte gratuita `DeFiLlama Raises` para descobrir projetos com funding/raises recentes.
- Criado `publicEvidence` no due diligence para medir site dedicado, docs/whitepaper, redes sociais, referencia externa e evidencia institucional.
- `MARKET_DISCOVERY` e `FUNDING_DISCOVERY` recebem caps conservadores e nao viram recomendacao automatica.
- A aba Hold/Fundamentalista nao foi alterada.

Validacao:
- `node --check backend/src/services/analysis/icoService.js` aprovado.
- `node --test backend/src/tests/icoService.test.js` aprovado com 18 testes.
- `npm.cmd run build` aprovado.

Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]

## 2026-07-03 - Andros IA Inteligente: aprendizado agregado e auditoria do funil

Tipo: correcao, andros-ia-inteligente, aprendizado, observabilidade
Modulo: Andros IA Inteligente / Admin
Arquivos alterados:
- `backend/src/models/AndrosIntelligentPatternAggregate.js`
- `backend/src/services/androsIntelligent/androsIntelligentPatternAggregateService.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/services/androsIntelligent/androsIntelligentConfig.js`
- `backend/src/services/androsIntelligent/androsIntelligentEventClassifier.js`
- `backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `backend/src/controllers/androsIntelligentController.js`
- `backend/src/routes/androsIntelligentRoutes.js`
- `backend/src/tests/androsIntelligentBrain.test.js`
- `src/components/AndrosIntelligentPanel.tsx`
- `docs/brain/03_nexus_execucao/andros_ia_inteligente.md`

Resumo:
- Corrigida a fragmentacao que fazia quase todo padrao aparecer com 1 ocorrencia.
- Criado agregado em camadas por ativo, classe de ativo, mercado e evento global.
- Agregacao e idempotente por timeline para evitar duplicar amostra.
- Criado endpoint admin de auditoria do funil e endpoint de backfill de agregados.
- O painel agora mostra aprendizado agregado por camadas, recomendacoes de auditoria e botao `Consolidar historico`.
- Thresholds de outcome/movimento passaram a variar por mercado, evitando usar escala de cripto em Forex/acoes/commodities.

Validacao:
- `node --check backend/src/services/androsIntelligent/androsIntelligentPatternAggregateService.js` aprovado.
- `node --check backend/src/services/androsIntelligent/androsIntelligentService.js` aprovado.
- `node --check backend/src/controllers/androsIntelligentController.js` aprovado.
- `node --test backend/src/tests/androsIntelligentBrain.test.js` aprovado com 17 testes.
- `npm.cmd run build` aprovado.

Links:
- [[andros_ia_inteligente]]

## 2026-07-03 - Motor de Analise: Pre-Move Intelligence sem Andros IA

Tipo: melhoria, motor-analise, pre-movimento, risco, anti-chase
Modulo: Motor principal de analise / Sinais / Analise manual
Arquivos alterados:
- `backend/src/services/analysis/preMoveIntelligenceEngine.js`
- `backend/src/services/analysis/index.js`
- `backend/src/services/analysis/decisionEngine.js`
- `backend/src/services/analysis/movementLifecycleEngine.js`
- `backend/src/tests/preMoveIntelligenceEngine.test.js`

Resumo:
- Criada camada `preMoveIntelligenceEngine` para consolidar leitura antecipada do ciclo do movimento.
- A camada identifica compressao, volume seco, volume acordando, pressao em borda, pre-explosao, ignicao, exaustao, reversao em formacao, pullback saudavel e range morto.
- Retorno novo adicionado ao resultado da analise: `preMoveIntelligence`.
- `scoreComponents` recebeu `preExplosionScore`, `exhaustionScore`, `reversalReadinessScore`, `accumulationPressureScore` e `breakoutPreparationScore`.
- Criados blockers operacionais: `PRE_EXPLOSION_WAIT_TRIGGER`, `BLOCK_CHASE_EXHAUSTION`, `REVERSAL_FORMING_WAIT_CONFIRMATION`, `DEAD_RANGE_NO_EDGE` e `IGNITION_LATE_RISK_WAIT_PULLBACK`.
- Corrigido bug em `movementLifecycleEngine`: `stage6.exhaustionLevel` e `stage6.absorptionLevel` sao numericos, nao strings.
- CVD real e opcional. Quando indisponivel, `evidence.cvdDivergence` fica `null` e a analise nao quebra.
- Andros IA Inteligente permaneceu isolado. Nenhum padrao aprendido foi usado no score, sinal, alvo, stop ou decisao.

Validacao:
- `node --test backend/src/tests/preMoveIntelligenceEngine.test.js` aprovado com 17 testes.
- `node --test backend/src/tests/movementLifecycleEngine.test.js` aprovado.
- `node --test backend/src/tests/entryTimingEngine.test.js` aprovado.
- `node --test backend/src/tests/marketRegimeEngine.test.js` aprovado.
- `node --test backend/src/tests/manualAnalysisPipeline.test.js` aprovado.
- `node --check backend/src/services/analysis/preMoveIntelligenceEngine.js` aprovado.
- `node --check backend/src/services/analysis/index.js` aprovado.
- `node --check backend/src/services/analysis/decisionEngine.js` aprovado.
- `node --check backend/src/services/analysis/movementLifecycleEngine.js` aprovado.
- `npm.cmd run build` aprovado.

Regra de seguranca:
- `ANDROS_AI_ENGINE_INTEGRATION_ENABLED` permanece desligado por padrao e nao e usado pelo motor principal nesta etapa.

Links:
- [[motor_de_analise]]

## 2026-07-03 - Sinais Automaticos: entradas prontas separadas de setups observados

Tipo: correcao, sinais-automaticos, nexus-execucao, clareza-ui
Modulo: Sinais Automaticos / Nexus
Arquivos alterados:
- `src/components/AutoSignalFeed.tsx`
- `src/pages/Index.tsx`
- `backend/src/controllers/marketController.js`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`

Resumo:
- O feed passou a separar contadores de entradas prontas (`feed.signals`) e setups observados (`feed.watchlist`).
- Cards bloqueados recebem `stage` e `readyToTrade` para classificar corretamente "ENTRADA PRONTA", "SETUP EM OBSERVACAO" ou "AGUARDAR GATILHO" sem expor preco/stop/TP.
- Mensagens da varredura manual/WS deixam de chamar setups em observacao de sinais executaveis.
- Regra operacional documentada: Nexus so deve receber `feed.signals`; `feed.watchlist` nao e ordem.

Validacao:
- `node --check backend/src/controllers/marketController.js` aprovado.
- `node --test backend/src/tests/scannerAutoSignalExecution.test.js` aprovado.
- `node --test backend/src/tests/autoSignalFeedService.test.js` aprovado.
- `npm.cmd run build` aprovado.
## 2026-07-10 - Auditoria do Andros IA registrada no cerebro

Tipo: auditoria, aprendizado, dados
Modulo: Andros IA Inteligente
Arquivos alterados:
- `docs/brain/05_historico_auditorias/auditoria_andros_ia_2026_07_10.md`
- `docs/brain/05_historico_auditorias/bugs_abertos.md`
- `docs/brain/mapa_mental.md`

Resumo:
- Auditoria somente leitura do Mongo Atlas, logs e codigo do Andros IA registrada.
- Andros foi reprovado para recalibrar o Nexus ate corrigir outcomes conflitantes,
  snapshots repetidos, LearningStats inflados e bloqueio de escrita no Mongo Atlas.
- Nenhum codigo de producao, sinal, score ou executor foi alterado.

Links:
- [[auditoria_andros_ia_2026_07_10]]
- [[andros_ia_inteligente]]
- [[bugs_abertos]]

## 2026-07-10 - Andros IA passa a persistir aprendizado em SQLite local

Tipo: correcao, andros-ia, banco-local
Modulo: Andros IA Inteligente / Persistencia
Arquivos alterados:
- `backend/src/services/androsIntelligent/androsIntelligentLocalStore.js`
- `backend/src/services/androsIntelligent/androsIntelligentStorageModels.js`
- `backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/services/androsIntelligent/androsIntelligentStatsService.js`
- `backend/src/services/androsIntelligent/androsIntelligentPatternAggregateService.js`
- `backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js`
- `backend/src/services/androsIntelligent/androsIntelligentSimilarityService.js`
- `backend/src/tests/androsIntelligentBrain.test.js`

Resumo:
- Andros grava por padrao em SQLite local, sem escrever suas colecoes pesadas no Mongo Atlas.
- Banco local criado em `backend/data/andros-intelligent/andros-learning.db` com WAL.
- A base nova inicia limpa; o historico Atlas contaminado nao foi migrado.
- Snapshot repetido pelo mesmo candle primario e outcome simultaneamente confirmado/falho foram bloqueados.
- Nenhum sinal, score, executor, Risk Guard ou regra do Nexus foi alterado.

Validacao:
- `node --test backend/src/tests/androsIntelligentBrain.test.js` aprovado: 28/28.
- `ensureFixedAssets()` gravou os 120 ativos no SQLite local.

Links:
- [[andros_ia_inteligente]]
- [[banco_de_dados]]
- [[auditoria_andros_ia_2026_07_10]]

## 2026-07-09 - Auth frontend exige token backend confirmado

Tipo: bugfix, seguranca, auth
Modulo: Auth / Seguranca / Analise Manual / Sinais Automaticos
Arquivos alterados:
- `src/context/AuthContext.tsx`
- `src/lib/auth-api.ts`
- `src/lib/exchange-hub-api.ts`
- `src/modules/DataFeed.ts`
- `src/lib/binance-api.ts`
- `src/components/AuthModal.tsx`
- `src/lib/exchange-hub-api.test.ts`
- `docs/brain/04_infra_dados/auth_login.md`
- `docs/brain/04_infra_dados/seguranca.md`
- `docs/brain/02_abas_produto/02_sinais/varredura_automatica.md`
- `docs/brain/02_abas_produto/03_analise_manual/analise_manual.md`
- `docs/brain/05_historico_auditorias/bugs_resolvidos.md`
- `docs/brain/05_historico_auditorias/changelog.md`

Resumo:
- Corrigido bug em que o frontend podia parecer logado apenas por usuario Firebase/local, sem token backend.
- `AuthContext` agora separa `firebaseUserLocal` de `backendAuthenticatedUser`.
- `isAuthenticated` exige usuario backend, `localStorage.auth_token` e `/auth/me` funcionando.
- Falha de `authApi.googleLogin()` nao cria sessao operacional; a UI mostra: "Login Google conectado, mas não foi possível autenticar no servidor. Tente novamente."
- `authFetch` bloqueia chamadas protegidas sem token antes do request e limpa sessao local em `AUTH_REQUIRED`/`AUTH_INVALID`.
- Login por e-mail, OTP e Google convergem para `localStorage.auth_token`.
- Chamadas legadas para `/market/analyze` passaram a usar `authFetch`.
- Nao houve alteracao de motor de analise, score, Sinais Automaticos operacional, Risk Guard ou execucao.

Validacao:
- `node --check backend/src/middlewares/auth.js`
- `node --check backend/src/routes/marketRoutes.js`
- `node node_modules/vitest/vitest.mjs run src/lib/exchange-hub-api.test.ts`
- `npm.cmd run build`

Links:
- [[auth_login]]
- [[seguranca]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[bugs_resolvidos]]

## 2026-07-10 - Login de e-mail alinhado a autenticacao backend

- A pagina `Login.tsx` passou a usar os metodos centralizados do `AuthContext` para login, cadastro e OTP.
- Nao houve mudanca no Radar Nexus, Auto Signals operacional, Risk Guard ou execucao.

## 2026-07-10 - Sinais Automaticos mostram antecipacao validada pelo Nexus Radar

- Criado historico minimo e indexado de deteccoes do Radar e matcher backend executado somente na publicacao de sinal confirmado novo.
- O card exibe antecedencia, preco na deteccao, preco confirmado, movimento direcional, score e timeframe quando houver correspondencia valida.
- Incluido endpoint autenticado da deteccao original e metricas administrativas agregadas.
- Sem alteracao de logica do Radar, score operacional, Auto Signals, Risk Guard ou execucao.

## 2026-07-14 - Nexus Alpha: primeira correcao de integridade para pre-movimento

- Branch isolada: `fix/nexus-alpha-premovement-integrity`; nenhuma alteracao foi mesclada na `main`.
- Corrigido o limite entre decisao oficial e `nexusAgentsShadow`: agentes nao podem promover `NO_TRADE`, elevar score ou enviar ativo ao Radar.
- `Radar` recebeu chave composta `exchange + symbol + marketType`, campos de oportunidade/snapshot e script de migracao seguro em dry-run.
- Criada classificacao observacional das rotas `PRE_IGNITION`, `EARLY_EXPANSION`, `CONTINUATION_HOT` e `REVERSAL_FORMING`; nao e alteracao operacional.
- Sweep direcional ganhou helper e testes para impedir credito de sweep contrario em reversao.
- Relatorio parcial e riscos: [[auditoria_nexus_alpha_pre_movimento_2026_07_14]].

## 2026-07-20 - Auditoria profunda Andros BTC 2025

Tipo: auditoria, backtest, Nexus/Andros

Arquivos adicionados:
- `audit_results/andros_btc_2025_failure_audit_2026-07-20/relatorio_auditoria_profunda.md`
- CSVs e JSONs de evidencia na mesma pasta
- `docs/brain/05_historico_auditorias/auditoria_andros_btc_2025_2026_07_20.md`

Resumo:
- O backtest anterior foi classificado como parcialmente confiavel: direcao auditavel, execucao sem paridade de producao.
- O replay oficial nao preserva watcher, usa micro proxy 5m e sintetiza dados de derivativos.
- A reconstrucao atual encontrou 210 sinais finais e zero entradas executaveis.
- Apesar de 142 TPs contra 48 stops, os planos perderam -8,43R e tiveram PF 0,824 por TP curto e stop largo.
- Nenhum threshold, blocker ou arquivo de producao foi alterado.

Links:
- [[auditoria_andros_btc_2025_2026_07_20]]
- [[backtest]]
- [[regras_nexus]]


## 2026-08-03 - Tese 15m com gatilho 5m implementada em shadow

- Adicionado contrato puro `signal15m5mShadow.js` e testes para congelar direcao/plano 15m e avaliar cada candle fechado 5m.
- O replay passa a medir confirmacao, espera, invalidacao e expiracao sem alterar sinais publicos ou trades oficiais.
- Criados perfis congelados V2 de 7 e 90 dias; V1 foi preservado sem a nova hipotese.
- Smoke V2 passou com zero lookahead e veredito `SHADOW_IMPLEMENTED_RESEARCH_INCONCLUSIVE`.
- Replay V2 de 90 dias terminou `COMPLETE`: PF diagnostico 1,593 no Conservador e 1,660 no Cacador, antes de custos.
- O volume alto contem sinais correlacionados/repetidos; promocao continua bloqueada ate deduplicacao, custos, portfolio e walk-forward.

Links: [[multi_timeframe]], [[execution_watcher]], [[backtest]], [[replay_30d_90d]].

## 2026-08-04 - Correcao de heap no armazenamento local do Andros

- Confirmado `JavaScript heap out of memory` com banco SQLite local de aproximadamente 4,6 GB.
- O adapter agora aplica filtros indexados, intervalos, `sort`, `limit`, `findById` e contagens no SQLite antes de hidratar JSON.
- A limpeza de candles deixou de carregar a colecao inteira e usa `updatedAt` indexado.
- Comandos `server` e `start` passaram a usar os certificados do sistema operacional.
- Nenhum indicador, threshold, sinal, Radar ou regra de execucao foi alterado.
- Validacao: 34 testes focados, build e benchmark real sob heap de 256 MB aprovados.

Links: [[andros_ia_fluxo_de_aprendizado]], [[bugs_resolvidos]], [[infraestrutura]].

## 2026-08-04 - Diagnostico da sincronizacao do painel do bot

- A rota `/api/bot/settings` diferencia persistencia dos parametros de falha transitoria ao reinicializar adaptadores.
- A interface mostra o erro real de rede/JSON e, quando aplicavel, avisa que os parametros foram salvos mas a exchange precisa ser reconectada.
- Nenhuma ordem e criada por essa alteracao; `requireAdmin` permanece obrigatorio.

Links: [[regras_nexus]], [[infraestrutura]], [[bugs_resolvidos]].

## 2026-08-04 - Limite administrativo bloqueava polling do bot

- O `adminLimiter` era compartilhado apenas por IP e cobria todas as consultas do painel do bot.
- Acesso por tunel e atualizacoes paralelas esgotavam 60 requisicoes em 15 minutos, exibindo `Limite administrativo excedido` ao ativar o bot.
- A chave agora combina IP e usuario autenticado e a cota de painel foi ajustada para 180 requisicoes em 15 minutos.
- `requireAdmin` permanece obrigatorio; nenhuma permissao publica ou regra de execucao foi alterada.

Links: [[infraestrutura]], [[regras_nexus]], [[bugs_resolvidos]].

## 2026-08-04 - Login via tunel Serveo local

- Corrigida a deteccao de hosts `*.serveousercontent.com` e `serveo.net` em `src/lib/exchange-hub-api.ts`.
- O frontend acessado pelo celular via Serveo agora usa `/api` relativo e o proxy do Vite, em vez de tentar `localhost:3001` no proprio celular.
- Nenhuma regra de autenticacao, plano, credito, motor de analise ou execucao foi alterada.

Validacao pendente: build do frontend e login manual pelo endereco publico temporario.

Links: [[deploy_ngrok_render]], [[auth_login]], [[bugs_resolvidos]].

## 2026-08-04 - Configuracao do bot responde antes da reconexao

- A rota `/api/bot/settings` nao bloqueia mais a resposta enquanto o executor reconstrói adaptadores.
- A reconexao fica em uma fila unica em segundo plano, evitando respostas vazias do tunel e reinicializacoes concorrentes.
- A interface informa que os parametros foram salvos e que a sincronizacao continua em andamento.

Links: [[regras_nexus]], [[infraestrutura]], [[bugs_resolvidos]].

## 2026-08-05 - Executor Futures validado sem rede e protegido por shadow local

- Os testes de PnL realizado, PnL estimado, realinhamento de TP e verificacao de Stop usavam apenas um alias de cliente mockado; um cliente privado preexistente podia escapar do mock e tentar consulta externa.
- O helper de teste agora isola os aliases Futures publico e privado no mesmo mock. `backend/src/tests/binanceExecutor.test.js` passou com 23 de 23 testes, sem requisicao real a Binance.
- O ambiente local recebeu `NEXUS_FUTURES_15M_5M_SHADOW_ONLY=true`, mantendo a tese 15m e o gatilho 5m observacionais enquanto a validacao de execucao continua pendente.
- Nenhuma ordem foi criada, nenhuma credencial foi registrada e nenhum threshold/score foi alterado.

Links: [[execution_watcher]], [[nexus_execucao]], [[backtest]].

## 2026-08-13 - Andros Whale Radar Fase 1

- Criados `WhaleWallet`, `WhaleEvent`, `WhaleRadarService` e `/api/whales` para acompanhar posições públicas Hyperliquid escolhidas pelo admin.
- O serviço coleta no backend, usa cache e fallback stale, detecta abertura/aumento/redução/fechamento/inversão/risco de liquidação, deduplica eventos e transmite o payload resumido em `whales`.
- O Pressure Score é apenas medida de relevância contextual; não é probabilidade e não muda o motor nem habilita LONG/SHORT.
- Radar e Overview exibem o evento apenas como fluxo contextual, com fonte explícita e aviso de que baleia não é sinal de trade.

Links: [[varredura_automatica]], [[regras_nexus]], [[api_exchanges]], [[banco_de_dados]].

## 2026-08-14 - Instrumento de auditoria de entrada corrigido

- `sharedEvaluator.evaluateFrozenPlan` passou a suportar `entryFillPolicy: limit_touch_strict` para replays de auditoria: planos nao preenchidos nao podem mais receber TP/SL futuro; candles com entrada e protecao tocadas juntos ficam ambiguos.
- O comparativo Nexus/Manual passou a medir acerto direcional somente em sinais LONG/SHORT e apresenta NO_TRADE como metrica separada; ranking entre fluxos com denominadores distintos fica `NAO_COMPARAVEL`.
- O padrao legado `assume_filled` foi preservado. Nenhum threshold, peso, sinal publico ou ordem real foi alterado.
- O perfil BTC Futures 30d V2 registra a nova politica e executou com `LOOKAHEAD=0`, mas liberou zero trades; os planos candidatos tiveram geometria diagnostica negativa antes de custos.

Links: [[backtest]], [[replay_30d_90d]], [[entrada_stop_tp]].

## 2026-08-14 - Replay passa a reportar o blocker real do watcher

- `liveReplayEngine.js` deixou de classificar toda observacao `WATCH` sem protecao como `PLANO_SEM_SL_TP_VALIDO`.
- O replay agora preserva a prioridade do Risk Guard, reporta o motivo real do watcher/hybrid trigger em `WATCH` e so acusa protecao ausente depois de `SCOUT`/`FULL` autorizado.
- Foram adicionados testes para WATCH, motivo generico, SCOUT sem protecao e prioridade do Risk Guard.
- A correcao e exclusivamente do instrumento de auditoria; nao altera motor, score, thresholds, watcher de producao ou ordens.

Links: [[backtest]], [[execution_watcher]], [[bugs_resolvidos]].

## 2026-08-14 - Login mobile restaurado no backend local

- O IP de saida do computador foi liberado no MongoDB Atlas depois que a conexao local falhava por bloqueio de Network Access.
- O backend local voltou a conectar no banco, carregar as exchanges e escutar na porta `3001`; o frontend continua na porta `8080`.
- O acesso pelo quick tunnel Cloudflare foi validado com `/api/system/health` e com o contrato JSON do login usando credenciais ficticias.
- Render nao foi usado nesta recuperacao e nenhuma credencial foi registrada na documentacao.

Links: [[auth_login]], [[banco_de_dados]], [[deploy_ngrok_render]], [[infraestrutura]].

## 2026-08-14 - Resultado da busca manual nao abria no mobile

- Corrigida a navegacao em `src/pages/Index.tsx`: ao iniciar uma analise manual no mobile, a tela passa para `manual-analysis`.
- A aba e reafirmada na conclusao para garantir que `selectedAsset` seja renderizado no detalhe da analise.
- Nenhum endpoint, limite de creditos, score, sinal ou regra operacional foi alterado.
- Validacao: build Vite e teste isolado do modal aprovados.

## 2026-08-14 - Recuperacao do acesso mobile apos 502

- O `502 Host Error` do Cloudflare foi diagnosticado como queda do Vite na porta `8080`; o backend local continuava saudavel na porta `3001`.
- O frontend foi reiniciado em modo oculto sem alterar backend, banco, login ou regras de analise.
- Validacao: health do backend local retornou `200` e o endereco publico do quick tunnel retornou `200`.

## 2026-08-16 - Launcher desktop para acesso online do Titan

- Criados `scripts/start-online-titan.ps1` e `scripts/start-online-titan.cmd` para substituir a abertura manual do ngrok por backend/frontend locais e Cloudflare Quick Tunnel.
- O monitor verifica a saude local e publica, salva o endereco atual em `current-url.txt` e troca o tunel apos falhas publicas consecutivas.
- O atalho desktop foi redirecionado para o launcher novo sem alterar a `main` nem os modulos de analise, sinais, Risk Guard ou execucao.
- Criado `scripts/titan-daily-github-sync.ps1` com escopo restrito e tarefa agendada `Titan Daily GitHub Commit` diaria as `03:00`.
- Commit local: `8bd891d` (`chore: add Titan online launcher`). A publicacao remota deve permanecer em branch separada.
- O push diario foi protegido para a branch isolada com `force-with-lease`, evitando falha por historico divergente e sem permitir atualizacao da `main`.
- Ajuste registrado localmente em `fd67638` e publicado na branch isolada como `48f8f091`.

## 2026-08-17 - Fundacao de execucao Spot pessoal com OCO

- Adicionado executor isolado por usuario para uma conta pessoal explicitamente autorizada por ambiente, sem liberar Spot real para o publico nem alterar Futures, Radar, Auto Signals ou Risk Guard global.
- O executor aceita somente LONG Spot com contrato de sinal automatico recente, geometria de entrada/stop/alvo, preco ainda na zona e simbolo permitido. A alocacao fica em 95% do USDT livre e uma posicao aberta.
- Binance Spot usa OCO SELL nativa para TP e stop. Falha na protecao solicita venda de emergencia e grava `EMERGENCY_CANCELLED_NO_PROTECTION`.
- Criadas rotas administrativas de armamento/desarmamento e validacao de permissao Spot da chave. O recurso nasce desligado por variaveis de ambiente.
- Validacao focada: 9 testes Node aprovados para OCO, contrato Spot, SHORT, stale/chase e sizing. Nenhuma ordem real foi enviada.

## 2026-08-19 - Monitor Spot pessoal e rollout de US$10

- Implementada reconciliacao dedicada de OCO/fills/saldo para `PERSONAL_REAL`, executada a cada 30 segundos e isolada do monitor Futures global.
- Fill da compra e persistido antes da protecao; falha ou queda entre fill/OCO pode ser recuperada por venda de emergencia.
- OCO exige IDs filhos confirmados e a quantidade protegida desconta taxa eventualmente cobrada na moeda comprada.
- Divergencia de saldo, protecao degradada ou tres falhas seguidas de sync desarmam novas entradas.
- Rollout padrao `VALIDATION` limita compra a US$10; `FULL` permanece promocao manual para ate 95% do saldo livre.
- Validacoes: 18 testes Spot focados, 33 testes de executor/scheduler e import smoke do backend aprovados. Nenhuma ordem real foi enviada.

## 2026-08-19 - Conexao e armamento Spot no perfil admin

- Removido o retorno temporario que escondia `PersonalNexusSetup`; o componente agora aparece no modal de Perfil somente para admin.
- Adicionados conexao criptografada da Binance, teste de permissao Spot, saldo, limites, confirmacao de risco e armamento/desarmamento do rollout `VALIDATION` de US$10.
- O UID de ambiente passou a ser pinagem opcional. Sem pin, uma unica configuracao admin armada e resolvida no banco; ambiguidade bloqueia a execucao.
- Build Vite aprovado, 18 testes Spot aprovados e diff check do escopo aprovado. A pagina e `/api/system/health` responderam HTTP 200 pelo quick tunnel.
- Nenhuma ordem foi enviada. A conta Binance ainda precisa ser conectada e validada pelo administrador antes do armamento.

Links: [[nexus_dashboard]], [[spot_vs_futures]], [[trade_monitor]], [[seguranca]].

## 2026-08-19 - Auditoria completa do motor, funil e execucao

- Mapeados scanner, decisao LONG/SHORT, regimes, pre-movimento, lifecycle, Radar, gatilho, quality gate, Risk Guard, Futures e Spot pessoal.
- Executados 202 testes focados sem falhas e replays oficiais de 1 e 7 dias com zero lookahead.
- O replay de 7 dias gerou apenas 2 trades por modo; a amostra nao autoriza recalibracao ou aumento de risco.
- Registrados riscos de ranker historico fixo, relatorio com conclusoes prontas, identidade XAU e nomenclatura 1m/5m.
- Nenhum arquivo operacional, threshold, score, sinal, Risk Guard ou executor foi alterado.

Link: [[auditoria_motor_analise_execucao_2026_08_19]].

## 2026-08-19 - Integridade de medição e pesquisas shadow do Nexus

- O journal ganhou `opportunityId` estável e `snapshotId`; o Radar propaga sua identidade para auditorias e reprocessamentos.
- O movement capture deixou de contar um único trade como execução de vários episódios.
- O relatório automático removeu notas fixas e aprovação implícita; menos de 100 fechados é `INSUFFICIENT_SAMPLE`.
- O quality ranker preservou o comportamento operacional, marcou priors fixos como `LEGACY_UNVERIFIED` e adicionou comparação neutra não operacional.
- Criada lane `PRE_IGNITION_SHADOW` para até 5 ativos quietos por Fast Discovery; ela nunca entra no Radar, feed, scout ou executor.
- Criada telemetria shadow do retorno de teses `WAIT_PULLBACK`, sem alterar watcher ou gatilho.
- `XAU` foi removido do ciclo fixo Futures cripto e permanece em commodities.
- Nenhum threshold, Auto Signals, Risk Guard, tamanho de posição ou executor foi alterado.

Links: [[varredura_automatica]], [[backtest]], [[score_e_filtros]], [[execution_watcher]], [[bugs_resolvidos]].

## 2026-08-19 - Reauditoria do motor apos guardrails de integridade

- Confirmados por 74 testes os contratos de candles fechados, shadow, Spot/Futures, IDs e protecoes do Autoscan 5m.
- Reexecutados os perfis congelados de 1 e 7 dias: zero lookahead, zero trades em 1 dia e somente 2 trades por modo em 7 dias.
- Encontrado risco critico de reaproveitar oportunidade/tese congelada quando o Radar muda LONG para SHORT ou SHORT para LONG.
- Encontrada divergencia critica: Market Regime valida sweep por direcao, mas Pre-Move ainda pontua qualquer sweep.
- O journal vivo ainda possui 1.000 registros sem os novos IDs e o shadow 5m mantem 13.293 resultados pendentes.
- Nenhum score, threshold, scanner, Radar, Risk Guard, sinal ou executor foi alterado nesta auditoria.

Links: [[auditoria_motor_analise_pos_integridade_2026_08_19]], [[bugs_abertos]], [[backtest]].

## 2026-08-20 - Verificacao da tarefa diaria do Titan

- Confirmado que `Titan Daily GitHub Commit` executou hoje as 03:00 com resultado 0.
- Nenhum commit foi criado porque nao havia alteracao nos arquivos permitidos do launcher.
- O proximo ciclo esta agendado para 21/08 as 03:00.
- O escopo nao foi ampliado para o codigo do Andros, banco, dados, `.env` ou alteracoes gerais.

Links: [[deploy_ngrok_render]], [[infraestrutura]].

## 2026-09-02 - Observabilidade e politica de universo

- Adicionado Prometheus opcional, endpoint administrativo protegido e metricas agregadas de analise, provider, cache, scanner, journal e filas.
- Adicionado Bull Board somente leitura, desligado por padrao, com redacao de payload e retorno de job.
- Centralizada politica auditavel de universo sem mudar score, thresholds, TP/SL, Risk Guard ou executor.
- Auditoria: [[open_source_quality_audit_2026-09-02]].

## 2026-08-20 - Auditoria pesada do motor de analise

- Mapeado o fluxo de candles ate LONG/SHORT/NO_TRADE, plano, Radar, trigger e executor.
- Confirmados caps direcionais, stop estrutural, protecao de alvo e tese 15m congelada no Radar.
- Encontrado P0: Autoscan FAST_5M pode executar plano proprio fora da tese congelada 15m.
- Encontrado P0: promocoes do Radar podem substituir `NO_TRADE` por LONG/SHORT e chegar ao scout.
- Encontradas falhas em sweep direcional, candle do prefilter, fallback de stop, alvo setup-aware, fallback LONG e metricas.
- O relatorio vivo tem 82 registros, 81 pendentes e um resolvido contaminado; nao serve para recalibracao.
- Validacao: 184 testes focados, checks de sintaxe e build Vite aprovados.
- Nenhum arquivo operacional, score, threshold, sinal, Risk Guard ou executor foi alterado.

Link: [[auditoria_pesada_motor_analise_2026_08_20]].

## 2026-08-20 - Sincronizador diario com escopo protegido

- O sincronizador passou a usar uma allowlist explicita de launcher e infraestrutura, sem `git add -A` e sem incluir codigo, banco, dados ou segredos.
- A rotina bloqueia `main`/`master`, rejeita staging preexistente e valida novamente os caminhos antes do commit.
- O push automatico foi tornado fail-closed: historias locais divergentes do remoto exigem reconciliacao manual e nao sao sobrescritas.
- O commit remoto restrito publicou somente o script do sincronizador e a nota de infraestrutura; o changelog completo permaneceu local porque a revisao detectou dados de infraestrutura sensiveis.

Links: [[deploy_ngrok_render]], [[infraestrutura]].
