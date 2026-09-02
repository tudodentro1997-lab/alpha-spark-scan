# Aba Nexus Dashboard (Painel do Robô)

A aba **Nexus** é o painel de interface de usuário (frontend) que expõe os controles de execução, status do robô, auditoria estatística e monitoramento de trades ativos do motor institucional Nexus.


## Branding Atual

## 2026-08-13 - Rolagem vertical no mobile

- Corrigida a rolagem do feed em WebView/navegador mobile. `overflow-x: hidden`
  em `html`, `body`, `#root` e no shell do app podia promover camadas extras a
  contenedores de rolagem e capturar o gesto vertical.
- A pagina mobile agora usa um unico dono de rolagem vertical, `overflow-x: clip`
  para conter apenas o eixo horizontal e `touch-action: pan-y` no shell/feed.
- A alteracao e somente de layout/interacao; nao muda sinais, score, Radar,
  execucao ou regras operacionais.

Validacao: `AutoSignalFeed.mobile.test.tsx` (2 testes) e `npm run build` aprovados.

- O painel permanece como **Nexus**.
- A antiga etiqueta **Nexus Radar** foi renomeada na interface para **Nexus Radar**.
- O rename e visual/produto; nao muda permissao admin Futures, publico Spot, modo TEST ou executor real.

---

## 📂 Sub-Abas e Componentes Visuais

A navegação dentro da aba Nexus é dividida nas seguintes seções:

1. **Painel de Controle Principal (`TradeMonitorPanel.tsx` & `NexusHero.tsx`)**:
   - Exclusivo para usuários Administradores.
   - Mostra o status ativo/inativo global do Nexus e exibe as ordens de trade abertas, parciais executadas e stop/take profit ativos.
2. **Personal Setup (`PersonalNexusSetup.tsx` & `TradingBotSettings.tsx`)**:
   - Exibe os parâmetros operacionais do executor (Modo Safe vs Aggressive, Alocação por trade, Margem máxima, Exposição global e chaves de API do usuário).
   - O painel de controle global do robô de produção é acessível apenas para administradores.
3. **Nexus Radar (`RadarPanel.tsx`)**:
   - Acessível para usuários PLUS/PRO/Ultra/Admin. PLUS possui limite de até 5 moedas exibidas por vez; PRO/Admin têm acesso full.
   - Lista todas as moedas atualmente monitoradas em tempo real pelo Nexus, categorizando-as por estágio operacional (`WATCHING`, `ENTRY_READY`, `SCOUT_READY`, etc.) e exibindo o plano detalhado de entrada/invalidação.
4. **Auditoria (`RadarAuditPanel.tsx`)**:
   - Exclusivo para usuários Administradores.
   - Exibe a performance consolidada do robô Nexus.
   - Métricas: Total de trades fechados, Taxa de acerto (Win Rate), PnL real acumulado em R (lucro/prejuízo líquido) e MFE potencial (Max Favorable Excursion) acumulado, separando trades executados com sucesso de teses que andaram mas não bateram no alvo final.
5. **Auditoria Auto (`AutoSignalsAuditPanel.tsx`)**:
   - Exclusivo para usuários Administradores.
   - Exibe a performance consolidada das varreduras automáticas de segundo plano (Autoscan).
   - Métricas baseadas nos sinais publicados/executáveis do Autoscan registrados e monitorados no `signal_journal.json`.
6. **Histórico (`NexusHistory.tsx`)**:
   - Exclusivo para administradores.
   - Lista as operações completadas e logs cronológicos do robô.

---

## ⚙️ Funções e Endpoints Backend

*   **`GET /api/nexus/status`**:
    *   Retorna se o motor global está rodando e se os ciclos de cron/varredura automática estão saudáveis.
*   **`POST /api/nexus/toggle`**:
    *   **Controller**: Permite que o administrador inicie/pare as varreduras de ciclos operacionais globais.
*   **`GET /api/nexus/trades`**:
    *   Retorna a lista de trades ativos no banco de dados MongoDB (modelo `Trade`).
*   **`GET /api/nexus/audit`**:
    *   Calcula estatísticas de PnL R, Win Rate, potencial MFE dos trades arquivados.
