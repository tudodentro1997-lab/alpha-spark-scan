# Fontes de Dados — Auditoria Completa da Aba Análise Fundamentalista

**Data**: 2026-06-04 | **Auditor**: Antigravity AI

---

## FONTES ATIVAS E INTEGRADAS

### 1. CoinGecko (API v3 Pública)
- **Endpoint**: `https://api.coingecko.com/api/v3`
- **Dados coletados**: Preço, Market Cap, FDV, Supply, categorias, descrição, links oficiais (website, X, TG, Discord, GitHub), developer_data (commits, PRs, stars), community_data (Twitter followers, Telegram members, Reddit), genesis_date, tickers, plataformas/contratos
- **Status**: ✅ Ativa
- **Qualidade**: Alta quando disponível
- **Rate limit**: ⚠️ CRÍTICO — API gratuita impõe 10-30 req/min. PEPE e FLOKI falharam nos testes.
- **Cache**: Sim, 30 minutos em memória (`coinSearchCache`, `coinDetailCache`)
- **Fallback**: ❌ Nenhum — se falhar, análise inteira aborta
- **Mostra quando falha?**: ✅ `coingecko_detail_unavailable` em `missingData`
- **Diferencia confirmado de estimado?**: ✅ `sourceLedger.identity.confidence`

### 2. DexScreener (API Pública)
- **Endpoint**: `https://api.dexscreener.com/latest/dex/search`
- **Dados coletados**: Pares DEX, liquidez em USD, volume 24h, preço, nome da DEX, chainId
- **Status**: ✅ Ativa
- **Qualidade**: Excelente, muito resiliente
- **Rate limit**: Generoso
- **Cache**: Não (usa apenas cache geral do resultado final)
- **Fallback**: Array vazio → "N/A" no frontend
- **Mostra quando falha?**: ✅ `dex_liquidity_unavailable`
- **Diferencia confirmado de estimado?**: ✅ `sourceLedger.dexLiquidity.confidence`

### 3. Binance Futures (fAPI Pública)
- **Endpoint**: `https://fapi.binance.com/fapi/v1`
- **Dados coletados**: Open Interest (contratos abertos), histórico de OI (25 candles 1h), Funding Rate
- **Status**: ✅ Ativa
- **Qualidade**: Muito confiável para ativos listados em futuros
- **Rate limit**: Moderado
- **Fallback**: Retorna null para ativos não listados em futuros
- **Mostra quando falha?**: ✅ `derivatives.confidence: 'unavailable'`
- **Diferencia confirmado de estimado?**: ✅

### 4. DefiLlama (API Pública)
- **Endpoint**: `https://api.llama.fi`
- **Dados coletados**: TVL, TVL change 1d/7d, Fees 24h/30d, Revenue 24h/30d, categoria, chains
- **Status**: ✅ Ativa
- **Qualidade**: Excelente
- **Rate limit**: Generoso
- **Cache**: Sim, 6 horas para lista de protocolos (`defiLlamaProtocolsCache`)
- **Matching**: Sofisticado — `DEFILLAMA_CURATED_SLUGS` para 14 protocolos + fuzzy match por gecko_id/nome/symbol
- **Fallback**: `matched: false` → sem métricas de protocolo
- **Mostra quando falha?**: ✅ `defillama_protocol_metrics_unavailable`
- **Diferencia confirmado de estimado?**: ✅ `confidence: 'confirmed'` vs `'symbol_name_match'` vs `'unavailable'`

### 5. GoPlus Security (Token Security API)
- **Endpoint**: `https://api.gopluslabs.io/api/v1/token_security/{chainId}`
- **Dados coletados**: isHoneypot, buyTax, sellTax, cannotSellAll, isOpenSource, hasMint, isProxy, isBlacklisted, hiddenOwner, externalCall, selfdestruct, holderCount, top10HolderPercent, topHolders (10), lpHolderCount, ownerAddress, ownershipRenounced, warningFlags[]
- **Status**: ✅ Ativa
- **Qualidade**: Excelente para tokens EVM
- **Limitação**: ❌ Não funciona para L1s nativas (BTC, SOL) nem para Solana SPL tokens
- **Chains suportadas**: Ethereum (1), BSC (56), Arbitrum (42161), Polygon (137), Optimism (10), Avalanche (43114), Fantom (250), Base (8453)
- **Mostra quando falha?**: ✅ `goplus_contract_security_unavailable` ou `native_or_no_contract_security_source`
- **Diferencia confirmado de estimado?**: ✅

