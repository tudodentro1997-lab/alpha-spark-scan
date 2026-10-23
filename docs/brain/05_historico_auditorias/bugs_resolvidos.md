# Bugs Resolvidos

## 2026-06-28 - Analise manual tradicional integrada ao plano dedicado por mercado

Severidade: ALTO
Status: RESOLVIDO
Modulo: Analise manual / Market Intelligence / Motor de Analise
Arquivos:
- `backend/src/controllers/marketController.js`
- `backend/src/services/analysis/traditionalTradePlanEngine.js`
- `backend/src/tests/traditionalTradePlanEngine.test.js`

Problema:
- A varredura tradicional ja usava `traditionalTradePlanEngine.js`, mas a analise manual de Forex, Acoes e Commodities ainda podia exibir entrada, stop e alvo vindos do motor grafico principal, que nasceu para cripto/SMC.
- Isso deixava ativos como GOLD, pares Forex e acoes sujeitos a planos operacionais com premissas de cripto, sem guardrail dedicado de pips, custos, ruido e geometria por mercado.

Correcao:
- `marketController.js` agora aplica `traditionalTradePlanEngine.js` tambem na analise manual de `forex`, `stock` e `commodity`.
- Planos tradicionais invalidos sao rebaixados para `WATCHING`, com `isExecutable: false`, `blockedByGuard: true` e blocker `TRADITIONAL_MANUAL_PLAN_NOT_OPERATIONAL`.
- A analise tecnica continua existindo como leitura, mas o plano operacional exibido passa pelo guardrail dedicado por mercado.
- A aba Hold/Fundamentalista nao foi alterada.

Validacao:
- `node --check backend/src/controllers/marketController.js`: aprovado.
- `node --check backend/src/services/analysis/traditionalTradePlanEngine.js`: aprovado.
- `node --test backend/src/tests/traditionalTradePlanEngine.test.js`: 3/3 aprovados.
- `npm.cmd run build`: aprovado.

Links:
- [[analise_manual]]
- [[motor_de_analise]]
- [[market_intelligence_engine]]

## 2026-06-26 - Auditoria Auto mostrava ativos que nao apareceram na aba Sinais

Severidade: ALTO
Status: RESOLVIDO
Modulo: Nexus Dashboard / Sinais Automaticos / Auditoria
Arquivos:
- `backend/src/services/simulatedNexusAuditService.js`
- `backend/src/services/autoSignalFeedService.js`
- `backend/src/tests/simulatedNexusAuditService.test.js`
- `backend/src/tests/autoSignalFeedService.test.js`
- `package.json`

Problema:
- O agrupamento `autoscan` da auditoria simulada classificava fontes amplas do `signal_journal` como scan automatico, incluindo registros que nao necessariamente chegaram ao feed da aba Sinais Automaticos.
- Isso podia fazer a Auditoria Auto exibir ativo que o usuario nunca viu na aba Sinais.
- O monitor tambem tentava buscar candles de mercados tradicionais como se fossem Binance/Futures.

Correcao:
- `sourceGroupFromRecord()` agora reconhece como `autoscan` apenas fontes oficiais que publicam o snapshot do feed.
- A elegibilidade do escopo `autoscan` reutiliza `buildAutoSignalFeedItem()`, exigindo `ENTRY`/`EXECUTABLE`, score minimo, entrada, stop, TP e geometria valida.
- Registros de WebSocket, scan manual, rejeicao, cooldown e SETUP/watchlist ficam fora da Auditoria Auto.
- Candles de Forex, Acoes e Commodities na auditoria simulada passam pela fonte Yahoo via fachada `exchange`.
- A suite principal passou a incluir `simulatedNexusAuditService.test.js`.

Validacao:
- `node --check` nos services alterados: aprovado.
- `node --test backend/src/tests/autoSignalFeedService.test.js backend/src/tests/simulatedNexusAuditService.test.js`: 15/15 aprovados.

Links:
- [[sinais]]
- [[nexus_dashboard]]
- [[varredura_automatica]]

## 2026-06-25 - Frontend podia criar sessao/plano local sem backend

Severidade: CRITICO
Status: RESOLVIDO NO FLUXO PRINCIPAL
Modulo: Auth / Planos / Play Store
Arquivos:
- `src/components/AuthModal.tsx`
- `src/components/PricingModal.tsx`
- `src/lib/billing.ts`

Problemas:
- `AuthModal` ainda usava login/cadastro local de `src/lib/auth.ts` em parte do fluxo.
- Login social Facebook criava usuario e sessao em `localStorage`.
- `UpgradeModal` simulava compra Play Store e alterava o plano para ULTRA no `localStorage`.
- Modal de planos chamava Stripe diretamente tambem no app Android nativo, o que nao e adequado para Play Store.

Correcoes:
- Login/cadastro por e-mail passaram para `AuthContext` + backend + OTP.
- Facebook foi desativado no fluxo publico ate existir backend seguro.
- Upgrade local falso foi removido.
- Criada camada `src/lib/billing.ts`: web usa Stripe; Android bloqueia ate Play Billing real com recibo.

Risco restante:
- `src/pages/Login.tsx` e `src/lib/auth.ts` ainda precisam ser removidos/isolados ou alinhados para nao reintroduzir fluxo legado.
- Play Billing real ainda exige plugin nativo, produtos no Play Console, restore purchases e validacao backend de recibo.

Validacao:
- `npm.cmd run build`: aprovado.
- `npm.cmd test`: 296/296 aprovados.

Links:
- [[auth_login]]
- [[planos_e_creditos]]
- [[seguranca]]
- [[infraestrutura]]

## 2026-06-25 - Bloqueadores criticos pre-lancamento em feed, logs, auth e Radar

