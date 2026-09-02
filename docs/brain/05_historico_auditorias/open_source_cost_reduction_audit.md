# Auditoria de reducao de custo e resiliencia open-source

Data: 2026-09-01  
Escopo: backend Node.js em `backend/src`, sem alterar o motor deterministico de sinais.

## Resultado executivo

### IMPLEMENTAR AGORA

- `AIProviderRouter`, com `gemini`, `ollama` opcional e fallback heuristico já existente.
- `OllamaProvider` apenas para texto interpretativo, com timeout, limite de prompt, circuito simples, `stream: false` e `keep_alive: 0`. Nenhum modelo é baixado ou carregado automaticamente.
- `CoinPaprikaProvider` como fallback de baixa confiança para resolver identidade e dados básicos quando o CoinGecko não responde ou não retorna resultado.
- Métricas de requests, sucesso, erros, timeout, 429, latência, cache e fallback no núcleo de dados fundamentalistas e de IA.
- `GET /api/system/provider-metrics`, protegido por `adminLimiter` e `requireAdmin`.

### IMPLEMENTAR DEPOIS

- Scrapling em serviço Python separado (`andros-scraper`), atrás de feature flag e adapter Node. O repositório atual não possui o processo Python, contrato HTTP interno, testes de parser ou política de coleta aprovados para ICODrops. Apify permanece como fonte opcional até existir validação de paridade, custo e termos de uso.
- Instrumentação de métricas nos módulos legados que fazem `axios` diretamente (partes de ICO, macro e notícias). O núcleo novo já possui métricas; a cobertura legada deve ser ampliada sem reescrita ampla.
- Múltiplos providers de mercado além de CoinPaprika, após matriz de contrato, licenciamento, rate limit e qualidade por campo.

### NÃO IMPLEMENTAR

- Instalação de `public-apis`, `free-for-dev`, `sindresorhus/awesome` ou `awesome-mcp-servers`: são catálogos, não dependências de runtime.
- MCP no runtime público. O uso futuro fica restrito a desenvolvimento, logs, documentação e testes autenticados, sem segredos financeiros.
- Langflow no runtime: adicionaria outro grafo/orquestrador, estado operacional e possível segunda fonte de verdade.
- Scrapling dentro do processo Node, bypass de anti-bot ou coleta de conteúdo privado/autenticado.
- Alterações em score, indicadores, sinais, entrada, TP/SL, Risk Guard, Nexus Radar ou regras de execução.

## Inventário confirmado no código

| Serviço | Local principal / endpoint | Finalidade | Chave/custo | Cache, timeout e falha observados |
|---|---|---|---|---|
| CoinGecko | `fundamentalService.js`: `/search`, `/coins/{id}`, `market_chart`, `/simple/price`, `/coins/markets`; `icoService.js` e `macroService.js` | identidade, perfil, preço, histórico, market cap, descoberta e macro | chave não obrigatória no código; plano/rate limit dependem do ambiente | caches em memória de minutos/horas; `fetchJson` tem timeout e retry único de 429; antes do patch, a análise fundamental podia falhar sem detalhe |
| CoinPaprika | `icoService.js`: `/v1/coins`; novo `external/marketDataProvider.js`: `/v1/search`, `/v1/coins/{id}`, `/v1/tickers/{id}` | descoberta ICO existente e novo fallback de identidade/dados básicos | sem chave no adapter; limites devem ser tratados como orçamento, pois variam por plano/documentação | cache compacto; timeout/retry herdados do `fetchJson`; fallback é marcado como `fallbackUsed: true` e `isEstimated: true` |
| DexScreener | `fundamentalService.js` `/latest/dex/search`; `icoService.js` perfis/tokens | pares, liquidez e descoberta DEX | público; sem chave no código | chamadas opcionais, resultado parcial quando indisponível |
| GeckoTerminal | `icoService.js` `/api/v2/networks/new_pools` | pools novos | público no código | usado em `Promise.allSettled`; resultado parcial |
| Binance público | `fundamentalService.js` `fapi.binance.com/fapi/v1` (OI/funding); macro e backtests | derivativos, funding, candles e contexto | endpoints públicos; CCXT também pode usar credenciais em execução | timeouts por chamada e resultados nulos/parciais; não substituído |
| Binance/Bybit/OKX via CCXT | `exchange.js`, adapters e `binanceExecutor.js` | cotação, candles, ordens, posições e execução | credenciais de usuário/conta; custo e limites da exchange | saúde/reconciliação próprias; fora do escopo de fallback de dados públicos |
| GoPlus | `fundamentalService.js` e `icoService.js` `/api/v1/token_security/{chain}` | segurança de contrato, holders e concentração | chave não usada no trecho confirmado; disponibilidade/rate limit externo | timeout 8–12s e retorno nulo; nunca substituído por IA |
| DeFiLlama | `fundamentalService.js` `/protocols`, `/summary/{type}/{slug}`; `icoService.js` `/raises` | TVL, fees, receita e funding | público no código | cache de protocolos lento; retorno conservador quando não há match |
| DropsTab | `fundamentalService.js` `public-api.dropstab.com/api/v1` | unlock/vesting | fonte opcional, sem chave no trecho confirmado | cache de horas; falha gera ausência explícita |
| CryptoRank / Foundico / Apify-ICODrops | `icoService.js` | ICO, funding e coleta ICODrops | CryptoRank/Foundico/Apify usam variáveis de ambiente; custo depende das contas | timeout, `Promise.allSettled`, cache global/stale e resultado parcial; Apify não foi removido |
| Alternative.me, CoinMarketCap e Yahoo Finance | `macroService.js`, adapter Yahoo | fear/greed, macro, índices e dólar | CMC pode exigir chave; Alternative/Yahoo públicos conforme endpoint | fallbacks macro existentes; não duplicados nesta tarefa |
| Notícias/RSS/CryptoCompare | `newsService.js` | notícias e contexto | RSS público; CryptoCompare endpoint público | cache e tolerância por fonte; sumarização IA ainda não foi ligada a Ollama |
| Gemini | `analysis/geminiService.js`, chamado pelo motor e screenshot | explicação narrativa e análise visual | `GEMINI_API_KEY`; custo/rate limit do provedor | fallback textual/heurístico existente; agora acessado pelo adapter de IA |
| MongoDB, Firebase, Stripe e Gmail | `config`, modelos, auth e serviços de cobrança | persistência, autenticação, cobrança e e-mail | credenciais obrigatórias/opcionais conforme serviço | não são fontes substituíveis por catálogos gratuitos |
| Hyperliquid | `WhaleRadarService.js` | fonte contextual de radar de baleias | endpoint público; sem carteira pré-configurada confirmada | não influencia automaticamente LONG/SHORT; não alterado |

