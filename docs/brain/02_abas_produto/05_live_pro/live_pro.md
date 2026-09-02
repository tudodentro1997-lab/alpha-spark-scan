# Aba Live Pro (Gráfico Avançado)

## 2026-08-13 - Grafico mobile sem molduras laterais

- O terminal mobile passou a ocupar toda a largura disponivel, removendo o
  `padding` lateral do container e as molduras/raios duplicados do grafico.
- As bordas das escalas de tempo/preco ficam ocultas no mobile, e os labels de
  niveis Nexus deixam de ocupar a escala lateral; as linhas e dados continuam
  disponiveis pelo controle Mapa IA.
- O cartao textual Leitura Nexus e o texto secundario do botao Desenhar Mapa IA
  ficam ocultos no mobile para nao cobrir candles; o desktop preserva o layout.
- Nenhum indicador, score, sinal, plano ou regra operacional foi alterado.

Validacao: `npm run build` aprovado.

## 2026-07-03 - Camada visual condicional do Mapa de Validacao

- Criado `src/lib/validation-map-annotations.ts` como camada pura para traduzir `validationMap` ja calculado em `chartAnnotations`.
- A camada visual nao calcula score, qualidade, entrada, stop ou alvo; apenas respeita `scenarioQuality`, `enabled`, `retestZone`, `stopLoss`, `targets` e zonas ja recebidas.
- `ChartRenderer.tsx` passou a desenhar `validationMap` quando presente em `officialAnalysis.validationMap`, usando camada SVG separada e z-index abaixo do overlay de trade confirmado.
- Projecoes condicionais usam linha tracejada, opacidade reduzida e badge de espera para nao parecer ordem ativa.
- Cenario `INVALID` nunca e desenhado; `WEAK` mostra somente zona de reteste tenue e label, sem linhas completas de TP/stop.
- Validacao: build Vite aprovado e teste puro `validation-map-annotations.test.ts` com 6 cenarios obrigatorios aprovado.

## 2026-06-23 - Candles mobile com altura fixa e recuperacao de layout

- `TradingChart.tsx` deixou de depender de `h-full` herdado no mobile e passou a reservar `430px` minimos para o grafico principal.
- Adicionada recuperacao de layout apos a chegada dos candles, recalculando `width`, `height` e `fitContent()` em janelas curtas para WebViews/mobile que calculam dimensoes tarde.
- O grafico agora mostra estado explicito "Sem candles carregados" quando a API nao retorna historico, em vez de ficar preto/silencioso.
- `useTradingChart.ts` passou a limpar sufixos de futuros como `BTC/USDT:USDT` antes de chamar `/market/candles`, evitando endpoint invalido em ativos vindos do Radar/Nexus.
- Nenhum indicador, regra de entrada, score, stop ou alvo foi alterado.
- Validacao: build Vite de producao aprovado.

## 2026-06-22 - Layout mobile do grafico corrigido

- A barra de ferramentas fixa de `128px` deixou de reservar largura em telas menores que `768px`.
- No mobile, as ferramentas agora abrem em uma paleta flutuante recolhivel, com fundo de foco, botao de fechar e grade de quatro colunas.
- Selecionar uma ferramenta fecha a paleta e devolve imediatamente toda a area ao grafico.
- O container principal usa `min-width: 0`, evitando overflow horizontal dentro do layout flex.
- Cabecalho, leitura Nexus e valores de indicadores ficaram compactos no mobile para nao cobrir candles ou escala de preco.
- Desktop preserva a barra lateral fixa e o comportamento anterior.
- Validacao: build Vite de producao aprovado.

A aba **Live Pro** é a tela profissional de trading e leitura gráfica em tempo real do **Nexus**. Ela fornece recursos avançados de plotagem de candles, indicadores de fluxo e sobreposições do Nexus para análise operacional ágil.

---

## 📂 Componentes e Seções Visuais

A interface da aba Live Pro, estruturada em `src/LiveTrading/index.tsx`, compreende as seguintes áreas:

1. **Cabeçalho Técnico (`LiveHeader.tsx`)**:
   - Exibe estatísticas vitais do ativo selecionado: preço atualizado, variação 24h, volume 24h e o indicador visual de conexão WebSocket da exchange (`connectionStatus`).