Severidade: CRITICO/ALTO
Status: RESOLVIDO
Modulo: Autoscan / Radar / Auth / Seguranca
Arquivos:
- `backend/src/services/autoSignalFeedService.js`
- `backend/src/routes/marketRoutes.js`
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/models/User.js`
- `backend/src/services/auth/index.js`

Problemas:
- `safeTp3` referenciava a propria constante antes da inicializacao e quebrava a suite `autoSignalFeedService`.
- Snapshot antigo do feed automatico podia continuar como `ACTIVE` dentro do mesmo dia.
- `/api/market/logs` estava exposta sem autenticação admin.
- Scan isolado de usuario comum podia publicar no Radar operacional global.
- Cadastro backend por e-mail criava usuario sem `uid` e tentava salvar senha/OTP fora do schema.

Correcoes:
- `safeTp3` passou a usar `tp3`.
- Snapshot com mais de 45 minutos agora retorna `STALE` e oculta sinais.
- Logs de mercado passaram por `requireAdmin`.
- `scannerV2` nao chama `radarService.addToRadar()` quando `isolatedScan` e verdadeiro.
- `User` ganhou campos `password`, `otpCode`, `otpExpires`; `register()` gera `uid` interno e inicia usuario nao verificado.

Validacao:
- `npm.cmd test`: 296/296 aprovados.
- `npm.cmd run build`: aprovado.

Links:
- [[varredura_automatica]]
- [[auth_login]]
- [[banco_de_dados]]
- [[seguranca]]
- [[changelog]]

## 2026-06-23 - Market Intelligence podia tratar mock como analise confiavel

Severidade: ALTO
Status: RESOLVIDO
Modulo: Market Intelligence Engine / SaaS / Seguranca
Arquivos:
- `backend/src/services/analysis/marketDataFallback.js`
- `backend/src/services/analysis/marketIntelligenceEngine.js`
- `backend/src/services/analysis/stockIntelligenceService.js`
- `backend/src/services/analysis/forexIntelligenceService.js`
- `backend/src/services/analysis/commodityIntelligenceService.js`
- `backend/src/services/analysis/cryptoIntelligenceService.js`
- `backend/src/routes/marketIntelligenceRoutes.js`
- `backend/src/controllers/marketIntelligenceController.js`
- `backend/src/middlewares/saasGate.js`
- `backend/src/config/saasRules.js`

Causa:
- Fallback total podia retornar dados mockados com resposta 200, score e vies operacional.
- Frontend bloqueava FREE, mas backend nao tinha gate SaaS dedicado para Market Intelligence.
- Controller expunha detalhes internos de erro.

Correcao:
- Fallback sem dados reais centralizado e seguro.
- Mock em dev/test forca `confidenceLevel: low` e `finalScore: null`.
- Producao retorna indisponibilidade quando dados reais minimos nao existem.
- Rota protegida por `requireSaasFeature('marketIntelligence')`.
- Erros internos nao vazam em producao.

Validacao:
- 50 testes focados do Market Intelligence aprovados.
- Build Vite de producao aprovado.

Links:
- [[market_intelligence_engine]]
- [[planos_e_creditos]]
- [[seguranca]]

## 2026-06-22 - Grafico da analise manual ficava preto no mobile

Severidade: ALTO
Status: RESOLVIDO
Modulo: Analise Manual / TradingChart
Arquivo: `src/components/TradingChart.tsx`

Problema:
- o hook responsivo renderizava desktop na primeira pintura e mobile logo depois;
- o chart permanecia ligado ao container desktop removido;
- o novo container mobile nao recebia o canvas nem observacao de tamanho;
- containers inicialmente com altura zero nao tinham recuperacao consistente.

Correcao:
- ciclo de criacao agora depende do breakpoint mobile;
- serie de candles e viewport sao reconstruidos no container ativo;
- ResizeObserver mede width e height dos containers reais;
- layout mobile passou a fornecer `workspaceRef`;
- eventos de retorno e orientacao forcam recuperacao de dimensoes.

Validacao:
- build Vite de producao aprovado.

## 2026-06-22 - Barra de ferramentas esmagava o grafico do Live Pro no mobile

Severidade: ALTO
Status: RESOLVIDO
Modulo: Live Pro / ChartRenderer
Arquivo: `src/modules/ChartRenderer.tsx`

Problema:
- a barra lateral de ferramentas mantinha `128px` fixos dentro do layout mobile;
- candles, EMAs e escala de preco ficavam comprimidos e parcialmente sobrepostos;
- overlays de leitura e ajuda ocupavam area excessiva do grafico.

Correcao:
- barra lateral removida do fluxo de largura no mobile;
- paleta de ferramentas passou a abrir sobre o grafico somente quando solicitada;
- container do grafico protegido com `min-width: 0`;
- overlays e cabecalho compactados abaixo de `768px`.

Validacao:
- build Vite de producao aprovado.

## 2026-06-22 - Worker de WhatsApp sobrecarregava o Autoscan sem enviar alertas

Severidade: ALTO
Status: RESOLVIDO
Modulo: Sinais / Autoscan / Scheduler
Arquivos: `backend/src/services/schedulerService.js`, `backend/src/services/whatsappAutoScanService.js`, `backend/src/services/whatsappSignalService.js`

Problema:
- O envio de WhatsApp retornava `WHATSAPP_DISABLED_GLOBAL`, mas o worker continuava executando scans isolados completos.
- Como `isolated: true` escapava da trava global do scanner, o trabalho concorria com Futures, Spot e mercados tradicionais.
- Nos logs de 2026-06-22, o scan de WhatsApp iniciado as 21:45 UTC ainda rodava quando o ciclo Futures das 21:51 UTC foi pulado.

Correcao:
- recurso WhatsApp removido do produto;
- worker retirado do scheduler;
- rotas, controllers, UI, services e testes exclusivos removidos;
- varredura HTTP deixou de chamar o notificador de WhatsApp.

Validacao:
- build de producao aprovado;
- sintaxe backend aprovada;
- nenhuma referencia operacional de WhatsApp permanece.

Links:
- [[varredura_automatica]]
- [[changelog]]

## 2026-06-21 - Timeouts de Análise Profunda e Vazamento de Créditos Spark (/scan, /analyze, /chart-screenshot)

- Sintomas:
  1. Ocorrência de erros repetidos no log do console: `⚠️ [SCAN-V2] Erro na análise profunda de [MOEDA]: Análise profunda excedeu o limite de 12 segundos`.
  2. Chamadas de varredura manual (`/analyze`), print de tela (`/chart-screenshot`) e varredura simples (`/scan`) cobravam créditos do usuário comum, mas não estornavam o saldo caso a chamada falhasse.
- Causas:
  1. A análise profunda em `scannerV2.js` realizava requisições concorrentes em blocos de 3 (`chunkSize = 3`). Para cada ativo finalista em futuros, são feitas 9 chamadas HTTP. Isso acumulava 27 requisições na fila de rate limit do CCXT. Como a CCXT executa requisições de forma serializada sob `enableRateLimit`, o tempo acumulado ultrapassava o limite estrito de 12 segundos.
  2. As rotas `/scan`, `/analyze` e `/chart-screenshot` não utilizavam a opção `{ refundOnFailure: true }` no middleware `requireCredits`.
- Correções:
  1. Reduzido o lote de concorrência (`chunkSize`) de 3 para 2 no Estágio 2 de `scannerV2.js` para diminuir o enfileiramento inicial da CCXT.
  2. Aumentado o temporizador individual de análise profunda no `Promise.race` de 12 para 25 segundos, garantindo tempo suficiente para completar as requisições em fila sob latência de rede/proxy.
  3. Adicionado `{ refundOnFailure: true }` às rotas `/scan`, `/analyze` e `/chart-screenshot` no middleware `requireCredits` em `marketRoutes.js`.
- Validação: Todos os testes de unidade passaram e a integridade de rotas e varredura foi mantida.
- Links: [[varredura_automatica]], [[busca_manual]], [[planos_e_creditos]], [[changelog]]

## 2026-06-20 - Timeouts no Autoscan (excedeu 12 segundos) e Excesso de Quota Gemini (429)

- Sintomas:
  1. No server log, ocorriam erros repetidos `⚠️ [SCAN-V2] Erro na análise profunda de [MOEDA]: Análise profunda excedeu o limite de 12 segundos` (tanto para memecoins de DEX como baseadas em CEX).
  2. Ocorriam falhas ao usar a IA Gemini com o erro `429 Too Many Requests` (limite diário de 20 requisições excedido).
- Causas:
  1. A análise profunda em `scannerV2.js` realizava chamadas unthrottled diretamente em `client.fetchTicker(...)` ignorando a fila centralizada de requisições. Sob rajadas ou para ativos inexistentes na corretora (ex: DEX memecoins), as conexões ficavam presas em socket hangs de 15 segundos na CCXT, disparando o timeout local de 12 segundos.
  2. A constante `DEFAULT_GEMINI_MODEL` em `geminiService.js` estava definida para `gemini-3.5-flash` (modelo de teste restrito ou inexistente no padrão de alta cota), aplicando limites drásticos de quota na free tier (20 requests por dia).
- Correções:
  1. Roteamento de `fetchTicker` em `scannerV2.js` através do conector seguro `exchange.fetchTicker(symbol, source, marketType)` para passar pela fila centralizada e respeitar o Circuit Breaker.
  2. Adicionado check rápido de existência de mercado via `exchange.hasMarket(...)` antes de processar qualquer ativo no Stage 2, ignorando instantaneamente memecoins e tokens não suportados sem custos de rede.
  3. Atualizado o modelo padrão da IA Gemini para `gemini-1.5-flash` para usufruir da quota estável de produção gratuita (15 RPM / 1500 RPD).
- Validação: Todos os testes passaram com sucesso.
- Links: [[varredura_automatica]], [[api_exchanges]], [[changelog]]

## 2026-06-20 - Lentidão e falhas frequentes na varredura de hold (Hold Scan)

- Sintoma: A varredura fundamentalista de hold na aba "Análise de Fundamentos" demorava muito para concluir e frequentemente falhava com erro de limite de taxas (Rate Limit - HTTP 429) do CoinGecko público.
- Causa:
  1. **Bypass de Cache**: A rotação do cursor de auditoria profunda (`this.discoveryAuditCursor`) avançava a cada requisição isolada. Como a chave do cache consolidado dependia dos IDs das moedas selecionadas, cada chamada criava uma nova chave, inviabilizando o cache global do scan e forçando requisições em lote a cada chamada HTTP.
  2. **TTL de Cache Curto**: O TTL de cache para dados lentos e estáticos (detalhamento do ativo, preço histórico e histórico de mercado) era de apenas 30 minutos, o que gerava rajadas excessivas de chamadas contra o CoinGecko.
- Correção:
  1. O cursor de auditoria profunda agora é calculado de forma determinística com base em blocos de 4 horas (`Date.now()`), garantindo que requisições subsequentes dentro da mesma janela consultem exatamente as mesmas moedas e aproveitem o cache do scan global.
  2. Elevado o TTL de cache das funções `fetchCoinDetail`, `fetchPriceHistory`, `fetchMarketHistory` e `fetchDiscoveryMarketUniverse` para 6 horas (`SLOW_FUNDAMENTAL_TTL`).
  3. Adicionado flag para desativar a sobrescrita determinística do cursor em ambiente de testes (`NODE_ENV === 'test'` ou similar), mantendo a compatibilidade e a paridade da suíte de testes.
- Validação: Todos os 24 testes de unidade da varredura fundamentalista passaram com sucesso.
- Links: [[analise_fundamentalista]], [[api_exchanges]], [[changelog]]

## 2026-06-19 - Latência e timeouts no Autoscan Futures (Feed desatualizado / ATRASADA)

- Sintoma: O feed de sinais automáticos ficava preso exibindo `ATRASADA` e com dados desatualizados (ex: há 52 minutos), incapaz de atualizar a cada 15 minutos.
- Causa: Bybit e OKX sem chaves de API configuradas eram escaneadas em segundo plano no modo público. A busca de dados multi-TF por ativo finalist realiza 7 chamadas paralelas. Sem timeout no `Promise.all` local do finalist, falhas de rate limit causavam socket timeouts de 15 segundos sistemáticos, empilhando chunks de 3 moedas e estendendo a varredura para mais de 28 minutos (bloqueando o início de novos ciclos agendados).
- Correção:
  1. Implementado timeout guard de 12 segundos usando `Promise.race` ao redor da busca de dados multi-timeframe e order flow de cada finalista em `scannerV2.js`.
  2. Ajustada a função `getActiveExchanges()` em `exchange.js` para ignorar exchanges não Binance que não possuam chaves de API válidas em Settings/Ambiente.
- Validação: Todos os 283 testes unitários passaram e build executado com sucesso.
- Links: [[varredura_automatica]], [[api_exchanges]], [[changelog]]

## 2026-06-19 - Análise manual abortada quando o backend estava concluindo

- Sintoma: toast `Tempo limite da análise excedido` após longa espera.
- Evidência: BTC concluiu em 90.091 ms, 91 ms após o abort de 90 segundos; outros casos sob saturação chegaram a 226.766 ms.
- Causa: scanner em background competia por chamadas da exchange, batch usava concorrência 10 e dados compartilháveis ainda eram recalculados por timeframe.
- Correção: prioridade cooperativa para análise manual, concorrência global 4, deduplicação de BTC Bias/Asset DNA e margem cliente de 120 segundos.
- Links: [[analise_manual]], [[varredura_automatica]], [[api_exchanges]]

## 2026-06-19 - Scheduler analisava menos ativos que o botão Autoscan

- Sintoma: o feed informava apenas 24 ativos analisados e tinha cobertura menor que a varredura iniciada pelo usuário.
- Causa: Spot e Futures agendados definiam `fastDiscoveryLimit: 24`, enquanto o botão usava o limite global padrão de até 70; o job Futures ainda tentava rodar a cada 60 segundos.
- Correção: todos os canais usam `GLOBAL_AUTOSCAN_PROFILE`, e o job Futures respeita o intervalo de 15 minutos.
- Validação: teste determinístico do perfil compartilhado, testes do snapshot e build do frontend.
- Links: [[varredura_automatica]], [[sinais]]

## 2026-06-19 - Feed Futures desatualizado na aba Sinais

- Sintoma: com Futuros selecionado, a ultima leitura envelhecia, o contador permanecia em `00:00` e a tela parecia apenas vazia.
- Causa: somente a rotacao Futures profunda publicava o snapshot; ciclos sobrepostos podiam adiar essa publicacao, enquanto a descoberta rapida nao atualizava o feed.
- Correcao: a descoberta rapida Futures agora publica o snapshot com lote de 24 candidatos e a UI separa atraso operacional de ausencia real de entrada valida.
- Links: [[varredura_automatica]], [[sinais]]

## 2026-06-18 - Analise manual demorava minutos e ficava visualmente em 100%

Severidade: ALTO
Modulo: Analise Manual / Backend / Frontend
Arquivos:
- `backend/src/controllers/marketController.js`
- `backend/src/services/analysis/index.js`
- `backend/src/services/manualAnalysisPipeline.js`
- `src/components/ManualAnalysisModal.tsx`
- `src/lib/exchange-hub-api.ts`
- `src/pages/Index.tsx`

Causa:
- A barra ilustrativa chegava a 100% antes da resposta real.
- A rota repetia equivalencia com scanner, Gemini e enriquecimentos para cada um dos cinco timeframes.
- A requisicao frontend nao tinha timeout.

Correcao:
- Trabalho compartilhado e opcional foi consolidado e limitado por timeout.
- A leitura tecnica multi-timeframe foi preservada.
- Progresso visual passou a refletir espera real e a requisicao nao fica pendente indefinidamente.

Validacao:
- 54 testes focados aprovados.
- Build Vite aprovado.

Links:
- [[analise_manual]]
- [[changelog]]


## 2026-06-16 - Risco de Concorrência de Requisições (Cache Stampede)

Severidade: BAIXO
Modulo: ICO Scanner / Performance
Arquivo(s): `backend/src/services/analysis/icoService.js`
Causa: Requisições paralelas disparadas por múltiplos usuários simultâneos no exato momento da expiração do cache causavam chamadas concorrentes duplicadas às APIs pagas/escaners.
Correção: Implementado o padrão **Single-Flight** no método `getICOs()`. O serviço agora armazena a Promise do refresh ativo (`this.activeRefresh`) em memória. Requisições concorrentes aguardam e retornam o resultado da mesma Promise ativa, evitando desperdício de requisições.
Validação: Teste de unidade focado simulando requisições concorrentes simultâneas e validando apenas 1 invocação de rede.
Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]

## 2026-06-16 - Leitura Síncrona Bloqueante de Fallback CEX

Severidade: BAIXO
Modulo: ICO Scanner / Performance
Arquivo(s): `backend/src/services/analysis/icoService.js`
Causa: O arquivo `cex_symbols_fallback.json` era lido síncronamente via `fs.readFileSync` no meio do ciclo de tratamento de rotas sempre que o cache expirava.
Correção: A leitura do arquivo foi movida para o construtor da classe (`_loadCexFallback()`), carregando o dicionário dos 300 maiores tickers de CEX uma única vez na inicialização e mantendo-os em memória.
Validação: Suíte de testes e inicialização de servidor executada com sucesso.
Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]

## 2026-06-16 - Janela de Atraso de Indexação da GoPlus (Bypass de Cap)

Severidade: MEDIO
Modulo: ICO Scanner / Análise de Segurança
Arquivo(s): `backend/src/services/analysis/icoService.js`
Causa: Novos tokens DEX cujos contratos ainda não tivessem sido indexados pela GoPlus retornavam com dados nulos, escapando dos caps severos de LP Lock (1.5) e Proxy (4.0).
Correção: Modificado o método `applyConservativeCaps`. Se um token do tipo `DEX_NEW_LISTING` não possuir dados de auditoria GoPlus ou se o status do LP Lock estiver pendente (`null` ou `undefined`), aplica-se uma trava defensiva capando o score geral em **3.0/10**, rotulando-o como *«Indexação de segurança GoPlus pendente»* (veredicto `AGUARDAR DADOS` ou `CAUTELA`).
Validação: Teste de unidade simulando um token com retorno nulo da GoPlus e validando o cap de 3.0 e riscos gerados.
Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]

## 2026-06-16 - Remoção do Mock Fallback no Frontend

Severidade: BAIXO
Modulo: ICO Scanner / Frontend
Arquivo(s): `src/lib/ico-analyzer.ts`
Causa: O frontend possuía um fallback de dados simulados (mocks) sob falhas de conexão com o backend em ambiente de desenvolvimento, ocultando erros de integração e perdendo fidelidade de dados reais de produção.
Correção: Excluído por completo o array `mockICOs` e a lógica de fallback condicional no bloco catch da função `scanICOs`. O frontend passa a depender exclusivamente de dados e erros reais do backend.
Validação: Suíte de testes do frontend (Vitest) executada e aprovada com sucesso.
Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]

## 2026-06-15 - Falta de verificação de LP Lock em novos tokens de DEX

Severidade: ALTO
Modulo: ICO Scanner / Análise de Segurança
Arquivo(s): `backend/src/services/analysis/icoService.js`
Causa: Listagens novas em DEX podiam ser avaliadas positivamente sem verificar se os LP tokens estavam bloqueados, expondo investidores a Rug Pulls (remoção da liquidez).
Correção: Mapeado o array `lp_holders` da GoPlus. Se menos de 70% da liquidez estiver trancada em endereços nulos/queima ou contratos de lock reconhecidos, o score de segurança é capado a 1.5.
Validação: Teste de unidade focado no mock de token destrancado.
Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]

## 2026-06-15 - Risco de Honeypot Dinâmico por taxas modificáveis ou proxy

Severidade: ALTO
Modulo: ICO Scanner / Análise de Segurança
Arquivo(s): `backend/src/services/analysis/icoService.js`
Causa: Contratos inteligentes cujos parâmetros são atualizáveis (`slippage_modifiable`) ou upgradeáveis (`is_proxy`) podiam passar nas validações antes do dono alterar a lógica para impedir vendas.
Correção: Capturadas as flags `slippage_modifiable` e `is_proxy` do GoPlus, gerando avisos explícitos e capando a nota de segurança em 4.0.
Validação: Teste de unidade focado no mock de contrato modificável.
Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]

## 2026-06-15 - Exposição de moedas consagradas por falha de CCXT na CEX

Severidade: MEDIO
Modulo: ICO Scanner / Filtros
Arquivo(s): `backend/src/services/analysis/icoService.js`
Causa: Se a inicialização das CEXs via CCXT falhasse, moedas de grande porte listadas (como BTC, PEPE) apareciam erroneamente no scanner de pré-vendas/low-caps.
Correção: Criado dicionário local estático `backend/src/data/cex_symbols_fallback.json` com os 300 maiores tickers para filtrar esses ativos em falhas.
Validação: Teste de unidade simulando falha de inicialização das CEXs e validando a filtragem usando fallback.
Links:
- [[ico_scanner]]
- [[ico_scanner_melhorias]]

## 2026-06-15 - Falha de paridade de case-sensitivity no batch check da GoPlus

Severidade: ALTO
Modulo: ICO Scanner / GoPlus API
Arquivo(s): `backend/src/services/analysis/icoService.js`
Causa: A busca de chaves usava `results[addr.toLowerCase()]`, que falhava se a API retornasse chaves em mixed-case.
Correcao: O lookup foi modificado para ser case-insensitive sobre o objeto de resultados.
Validacao: Adicionado teste de unidade focado que simula retorno de chave checksummed e valida o mapeamento.
Links:
- [[ico_scanner]]
- [[seguranca]]

## 2026-06-15 - Ausência de estorno de créditos em falha de scan-icos

Severidade: ALTO
Modulo: ICO Scanner / Créditos
Arquivo(s): `backend/src/routes/marketRoutes.js`
Causa: O endpoint `/scan-icos` cobrava créditos via middleware mas não passava `{ refundOnFailure: true }`.
Correcao: Middleware da rota atualizado com a flag de estorno em falhas HTTP.
Validacao: Teste de regressão do middleware de créditos rodado com sucesso.
Links:
- [[ico_scanner]]
- [[planos_e_creditos]]

## 2026-06-15 - Colisão de deduplicação de pré-vendas por prefixo curto de nome

Severidade: MEDIO
Modulo: ICO Scanner / Deduplicação
Arquivo(s): `backend/src/services/analysis/icoService.js`
Causa: A chave de deduplicação dependia de `${sym}-${nameHash}` usando apenas as 4 primeiras letras do nome do token.
Correcao: A deduplicação passou a cruzar o símbolo com o hostname do website oficial (`${sym}-web-${websiteHost}`), ou o nome limpo completo caso ausente.
Validacao: Teste de unidade focado validando isolamento de projetos homônimos com sites distintos.
Links:
- [[ico_scanner]]

## 2026-06-15 - Cache de fallback descartado em falhas gerais

Severidade: MEDIO
Modulo: ICO Scanner / Cache
Arquivo(s): `backend/src/services/analysis/icoService.js`
Causa: Se todas as APIs externas falhassem, o fluxo retornava `[]` e descartava o cache de 12h.
Correcao: O bloco `else` de falha de refresh passou a retornar `this.cache.data || []`.
Validacao: Teste de unidade validando retorno de cache estale sob falha simulada de rede.
Links:
- [[ico_scanner]]

## 2026-06-15 - Hold Scan nao cumpria funcao de descobrir projetos menores

Severidade: ALTO
Modulo: Analise Fundamentalista / Hold Scan

Causa:
- O universo era fixo e retornava principalmente projetos ja conhecidos.
- O ranking conservador de hold era usado como unica entrega, ocultando o funil de descoberta.
- Auditar muitos ativos profundamente em sequencia esgotava o limite publico do CoinGecko.

Correcao:
- Criado universo dinamico de discovery com pre-filtro de market cap, volume, turnover, supply, anti-FOMO e TVL.
- Criado radar inicial `preScreened` separado das descobertas auditadas.
- Auditoria profunda limitada a ate 6 projetos por rodada, com ritmo controlado e CoinGecko ID reutilizado.
- Stablecoins, wrapped/staked, tokens alavancados, ouro tokenizado e memes conhecidos sao excluidos antes da auditoria.

Validacao:
- Radar real trouxe 12 projetos menores; auditoria profunda concluiu 5/6 e promoveu LDO.
- Testes focados 16/16; suite completa frontend 7/7 e backend 241/241.

Links:
- [[analise_fundamentalista]]
- [[changelog]]

## 2026-06-15 - Varredura fundamentalista podia mostrar zero e esconder projetos relevantes

Severidade: ALTO
Modulo: Analise Fundamentalista / Hold Scan

Causa:
- A rodada padrao analisava apenas os primeiros 12 ativos de uma lista iniciada por projetos discovery.
- Projetos core como BTC, ETH, SOL, BNB e AVAX ficavam fora da rodada.
- Todo ativo ainda nao aprovado pelo filtro conservador desaparecia da interface, mesmo quando era relevante para pesquisa.

Correcao:
- Universo inicial reorganizado de forma balanceada.
- Criada `researchWatchlist` para exibir separadamente projetos relevantes ainda nao aprovados.
- `AVOID`, contrato critico e risco extremo continuam excluidos.
- Interface passou a explicar que zero aprovados nao equivale a zero moedas boas.

Validacao:
- Varredura real v3 retornou 5 aprovados e 1 projeto para aprofundar.
- Testes focados 14/14; suite completa frontend 7/7 e backend 239/239.

Links:
- [[analise_fundamentalista]]
- [[changelog]]

## 2026-06-14 - Fundamentalista misturava tokens e ignorava risco/confianca

Severidade: CRITICO
Modulo: Analise Fundamentalista / Hold Scan / Creditos

Causa:
- CoinGecko e DexScreener eram consultados por simbolo sem correspondencia obrigatoria de contrato.
- Hold Assessment usava principalmente Fundamental Score e percentuais fixos de carteira.
- Qualidade visual podia permanecer media com Data Confidence muito baixa.

Correcao:
- Simbolos ambiguos sao recusados; CoinGecko ID explicito permite desambiguacao.
- Pares DEX exigem contrato e blockchain correspondentes.
- Risk Score extremo, dados insuficientes e identidade limitada bloqueiam elegibilidade.
- Percentuais de carteira foram removidos.
- Ranking nao usa bonus discovery e exclui ativos nao elegiveis.
- Falhas HTTP fundamentalistas estornam creditos.

Validacao:
- Testes focados de identidade, politica, ranking, IA e estorno passaram.
- `CAT` e `PAY` foram recusados como ambiguos.
- `simon-s-cat` usou somente o contrato BSC canonico no teste real.
- Suite completa (frontend 7/7 e backend 237/237), TypeScript e build aprovados.

Links:
- [[analise_fundamentalista]]
- [[planos_e_creditos]]

## 2026-06-12 - RR, spread, print e modal manual corrigidos na auditoria de Sinais

Severidade: ALTO
Modulo: Motor de analise / Scanner / Print / Analise manual
Arquivos:
- `backend/src/services/analysis/smartMoney.js`
- `backend/src/services/analysis/geminiService.js`
- `backend/src/services/exchange.js`
- `backend/src/services/scanner/prefilter.js`
- `src/components/ManualAnalysisModal.tsx`

Causa:
- Plano de risco ausente era convertido em zero e penalizava RR.
- A resposta visual nao possuia contrato estrito de visibilidade.
- Scanner nao rejeitava spread alto.
- Modal manual mostrava confianca, tempos e `op/s` fabricados.

Correcao:
- Ausencia de `riskPlanQuality` diferenciada de nota zero.
- Print remove niveis e indicadores nao confirmados, ignora ativo/timeframe inventados e rebaixa contratos/direcoes conflitantes para `AGUARDAR`.
- Spread propagado pela exchange, filtrado no prefilter e impedido de retornar pelo fallback do full scan.
- Modal manual rotula progresso como ilustrativo, mostra estado real dos dados e encerra quando a resposta real chega.
- A normalizacao dos coeficientes direcionais foi revertida por falta de replay A/B e registrada como risco aberto.

Validacao:
- `npm.cmd test`: 5/5 frontend e 207/207 backend.
- Testes focados de print/scanner: executados com sucesso.
- `npm.cmd run build`.
- Cinco fixtures visuais reproduziveis.

Links:
- [[auditoria_sinais_2026_06_12]]
- [[motor_de_analise]]
- [[varredura_automatica]]
- [[analise_manual]]

## 2026-06-10 - Auditoria do Radar contava MFE como lucro em sinais expirados

Severidade: ALTO
Modulo: Radar Nexus / Avaliador Periodico / Backtest
Arquivos:
- `backend/src/services/sharedEvaluator.js`
- `backend/src/services/periodicEvaluator.js`
- `src/components/RadarAuditPanel.tsx`

Causa:
- `evaluateFrozenPlan` retornava `pnlR = maxFavorableR` para sinais `EXPIRED` quando o preco andava pelo menos 0.5R a favor.
- Isso misturava MFE/potencial com lucro realizado.
- Relatorios podiam parecer menos ruins ou ate positivos mesmo sem TP/saida realizada.

Correcao:
- `EXPIRED` sem TP agora vale `0R` realizado.
- `potentialPnlR`/MFE fica separado.
- Agregacao do relatorio recalcula PnL realizado de forma conservadora para proteger dados antigos.
- Painel de auditoria mostra PnL real separado de MFE potencial e adiciona corte por origem do sinal.

Validacao:
- `node --check backend/src/services/sharedEvaluator.js`
- `node --check backend/src/services/periodicEvaluator.js`
- `npm.cmd run build`
- Relatorio de 2026-06-10 regenerado a partir do `signal_journal.json`.

Links:
- [[varredura_automatica]]
- [[backtest]]
- [[regras_nexus]]

## 2026-06-08 - Detalhe da moeda quebrava ao abrir resultado parcial do Radar

Severidade: ALTO
Modulo: Frontend / Radar / Detalhe da moeda
Arquivos:
- `src/components/CoinDetailView.tsx`
- `src/lib/crypto-data.ts`

Causa:
- Alguns resultados do Radar/Autoscan podem chegar como observacao parcial, sem todos os arrays de uma analise manual completa.
- `CoinDetailView` chamava `.map()` diretamente em campos como alertas, score breakdown, indicadores, motivos filtrados e listas tecnicas.
- `normalizeCryptoAsset` fazia merge raso; um objeto parcial de `signalJustification`, `decisionFilter` ou `detailedAnalysis` substituia o default inteiro.

Correcao:
- Adicionados arrays seguros no `CoinDetailView`.
- Substituidos `.map()` sensiveis por listas normalizadas.
- `normalizeCryptoAsset` agora faz merge profundo de blocos parciais e preserva arrays default.

Validacao:
- `npm.cmd run build`

Links:
- [[varredura_automatica]]
- [[changelog]]

## 2026-06-07 - Autoscan HTTP ficava preso em 88 por varredura completa bloqueante

Severidade: ALTO
Modulo: Autoscan / Scanner / Frontend
Arquivos:
- `backend/src/controllers/marketController.js`
- `backend/server.js`
- `src/pages/Index.tsx`

Causa:
- O frontend simulava progresso local ate 88% enquanto aguardava a resposta HTTP.
- A rota HTTP chamava `runRotatingScanner` com `scanScope: full`, que pode demorar muito porque roda uma varredura profunda completa antes de responder.
- Como HTTP nao emite `SCAN_UPDATE`, o usuario via a tela parada em 88%.

Correcao:
- `/api/market/scan` passou a usar `fast_discovery` por padrao.
- Admin com WebSocket conectado volta a usar `START_SCAN` via WS para receber progresso real.
- O backend WS passou a respeitar `scanScope` recebido em vez de forçar sempre `full`.
- Publico continua HTTP autenticado porque `START_SCAN`/`STOP_SCAN` sao comandos admin-only.

Validacao:
- `node --check backend/src/controllers/marketController.js`
- `node --check backend/server.js`
- `npm.cmd run build`

Links:
- [[varredura_automatica]]
- [[regras_nexus]]

## 2026-06-07 - Autoscan publico parecia vazio quando havia candidatos em observacao

Severidade: ALTO
Modulo: Autoscan / Radar / Produto
Arquivos:
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/controllers/marketController.js`
- `src/pages/Index.tsx`
- `src/components/ScanProgressModal.tsx`

