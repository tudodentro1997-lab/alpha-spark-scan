# Analise Fundamentalista

Nota operacional da aba Fundamentalista e da varredura de candidatos para estudo de hold.

## Fonte De Verdade

- Motor central: `backend/src/services/fundamentalService.js`.
- Adapter frontend: `src/lib/fundamental-api.ts`.
- Interface: `src/components/FundamentalAnalysis.tsx`.
- Rotas pagas: `GET /api/market/fundamental` e `GET /api/market/fundamental-scan`.

## Identidade Canonica

- Simbolos conhecidos usam aliases curados para CoinGecko ID.
- Simbolos ambiguos retornam `AMBIGUOUS_ASSET`; nunca escolher silenciosamente o primeiro resultado.
- O usuario pode desambiguar informando um CoinGecko ID explicito com hifen.
- Liquidez DexScreener somente entra quando contrato e blockchain correspondem ao CoinGecko.
- Ativos nativos sem contrato somente usam DEX quando existe regra explicita de rede nativa.

## Politica De Elegibilidade

O Fundamental Score nao autoriza hold sozinho.

- Contrato critico: `AVOID`.
- Data Confidence abaixo de 50, identidade limitada ou qualidade insuficiente: `INSUFFICIENT_DATA`.
- Risk Score a partir de 75: `AVOID`.
- Risk Score a partir de 50 ou memecoin: `HIGH_RISK_OBSERVE`.
- A interface deve explicar riscos sem usar linguagem contraditoria como `Nao elegivel: risco extremo` para um projeto apresentado como descoberta de pesquisa.
- Candidato para estudo exige score a partir de 70, risco abaixo de 40, Data Confidence a partir de 70 e qualidade alta/media.
- O sistema nao recomenda percentual de carteira.
- O score permanece `heuristic_unvalidated`; nao e previsao comprovada de retorno.

## Momento De Entrada Para Hold

- Qualidade fundamental e momento de compra sao decisoes separadas.
- `holdTiming` usa variacao de 24h, 7d e 30d para dar contexto simples de preco; nao e sinal tecnico de entrada.
- Alta esticada retorna `WAIT_PULLBACK`: esperar correcao ou reteste.
- Queda forte retorna `WAIT_STABILIZATION`: nao comprar apenas porque caiu.
- Correcao relevante sem queda livre retorna `ACCUMULATION_WATCH`: observar acumulacao, sem afirmar fundo.
- Risco estrutural bloqueado retorna `NOT_APPLICABLE`: preco barato nao corrige tese fundamental ruim.
- Toda orientacao informa que analise grafica ainda e necessaria.

## Varredura

- Ranking combina score fundamental, penalidade de risco e penalidade por falta de dados.
- O radar fundamental e compartilhado e cacheado para evitar repetir chamadas externas caras para cada usuario.
- Nao existe bonus arbitrario para ativos discovery.
- O modo padrao e `dynamic_discovery`: busca projetos menores dinamicamente no CoinGecko e cruza evidencia de produto/TVL no DefiLlama.
- Pre-selecao aceita market cap aproximado entre US$ 25 milhoes e US$ 3 bilhoes, volume minimo, turnover saudavel e ausencia de esticamento extremo em 7/30 dias.
- Stablecoins, wrapped/staked, tokens alavancados, ativos lastreados em ouro e memecoins conhecidas sao excluidos antes da auditoria profunda.
- `preScreened` mostra o radar inicial com ate 12 projetos. Esses ativos ainda nao passaram por toda a auditoria fundamental.
- Para respeitar rate limit publico, ate 6 projetos por rodada recebem auditoria profunda.
- `discoveries` contem somente projetos menores que passaram por identidade, fundamento minimo, risco abaixo de 65, Data Confidence minima e ausencia de contrato critico/memecoin.
- `results` contem somente `RESEARCH_CANDIDATE` e `OBSERVE`, aprovados pelo filtro conservador.
- `researchWatchlist` mostra separadamente projetos relevantes que ainda precisam de dados, revisao ou possuem risco alto.
- `AVOID`, contrato critico, risco extremo e projetos fracos continuam fora da watchlist.
- Zero aprovados nao significa zero projetos relevantes; a interface deve explicar essa diferenca.
- Ativos realmente excluidos ficam registrados com elegibilidade, risco e Data Confidence.
- Itens auditados carregam `coinGeckoId` canonico para que o botao de auditoria nao dependa de simbolo ambiguo.
- Durante uma auditoria iniciada pelo radar, a lista permanece visivel com progresso e erro contextual; falha de fonte nao pode parecer um clique ignorado.
- Uma analise aberta pelo radar exibe `Voltar para moedas encontradas`; o retorno reutiliza a varredura em memoria, restaura a posicao aproximada da lista e nao consome novos creditos.
- Cobertura parcial deve ser informada.
- Se a maioria dos ativos falhar nas fontes publicas, a rota retorna erro e os creditos devem ser estornados.

