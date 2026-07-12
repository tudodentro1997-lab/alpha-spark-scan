# Metodologia congelada — Pesquisa e backtest de pré-movimento V3

Congelada em: 2026-07-12 (America/Sao_Paulo)

## Objetivo

Verificar se indicadores técnicos e contexto multi-timeframe conseguem antecipar movimentos do BTC e ETH sem confundir:

- reversão com continuação;
- movimento pequeno com movimento grande;
- estado de pré-movimento com ponto de entrada;
- precisão do alerta com cobertura dos movimentos.

Nenhum parâmetro poderá ser alterado depois da leitura dos resultados.

## Dados

- BTCUSDT e ETHUSDT Spot.
- Candles de 5 minutos da Binance Vision.
- Período principal: 2019-01-01 a 2026-06-30.
- Julho de 2026, caso os arquivos diários estejam disponíveis, será micro-holdout e não poderá alterar parâmetros.
- Features calculadas somente com candles fechados.
- Entrada exclusivamente na abertura do candle seguinte.

## Movimentos avaliados

### BTC

| Classe | Alvo | Stop | Horizonte |
|---|---:|---:|---:|
| Rápido | 0,35% | 0,25% | 30 min |
| Moderado | 0,80% | 0,40% | 2 h |
| Forte | 1,50% | 0,75% | 4 h |
| Grande | 2,50% | 1,25% | 8 h |

### ETH

| Classe | Alvo | Stop | Horizonte |
|---|---:|---:|---:|
| Rápido | 0,50% | 0,35% | 30 min |
| Moderado | 1,00% | 0,50% | 2 h |
| Forte | 2,00% | 1,00% | 4 h |
| Grande | 3,00% | 1,50% | 8 h |

Cada direção terá um rótulo binário próprio: alvo atingido antes do stop. Se alvo e stop forem tocados no mesmo candle, será considerado stop.

## Sequência temporal

O modelo receberá separadamente:

- estado atual de 5m;
- contexto de 15m, 1h e 4h;
- valores observados 15, 30 e 60 minutos antes;
- mudanças do contexto antigo para o gatilho atual.

Assim, contexto e gatilho não serão exigidos como se acontecessem no mesmo instante.

## Modelos

Para cada ativo, timeframe operacional, classe e direção:

- HistGradientBoostingClassifier;
- profundidade máxima 3;
- 15 folhas no máximo;
- learning rate 0,05;
- 120 iterações;
- mínimo de 100 amostras por folha;
- regularização L2 = 5;
- hiperparâmetros fixos em todos os folds.

Negativos poderão ser subamostrados em no máximo 4 para cada positivo, com seed fixa. A calibração de probabilidade usará os últimos seis meses do período de treinamento, nunca validação ou teste.

## Walk-forward

| Fold | Treino | Validação | Teste |
|---|---|---|---|
| 1 | 2019–2020 | 2021 | 2022 |
| 2 | 2019–2021 | 2022 | 2023 |
| 3 | 2019–2022 | 2023 | 2024 |
| 4 | 2019–2023 | 2024 | 2025 |
| 5 | 2019–2024 | 2025 | 2026-01 a 2026-06 |

Será aplicado purge de oito horas antes de cada fronteira para impedir sobreposição dos horizontes futuros.

## Seleção de sinal

São permitidos somente nove pares pré-declarados:

- probabilidade mínima: 0,55; 0,65; 0,75;
- diferença mínima entre direção escolhida e direção oposta: 0,05; 0,15; 0,25.

A combinação é escolhida apenas na validação. Requisitos mínimos:

- rápido/moderado: pelo menos 30 trades;
- forte: pelo menos 20 trades;
- grande: pelo menos 10 trades;
- profit factor líquido maior que 1,05;
- média de R líquida positiva.

Sem combinação aprovada, a classe não opera no teste daquele fold.

## Hierarquia de força

O modo combinado começa pela menor classe aprovada. Uma classe maior somente substitui a menor quando:

- todas as classes inferiores aprovadas concordam na direção;
- a probabilidade da classe maior excede seu limite em pelo menos 0,05.

Isso impede classificar quase todos os alertas como grandes movimentos.

## Execução financeira

- Sinal no fechamento; entrada na abertura seguinte.
- Uma única posição global entre BTC e ETH.
- Risco máximo de 0,5% do patrimônio por trade.
- Notional máximo igual ao patrimônio, sem alavancagem.
- Máximo de três trades por dia.
- Bloqueio diário após perda de 2%.
- Bloqueio após duas perdas consecutivas no mesmo dia.
- Taxa: 0,10% por execução.
- Slippage-base: 0,03% por execução.
- Sensibilidade adicional: 0,05% por execução.
- Sem parciais, break-even ou trailing no teste principal.
- Se alvo e stop forem tocados no mesmo candle, stop primeiro.
- Saída a mercado no fim do horizonte quando nenhuma barreira for atingida.

## Choques e fatores externos

O teste não possui notícias históricas, liquidações ou order book. Barras com range acima do percentil 99 do treino ou volume z-score acima de 4 serão marcadas como choque. O teste principal não entrará imediatamente após choque; o relatório mostrará também o diagnóstico com choques.

## Controles

- Auditoria de timestamps e entrada posterior ao sinal.
- Estratégia com direções invertidas.
- Simulações aleatórias com a mesma quantidade aproximada de trades.
- Resultados por fold, ativo, classe, direção e regime.
- Importância de features calculada somente na validação.

## Critério de conclusão

Não será declarada vantagem quando:

- o resultado depender de um único fold;
- o profit factor agregado for menor ou igual a 1;
- o intervalo de confiança da média em R incluir resultados claramente negativos;
- a estratégia real não superar controles aleatórios;
- os custos eliminarem a vantagem;
- houver menos amostras que o mínimo definido.

Mesmo um resultado positivo será tratado como hipótese até passar por shadow test futuro com dados posteriores a 2026-07-12.

## Emenda técnica 1 — feita antes de qualquer resultado

O smoke test não chegou a produzir previsões, sinais ou métricas financeiras: ele parou durante o treinamento do primeiro modelo por inviabilidade computacional. Por isso, antes de qualquer resultado, o algoritmo foi substituído por:

- ExtraTreesClassifier;
- 150 árvores;
- profundidade máxima 8;
- mínimo de 50 amostras por folha;
- `max_features="sqrt"`;
- pesos de classe balanceados;
- no máximo 30.000 positivos e três negativos por positivo em cada ajuste;
- seed 20260712;
- calibração de probabilidade pelo mesmo período cronológico já definido.

A mudança é exclusivamente computacional. Folds, features, rótulos, custos, limites, grid de probabilidade, execução e critérios de aprovação permanecem inalterados. Nenhuma métrica foi vista antes desta emenda.

## Emenda técnica 2 — feita antes do backtest real

O smoke test gerou zero trades porque o grid de probabilidades absolutas (0,55/0,65/0,75) é incompatível com eventos raros calibrados à taxa real. Não houve resultado financeiro para orientar esta mudança.

O grid passa a ser definido exclusivamente pelo período de calibração:

- percentis da probabilidade: 80%, 90% e 95%;
- razão mínima entre a probabilidade escolhida e a oposta: 1,25x, 1,50x e 2,00x.

A validação continua escolhendo somente entre nove combinações predefinidas. Os limites numéricos encontrados na calibração ficam congelados para validação e teste. Para promover uma classe maior, sua probabilidade deverá exceder o próprio limite em pelo menos 20%, além da concordância direcional da classe inferior.
