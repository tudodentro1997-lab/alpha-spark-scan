# Mercado de Ações (Stocks)

Esta nota documenta as regras técnicas, funcionamento, bolsas suportadas e configurações operacionais do mercado de Ações no Alpha Spark Scan.

---

## ⏰ Horário de Funcionamento

As bolsas de valores tradicionais possuem horários locais específicos e fecham em fins de semana e feriados nacionais do país de origem:

### 1. Bolsas dos Estados Unidos (NYSE / NASDAQ)
*   **Ativos**: `AAPL` (Apple), `TSLA` (Tesla), `MSFT` (Microsoft), `NVDA` (Nvidia).
*   **Horário Regular**: Segunda a sexta, das **09:30 às 16:00 EST** (aproximadamente **10:30 às 17:00 BRT** no horário padrão, variando conforme horário de verão americano/brasileiro).
*   **Pre-Market e After-Hours**: Não são cobertos pelas varreduras automáticas de segundo plano.

### 2. Bolsa Brasileira (B3)
*   **Ativos**: `PETR4.SA` (Petrobras), `VALE3.SA` (Vale), `ITUB4.SA` (Itaú).
*   **Horário Regular**: Segunda a sexta, das **10:00 às 17:55 BRT**.

---

## 🔌 Conexão e API
*   **Provedor**: Yahoo Finance integrado via `YahooFinanceAdapter` no backend.
*   **Autoscan**: Varreduras automáticas a cada 15 minutos de segunda a sexta. Nenhuma varredura é disparada aos sábados, domingos ou feriados nacionais da bolsa de origem.

---

## ⚖️ Regras de Produto e UI
1.  **Precisão Decimal**:
    *   Preços de ações são formatados e exibidos na interface usando **2 casas decimais** de precisão.
2.  **Sufixos de Identificação**:
    *   Ações negociadas fora do mercado norte-americano exigem sufixo de mercado local. Ações brasileiras na B3 devem conter o sufixo `.SA` (ex: `PETR4.SA`).
3.  **Visualização nos Fins de Semana**:
    *   Assim como Forex, o feed de sinais exibe o último snapshot persistido na sexta-feira.

---

## 🔗 Conexões Obsidian
- [[varredura_automatica]]
- [[yahoo_finance]]
- [[memoria_principal]]
- [[mercado_forex]]
