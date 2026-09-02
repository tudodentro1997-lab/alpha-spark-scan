# Market Intelligence Engine 🧠

O **Market Intelligence Engine** é o módulo central responsável por unificar o contrato de análises multi-mercado (`crypto`, `stock`, `forex` e `commodity`) no Nexus.

## Objetivo
Padronizar a estrutura das análises do sistema sob uma interface previsível, garantindo que as regras de exibição e ocultação de dados de cada mercado específico sejam respeitadas em nível de contrato de dados.

## Regras de Estrutura por Mercado

### 1. Disponibilidade de Blocos
- `dividendAnalysis` (Análise de dividendos):
  - Permitido **apenas** para `stock` (ações e afins).
  - Deve ser **omitido** (retornado como `undefined`) para `forex`, `commodity` e `crypto`.
- `valuationAnalysis` (Análise de valuation tradicional):
  - Permitido **apenas** para `stock`.
  - Deve ser **omitido** para `forex`, `commodity` e `crypto`.

### 2. Higienização de Dados Ausentes
- Quando algum bloco ou campo obrigatório não possuir dados reais (ex: dados fundamentalistas de uma altcoin pequena ou commodities sem fluxo no momento), o sistema deve explicitamente retornar a string `"dados indisponíveis"`.
- O motor de análise **nunca** deve tentar alucinar ou preencher dados de forma fictícia.
- O campo `unavailableData` é um array de strings que armazena dinamicamente o nome dos blocos/campos que retornaram com o status `"dados indisponíveis"`.

### 3. Nível de Confiança e Penalidades
- O campo `confidenceLevel` deve ser categorizado estritamente como `'high'`, `'medium'` ou `'low'`.
- **Penalização por Omissão**: Se algum bloco opcional permitido pelo mercado estiver ausente/indisponível, o nível de confiança cai em um grau para cada bloco faltante (ex: `'high'` -> `'medium'` -> `'low'`).
- **Dados Mínimos Insuficientes**: Se algum bloco mandatório estiver ausente, o nível de confiança é forçado para `'low'` e o `finalScore` retorna `null`.

### 4. Lógica de Pesos e Score Ponderado
O motor calcula o `finalScore` de forma dinâmica usando pesos relativos por tipo de mercado.

- **Pesos dos Blocos**:
  - **Stock**: `technical` (25), `fundamentals` (20), `valuation` (20), `macroSector` (15), `flow` (10), `catalysts` (10).
  - **Forex**: `macro` (35), `technical` (25), `flow` (20), `catalysts` (20).
  - **Commodity**: `macroSupplyDemand` (35), `technical` (25), `flow` (20), `catalysts` (20).
  - **Crypto**: `technical` (30), `flow` (25), `fundamentalsTokenomics` (20), `catalysts` (15), `risk` (10).

- **Normalização de Omitidos**:
  Se algum bloco opcional permitido estiver marcado como `"dados indisponíveis"`, seu peso é desconsiderado e o cálculo final redistribui os coeficientes de pesos restantes proporcionalmente (média ponderada normalizada), sem punir a nota final do ativo.

- **Dados Mínimos Obrigatórios (Garantia de Integridade)**:
  Para calcular a nota, é exigida a presença dos seguintes blocos mínimos:
  - **Stock**: `technical` e `fundamentals`.
  - **Forex**: `technical` e `macro`.
  - **Commodity**: `technical` e `macroSupplyDemand`.
  - **Crypto**: `technical`.
  Se algum bloco mínimo estiver ausente, o cálculo retorna `null` para evitar inventar scores sem embasamento de dados cruciais.

### 5. Blocos Visíveis/Aplicáveis por Mercado
O motor e a interface definem explicitamente os blocos de análise válidos a serem exibidos para cada tipo de ativo por meio da função `getVisibleAnalysisBlocks(marketType)`.

- **Stock (Ações)**:
  - `aiSummary`
  - `finalScore`
  - `finalBias`
  - `technicalAnalysis`
  - `fundamentalAnalysis`
  - `dividendAnalysis`
  - `macroSectorAnalysis`
  - `flowAnalysis`
  - `catalystAnalysis`
  - `valuationAnalysis`
  - `riskAnalysis`
