# Mercado Cripto (Crypto)

Esta nota documenta as regras técnicas, funcionamento e configurações operacionais do mercado de Criptomoedas no Alpha Spark Scan.

---

## ⏰ Horário de Funcionamento
*   **Período**: 24/7 (24 horas por dia, 7 dias por semana).
*   **Abertura e Fechamento**: Nunca fecha.
*   **Autoscan**: Varreduras automáticas em segundo plano ocorrem ininterruptamente a cada 15 minutos no scheduler global.
*   **Disponibilidade de Dados**: Dados históricos (OHLCV) e cotações em tempo real de livro de ordens estão sempre ativos nas exchanges parceiras.

---

## 🔌 Conexão e API
*   **Provedor**: CCXT integrado com as exchanges **Binance** (nativo e obrigatório) e **Bybit** (opcional, sob chaves de API do usuário).
*   **Pares Prioritários**: BTC/USDT, ETH/USDT, SOL/USDT, XRP/USDT, ADA/USDT, DOT/USDT, LINK/USDT, DOGE/USDT, BNB/USDT.

---

## ⚖️ Regras de Produto e Risco
1.  **Spot (Público)**:
    *   Disponível para todos os planos (FREE, PLUS, PRO).
    *   Permite apenas operações direcionais de **LONG** (compra). Sinais de SHORT em Spot são rotulados como alertas de venda ou proteção de capital, nunca como execuções operacionais.
2.  **Futures (Admin)**:
    *   Disponível exclusivamente para contas administradoras.
    *   Suporta operações direcionais de **LONG** e **SHORT**.
3.  **Faturamento**:
    *   **Autoscan 15 Minutos**: 5 Spark Credits por hora ativa (com botão ON/OFF no frontend).
    *   **Busca/Varredura Manual**: 25 Spark Credits por lote manual disparado. Estorno garantido em falhas de rede (`refundOnFailure`).

---

## 🔗 Conexões Obsidian
- [[varredura_automatica]]
- [[api_exchanges]]
- [[memoria_principal]]
- [[yahoo_finance]]