Causa:
- O scanner adicionava analises ao radar interno, mas a rota de varredura da tela so retornava `publishedSignals`.
- Quando nenhum ativo virava entrada pronta, o usuario recebia experiencia de "nenhuma oportunidade", mesmo existindo candidatos com direcao provavel e gatilho pendente.
- A interface chamava tudo de "sinal", confundindo entrada pronta com radar/observacao.

Correcao:
- Criado fallback de candidatos `radarOnly` no scanner.
- Se `scanResults` estiver vazio, a resposta retorna ate 12 melhores candidatos de observacao ranqueados por score, scout, discovery lane, stage e volume.
- Candidatos de observacao voltam com `signalStage: WATCHING`, `signal: Aguardar`, `isExecutable: false` e `RADAR_ONLY_NOT_ENTRY_READY`.
- `/api/market/scan` agora expõe `displayed`, `radarOnly` e `radarCandidates`.
- Frontend troca o texto para `Resultados do Radar` e informa `ativos em observacao`.

Validacao:
- `node --check backend/src/services/scanner/scannerV2.js`
- `node --check backend/src/controllers/marketController.js`
- `npm.cmd run build`
- `git diff --check`

Links:
- [[varredura_automatica]]
- [[regras_nexus]]

## 2026-06-07 - Autoscan de uma conta bloqueava por varredura de outra conta

