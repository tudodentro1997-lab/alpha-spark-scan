# Análise Manual (Visão Detalhada do Ativo)

## 2026-07-03 - Card do Mapa de Validacao Andros

- `CoinDetailView.tsx` agora prioriza `validationMap` quando a analise nao esta executavel (`signalStage` diferente de `EXECUTABLE/ENTRY`).
- O componente `ValidationMapCard.tsx` apenas formata campos ja produzidos por `generateValidationMap()`; ele nao recalcula score, suporte/resistencia, entrada, stop, TP ou direcao.
- Quando `validationMap` existe, o card mostra decisao atual, cenarios LONG/SHORT validos, confirmacoes faltantes, motivos `rejectedBecause`, invalidacao e contexto multi-timeframe.
- Quando ambos LONG e SHORT sao validos, o card exibe aviso explicito de zona de decisao e preserva os dois cenarios.
- Cenarios `WEAK` nao exibem stop/TP detalhados, mantendo apenas condicao e confirmacoes para nao dar peso visual a baixa confianca.
- Se o backend ainda enviar apenas `validationPlan`, o bloco antigo continua como fallback para compatibilidade.
- `TradingChart.tsx` recebe o mesmo `validationMap` do card e usa `buildChartAnnotations()` para desenhar linhas condicionais de preco, zonas, alvos e stops sem criar uma segunda logica.
- Teste `ValidationMapCard.test.tsx` valida renderizacao e bloqueia linguagem absoluta em CI/teste, sem travar runtime de producao.

Validacao:
- `node node_modules\vitest\vitest.mjs run src/components/ValidationMapCard.test.tsx src/lib/validation-map-annotations.test.ts`
- `node --test backend/src/tests/validationMapScoring.test.js backend/src/tests/validationMap.test.js`
- `npm.cmd run build`

## 2026-06-22 - Grafico mobile deixa de abrir preto

- Causa confirmada em `TradingChart.tsx`: `useIsMobile()` resolvia o breakpoint depois da primeira montagem.
- O canvas era criado no ramo desktop, esse DOM era removido ao entrar no ramo mobile e o efeito de criacao nao executava novamente.
- O ramo mobile tambem nao associava `workspaceRef`, impedindo o `ResizeObserver` de recuperar dimensoes validas.
- O grafico agora e recriado quando o breakpoint mobile muda e os candles sao reaplicados ao novo canvas.
- Width e height passam a acompanhar o container real do grafico, nao apenas a largura do workspace.
- Foram adicionadas recuperacoes apos transicao inicial, rotacao da tela, retorno do segundo plano e evento `pageshow`.
- Nenhuma regra do motor, candle, indicador, entrada, stop ou alvo foi alterada.
- Validacao: build Vite de producao aprovado.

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

1. **Consumo de Nexus Credits**:
   - Abrir o detalhe de um ativo já cacheado na lista do Radar **não** consome créditos.
   - Executar uma nova análise manual digitando um ticker na busca consome **15 Nexus Credits**.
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

## 2026-06-18 - Correcao de latencia e progresso travado

- O modal nao exibe mais 100% antes da resposta real; o progresso ilustrativo fica limitado a 95% enquanto o backend ainda coleta dados.
- O modal fecha imediatamente quando o resultado real chega, sem atraso artificial adicional.
- A analise tecnica continua cobrindo 5m, 15m, 1h, 4h e 1D.
- A explicacao Gemini deixou de bloquear o endpoint tecnico; o chat de IA continua separado na interface.
- A equivalencia com o scanner passou de ate cinco execucoes duplicadas para uma execucao compartilhada.
- Backtest, sentimento e fundamentos sao carregados uma vez por ativo, em paralelo, com limite de 8 segundos por enriquecimento opcional.
- Derivativos e fluxo agressor sao coletados em paralelo.
- O order book e carregado sob demanda e compartilhado entre os timeframes, com no maximo uma chamada.
- O frontend interrompe a espera apos 90 segundos e mostra erro explicito em vez de manter o modal indefinidamente.
- A resposta e os logs agora registram `processingTimeMs`.

Validacao:
- 54 testes focados do pipeline e motor tecnico aprovados.
- Build Vite de producao aprovado.

## 2026-06-19 - Correção de responsividade do painel de decisão mobile