2. **Barra de Ferramentas (Toolbar)**:
   - Caixa de pesquisa do ativo e seletor de timeframe (`1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `4h`, `1d`).
   - Seletor de mercado (Spot vs Futuros).
   - Botão flutuante de **Indicadores** e botão de **Alertas**.
3. **Área Principal do Gráfico (`ChartRenderer.tsx` & `TradingChart.tsx`)**:
   - Gráfico interativo baseado em `lightweight-charts` que renderiza candles históricos e ticks em tempo real.
   - Ferramentas de desenho em barra lateral compacta (cursor, raio, retângulos, Fibonacci, réguas, etc.).
4. **Painel de Indicadores Avançados (Popover)**:
   - **Smart Money & Institucional**: Volume Profile (VP Sessão), SMC FVGs (Gaps de Liquidez) e VWAP Diário.
   - **Volatilidade & Tendência**: Bollinger Bands, EMA 9, EMA 21, EMA 50 e EMA 200.
   - **Osciladores**: Volume Clássico, RSI e MACD.
5. **Analytical Cockpit (Lado Direito - `InfoPanel.tsx` & `TradeMonitorPanel.tsx`)**:
   - Monitoramento técnico em tempo real contendo a tendência macro de 1h, pressão do fluxo de ordens (Order Flow), regime de volatilidade (ATR), regime de mercado, Open Interest status e a leitura oficial do Nexus.

---

## ⚙️ Funções e Subfunções Backend

*   **Feed de Dados em Tempo Real (`DataFeed.ts`)**:
    - Gerencia a conexão WebSocket dinâmica com os servidores de trading para receber ticks e klines atualizados.
*   **Motores Analíticos Locais (`src/engines/`)**:
    - Processam e atualizam localmente os indicadores técnicos na interface: `IndicatorsEngine.ts`, `VolatilityEngine.ts`, `OrderFlowEngine.ts` e `MarketRegimeEngine.ts`.
*   **`GET /api/market/analysis`**:
    - Chamado a cada 60 segundos para sincronizar as zonas institucionais oficiais e planos de execução gerados pelo Nexus com o gráfico do Live Pro.

---

## ⚖️ Regras de Negócio e de Produto

1. **Restrição de Acesso por Plano**:
   - A aba Live Pro é de uso exclusivo para assinantes dos planos **PRO**, **Ultra** e **Admin**.
   - Usuários do plano **Free** são barrados na tela e convidados a fazer upgrade (`UpgradeWall`).
2. **Higiene Visual Padrão**:
   - As marcações de SMC do gráfico (Liquidez e BOS) iniciam **desativadas** por padrão para evitar ruído e poluição visual na primeira abertura.
    - A linha de entrada do plano é rotulada estritamente como **ENTRADA IDEAL**.
3. **Regras de Desenhos e UX (Paridade TradingView)**:
    - Clique curto em qualquer ferramenta de desenho a seleciona imediatamente para uso.
    - Segurar (long-press) a ferramenta por 3 segundos abre um popover de configuração compacta (cor, espessura, opacidade). As preferências são persistidas no `localStorage`.
    - **Hover e Cursores**: Desenhos possuem feedback visual de hover (glow e espessura extra) e cursores inteligentes (`grab`/`grabbing`).
    - **Hitbox de 24px**: Alças de ajuste possuem hitbox transparente ampliada (`r="12"`) para facilitar o arraste.
    - **LONG / SHORT com R:R Dinâmico**: Suporte a 3 pontos independentes (Entrada, Alvo e Stop) com cálculo dinâmico de R:R e variações de preço (+%/-%).
    - **Régua/Medição**: Calcula variação percentual, quantidade de barras e período temporal.
    - **Fibonacci Estendido**: Linhas horizontais projetadas até a escala direita do preço (`chartWidth`).
4. **Alertas de Preço**:
   - Alertas visuais são traçados diretamente no gráfico como linhas amarelas horizontais. O disparo do alerta é avaliado localmente na interface a cada tick recebido.

## 2026-08-13 - Aviso integrado para Mapa IA sem cenario

- O botao `Desenhar Mapa IA` nao usa mais `alert()` nativo do navegador quando a analise nao possui cenario validado.
- O aviso agora aparece como toast integrado com titulo `Mapa IA em espera` e orientacao para aguardar rompimento, reteste ou confirmacao.
- A ausencia de cenario continua sem criar desenhos e sem alterar a decisao do motor.

---

## 🔗 Conexões Obsidian
- [[arquitetura_atual]]
- [[motor_de_analise]]
- [[regras_nexus]]
- [[planos_e_creditos]]

## 2026-06-18 - Correcao de inicializacao das ferramentas de desenho

- `TradingChart.tsx` falhava ao renderizar com `Cannot access 'getSnapPoint' before initialization`.
- `pointFromMouseEvent` registrava `getSnapPoint` nas dependencias de `useCallback` antes da declaracao da `const`, acionando a temporal dead zone do JavaScript.
- `getSnapPoint` agora e declarado antes do callback consumidor, sem mudar magnetismo, pontos OHLC ou comportamento de desenho.
- Validacao: build Vite de producao aprovado.

## 2026-06-21 - Otimização de Performance: 60 FPS Sem Trava no Hover
- Otimizado o gráfico da aba Live Pro (`ChartRenderer.tsx`) para obter comportamento idêntico ao TradingView.
- Removidos os estados React `hoverOHLC` e `currentIndValues` que forçavam re-renders de todo o componente a cada pixel de movimento do cursor.
- Implementado sistema de escrita direta via DOM com React refs (`ohlcContainerRef` e `indValuesRef`), eliminando recálculos redundantes dos desenhos em SVG e thrashing de layout.
- Validação: Todos os testes unitários aprovados e build compilado com sucesso.