Integrações encontradas apenas no legado `server/` não foram promovidas para o backend de produção. A fonte de verdade de análise continua `backend/src/services/analysis/index.js` e o backend produtivo continua `backend/src`.

## Matriz de candidatos avaliados

| Fonte/candidato | Dados | Gratuito / chave | Termos, limite e confiabilidade | Decisão |
|---|---|---|---|---|
| CoinPaprika | busca, identidade, preço, cap, supply básico | plano público sem chave no adapter; limite depende do plano | documentação oficial; campos não cobrem toda a riqueza do CoinGecko; latência pública variável | **Integrado como fallback restrito** |
| Mempool.space | dados on-chain de Bitcoin | API pública; chave não necessária para uso básico | fair-use e foco Bitcoin; redundante para a análise altcoin atual | Depois, para módulo macro/on-chain específico |
| Binance public API | preço, funding, OI e candles | pública para endpoints usados | já é fonte oficial usada; duplicação não gera benefício | Mantido, sem novo adapter |
| DeFiLlama | TVL, fees, revenue, raises | pública nos endpoints usados | excelente para DeFi, mas não é identidade universal de token | Mantido |
| Alternative.me | fear & greed | público no endpoint usado | agregado de sentimento, não sinal de entrada | Mantido |
| Serviços de notícias/RSS | notícias e releases | RSS geralmente sem chave; APIs comerciais têm limites/termos próprios | qualidade varia por veículo; precisa deduplicação e atribuição | Mantidos; sumarização Ollama é futura |
| Free-for-dev / public-apis | catálogos de serviços | não são providers | não garantem contrato, disponibilidade, licença comercial ou rate limit | Não instalar |
| awesome-mcp-servers | ferramentas de desenvolvimento | catálogo de servidores MCP | cada servidor tem riscos, permissões e credenciais próprios | Apenas pesquisa de ferramentas internas |

CoinPaprika é a única adição porque resolve uma lacuna concreta: o caminho de identidade fundamentalista dependia do resultado de busca/detalhe do CoinGecko. O fallback não tenta reconstruir histórico, contratos, auditoria, score ou decisão operacional.

## Arquitetura antes e depois

Antes:

```text
analyze -> findCoinId/fetchCoinDetail CoinGecko -> enriquecimentos opcionais -> motor deterministico
                                      \-> Gemini direto para auditoria narrativa
ICO -> varias fontes + cache/stale fallback -> resultado parcial
```

Depois:

```text
analyze -> cache
        -> CoinGecko
        -> CoinPaprika somente se busca/detalhe CG falhar
        -> enriquecimentos opcionais -> mesmo motor deterministico

texto interpretativo -> AIProviderRouter -> Ollama opcional -> Gemini -> heuristica existente
imagem -> GeminiProvider (contrato visual existente)

providers de dados/IA -> métricas em memória -> /api/system/provider-metrics (admin)
```

Ollama não recebe autoridade sobre sinais, score, indicadores, entradas, stops, alvos, Risk Guard ou execução. O prompt textual é limitado e sanitizado; a IA interpreta dados já calculados.

## Cache e confiança