- Corrigido o bug na versão mobile onde o painel de decisão Nexus ocupava 55% da tela por padrão, comprimindo o gráfico do ativo a um tamanho ilegível.
- O painel de decisão mobile agora possui comportamento colapsável (bottom sheet interativo) com transição de altura suave (`transition-all duration-300`).
- Por padrão, o painel inicializa colapsado (`h-[75px]`), exibindo apenas a indicação resumida de direção do sinal, decisão do filtro e score final.
- O usuário pode expandir o painel com um clique/toque no cabeçalho ou no handle visual superior, exibindo a árvore de passos detalhados (contexto, zonas, confluências, veredito completo) sem prejudicar a área de visualização gráfica quando colapsado.

Validação:
- Compilado com sucesso via build de produção do Vite.

## 2026-06-19 - Prioridade operacional e correção de timeout

- Logs reais mostraram análises concluídas entre 15 e 226 segundos sob saturação, incluindo um caso em 90.091 ms que foi abortado pelo frontend aos 90 segundos.
- O frontend usa 120 segundos como margem final, mas aumentar timeout isoladamente não é considerado correção de desempenho.
- Enquanto existir análise manual ativa, novos lotes de candles e análise profunda do scanner pausam cooperativamente e retomam depois.
- A concorrência do batch global foi reduzida de 10 para 4 para diminuir rajadas e circuit breaker nas exchanges.
- BTC Bias em atualização passou a compartilhar a mesma Promise entre análises concorrentes.
- Asset DNA e order book são carregados uma vez por solicitação e compartilhados entre os cinco timeframes e a equivalência com o scanner.
- Nenhum timeframe, indicador, Quality Gate ou regra de entrada foi removido.

## 2026-06-21 - Upgrade visual e animação futurista no carregamento manual
- Substituída a checklist e terminal antigo por um cockpit quant completo no `ManualAnalysisModal.tsx`.
- HUD Holográfico Concêntrico: Dois anéis rotacionam em direções opostas (`sweep` de 12s e 8s), complementados por um conic-gradient que simula varredura de radar 360° e linhas de alvo `[ ]` pulsantes.
- Varredura com Gráfico de Candles SVG: Renders de 26 candles estilizados neon de forma realista (verde `#00FF9C` e vermelho `#FF3B30`), duas linhas de médias móveis (EMA 9 em ciano e EMA 21 em roxo tracejado) que seguem o preço, barras de volume transparentes no rodapé do gráfico, e uma linha de laser/glow com velocidade suavizada para 6 segundos (varredura lenta).
- Painel de Diagnóstico 2x2: Grade glassmorphic de 4 fases (Conexão/Mercado, Matemática/EMAs, SMC/Estrutura e Decisão/Setup) que mudam de estado dinamicamente (Aguardando, Processando com borda pulsante, e Finalizado em verde esmeralda com check de conclusão).
- Barra de Uso de CPU & Analisador de Espectro: Adicionadas animações do espectro de frequência de computação e barra de uso com glow em tempo real com base no progresso.
- Resiliência JSDOM: Adicionado check de compatibilidade de `scrollIntoView` para prevenir erros no ambiente de teste unitário.

## 2026-06-21 - Otimização de Performance: 60 FPS Sem Trava no Hover
- Otimizado o gráfico da visão detalhada de moedas (`TradingChart.tsx`) para garantir alta performance nas leituras de análise manual.
- Removidas re-renderizações React síncronas ao mover o mouse (eliminando os estados `hoverOHLC` e `currentIndValues`), substituindo-as por manipulações DOM diretas via React refs (`ohlcContainerRef` e `indValuesRef`).
- Consolidado o loop de redimensionamento do gráfico: unificadas as rotinas de Window Resize e ResizeObserver em uma única monitoria no contêiner principal (`workspaceRef`), com debounce via `requestAnimationFrame`.
- Validação: Todos os testes passaram e o build de produção Vite completou com sucesso.

## 2026-06-22 - Correção: Ancoragem e Velocidade do Laser no Modal de Progresso
- Corrigido o bug na animação de varredura horizontal de laser e do overlay de brilho em `ManualAnalysisModal.tsx` que ficavam travados no início do gráfico por alguns segundos e avançavam apenas até a metade em certos webviews e navegadores específicos.
- Adicionada a classe de âncora absoluta `left-0` nas duas divs de laser para garantir que a posição de layout inicial seja explicitamente a borda esquerda do contêiner, eliminando interferências das propriedades flexbox (`justify-center`) do pai.
- Suavizada a velocidade da varredura, alterando o ciclo de animação horizontal (`laser-sweep`) de **6 segundos para 12 segundos**, tornando o movimento de passagem pelas velas mais lento, fluido e agradável.
- Validação: Build de produção do Vite e testes unitários aprovados com sucesso.

