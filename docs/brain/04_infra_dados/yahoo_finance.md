# Yahoo Finance e Adaptador de Mercados Tradicionais

Esta nota documenta o funcionamento técnico do adaptador do Yahoo Finance (`YahooFinanceAdapter`) usado para coletar dados dos mercados tradicionais do Alpha Spark Scan.

---

## 🔌 Yahoo Finance Adapter

O `YahooFinanceAdapter` (implementado em `backend/src/services/exchange/yahooFinanceAdapter.js`) serve como o conector principal para buscar candles históricos (OHLCV) e cotações em tempo real para os mercados tradicionais.

### Regras do Adaptador
1.  **Normalização de Símbolos**:
    *   Forex: Converte paridades como `EUR/USD` para `EURUSD=X` para correspondência no Yahoo Finance.
    *   Commodities: Converte nomes como `Ouro` ou `Prata` para tickers de futuros de commodities como `GC=F` (Gold) e `SI=F` (Silver).
    *   Ações Brasileiras: Adiciona o sufixo `.SA` (ex: `PETR4.SA`, `VALE3.SA`) para consultas na B3.
    *   Ações Americanas: Utiliza os tickers nativos diretamente (ex: `AAPL`, `TSLA`, `MSFT`, `NVDA`).
2.  **Normalização de Timeframes**:
    *   Converte os timeframes padrão do sistema (`15m`, `1h`, `4h`, `1d`) para os intervalos equivalentes aceitos pelo Yahoo Finance (`15m`, `60m`, `1d`).

---

## ⏰ Horários e Regras por Mercado

Os horários de abertura, fechamento e regras operacionais de agendamento do Autoscan estão detalhados em suas respectivas notas do cérebro Obsidian:

*   **Regras de Criptomoedas**: [[mercado_cripto]] (Sempre aberto 24/7, varreduras contínuas).
*   **Regras de Forex**: [[mercado_forex]] (Fecha de sexta às 17:00 EST a domingo às 17:00 EST).
*   **Regras de Ações**: [[mercado_acoes]] (Segue o horário comercial de bolsas locais da NYSE/NASDAQ e B3).
*   **Regras de Commodities**: [[mercado_commodities]] (Fecha aos fins de semana e possui pausa técnica diária de manutenção das 17:00 às 18:00 EST).

---

## 🔗 Conexões Obsidian
- [[varredura_automatica]]
- [[api_exchanges]]
- [[memoria_principal]]
