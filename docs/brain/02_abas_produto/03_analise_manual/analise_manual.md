# Análise Manual (Visão Detalhada do Ativo)

O fluxo de **Análise Manual** é ativado quando o usuário busca individualmente um ativo por meio da barra de pesquisa ou quando clica em qualquer card exibido na aba Sinais ou Overview para visualizar o painel detalhado.

---

## 📂 Componentes e Seções Visuais

Esta funcionalidade é renderizada pelos seguintes componentes do frontend:

1. **Modal de Progresso (`ManualAnalysisModal.tsx`)**:
   - Exibido durante o processamento da análise manual.
   - Apresenta uma animação ilustrativa de progresso técnico.
   - **Regra de UX**: Toda barra de carregamento ou progresso de etapa é puramente ilustrativa, e o modal é destruído no exato momento em que a resposta real do backend chega, eliminando qualquer atraso simulado.
2. **Visão Detalhada do Ativo (`CoinDetailView.tsx`)**:
   - Painel expandido de alta performance contendo:
     - Gráfico interativo com marcações de candles e médias.
     - Indicador de confluência do ativo com score numérico (`MarketScore.tsx`).
     - Detalhamento do plano operacional (Entrada Ideal, Stop Loss, Alvos TP1, TP2, TP3 e chave de invalidação).
     - Seção de Smart Money Zones (mitigações de liquidez BSL/SSL, quebras de estrutura BOS/CHoCH).
3. **Chat de IA Integrado (`AIBrain.tsx`)**:
   - Barra lateral inteligente exibida em telas desktop ao lado da visão detalhada.
   - Permite que o usuário faça perguntas contextuais sobre o ativo analisado diretamente ao modelo de linguagem Gemini.

---

## ⚙️ Funções e Endpoints Backend

*   **`GET /api/market/analysis`**:
    *   **Controller**: `getAssetAnalysis` em [marketController.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/controllers/marketController.js)
    *   **Função**: Executa uma análise imediata do ticker nos múltiplos timeframes, calculando pontuações e detectando estruturas de mercado a partir de candles atualizados.
*   **Integração do Chat Gemini**:
    *   **Função**: O `AIBrain` envia o contexto estruturado da análise técnica consolidada ao modelo Gemini para formular respostas dinâmicas e sanitizadas de riscos e oportunidades.

---

## ⚖️ Regras de Negócio e de Produto

1. **Consumo de Spark Credits**:
   - Abrir o detalhe de um ativo já cacheado na lista do Radar **não** consome créditos.
   - Executar uma nova análise manual digitando um ticker na busca consome **15 Spark Credits**.
   - Se a requisição falhar (erro HTTP 4xx/5xx) ou o ativo for inexistente, o valor é estornado.
2. **Divergências com a Varredura Automática**:
   - A resposta do backend expõe o parâmetro `scannerEquivalence`. Ele serve para justificar de forma legítima ao usuário por que aquele ativo específico retornou uma leitura diferente ou foi ignorado pela varredura global automática (ex: spread inadequado para o Radar geral, falta de liquidez mínima, etc.).
3. **Restrições de Linguagem de IA**:
   - O chatbot `AIBrain` é proibido de instruir ordens operacionais diretas (LONG/SHORT) ou prometer lucros garantidos. Ele atua sob o escopo de ferramenta de assistência educacional e visual de leitura gráfica.

---

## 🔗 Conexões Obsidian
- [[sinais]]
- [[busca_manual]]
- [[motor_de_analise]]
- [[planos_e_creditos]]