## 2026-06-22 - Alteração: Suporte a Busca de Mercados Tradicionais e Autocomplete Reativo
- Adicionado suporte a autocomplete de ativos na busca manual, gerando sugestões segmentadas de acordo com a preferência ativa do usuário (Cripto, Forex, Ações, Commodities).
- Corrigido o direcionamento da busca manual no frontend: a função `triggerManualAnalysis` passa a ler e enviar o `activeSegment` na query de mercado (`market`) para o backend. Isso aciona de forma correta o adaptador Yahoo Finance para ativos tradicionais (como `EUR/USD` e ações) e resolve o problema de "ativo não encontrado" gerado pelo direcionamento de spot/futures cripto.
## 2026-06-23 - Plano de validacao quando nao ha entrada liberada

- A analise manual agora recebe `validationPlan` do motor oficial.
- Quando o resultado e `Aguardar`, `Sem direcao liberada` ou entrada ainda pendente, a tela mostra decisao atual, motivo para nao entrar, cenario LONG valido, cenario SHORT valido, invalidacao e faixa onde continua sem entrada limpa.
- Os cards de entrada, stop e alvo nao usam mais `A definir`; o fallback visual passou para `Pendente`.
- Os motivos tecnicos passaram a ser traduzidos para linguagem humana via `waitReason`, mantendo o motivo bruto em `rawWaitReason` para auditoria.
- Em Spot, o cenario de queda aparece como risco/protecao/invalidacao, nao como ordem SHORT executavel.
- Objetivo de produto: mesmo uma analise sem trade precisa entregar mapa de decisao para complementar a leitura do usuario.
- Validacao: `node --check backend/src/services/analysis/index.js` e build Vite de producao aprovado.

Links:
- [[motor_de_analise]]
- [[nexus_dashboard]]

## 2026-06-23 - Correcao do grafico de candles no mobile

- O grafico da analise manual usa `TradingChart.tsx`; a altura mobile passou a ser explicita para evitar canvas preto quando o WebView nao entrega altura herdada.
- `useTradingChart.ts` normaliza simbolos com sufixo de futuros antes de buscar candles, evitando falha em ativos vindos como `BTC/USDT:USDT`.
- Quando nao houver candles retornados pela API, a tela passa a exibir mensagem clara em vez de area preta.
- Nenhuma regra de analise, entrada, stop ou alvo foi alterada.
- Validacao: build Vite de producao aprovado.

## 2026-06-28 - Plano operacional dedicado para mercados tradicionais

- A analise manual de Forex, Acoes e Commodities agora passa por `traditionalTradePlanEngine.js` apos a leitura tecnica principal.
- O motor grafico continua gerando contexto, direcao e explicacao, mas entrada, stop, alvo e RR informativos de mercados tradicionais precisam passar pelo guardrail dedicado por mercado.
- Planos invalidos ficam em `WATCHING`, com `isExecutable: false`, `blockedByGuard: true` e blocker `TRADITIONAL_MANUAL_PLAN_NOT_OPERATIONAL`.
- O objetivo e impedir que GOLD, pares Forex e acoes recebam plano operacional com stop/alvo generico de cripto.
- A aba Hold/Fundamentalista nao foi alterada.
- Validacao: `node --check backend/src/controllers/marketController.js`, `node --test backend/src/tests/traditionalTradePlanEngine.test.js` e build Vite aprovados.

Links:
- [[motor_de_analise]]
- [[market_intelligence_engine]]
- [[bugs_resolvidos]]
## 2026-07-09 - Analise protegida exige token backend

- A busca manual em `/api/market/analyze` e o sinal por print em `/api/market/chart-screenshot` nao devem ser chamados sem `localStorage.auth_token`.
- `authFetch` passou a falhar antes da chamada quando nao ha token e a limpar a sessao local quando o backend retorna `AUTH_REQUIRED` ou `AUTH_INVALID`.
- A correcao impede estado visual de usuario logado sem backend autenticado.
- Nao houve alteracao de motor de analise, indicadores, entrada, stop, alvos, score ou validacao grafica.

Links:
- [[auth_login]]
- [[seguranca]]
- [[changelog]]

## 2026-08-14 - Resultado da analise manual redirecionado no mobile

- A busca manual agora troca o `activeTab` para `manual-analysis` no inicio da solicitacao quando executada em dispositivo mobile.
- A troca tambem e reafirmada ao concluir a solicitacao antes de exibir `selectedAsset`.
- Isso corrige o caso em que a API retornava a analise, mas a tela permanecia em outra aba e o detalhe nao era renderizado.
- A correcao e somente de navegacao/visualizacao. Nao altera endpoint, creditos, score, sinal ou regras do motor.
