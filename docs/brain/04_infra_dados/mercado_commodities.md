# Mercado de Commodities

Esta nota documenta as regras técnicas, funcionamento, ativos e configurações operacionais do mercado de Commodities no Alpha Spark Scan.

---

## ⏰ Horário de Funcionamento

As commodities são negociadas sob contratos futuros em bolsas como CME (Chicago Mercantile Exchange) e ICE:

*   **Abertura**: Domingo às **18:00 EST** (aproximadamente **19:00 BRT** / **23:00 UTC**).
*   **Fechamento**: Sexta-feira às **17:00 EST** (aproximadamente **18:00 BRT** / **22:00 UTC**).
*   **Pausa Técnica Diária**: De segunda a quinta-feira, há uma pausa técnica diária de manutenção entre **17:00 e 18:00 EST** (aproximadamente das **18:00 às 19:00 BRT**). Durante essa janela, as cotações ficam temporariamente congeladas.
*   **Fins de Semana**: O mercado permanece fechado. Nenhuma varredura de Autoscan é disparada.

---

## 🔌 Conexão e API
*   **Provedor**: Yahoo Finance integrado via `YahooFinanceAdapter` no backend.
*   **Contratos Futuros de Referência (Yahoo Tickers)**:
    *   `GC=F` (Gold / Ouro)
    *   `SI=F` (Silver / Prata)
    *   `BZ=F` (Brent Crude Oil / Petróleo Brent)
    *   `CL=F` (Crude Oil / Petróleo WTI)

---

## ⚖️ Regras de Produto e UI
1.  **Precisão Decimal**:
    *   Preços de commodities são exibidos na interface usando **2 casas decimais** de precisão.
2.  **Ticker Futuro (`=F`)**:
    *   Como commodities físicas não possuem cotação contínua direta do mesmo modo, o app utiliza contratos futuros contínuos do Yahoo Finance (com sufixo `=F`).
3.  **Visualização nos Fins de Semana**:
    *   O feed de sinais automáticos exibe as últimas varreduras salvas na sexta-feira.

---

## 🔗 Conexões Obsidian
- [[varredura_automatica]]
- [[yahoo_finance]]
- [[memoria_principal]]
- [[mercado_acoes]]