Severidade: ALTO
Modulo: Autoscan / Scanner / SaaS
Arquivos:
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/controllers/marketController.js`
- `src/pages/Index.tsx`

Causa:
- A rota HTTP do Autoscan reutilizava o scanner rotativo global.
- Quando o scanner operacional ou outra chamada estava ativa, a resposta podia ser `running: true` com ultimos resultados, exibindo `0 sinais`.
- Isso fazia contas diferentes parecerem dependentes da mesma varredura.

Correcao:
- Adicionado modo `isolated` ao `runRotatingScanner`.
- `/api/market/scan` usa `isolated: true`.
- Resultados e rotacao do scan HTTP ficam locais da requisicao.
- Scan isolado nao usa `isScanning` global e nao emite progresso no WebSocket global.

Validacao:
- `node --check backend/src/services/scanner/scannerV2.js`
- `node --check backend/src/controllers/marketController.js`
- `npm.cmd run build`

Links:
- [[varredura_automatica]]
- [[regras_nexus]]

## 2026-06-07 - Onboarding aparecia novamente em logins posteriores

Severidade: MEDIO
Modulo: Auth / Onboarding / Produto
Arquivos:
- `backend/src/models/User.js`
- `backend/src/services/auth/index.js`
- `backend/src/controllers/authController.js`
- `backend/src/routes/authRoutes.js`
- `src/lib/auth-api.ts`
- `src/lib/auth.ts`
- `src/pages/Index.tsx`

Causa:
- O onboarding dependia principalmente de `localStorage`.
- Em novo navegador, limpeza de storage ou sincronizacao de perfil, o app podia abrir o guia novamente.

Correcao:
- Criado `settings.onboardingCompleted` no usuario.
- Criada rota `PATCH /api/auth/me/onboarding`.
- Concluir ou pular o onboarding grava no backend e atualiza o estado local.

Validacao:
- `node --check backend/src/services/auth/index.js`
- `node --check backend/src/controllers/authController.js`
- `npm.cmd run build`

Links:
- [[auth_login]]

## 2026-06-07 - Cancelamento do Autoscan disparava erro admin e resultado falso 0 analisados

Severidade: ALTO
Modulo: Autoscan / Frontend / Scanner
Arquivos:
- `backend/src/controllers/marketController.js`
- `src/lib/exchange-hub-api.ts`
- `src/pages/Index.tsx`

Causa:
- O Autoscan da tela misturava varredura de usuario com comando operacional por WebSocket.
- `STOP_SCAN` e comando operacional, portanto o backend podia responder com erro de permissao quando usado fora desse contexto.
- A rota HTTP retornava somente o array de sinais; quando nao havia sinal aprovado, a modal nao recebia estatisticas e exibia `0 analisados`.

Correcao:
- O botao de Autoscan da tela usa HTTP autenticado para qualquer conta.
- Cancelamento HTTP aborta a requisicao local e nao envia comando operacional.
- `forceRestart` no scan HTTP ficou desativado para a rota de usuario nao interromper varredura operacional.
- `/api/market/scan` retorna estatisticas reais do scanner junto com os resultados.
- A modal publica mostra progresso local e log final com ativos avaliados, candidatos, finalistas e sinais.

Validacao:
- `node --check backend/src/controllers/marketController.js`
- `npm.cmd run build`
- `git diff --check` nos arquivos alterados.

Links:
- [[varredura_automatica]]
- [[regras_nexus]]
- [[planos_e_creditos]]

## 2026-06-07 - Usuario publico conectado ao WebSocket nao iniciava varredura cobrada

Severidade: ALTO
Modulo: Varredura publica / SaaS / Creditos
Arquivos:
- `src/pages/Index.tsx`
- `src/components/FeatureCostBadge.tsx`
- `src/lib/feature-costs.ts`
- `src/context/AuthContext.tsx`
- `backend/src/routes/authRoutes.js`
- `backend/src/controllers/authController.js`
- `backend/src/services/auth/index.js`

Causa:
- A interface priorizava `START_SCAN` sempre que o WebSocket estava conectado.
- O backend corretamente restringe esse comando ao admin.
- Para usuario publico, a funcao retornava antes de executar a rota HTTP autenticada e cobrada.
- A interface tambem mostrava custos para admin e nao sincronizava saldo apos uso.

Correcao:
- Somente admin usa `START_SCAN` por WebSocket.
- Publico usa `/api/market/scan`, protegido por autenticacao e creditos.
- Custos foram centralizados e saldo passa a ser sincronizado por `/api/auth/me`.

Validacao:
- Build de producao concluido.
- Arquivos backend passaram em `node --check`.

Links:
- [[planos_e_creditos]]
- [[varredura_automatica]]
- [[auth_login]]

Modelo:

```md
## AAAA-MM-DD - Titulo