### 6. DropsTab (Token Unlocks API)
- **Endpoint**: `https://public-api.dropstab.com/api/v1/tokenUnlocks`
- **Dados coletados**: Próximo unlock (data, USD, % supply, % mcap), % desbloqueado, % trancado, risco
- **Status**: ⚠️ Requer `DROPSTAB_API_KEY`
- **Qualidade**: Alta quando autenticada
- **Rate limit**: Desconhecido
- **Cache**: Sim, 6 horas (`dropstabUnlocksCache`)
- **Fallback**: Proxy por supply circulante do CoinGecko
- **Mostra quando falha?**: ✅ `DROPSTAB_API_KEY nao configurada` + `dropstab_unlock_schedule_unavailable`

### 7. Google Gemini (IA Generativa)
- **Uso**: Auditoria avançada de Equipe, Vesting narrativo e Conclusão do analista
- **Status**: ✅ Ativa (quando modelo disponível)
- **Qualidade**: Boa com proteções anti-alucinação explícitas no prompt
- **Fallback**: `getFreeHeuristicAudit()` → dicionário estático + regras baseadas em categorias
- **Mostra quando falha?**: ✅ `analysisMode: 'static_fallback'` + `ai_audit_unavailable_static_fallback_used`

---

## FONTES RECOMENDADAS NÃO INTEGRADAS

### Prioridade Alta (impacto direto na qualidade da análise)

| Fonte | Uso Ideal | Dado que traria | API disponível? |
|-------|-----------|-----------------|-----------------|
| **CryptoRank** | Funding rounds, investidores VCs | Quais VCs investiram, quanto, quando | Sim (freemium) |
| **VestLab** | Cronogramas granulares de vesting | Calendário de unlocks detalhado | Sim (freemium) |
| **LunarCrush** | Sentimento social real | Engajamento Twitter, volume social, influencers | Sim (API key) |
| **GitHub API direta** | Métricas reais de desenvolvimento | Commits, issues, PRs, releases, languages, last update | Sim (token) |
| **ICODrops** | Dados de ICO/IDO | Preço de lançamento, ROI, tokenomics de funding | Scraping |

### Prioridade Média

| Fonte | Uso Ideal | API disponível? |
|-------|-----------|-----------------|
| **Messari** | Métricas fundamentais profundas | Sim (PRO) |
| **Token Terminal** | Revenue, P/S ratio, earnings | Sim (PRO) |
| **Dune Analytics** | Queries on-chain customizadas | Sim (API) |
| **Santiment** | Social sentiment + on-chain | Sim (API key) |
| **CertiK** | Auditorias de segurança formais | Sim (limitado) |

### Prioridade Baixa (redundantes ou parcialmente cobertos)

| Fonte | Motivo de baixa prioridade |
|-------|---------------------------|
| **CoinMarketCap** | CoinGecko já cobre os mesmos dados |
| **Token Sniffer** | GoPlus já cobre detecção de scam |
| **RugDoc** | GoPlus + DefiLlama cobrem parcialmente |
| **Hacken / PeckShield / SlowMist** | Complementam CertiK mas sem API pública robusta |
| **GeckoTerminal** | DexScreener já cobre pares DEX |

---

## FONTES CITADAS NO PROMPT MAS NÃO INTEGRADAS

| Fonte | Status | Justificativa |
|-------|--------|---------------|
| Etherscan/BscScan/Solscan/Arbiscan | ❌ Não integrado | GoPlus consulta dados on-chain indiretamente; links para exploradores deveriam ser gerados no frontend |
| Dextools | ❌ Não integrado | DexScreener cobre o mesmo escopo |
| Binance/Bybit/OKX/Gate.io/MEXC | ⚠️ Parcial | Listagem verificada via CoinGecko tickers; preço via Binance/Bybit no scanner |

---

## TRANSPARÊNCIA DE FONTES NO FRONTEND

O componente `SourceTrustPanel` exibe para cada categoria:
- **Nome da fonte** (ex: "CoinGecko", "GoPlus Security", "DefiLlama")
- **Nível de confiança** (ex: "confirmed", "estimated", "ai_inferred", "unavailable")
- **Painel de dados faltantes** com alerta visual amarelo

Isso é uma **prática exemplar de transparência** raramente vista em ferramentas Web3.
