# Busca Manual de Ativos (Subfunção de Sinais)

A funcionalidade de **Busca Manual** permite que os usuários realizem uma varredura instantânea sob demanda para qualquer par de moedas disponível na exchange, sem precisar esperar o ciclo de varredura global do Radar.

---

## 📂 Componentes e Seções Visuais

*   **Campo de Entrada (`Input`)**: Input de texto na tela de Sinais para digitação do ticker (ex: `BTC`, `SOL`, `ETH`).
*   **Seletor de Mercado**: Botões de alternância entre **💧 SPOT** e **⚡ FUTUROS**.
*   **Botão de Ação**: Dispara a busca manual instantânea com feedback visual de carregamento (`Loader2`).
*   **Modal de Progresso (`ManualAnalysisModal.tsx`)**: Exibido durante o carregamento com animação ilustrativa para o usuário.
*   **Visão Detalhada (`CoinDetailView.tsx`)**: Exibida assim que a resposta real do backend é concluída.

---

## ⚙️ Funções e Endpoints Backend

*   **`GET /api/market/analysis`**:
    *   **Controller**: `getAssetAnalysis` em [marketController.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/controllers/marketController.js)
    *   **Função**: Executa uma análise em tempo real do ativo nos timeframes de 15m, 1h, 4h e 1D usando dados diretos da CCXT (Binance/Bybit).
*   **`GET /api/market/analysis-fast`**:
    *   **Função**: Rota rápida otimizada que pula análises auxiliares profundas quando o ativo já foi pré-selecionado ou cacheado no Radar.

---

## ⚖️ Regras de Negócio e de Produto

1. **Restrições de Mercado**:
    *   Usuários públicos (planos Free/Pro) têm acesso apenas ao mercado **Spot**. O botão de **Futuros** é ocultado ou bloqueado.
    *   Usuários Administradores (`isAdmin`) têm acesso a ambos os mercados (**Spot** e **Futures**).
2. **Consumo de Spark Credits**:
    *   Cada análise manual bem-sucedida consome **15 Spark Credits** do usuário.
    *   Se a análise falhar (por rate limit, dados insuficientes 422 ou erro 500), o middleware `refundOnFailure` estorna automaticamente os créditos consumidos.
3. **Tratamento de Dados Insuficientes e Erros**:
    *   Se o par não for encontrado ou não tiver histórico mínimo de candles para as EMAs e ATR, a rota retorna `422` ou `404`.
    *   O frontend exibe alertas amigáveis como *"Dados insuficientes para análise. Tente novamente."* ou *"Ativo não encontrado na exchange."* em vez de erros brutos.
4. **Sem Sinal Operacional**:
    *   Se o motor analisar o ativo e não encontrar confluências de entrada, o backend retorna status `NO_TRADE`.
    *   O frontend exibe a mensagem informativa: *"[Symbol] analisado — Sem confluência institucional no momento."*, sem forçar ou inventar um plano de entrada falso.

---

## 🔗 Conexões Obsidian
- [[sinais]]
- [[analise_manual]]
- [[motor_de_analise]]
- [[planos_e_creditos]]