Severidade:
Modulo:
Arquivos:
Causa:
Correcao:
Validacao:
Links:
- nome_da_nota_relacionada
```

## 2026-06-05 - Tunel HTTP herdava API localhost do ambiente local

Severidade: MEDIO
Modulo: Frontend / Infraestrutura / Dev
Arquivos:
- `src/lib/exchange-hub-api.ts`

Causa:
- `VITE_API_URL=http://localhost:3001/api` tinha prioridade antes da deteccao de host de tunel. Ao abrir o app pelo celular, o navegador tentava chamar `localhost` no proprio celular em vez do backend no PC.

Correcao:
- Hosts de tunel/LAN passaram a ser resolvidos antes do override por `VITE_API_URL`.
- Hosts de tunel usam `/api` para passar pelo proxy do Vite.
- Adicionado suporte explicito a hosts contendo `xgrok`.

Validacao:
- `npx.cmd tsc --noEmit`

Links:
- [[infraestrutura]]

## 2026-06-05 - TEST automatico do Nexus apenas logava simulacao

Severidade: ALTO
Modulo: Nexus / Executor
Arquivos:
- `backend/src/services/binanceExecutor.js`
- `backend/src/services/exchange/PaperExchangeAdapter.js`
- `backend/src/tests/binanceExecutor.test.js`

