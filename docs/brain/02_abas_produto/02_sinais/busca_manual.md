# Busca Manual de Ativos (Subfunção de Sinais)

A funcionalidade de **Busca Manual** permite que os usuários realizem uma varredura instantânea sob demanda para qualquer par de moedas disponível na exchange, sem precisar esperar o ciclo de varredura global do Radar.

---

## 2026-08-13 - Busca manual novamente visivel no mobile

- O card `Busca Manual` voltou a ser renderizado dentro da aba `Sinais` em
  telas pequenas.
- O campo continua usando `triggerManualAnalysis`, autocomplete por segmento,
  selecao Spot/Futures conforme permissao e o fluxo autenticado existente.
- A mudanca e de visibilidade da interface; nao altera endpoint, consumo de
  creditos, motor, score ou resultado da analise.


## 📂 Componentes e Seções Visuais

*   **Campo de Entrada (`Input`)**: Input de texto na tela de Sinais para digitação do ticker (ex: `BTC`, `SOL`, `EUR/USD`).
*   **Autocomplete/Dropdown de Sugestões**: Menu suspenso premium glassmorphic que exibe ativos populares de forma reativa quando o campo é focado ou conforme o usuário digita, mudando dinamicamente com base no segmento de mercado ativo do usuário.
*   **Seletor de Mercado**: Botões de alternância entre **💧 SPOT** e **⚡ FUTUROS** (visível apenas para administradores ou no segmento cripto).
*   **Botão de Ação**: Dispara a busca manual instantânea com feedback visual de carregamento (`Loader2`).
*   **Modal de Progresso (`ManualAnalysisModal.tsx`)**: Exibido durante o carregamento com animação ilustrativa para o usuário.
*   **Visão Detalhada (`CoinDetailView.tsx`)**: Exibida assim que a resposta real do backend é concluída.

---

## ⚙️ Funções e Endpoints Backend

*   **`GET /api/market/analysis`**:
    *   **Controller**: `getAssetAnalysis` em [marketController.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/controllers/marketController.js)
    *   **Função**: Executa uma análise em tempo real do ativo nos timeframes de 15m, 1h, 4h e 1D usando dados diretos da CCXT (Binance/Bybit).
*   **`GET /api/market/analyze`**:
    *   **Função**: Endpoint principal de análise manual que consome Nexus Credits. Recebe o parâmetro `market` (ex: `forex`, `stock`, `commodity`, `spot` ou `futures`) e seleciona o adaptador correto (Binance ou Yahoo Finance).

---

## ⚖️ Regras de Negócio e de Produto

1. **Restrições de Mercado & Segmento Ativo**:
    *   O frontend identifica o segmento de mercado ativo do perfil do usuário (`activeSegment`). Se o segmento for tradicional (`forex`, `stock` ou `commodity`), a busca manual enviará essa informação na query `market`, redirecionando a consulta para o adaptador correto (Yahoo Finance).
    *   Para o segmento `crypto`, usuários públicos têm acesso apenas ao mercado **Spot**. O botão de **Futuros** é ocultado ou bloqueado. Usuários Administradores (`isAdmin`) têm acesso a ambos os mercados (**Spot** e **Futures**).
2. **Autocomplete Inteligente**:
    *   **Cripto**: Carrega dinamicamente todos os símbolos Spot ativos pareados em USDT direto da Binance em segundo plano na inicialização do app. Isso oferece suporte no autocomplete para 100% dos criptoativos Spot reais disponíveis na exchange (com fallback estático em caso de falha de conexão).
    *   **Forex**: Sugere as principais paridades globais (Ex: `EUR/USD`, `GBP/USD`, `AUD/JPY`, etc.). A normalização de Forex no backend é dinâmica para qualquer par de 6 letras fiduciárias.
    *   **Ações**: Sugere as ações populares norte-americanas e brasileiras mapeadas (Ex: `AAPL`, `TSLA`, `PETR4`, `VALE3`, `WEGE3`, etc.).
    *   **Commodities**: Sugere as commodities suportadas (Ex: `GOLD`, `SILVER`, `OIL`, `BRENT`, `NATURAL_GAS`, `COPPER`, `PLATINUM`).
    *   Ao focar o input sem digitar nada, o dropdown exibe os primeiros 5 ativos mais populares do segmento. Conforme o usuário digita, a busca realiza um filtro aproximado e case-insensitive desconsiderando barras `/`.
3. **Consumo de Nexus Credits**:
    *   Cada análise manual bem-sucedida consome **15 Nexus Credits** do usuário.
    *   Se a análise falhar (por rate limit, dados insuficientes 422 ou erro 500), o middleware `refundOnFailure` estorna automaticamente os créditos consumidos.
4. **Tratamento de Dados Insuficientes e Erros**:
    *   Se o par não for encontrado ou não tiver histórico mínimo de candles para as EMAs e ATR, a rota retorna `422` ou `404`.
    *   O frontend exibe alertas amigáveis como *"Dados insuficientes para análise. Tente novamente."* ou *"Ativo não encontrado na exchange."* em vez de erros brutos.
5. **Sem Sinal Operacional**:
    *   Se o motor analisar o ativo e não encontrar confluências de entrada, o backend retorna status `NO_TRADE`.
    *   O frontend exibe a mensagem informativa: *"[Symbol] analisado — Sem confluência institucional no momento."*, sem forçar ou inventar um plano de entrada falso.

## 2026-08-13 - Correcao do limite duplicado na analise manual

- `GET /api/market/analyze` continua protegido por `requireAuth`, `analysisLimiter` e consumo/refund de creditos.
- A rota deixou de consumir tambem o `apiLimiter` global por IP, evitando que polling do painel ou um tunel compartilhado esgote a cota antes do clique manual.
- O bypass e restrito as rotas que ja possuem o limitador dedicado de analise; endpoints comuns continuam protegidos pelo limite global.
- A mensagem de rate limit da analise continua sendo tratada pelo frontend sem alterar a logica do motor ou dos creditos.

---

## 🔗 Conexões Obsidian
- [[sinais]]
- [[analise_manual]]
- [[motor_de_analise]]
- [[planos_e_creditos]]
- [[yahoo_finance]]
