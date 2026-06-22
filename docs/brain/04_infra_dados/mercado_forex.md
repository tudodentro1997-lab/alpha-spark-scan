# Mercado Forex (Foreign Exchange)

Esta nota documenta as regras técnicas, funcionamento, fusos horários e configurações operacionais do mercado Forex no Alpha Spark Scan.

---

## ⏰ Horário de Funcionamento
*   **Abertura**: Domingo às **17:00 EST** (aproximadamente **18:00 BRT** / **22:00 UTC**).
*   **Fechamento**: Sexta-feira às **17:00 EST** (aproximadamente **18:00 BRT** / **22:00 UTC**).
*   **Fins de Semana**: O mercado permanece fechado. Nenhuma varredura em segundo plano é executada.
*   **Autoscan**: Varreduras agendadas a cada 15 minutos via `traditionalMarketsTimer` ocorrem apenas em dias de semana (segunda a sexta).

---

## 🔌 Conexão e API
*   **Provedor**: Yahoo Finance integrado via `YahooFinanceAdapter` no backend.
*   **Pares Prioritários (Yahoo Tickers)**:
    *   `EURUSD=X` (EUR/USD)
    *   `GBPUSD=X` (GBP/USD)
    *   `USDJPY=X` (USD/JPY)
    *   `AUDUSD=X` (AUD/USD)
    *   `USDCAD=X` (USD/CAD)
    *   `USDCHF=X` (USD/CHF)

---

## ⚖️ Regras de Produto e UI
1.  **Precisão Decimal (Pips)**:
    *   Forex exige alta precisão matemática. A exibição dos cards no feed de sinais (`AutoSignalFeed.tsx`) e detalhes gráficos usa obrigatoriamente **5 casas decimais** para capturar variações de pips e frações de pips.
2.  **Visualização nos Fins de Semana**:
    *   Como as cotações congelam na sexta-feira, o backend retorna a última varredura válida salva na sexta-feira para os usuários no feed de sinais.
3.  **Faturamento**:
    *   Sinais automáticos filtrados são acessíveis de graça via snapshot cacheado na rota `/api/market/auto-signals`.

---

## 🔗 Conexões Obsidian
- [[varredura_automatica]]
- [[yahoo_finance]]
- [[memoria_principal]]
- [[mercado_cripto]]