Causa:
- Em modo TEST automatico, o executor retornava `mode: simulation` antes do funil real.

Correcao:
- TEST automatico passa pelo pipeline real usando PaperExchangeAdapter.
- PaperExchangeAdapter recebeu facade ccxt paper.

Validacao:
- `node --test --test-name-pattern "TEST automatic" backend/src/tests/binanceExecutor.test.js`
- `npm.cmd run build`

Links:
- [[regras_nexus]]
- [[nexus_execucao]]

## 2026-06-14 - Motor fabricava qualidade por relaxamento e fallbacks

Severidade: CRITICO
Modulo: Analise / Scanner / Score / Auto learner

Causa:
- Asset DNA podia reduzir threshold com amostra pequena.
- Stop/alvo matematicos podiam parecer tecnicos.
- Full scan podia forcar cobertura e ignorar cooldown.
- Auto learner nao exigia holdout cronologico isolado.

Correcao:
- DNA nunca reduz o minimo configurado e inclui stops no historico.
- Stop sem nivel tecnico e alvo sem estrutura bloqueiam execucao.
- `WATCHING` nao e publicado e full scan respeita cooldown.
- Auto learner inicia desligado e exige politica `chronological-holdout-v1`.

Validacao:
- Backend 221/221 testes.
- Frontend 7/7 testes.
- Build aprovado.
- Replays com `LOOKAHEAD=0`.
- Edge de 90 dias continua reprovado e permanece em [[bugs_abertos]].