*   **`GET /api/market/autoscan-audit`**:
    *   Filtra e consolida estatísticas de performance (Win Rate, alvos/stops batidos, PnL conservador acumulado em R) especificamente para os sinais gerados pelas varreduras automáticas de background.
*   **`GET /api/nexus/history`**:
    *   Recupera o histórico paginado de operações finalizadas no banco.

---

## ⚖️ Regras de Negócio e de Produto

1. **Restrições de Acesso por Plano**:
   - Usuários **Free** têm a tela bloqueada por um modal de Upgrade ("Nexus requer Upgrade").
   - Usuários **PLUS** têm acesso à aba **Nexus Radar** com limite de 5 moedas. Usuários **PRO** e **Ultra (Admin)** têm acesso total à aba de **Nexus Radar**. A aba **Auditoria** é restrita para administradores.
   - As abas de **Controle** (execução de ordens) e **Histórico** são restritas ao **Administrador** enquanto o executor spot por usuário isolado não for ativado no ambiente de produção público.
2. **Modos de Operação (Spot vs Futures)**:
   - Admin pode operar contratos de **Futures** (com ordens LONG e SHORT).
   - O público está estritamente limitado à operação de **Spot** (apenas LONG), sendo proibida a liberação de posições SHORT para o varejo público.
3. **Modo TEST**:
   - No modo TEST, o Nexus simula toda a lógica do funil operacional, execuções virtuais e limites de stop/alvo sem enviar ordens reais às exchanges. Todos os dados são auditados e salvos no banco de dados MongoDB local sob a flag `mode = "TEST"`.

---

## 🔗 Conexões Obsidian
- [[regras_nexus]]
- [[nexus_execucao]]
- [[backtest]]
- [[motor_de_analise]]
- [[planos_e_creditos]]
- [[banco_de_dados]]

## 2026-06-23 - Auditoria simulada de sinais Nexus

- As abas **Auditoria** e **Auditoria Auto** exibem um painel de trades simulados criados a partir dos sinais reais publicados pelo `signal_journal`.
- Modelos adicionados: `SimulatedNexusTrade` e `NexusDailyAudit`.
- Servico principal: `backend/src/services/simulatedNexusAuditService.js`.
- Endpoints admin: `GET /api/bot/simulated-audit` e `POST /api/bot/simulated-audit/run`.
- O componente `SimulatedNexusAuditPanel` e usado por `RadarAuditPanel` com `scope=radar` e por `AutoSignalsAuditPanel` com `scope=autoscan`.
- Um sinal so vira trade simulado se tiver `LONG` ou `SHORT`, entrada, stop e TP principal com geometria valida.
- Sinais `REJECTED`, `VISUAL_ONLY`, `NO_TRADE`, bloqueados ou sem plano completo nao entram na auditoria simulada.
- O painel mostra performance do dia, trades simulados, status `OPEN`/`FECHADO_TP`/`FECHADO_STOP`, PnL percentual, win rate, PnL acumulado, desempenho por ativo, estrategia, timeframe e score.
- A auditoria simulada nao envia ordem e nao altera o executor; ela mede o poder do sinal gerado pela IA.
- O botao admin `Zerar` chama `POST /api/bot/simulated-audit/reset`, apaga apenas `SimulatedNexusTrade`/`NexusDailyAudit` e define corte temporal para a auditoria comecar limpa dali em diante.

## 2026-06-26 - Auditoria Auto nao pode incluir ativo fora da aba Sinais

- O escopo `autoscan` de `SimulatedNexusAuditPanel` aceita somente sinais que tambem passariam por `buildAutoSignalFeedItem()`.
- Isso impede que ativos vindos de `websocket_realtime_scan`, scan manual, rejeicao, cooldown ou SETUP/watchlist aparecam na Auditoria Auto sem terem chegado como entrada na aba Sinais Automaticos.
- Para mercados tradicionais, o monitor da auditoria simulada usa candles da fachada `exchange` com fonte Yahoo, sem criar caminho de execucao automatica.

Links:
- [[sinais]]
- [[varredura_automatica]]
- [[bugs_resolvidos]]

## 2026-07-10 - Abas admin do Nexus dependem de `isAdmin` backend