## Minha Lista De Hold

- Cada usuario autenticado possui uma lista pessoal persistida por `uid` no MongoDB.
- Fonte de verdade: modelo `UserHoldAsset` e rotas autenticadas `/api/hold-list`.
- A chave unica e `uid + coinGeckoId`; simbolo isolado nunca identifica um ativo salvo.
- Salvar, listar e remover ativos nao consome creditos.
- A lista guarda snapshot informativo do momento em que o ativo foi salvo: preco, score, risco, recomendacao e timing.
- O snapshot nao e atualizado silenciosamente e nao representa uma recomendacao permanente.
- O usuario pode salvar/remover projetos pelo radar ou pela analise completa.
- Abrir um ativo da lista executa uma nova auditoria, sujeita ao custo normal da analise fundamental.

## Validacao 2026-06-15

- A versao `fundamental-hold-scan-v4-discovery` foi validada em mercado real.
- Radar inicial retornou 12 projetos menores, incluindo `CVX`, `RUNE`, `LDO`, `JST`, `POL`, `EIGEN`, `STRK` e `PENDLE`.
- Auditoria profunda tentou 6 projetos, concluiu 5 e promoveu `LDO` como descoberta auditada.
- `LDO` apresentou market cap emergente, Fundamental Score 67, Risk Score 20 e Data Confidence 80 na rodada observada.
- `EIGEN` falhou por rate limit e nao foi promovido.
- O filtro de seguranca nao foi afrouxado; projetos pre-selecionados ficam claramente separados dos auditados.
- Nenhum resultado pode afirmar que um projeto vai explodir; descoberta significa apenas prioridade para pesquisa.

## IA

- Gemini pode somente redigir resumo, riscos e oportunidades.
- Equipe, vesting, score, risco e elegibilidade continuam determinados por regras do backend.
- Texto de IA e sanitizado e limitado antes de chegar a interface.

## Creditos

- Analise individual custa 15 creditos.
- Varredura custa 25 creditos.
- As rotas fundamentalistas usam `refundOnFailure`; respostas HTTP de erro disparam estorno da mesma composicao de creditos consumida.

## Testes

- `backend/src/tests/fundamentalService.test.js`
- `backend/src/tests/saasCreditMiddleware.test.js`

Casos obrigatorios:

- Simbolo ambiguo recusado.
- CoinGecko ID explicito aceito.
- Contrato/rede diferente descartados.
- Risco extremo bloqueia elegibilidade.
- Linguagem de risco elevado nao contradiz a descoberta para pesquisa.
- Alta esticada pede correcao/reteste.
- Queda forte pede estabilizacao.
- Correcao relevante nao e tratada como fundo confirmado.
- Contrato critico nao recebe sugestao de timing.
- Resultado auditado preserva CoinGecko ID canonico.
- Lista pessoal isola leitura, escrita e remocao pelo `uid`.
- Dados insuficientes bloqueiam elegibilidade.
- Ranking exclui ativos nao elegiveis.
- Falha majoritaria da varredura retorna erro.
- Falha HTTP fundamentalista estorna creditos.

## Riscos Restantes

- CoinGecko publico pode aplicar rate limit e produzir cobertura parcial.
- Pesos do Fundamental Score ainda nao foram calibrados contra snapshots historicos e resultados futuros.
- Fontes estimadas de equipe, holders e vesting continuam exigindo verificacao manual.

Links:
- [[memoria_principal]]
- [[planos_e_creditos]]
- [[api_exchanges]]
- [[seguranca]]