- **Forex (Câmbio)**:
  - `aiSummary`
  - `finalScore`
  - `finalBias`
  - `technicalAnalysis`
  - `macroSectorAnalysis`
  - `flowAnalysis`
  - `catalystAnalysis`
  - `riskAnalysis`
  *(Omitidos: dividendAnalysis, valuationAnalysis)*
- **Commodity**:
  - `aiSummary`
  - `finalScore`
  - `finalBias`
  - `technicalAnalysis`
  - `macroSectorAnalysis`
  - `flowAnalysis`
  - `catalystAnalysis`
  - `riskAnalysis`
  *(Omitidos: dividendAnalysis, valuationAnalysis)*
- **Crypto**:
  - `aiSummary`
  - `finalScore`
  - `finalBias`
  - `technicalAnalysis`
  - `fundamentalAnalysis` (Tokenomics)
  - `flowAnalysis`
  - `catalystAnalysis`
  - `riskAnalysis`
  *(Omitidos: dividendAnalysis, valuationAnalysis)*

A resposta final da API do backend inclui o array de strings `applicableBlocks` contendo a indicação de quais chaves devem ser renderizadas pelo frontend, evitando o desenho de cards vazios, redundantes ou incompatíveis com o tipo de mercado.

### 6. Geração do Resumo Inteligente (aiSummary)
O resumo é gerado dinamicamente para assegurar conformidade operacional e regulatória:
- **Sanitização de Recomendação**: Ações diretas de compra/venda (ex: "comprar", "vender") são substituídas por terminologias neutras como `"viés"`, `"cenário"`, `"atenção"`, `"risco"`, `"possível oportunidade técnica"`.
- **Ressalva de Baixa Confiança**: Caso a confiança da análise seja baixa (`confidenceLevel === 'low'`), um alerta informando limitações devido à insuficiência de dados é adicionado no topo do resumo.
- **Aviso de Risco Obrigatório**: Toda análise gerada carrega obrigatoriamente um disclaimer de risco detalhado no final da resposta.
- **Estruturação por Mercado**: Cada tipo de mercado compila exatamente os itens exigidos (ex: fundamentos, valuation, dividendos, etc., para stocks; taxas de juros, inflação, banco central## Conexão com Fontes Reais (Criptoativos)

O serviço de Cripto (`cryptoIntelligenceService.js`) realiza consultas em tempo real divididas em duas camadas principais:

### 1. Camada de Dados Técnicos (Exchange)
- Consome o singleton [exchange.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/exchange.js) (conectado à Binance Spot por padrão) e efetua chamadas paralelas resilientes via `fetchTicker` e `fetchOHLCV` (candles de 1h).
- **Cálculos em Tempo Real**: O backend deriva indicadores técnicos reais baseados nos últimos 100 candles:
  - **RSI de 14 períodos**
  - **EMA 9 e EMA 21**
  - **Níveis Dinâmicos de Suporte e Resistência** (mínimas/máximas e ponto médio recentes)
  - A tendência direcional é computada baseando-se no posicionamento das EMAs e nível do RSI.

### 2. Camada de Dados de Fundamentos & Tokenomics
- Consome o singleton [fundamentalService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/fundamentalService.js) (integrado ao CoinGecko, DefiLlama, DropsTab e GoPlus) usando o helper `getBaseSymbol` para resolver o ativo base limpo.
- Mapeia capitalização de mercado, oferta em circulação, categorias setoriais, dados de segurança do contrato (GoPlus) e TVL ou vesting históricos.

### 3. Resiliência e Fallbacks
- **Fallback Total**: Se ambas as fontes falharem ou o ativo for inexistente nas APIs, o serviço aciona de forma transparente os dados mockados de desenvolvimento (`isMock: true` e `source: 'mock_desenvolvimento'`) mantendo o servidor Express ativo e retornando sucesso 200 à rota.
- **Fallback Parcial (Dados Mistos)**: Se apenas um dos canais responder (ex: exchange ok mas CoinGecko falha), os dados obtidos com sucesso são enviados na resposta e os blocos indisponíveis caem individualmente no status `"dados indisponíveis"`, atenuando proporcionalmente o nível de confiança (`confidenceLevel === 'medium'`).

## Conexão com Fontes Reais (Forex)

O serviço de Forex (`forexIntelligenceService.js`) realiza consultas em tempo real utilizando o conector `YahooFinanceAdapter` acoplado à exchange:
- **Cotações e Histórico**: Consome a API do Yahoo Finance via `fetchTicker` e `fetchOHLCV` (candles de 1d por padrão para Forex).
- **Indicadores Técnicos Reais**: Calcula RSI de 14 períodos, médias móveis EMA 9 e EMA 21, e níveis de suporte/resistência baseados no preço recente com precisão decimal adaptada (3 casas decimais para JPY e 5 casas decimais para os demais pares cambiais).
- **Força Relativa Cambial**: Deriva dinamicamente a força relativa das moedas com base no viés direcional (ex: viés bullish no `EUR/USD` indica Euro forte e Dólar fraco).
- **Dados Macro e Catalisadores**: Mapeia políticas monetárias específicas e próximos eventos de bancos centrais correspondentes às moedas envolvidas no par (Fed para USD, BCE para EUR, BoE para GBP, BoJ para JPY, etc.).
- **Tratamento de Volume e Resiliência**: Como Forex é um mercado descentralizado sem balcão central de volumes, o volume nulo é tratado como neutro e a ausência do volume profile é registrada em `unavailableData` de forma a não punir a pontuação final. Queda total ou falha de rede do Yahoo aciona automaticamente o fallback para mocks locais.

## Conexão com Fontes Reais (Commodities)

O serviço de Commodities (`commodityIntelligenceService.js`) realiza consultas em tempo real utilizando o conector `YahooFinanceAdapter` acoplado à exchange:
- **Cotações e Histórico**: Consome a API do Yahoo Finance via `fetchTicker` e `fetchOHLCV` (candles de 1d por padrão para Commodities).
- **Indicadores Técnicos Reais**: Calcula RSI de 14 períodos, médias rápidas EMA 9 e EMA 21, e níveis de suporte/resistência baseados nos candles de futuros do Yahoo.
- **Relação com Dólar e Juros (Macro)**: Mapeia explicitamente a dinâmica macro de correlação inversa entre o ativo e as variações do índice do dólar (DXY) e os rendimentos de Treasuries (FOMC/Fed).
- **Oferta/Demanda Física e Geopolítica**: Fornece teses de oferta/demanda ajustadas ao tipo de commodity (refúgio de metais preciosos como ouro/prata, cortes da OPEP+ e tensões industriais de energia para petróleos Brent/WTI).
- **Fluxo de Contratos Futuros**: Integra volume real negociado em COMEX/NYMEX/ICE na análise de fluxo e do orderFlow (comprador, vendedor, equilibrado) recente.
- **Catalisadores de Commodities**: Vincula relatórios semanais de estoques (EIA para petróleo) e relatórios de posições financeiras CFTC (COT para metais).
- **Resiliência e Fallbacks**: Erros de rede ou ativo não suportado no Yahoo acionam fallbacks transparentes parciais ou totais com avisos de homologação na resposta final.

## Conexão com Fontes Reais (Ações Globais)

O serviço de Ações (`stockIntelligenceService.js`) realiza consultas em tempo real utilizando o conector `YahooFinanceAdapter` acoplado à exchange:
- **Cotações e Histórico**: Consome a API do Yahoo Finance via `fetchTicker` (com o objeto `info` completo do quote) e `fetchOHLCV` (candles de 1d por padrão para Ações).
- **Dados Fundamentalistas Reais**: Extrai do objeto `info` do Yahoo Finance todos os campos disponíveis como `epsTrailingTwelveMonths` (LPA), `bookValue` (VPA), `sharesOutstanding` (ações em circulação) e `marketCap`.
- **Dividendos Reais**: Mapeia `trailingAnnualDividendYield`, `trailingAnnualDividendRate` e `payoutRatio`. Se o `DividendYield` e o `DividendRate` forem ambos zero/nulos, o bloco `dividendAnalysis` retorna `"dados indisponíveis"` sem inventar dados.
- **Valuation Dinâmico**: Extrai múltiplos `trailingPE`, `priceToBook` e `enterpriseToEbitda`. Se P/L e P/VPA forem zero/nulos, o bloco `valuationAnalysis` retorna `"dados indisponíveis"`.
- **Macro/Setor**: Usa `info.sector` e `info.industry` reais do Yahoo Finance para contextualizar o setor do ativo.
- **Fluxo**: Usa `info.regularMarketVolume` e o preço real para estimar o volume financeiro negociado.
- **Catalisadores**: Usa `info.earningsTimestamp` para identificar datas de balanço quando disponível.
- **Indicadores Técnicos Reais**: Calcula RSI de 14 períodos, médias móveis EMA 9 e EMA 21, e níveis de suporte/resistência baseados nos candles históricos diários.
- **Resiliência e Fallbacks**: Erros de rede ou ativo não suportado ativam fallbacks transparentes totais (mocks de AAPL/PETR4) ou parciais (dados mistos com atenuação de `confidenceLevel`), nunca derrubando o servidor.

---

## Implementação Técnica
 
### Backend
- **Fachada Orquestradora**: [marketIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/marketIntelligenceService.js)
  - Expõe a função principal `analyzeMarketAsset(symbol, marketType, options)`.
- **Sub-serviços de Mercado**:
  - [stockIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/stockIntelligenceService.js) (Ações)
  - [forexIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/forexIntelligenceService.js) (Forex)
  - [commodityIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/commodityIntelligenceService.js) (Commodities)
  - [cryptoIntelligenceService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/cryptoIntelligenceService.js) (Cripto - Conectado a dados reais)
- **Normalizador**: [marketAnalysisNormalizer.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/marketAnalysisNormalizer.js)
- **Motor Central de Regras**: [marketIntelligenceEngine.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/analysis/marketIntelligenceEngine.js)
- **Controller REST**: [marketIntelligenceController.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/controllers/marketIntelligenceController.js)
  - Valida os parâmetros de entrada (`symbol` e `marketType` obrigatórios, e opcionais `timeframe`, `exchange`, `region`) e protege a chamada contra quebras de runtime.
- **Roteador Express**: [marketIntelligenceRoutes.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/routes/marketIntelligenceRoutes.js)
  - Define o endpoint `GET /api/market-intelligence/analyze`. Protegido pelos middlewares `requireAuth` e `apiLimiter`. Não consome créditos Spark/Nexus.
- **Registro de Rotas**: Registrado sob `/api/market-intelligence` no Express principal ([app.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/app.js)).
- **Testes Unitários e Integração**:
  - [cryptoIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/cryptoIntelligenceService.test.js) [NEW] (Testes isolados com injeção de mocks locais para fluxo de cripto)
  - [marketIntelligenceEngine.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceEngine.test.js) (Contrato e cálculos)
  - [marketIntelligenceService.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceService.test.js) (Orquestração e roteamento)
  - [marketIntelligenceRoutes.test.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/tests/marketIntelligenceRoutes.test.js) (Testes de integração REST)

### Frontend
- **Contrato de Tipos**: [market-intelligence.ts](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/lib/market-intelligence.ts)
  - Interfaces TypeScript descrevendo as propriedades, blocos disponíveis e a função helper `getVisibleAnalysisBlocks`.
- **Painel de Controle Principal**: [MarketIntelligence.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/MarketIntelligence.tsx)
  - Oferece seletor de mercado (Cripto, Ações, Forex, Commodities), campo de busca com autocomplete de sugestões, cards responsivos para blocos visíveis e banners holográficos de alerta para confidenceLevel baixo.
- **Helper de Conexão com API**: [exchange-hub-api.ts](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/lib/exchange-hub-api.ts)
  - Expõe a função `fetchMarketIntelligence` que busca os dados da API de backend com autenticação e headers apropriados.
- **Integração de Interface**:
  - [Index.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/pages/Index.tsx): Nova aba "Inteligência" no painel principal desktop com controle de plano Plus/Pro.
  - [MobileBottomNav.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/MobileBottomNav.tsx): Adicionado o botão de atalho "Intel." na barra inferior de dispositivos móveis.

---

## Conexões Obsidian
* [[memoria_principal]]
* [[arquitetura_atual]]
* [[motor_de_analise]]
* [[mercado_cripto]]

## 2026-06-23 - Guardrails De Producao

- Fallback mock de desenvolvimento nao deve virar analise operacional confiavel.
- Novo helper `marketDataFallback.js` centraliza fallback sem dados reais, retornando `source: fallback_sem_dados_reais`, `confidenceLevel: low`, `finalBias: neutral` e aviso explicito.
- Em producao, servicos de stock, forex, commodity e crypto retornam analise indisponivel quando nao ha ticker/candles/fundamentos reais suficientes, em vez de usar mock.
- Em dev/test, mocks ainda podem existir para homologacao, mas o `marketIntelligenceEngine` forca `confidenceLevel: low`, `finalScore: null` e warning quando `isMock === true`.
- A rota `/api/market-intelligence/analyze` agora exige `marketIntelligence` no plano SaaS; FREE fica bloqueado no backend tambem.
- O controller nao expõe `error.message` em producao.
- Build do frontend foi corrigido em `CoinDetailView.tsx`, removendo JSX quebrado que impedia `npm run build`.

Arquivos principais:
- `backend/src/services/analysis/marketDataFallback.js`
- `backend/src/services/analysis/marketIntelligenceEngine.js`
- `backend/src/services/analysis/stockIntelligenceService.js`
- `backend/src/services/analysis/forexIntelligenceService.js`
- `backend/src/services/analysis/commodityIntelligenceService.js`
- `backend/src/services/analysis/cryptoIntelligenceService.js`
- `backend/src/routes/marketIntelligenceRoutes.js`
- `backend/src/controllers/marketIntelligenceController.js`
- `backend/src/middlewares/saasGate.js`
- `src/components/CoinDetailView.tsx`

Validacao:
- `node --test backend/src/tests/marketIntelligenceEngine.test.js backend/src/tests/marketIntelligenceService.test.js backend/src/tests/marketIntelligenceRoutes.test.js backend/src/tests/stockIntelligenceService.test.js backend/src/tests/forexIntelligenceService.test.js backend/src/tests/commodityIntelligenceService.test.js backend/src/tests/cryptoIntelligenceService.test.js`
- `npm.cmd run build`

## 2026-06-23 - UX Integrada Na Analise Do Ativo

- Market Intelligence nao deve aparecer como aba solta no menu principal.
- As informacoes de stock, forex, commodity e crypto devem aparecer dentro da analise individual do ativo aberto.
- Exemplo: ao analisar GOLD, o painel de Market Intelligence deve ficar dentro da tela de resultado do GOLD, junto da leitura tecnica, stop, alvos, grafico e risco.
- `CoinDetailView.tsx` permanece como ponto de exibicao correto via `MarketIntelligencePanel`.
- `Index.tsx` e `MobileBottomNav.tsx` nao devem expor a aba independente `market-intelligence`.
- Se algum estado antigo tentar abrir `market-intelligence`, o app redireciona para `signals`.

Arquivos principais:
- `src/components/CoinDetailView.tsx`
- `src/components/MarketIntelligencePanel.tsx`
- `src/pages/Index.tsx`
- `src/components/MobileBottomNav.tsx`

## 2026-06-28 - Guardrail de plano operacional para mercados tradicionais

- `analyzeMarketAsset()` continua sendo a fonte de viés e blocos informativos por mercado.
- A conversao desses blocos para sinal do Autoscan agora passa por `traditionalTradePlanEngine.js` quando o mercado e `forex`, `stock` ou `commodity`.
- A analise manual tradicional tambem passa pelo mesmo guardrail em `marketController.js`, para que GOLD, Forex e Acoes nao exibam entrada/stop/alvo com premissas de cripto.
- O plano tradicional valida:
  - geometria LONG/SHORT;
  - distancia minima de stop contra ruido;
  - alvo minimo apos custo estimado;
  - RR bruto e RR liquido;
  - fonte do stop/alvo (`structure`, `volatility_floor`, `volatility_projection`).
- Se o plano nao passar, o sinal tradicional deve ficar em `WATCHING` com blockers e nao ser exibido como entrada operacional.
- Esta mudanca nao altera a aba Hold/Fundamentalista validada pelo usuario.

Arquivos principais:
- `backend/src/services/analysis/traditionalTradePlanEngine.js`
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/controllers/marketController.js`
- `backend/src/tests/traditionalTradePlanEngine.test.js`

Links:
- [[motor_de_analise]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[changelog]]