- As sub-abas admin do Nexus continuam restritas a administrador: Controle, Auditoria, Auditoria Auto, Historico e Andros IA.
- O frontend agora usa `user.isAdmin` vindo de `/auth/me` como fonte primaria para liberar essas abas.
- `VITE_ADMIN_EMAIL` permanece apenas como fallback local.
- Isso evita sumico das abas quando o backend reconhece o admin, mas o build/env do frontend nao possui o e-mail admin correto.

Links:
- [[auth_login]]
- [[seguranca]]
- [[bugs_resolvidos]]

## 2026-08-05 - Navegação mobile e decisão progressiva

- A barra inferior mobile passa a priorizar `Início`, `Sinais`, `Radar`, `Operações` e `Perfil`, com alvos de toque e safe area preservados.
- A preferência de aba é persistida em `andros_mobile_active_tab_v1` e a preferência de apresentação dos sinais em `andros_signal_presentation_mode_v1`.
- O detalhe de sinal compartilha a composição `AndrosSignalCard`: SIMPLE responde a decisão prática; PRO abre evidências técnicas progressivamente.
- O APK continua sendo wrapper Capacitor da UI Vite; a auditoria de stack e os riscos do `server.url` de desenvolvimento estão em [[ANDROS_MOBILE_STACK_AUDIT_2026-08-05]].

Links:
- [[varredura_automatica]]
- [[ANDROS_MOBILE_INFORMATION_ARCHITECTURE_2026-08-05]]

## 2026-07-11 - Redesenho Mobile-First Completo (Andros Cockpit & Sinais)

- **Correção Crítica**: Corrigidos erros de runtime `ReferenceError: Coins is not defined` e `ReferenceError: ArrowLeft is not defined` importando os ícones correspondentes de `lucide-react` em `Index.tsx`.
- **Menu Inferior e Drawer**: Implementado menu móvel com 5 destinos discretos (`Início`, `Analisar`, `Sinais`, `Nexus`, `Mais`). As abas secundárias foram movidas de forma limpa para o Drawer colapsável sob o destino `Mais`, deixando a barra inferior livre de esmagamento.
- **Cabeçalho Compacto**: Criado header mobile otimizado, que exibe linearmente apenas a logo ANDROS, o saldo de créditos e o perfil/avatar do usuário.
- **Análise Manual Mobile**: Criada a aba dedicada `manual-analysis` no mobile.
  - Se `selectedAsset` for nulo: exibe um formulário de busca/análise simples com input de 48px+ e botão de ação em largura total.
  - Se `selectedAsset` estiver ativo: renderiza o resultado da análise de forma linear vertical contínua, sem Embla e sem bottom sheet colapsável, permitindo rolagem de fluxo vertical natural.
- **Overview Cockpit**: Reestruturado `MarketMacroDashboard.tsx` no mobile para empilhar verticalmente: Saldo de Créditos & Plano, Botão Analisar Ativo (48px+), Oportunidade Destaque, e Resumo de Mercado de forma linear (Market Score, Tendência Macro e Bússola BTC verticalizados sem grades de cards aninhados).
- **Simplificação de Cards**: Ocultadas justificativas avançadas e invalidações de `AutoSignalCard` sob expansão colapsável controlada por estado local (`isExpanded`), mantendo visíveis apenas as informações principais e níveis operacionais.

Links:
- [[varredura_automatica]]
- [[motor_de_analise]]
- [[regras_nexus]]

## 2026-08-19 - Meu Nexus Spot no perfil administrativo

- `AccountPlanModal` passa a montar `PersonalNexusSetup` e `PersonalNexusHistory` somente para administrador autenticado.
- A tela permite salvar a chave Binance no cofre do backend, testar permissao de negociacao Spot, consultar saldo e armar/desarmar o teste pessoal.
- O armamento exige confirmacao explicita de dinheiro real e mostra o teto do rollout. No estagio `VALIDATION`, o limite e US$10 por compra e uma posicao por vez.
- A interface nao recebe nem persiste credenciais fora do endpoint autenticado; saque deve permanecer desabilitado na Binance.

Links:
- [[spot_vs_futures]]
- [[nexus_execucao]]
- [[seguranca]]