Links:
- [[calibracao_motor_sinais_2026_06_14]]
- [[motor_de_analise]]
- [[varredura_automatica]]

## 2026-06-14 - Replay nao aplicava os bloqueios horarios de producao

Severidade: ALTO
Modulo: Backtest / Risk Guard

Causa:
- O Risk Guard bloqueava 11:00-13:00 UTC e 23:00-24:00 UTC em producao.
- O TradeSimulator nao aplicava essa politica durante o replay.

Correcao:
- Criada politica horaria compartilhada em `operationalRiskPolicy.js`.
- Risk Guard e TradeSimulator usam a mesma fonte.
- O relatorio de replay registra `blockedUtcHours`.

Validacao:
- Testes focados de Risk Guard e TradeSimulator passaram.
- Replay 90d com `sampleStep=1` registrou os bloqueios e manteve `LOOKAHEAD=0`.

Links:
- [[calibracao_motor_sinais_2026_06_14]]
- [[backtest]]

## 2026-06-07 - Trigger Spot publico sufocava reavaliacao Futures admin

Severidade: CRITICO
Modulo: Nexus / Radar / Scheduler
Arquivos:
- `backend/src/services/scanner/radarService.js`
- `backend/src/services/schedulerService.js`

Causa:
- Spot e Futures compartilham o lock do Trigger Engine para evitar sobrecarga.
- O Spot publico rodava a cada aproximadamente 75 segundos, analisava 10 ativos e frequentemente ocupava o lock quando o ciclo Futures iniciava.
- Como Spot publico nao executa ordem real, esse custo prejudicava justamente o fluxo Futures admin executavel.

Correcao:
- Spot publico agora reavalia no maximo 3 ativos a cada 5 minutos.
- Futures admin permanece em ciclo de 60 segundos e ate 10 ativos.

Validacao:
- Apos reinicio, o log confirmou novo ciclo Futures com 10 ativos e nova configuracao Spot.

Links:
- [[nexus_execucao]]
- [[regras_nexus]]
- [[backtest]]

## 2026-06-06 - Entrada, stop e alvos de memecoins perdiam digitos

Severidade: ALTO
Modulo: Analise grafica / Radar / Live Pro
Arquivos:
- `src/lib/price-format.ts`
- `src/components/TradingChart.tsx`
- `src/modules/ChartRenderer.tsx`
- `backend/src/services/analysis/patternChartRenderer.js`
- `backend/src/services/analysis/visualReplayGenerator.js`

Causa:
- Formatadores locais usavam no maximo seis casas decimais e os graficos nao configuravam `minMove` dinamico.
- Um preco como BONK `0.00004196` era exibido como `0.000042` ou aproximadamente `0.00004`.

Correcao:
- Criada precisao dinamica compartilhada no frontend e backend.
- Eixos, cards, Radar, monitor e imagens geradas agora preservam os digitos relevantes.

Validacao:
- Teste automatizado confirma exibicao de `0.00004196`, `0.00004082` e `0.00004310`.
- Build de producao concluido.

Links:
- [[analise_manual]]
- [[varredura_automatica]]

## 2026-06-07 - Quality Gate impedia scouts de chegar ao Hybrid Trigger

Severidade: CRITICO
Modulo: Nexus / Radar / Execucao
Arquivos:
- `backend/src/services/scanner/opportunityQualityRanker.js`
- `backend/src/services/scanner/radarService.js`
- `backend/src/tests/opportunityQualityRanker.test.js`

Causa:
- O Execution Watcher criava planos `SCOUT`, mas `applyQualityToPlan()` removia `scoutReady` e convertia o plano para `WATCH` sempre que a qualidade nao era `SINAL_FORTE`.
- O Hybrid Trigger exige `scoutReady` para confirmar uma entrada pequena. O plano era anulado antes de chegar nessa etapa.
- Depois da confirmacao, o Radar aplicava novamente a regra estrita de entrada `FULL`, bloqueando tambem scouts confirmados.

Correcao:
- Criado gate de qualidade separado por modo.
- `FULL` permanece estrito.
- `SCOUT` exige `SETUP_BOM+`, zero hard blockers, niveis validos e RR minimo de `1.0`.

Validacao:
- 40 testes de Quality Ranker, Execution Watcher e Hybrid Trigger passaram.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
## 2026-06-15 - Auditar parecia retornar silenciosamente ao radar fundamental

