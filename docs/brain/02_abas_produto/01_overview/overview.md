# Aba Overview (Cockpit Central)

A aba **Overview** é o painel central de controle do **Alpha Spark Scan**, servindo como o cockpit inicial do usuário. Ela agrupa métricas em tempo real de sentimento macro do ecossistema cripto, o status operacional das conexões e o saldo de créditos do plano SaaS do usuário.

---

## 📂 Componentes e Seções Visuais

A tela da aba Overview é composta pelos seguintes elementos estruturais:

1. **Ticker de Mercado (`MarketTicker.tsx`)**:
   - Barra rolante no topo da tela com preços, variações e spreads dos principais pares de criptomoedas (BTC, ETH, SOL, etc.) atualizados em tempo real via feeds de preço.
2. **Índice de Sentimento Macro (`BTCMacroCompass.tsx`)**:
   - Exibição gráfica e interativa do índice **Fear & Greed** (Medo e Ganância) atualizado.
   - Fornece a bússola macro de tendência do Bitcoin (Lateralizado, Alta Esticada, Sobrevendido).
3. **Score Técnico de Mercado (`MarketScore.tsx` & `SentimentDashboard.tsx`)**:
   - Exibe o score consolidado de confluência do mercado geral, pesando tendência macro, força de compradores vs vendedores e liquidez.
4. **Grid de Métricas Rápidas (`MetricsGrid.tsx` & `MacroTrendCard.tsx`)**:
   - Painel com cards contendo dados consolidados: Capitalização total de mercado de criptomoedas, variação 24h, volume negociado e taxas de financiamento (Funding Rates) nas principais exchanges.
5. **Painel de Logs em Tempo Real**:
   - Exclusivo para administradores (`isAdmin`).
   - Visualizador dinâmico de console que puxa as últimas 50 linhas dos logs do servidor para auditoria rápida.
6. **Saldo de Spark Credits e Perfil (`AccountPlanModal.tsx` & `PricingModal.tsx`)**:
   - Mostra o plano ativo do usuário (Free, Plus, Pro, Ultra/Admin) e o saldo de Spark Credits.
   - Fornece atalhos para upgrade de plano e gerenciamento de créditos.

---

## ⚙️ Funções e Endpoints Backend

*   **`GET /api/market/overview`**:
    *   **Controller**: `getOverview` em [marketController.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/controllers/marketController.js)
    *   **Função**: Agrega dados de fontes públicas e do cache interno (Fear & Greed Index, CCXT market snapshots, métricas globais CoinGecko/CoinMarketCap).
*   **`GET /api/market/logs`**:
    *   **Controller**: `getLogs` em [marketController.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/controllers/marketController.js)
    *   **Função**: Lê e expõe logs técnicos de execução (`combined.log` e `error.log`) de forma autenticada para o administrador.

---

## ⚖️ Regras de Negócio e de Produto

1. **Controle de Visualização**:
   - O painel de logs do servidor e o acesso às informações brutas de rede são de uso restrito a contas com nível **Admin**.
2. **Visualização de Créditos**:
   - Para usuários normais (Free, Plus, Pro), o saldo de Spark Credits é atualizado reativamente a cada requisição ou recarga.
   - Para usuários **Admin**, a interface substitui o contador de créditos pelo rótulo *"INCLUIDO/ADMIN"*, isentando-o de limites.
3. **Consumo de Créditos**:
   - Apenas visualizar e navegar pelo cockpit da aba **Overview** não consome Spark Credits.

---

## 🔗 Conexões Obsidian
- [[memoria_principal]]
- [[arquitetura_atual]]
- [[auth_login]]
- [[planos_e_creditos]]
- [[nexus_dashboard]]
