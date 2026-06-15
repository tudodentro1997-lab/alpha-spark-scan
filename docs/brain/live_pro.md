# Live Pro

Nota do modulo Live Pro / grafico avancado do Alpha Spark Scan.

## Objetivo

Transformar o grafico avancado em uma tela profissional de leitura visual, com candles, indicadores, ferramentas de desenho, overlays Nexus, replay e explicacao grafica sem copiar identidade de plataformas externas.

## Arquivos principais

- `src/LiveTrading/index.tsx`
- `src/modules/ChartRenderer.tsx`
- `src/components/TradingChart.tsx` quando usado fora do Live Pro

## Regras de UX das ferramentas

- Clique/tap em ferramenta deve apenas selecionar a ferramenta e permitir desenhar imediatamente.
- Segurar a ferramenta por cerca de 3 segundos abre configuracao compacta da ferramenta.
- Nao abrir modal/tela grande no clique normal da ferramenta.
- Configuracoes de ferramenta devem ser pequenas, contextuais e nao cobrir o grafico.
- O painel de desenho selecionado deve ser compacto, flutuante e facil de fechar.
- Preferencias de ferramenta podem ser salvas localmente enquanto nao houver modelo por usuario no banco.

## Estado atual conhecido

- `ChartRenderer` usa `lightweight-charts` para candles, volume e indicadores.
- Ferramentas ja existentes incluem cursor, linhas, raio, linha infinita, horizontal, vertical, canal, retangulo, suporte, resistencia, Fibonacci, extensao, regua, long, short, seta, brush e texto.
- Em 2026-06-10 foi adicionado comportamento `clique para usar / long-press para configurar`.
- Em 2026-06-10 foi ocultada a scrollbar visual pesada da barra de ferramentas.
- Em 2026-06-10 o editor de desenho selecionado foi reduzido para barra compacta.

## Melhorias futuras

- Unificar desenho por pointer events para melhorar touch/mobile.
- Persistir desenhos e presets por usuario/ativo/timeframe no banco.
- Adicionar alertas visuais no grafico.
- Melhorar overlays automaticos do Nexus com padroes, liquidez, entrada, stop, alvo e invalidacao.
- Adicionar replay visual candle a candle.
- Adicionar exportacao de print com desenhos e assinatura Alpha Spark.

## Registro de alteracoes do modulo

### 2026-06-15 - Redução de ruído visual no gráfico padrão de moedas

Arquivos:
- `src/components/TradingChart.tsx`

Resumo:
- Removidos overlays visuais poluentes que não correspondiam à entrada/saída principal: "ZONA COMPRA" e "ZONA VENDA" do cockpit, "ENTRADA ALPHA" do cockpit e "POC INST".
- Alterado o padrão dos seletores de Liquidez (LIQ) e Estrutura (BOS) para desativado (`false`) ao abrir o gráfico pela primeira vez, reduzindo a poluição inicial da tela.
- Renomeada a linha de entrada principal de "ENTRADA PLANEJADA" para "ENTRADA IDEAL" conforme solicitado.
- Corrigido o bug que gerava o rótulo "Liq undefined" nas zonas de liquidez. Agora exibe "Liq BSL" ou "Liq SSL" de forma dinâmica conforme o tipo.

Validacao:
- `npm run build` executado com sucesso.

Links:
- [[arquitetura_atual]]
- [[changelog]]

### 2026-06-10 - Ferramentas de desenho ficaram menos invasivas

Arquivos:
- `src/modules/ChartRenderer.tsx`

Resumo:
- Clique/tap seleciona ferramenta sem abrir configuracao.
- Long-press de aproximadamente 3 segundos abre popover compacto.
- Popover ajusta cor, espessura, opacidade e estilo de linha por ferramenta.
- Preferencias ficam salvas em `localStorage`.
- Painel de desenho selecionado virou barra compacta.

Validacao:
- `npm.cmd run build`

Risco restante:
- Validacao visual pelo navegador embutido foi bloqueada por `ERR_BLOCKED_BY_CLIENT`; conferir manualmente no app local.

Links:
- [[arquitetura_atual]]
- [[changelog]]
- [[roadmap]]