Severidade: MEDIA
Modulo: Analise Fundamentalista / Hold Scan
Arquivos:
- `src/components/FundamentalAnalysis.tsx`
- `src/lib/fundamental-api.ts`
- `backend/src/services/fundamentalService.js`

Causa:
- O clique limpava o resultado antes da resposta e uma falha renderizava novamente a lista sem contexto.
- Resultados auditados eram reabertos pelo simbolo, que pode ser ambiguo.
- Elegibilidade fundamental e momento de compra eram apresentados como uma unica conclusao.

Correcao:
- O radar permanece visivel com progresso e erro contextual durante auditoria iniciada pela lista.
- Itens auditados carregam e usam o CoinGecko ID canonico.
- Criado `holdTiming` separado da tese fundamental.
- Linguagem de risco muito elevado deixou de afirmar `Nao elegivel: risco extremo`.

Validacao:
- Testes focados fundamentalistas e de credito: 20/20.
- Suite completa: frontend 7/7 e backend 245/245.
- TypeScript e build aprovados.

Links:
- [[analise_fundamentalista]]
- [[decisoes_importantes]]
- [[changelog]]

## 2026-06-15 - Analise auditada nao permitia voltar para moedas encontradas

Severidade: MEDIA
Modulo: Analise Fundamentalista / Hold Scan
Arquivo:
- `src/components/FundamentalAnalysis.tsx`

Causa:
- Depois que uma auditoria aberta pelo radar concluia, a interface substituia a lista pela analise completa sem preservar uma acao de retorno.

Correcao:
- Analises originadas no radar agora exibem `Voltar para moedas encontradas`.
- O retorno reutiliza o resultado da varredura que ja esta em memoria e restaura a posicao aproximada anterior, sem executar nova busca ou consumir novos creditos.

Validacao:
- TypeScript e build aprovados.

Links:
- [[analise_fundamentalista]]
- [[changelog]]

## 2026-06-18 - Avaliador periodico usava janela sem fechamento explicito

Severidade: MEDIO
Modulo: Radar / Avaliador Periodico / Backtest
Arquivos:
- `backend/src/services/periodicEvaluator.js`
- `backend/src/tests/periodicEvaluator.test.js`

Correcao:
- Candles posteriores ao instante de avaliacao e o candle 15m ainda aberto sao removidos.
- As janelas de avaliacao usam o horario de fechamento, nao o horario de abertura do candle.

Validacao:
- Testes deterministas cobrem exclusao do candle aberto e limites por fechamento.

## 2026-06-18 - Batch do avaliador podia apagar eventos novos do journal

Severidade: ALTO
Modulo: Radar / Avaliador Periodico / Signal Journal
Arquivos:
- `backend/src/services/signalJournal.js`
- `backend/src/services/periodicEvaluator.js`
- `backend/src/tests/signalJournal.test.js`

Correcao:
- Tese, plano, sinal, evento e ordem receberam IDs estaveis.
- Antes de salvar o batch, o journal atual e recarregado e mesclado por ID com as avaliacoes processadas.

Validacao:
- Teste concorrente prova que um evento anexado durante o batch e preservado.

## 2026-06-18 - WAIT_PULLBACK podia ficar fora da fila regular

Severidade: CRITICO
Modulo: Nexus / Radar / Watcher
Arquivos:
- `backend/src/services/scanner/radarQueuePolicy.js`
- `backend/src/services/scanner/radarService.js`
- `backend/src/tests/radarQueuePolicy.test.js`

Correcao:
- A fila reserva 20% da capacidade, com minimo de um slot quando houver pelo menos quatro, para reavaliar o `WAIT_PULLBACK` mais antigo.
- Filas pequenas preservam a unica entrada prioritaria em vez de desloca-la.

Validacao:
- Testes cobrem reserva para espera antiga e protecao da prioridade em fila pequena.

Links:
- [[varredura_automatica]]
- [[backtest]]
- [[changelog]]

## 2026-06-18 - TradingChart quebrava durante a montagem

Severidade: ALTO
Modulo: Live Pro / TradingChart
Arquivo:
- `src/components/TradingChart.tsx`

Causa:
- `pointFromMouseEvent` acessava `getSnapPoint` na lista de dependencias antes da inicializacao da `const`.

Correcao:
- A declaracao de `getSnapPoint` foi movida para antes do callback consumidor.

Validacao:
- `npm run build` aprovado.

Links:
- [[live_pro]]
- [[changelog]]
# 2026-06-19 - Feed Futures preso em `EM ANÁLISE`

- **Sintoma:** a aba Sinais exibia carregamento quase permanente mesmo depois de ciclos concluídos.
- **Causa:** `getAutoSignals` convertia o status do snapshot em `SCANNING` quando qualquer job compartilhado usava o Scanner V2. Descoberta rápida, Radar e Autoscan WhatsApp mantinham essa condição ativa durante grande parte do tempo.
- **Correção:** preservar o status do snapshot e expor a atividade de atualização em `refreshing`, sem ocultar o último resultado concluído.

## 2026-06-26 - Backend quebrado por marcadores de conflito

Severidade: CRITICO
Modulo: Smart Money / Scanner / Ranking / Backtest
Arquivos:
- `backend/src/services/analysis/smartMoney.js`
- `backend/src/services/analysis/scanningService.js`
- `backend/src/services/scanner/ranking.js`
- `backend/src/services/simulation/backtestEngine.js`

Correcao:
- Removidos marcadores `<<<<<<<`, `=======` e `>>>>>>>` que impediam o Node de carregar o backend.
- Preservada a logica mais restritiva do Smart Money: score calibrado, bloqueios de qualidade, validacao de RR flexivel e `NO_TRADE` para hard blockers.
- `BacktestEngine` passou a ser wrapper compativel de `BacktestEngineReal`, evitando import legado removido.

Validacao:
- `node --check` aprovado nos quatro arquivos.
- `npm run build` aprovado.
- Testes de Sinais Automaticos e Auditoria Autoscan aprovados; falhas restantes observadas apenas em testes do `binanceExecutor` por adapter Binance nao registrado no ambiente.

## 2026-10-04 - Probe HTTPS do launcher Titan encerrava Node abruptamente

Severidade: ALTO
Status: RESOLVIDO
Modulo: Infraestrutura / Quick Tunnel / Telegram

Causa:
- O teste público iniciado via Node executava `process.exit()` imediatamente após `fetch()` retornar headers. No Windows, o socket ainda encerrando gerava `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)`; o launcher entrava em `degraded` e não alcançava o envio do Telegram.

Correção:
- `scripts/start-online-titan.ps1` agora consome o corpo da resposta e atribui `process.exitCode`, deixando o event loop fechar os handles normalmente.

Validação:
- Parser PowerShell: 0 erros; `git diff --check`: aprovado.
- Build Vite: 2.664 módulos transformados, concluído; avisos existentes de Browserslist antigo e chunks grandes.
- URL nova validada: frontend HTTP 200 e health da API HTTP 200 com `ready=true`/`success=true`.
- O launcher registrou `online` e `[TELEGRAM] Link enviado para o celular.`; nenhum token foi exibido.
- Backend PID 20080 foi reutilizado; não houve restart nem execução de ordem nesta tarefa.

Limite: o endereço `trycloudflare.com` permanece temporário; deploy estável/Render não foi realizado.

Links: [[deploy_ngrok_render]], [[infraestrutura]], [[changelog]].
