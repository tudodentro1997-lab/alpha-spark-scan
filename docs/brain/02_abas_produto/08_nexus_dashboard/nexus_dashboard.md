# Aba Nexus Dashboard (Painel do Robô)

A aba **Nexus** é o painel de interface de usuário (frontend) que expõe os controles de execução, status do robô, auditoria estatística e monitoramento de trades ativos do motor institucional Nexus.

---

## 📂 Sub-Abas e Componentes Visuais

A navegação dentro da aba Nexus é dividida nas seguintes seções:

1. **Painel de Controle Principal (`TradeMonitorPanel.tsx` & `NexusHero.tsx`)**:
   - Exclusivo para usuários Administradores.
   - Mostra o status ativo/inativo global do Nexus e exibe as ordens de trade abertas, parciais executadas e stop/take profit ativos.
2. **Personal Setup (`PersonalNexusSetup.tsx` & `TradingBotSettings.tsx`)**:
   - Exibe os parâmetros operacionais do executor (Modo Safe vs Aggressive, Alocação por trade, Margem máxima, Exposição global e chaves de API do usuário).
   - O painel de controle global do robô de produção é acessível apenas para administradores.
3. **Alpha Radar (`RadarPanel.tsx`)**:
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
   - Usuários **PLUS** têm acesso à aba **Alpha Radar** com limite de 5 moedas. Usuários **PRO** e **Ultra (Admin)** têm acesso total à aba de **Alpha Radar**. A aba **Auditoria** é restrita para administradores.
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