- Dados rápidos: preço, OI, funding e candles continuam nas fontes atuais e nos caches já existentes.
- Dados lentos: detalhe fundamental, protocolos, ICO, tokenomics e unlock seguem TTL de horas quando já previsto pelo serviço.
- O fallback CoinPaprika usa estruturas compactas em memória. Não foi criado armazenamento gigante no MongoDB.
- Todo resultado fallback expõe provider, timestamp, `confidence` no ledger e `fallbackUsed`/`isEstimated` no resultado/metadado. O ledger mostra `CoinPaprika (fallback)` como confiança `fallback`.
- Quando CoinPaprika é usado, histórico CoinGecko de 7/90 dias é omitido; isso evita fingir uma série que não foi confirmada.

## Custos e infraestrutura

- Não houve remoção imediata de Apify, CryptoRank, Foundico, Gemini ou CoinGecko; portanto não há economia fixa garantida nesta entrega.
- Economia potencial: usar Ollama em máquina local pode reduzir chamadas de Gemini para tarefas textuais permitidas; isso depende de hardware, modelo, latência e qualidade, e não é ativado por padrão.
- CoinPaprika reduz indisponibilidade e pode evitar retries manuais, mas adiciona chamadas somente no caminho de falha do CoinGecko.
- Com Ollama desabilitado, o impacto adicional de RAM/CPU do backend é apenas dos adapters, cache pequeno e contadores em memória. Não foi medido hardware da VPS neste turno; nenhum modelo é iniciado pelo backend.
- Se Ollama for habilitado, medir RAM, CPU, disco, latência e concorrência antes de uso em VPS. A configuração deve apontar para processo local/privado e não expor a API publicamente.

## Variáveis de ambiente

```text
AI_PROVIDER=gemini|ollama|auto       # padrão: gemini
AI_GEMINI_TIMEOUT_MS=15000
OLLAMA_BASE_URL=                     # vazio = desabilitado
OLLAMA_MODEL=                        # obrigatório para usar Ollama
OLLAMA_TIMEOUT_MS=8000
OLLAMA_MAX_PROMPT_CHARS=24000
```

Para desativar Ollama, deixe `OLLAMA_BASE_URL` e `OLLAMA_MODEL` vazios e use `AI_PROVIDER=gemini`. Para voltar ao comportamento narrativo sem provider configurado, mantenha `AI_PROVIDER=gemini` e o fallback heurístico continuará ativo na auditoria fundamental.

Scrapling não possui variáveis ativas nesta entrega porque o serviço separado ainda não foi implementado. Quando validado, deverá usar feature flag e URL privada, nunca scraping privado ou bypass como fundamento.

## Observabilidade e testes

Contadores disponíveis por provider: `requests`, `success`, `errors`, `timeouts`, `rateLimited`, `averageLatencyMs`, `cacheHit`, `cacheMiss`, `fallbackUsed`, além de timestamps do último sucesso/erro. O endpoint é administrativo e não expõe URLs, chaves ou payloads.

Validação executada em 2026-09-01:

- `node --check` nos módulos novos e arquivos conectados: passou.
- `node --test backend/src/tests/aiProvider.test.js backend/src/tests/marketDataProvider.test.js`: 9/9 passou.
- `node --test backend/src/tests/aiProvider.test.js backend/src/tests/marketDataProvider.test.js backend/src/tests/fundamentalService.test.js`: 34/34 passou.
- `node --test backend/src/tests/aiProvider.test.js backend/src/tests/marketDataProvider.test.js backend/src/tests/fundamentalService.test.js backend/src/tests/icoService.test.js`: 52/52 passou.
- Build frontend e boot de servidores não foram declarados como verificados nesta auditoria; o problema anterior de PATH do Node/Vite permanece tratado pelas alterações já existentes no launcher.

## Riscos restantes

- CoinPaprika é fallback de cobertura reduzida; não é equivalente ao CoinGecko e deve permanecer com confiança baixa/estimada.
- Métricas novas ainda não cobrem todos os `axios` diretos dos módulos legados de ICO, macro e notícias.
- Rate limits e termos de terceiros podem mudar; a matriz não é autorização para uso comercial irrestrito.
- Qualquer ativação de Ollama em VPS requer medição independente e revisão de segurança de rede.
- A qualidade da análise fundamental continua limitada quando contrato, holders, histórico, unlock ou desenvolvimento não estão disponíveis.

## Fontes externas consultadas

- [Scrapling](https://github.com/D4Vinci/Scrapling)
- [Ollama API](https://docs.ollama.com/api)
- [public-apis](https://github.com/public-apis/public-apis)
- [free-for-dev](https://github.com/ripienaar/free-for-dev)
- [awesome-mcp-servers](https://github.com/punkpeye/awesome-mcp-servers)
- [sindresorhus/awesome](https://github.com/sindresorhus/awesome)
- [Langflow](https://github.com/langflow-ai/langflow)
- [CoinPaprika API](https://docs.coinpaprika.com/)
- [CoinGecko API](https://docs.coingecko.com/reference/introduction)
