# Melhorias Priorizadas — Plano de Correção da Aba Análise Fundamentalista

**Data**: 2026-06-04 | **Auditor**: Antigravity AI  
**Status**: Para aprovação antes de implementação

---

## 🔴 PRIORIDADE 1 — CORREÇÕES BLOQUEADORAS (Antes do Lançamento)

### 1.1 Exibir holdAssessment na análise individual
**Severidade**: Crítica | **Esforço**: Baixo (frontend only) | **Impacto**: Máximo

**Problema**: O backend gera `holdAssessment` com recommendation, maxPortfolioPct, horizon, reasons, risks e conditionsToImprove, mas o frontend não renderiza nada disso na análise individual.

**Solução**: Adicionar uma seção `Section` dedicada no `FundamentalAnalysis.tsx` abaixo da conclusão, exibindo:
- Badge com `recommendation` (ex: "Boa para hold com risco moderado")
- `maxPortfolioPct` como badge (ex: "Máx 4% da carteira")
- `horizon` como texto
- `reasons[]` como lista verde
- `risks[]` como lista vermelha
- `conditionsToImprove[]` como lista amarela

**Arquivos afetados**:
- `src/components/FundamentalAnalysis.tsx` — Adicionar seção de Hold Assessment

---

### 1.2 Corrigir score para L1s nativas (BTC, ETH, SOL, etc.)
**Severidade**: Crítica | **Esforço**: Médio (backend) | **Impacto**: Alto

**Problema**: L1s nativas sem contrato EVM recebem score mínimo de segurança (5/10) e on-chain (2/10), resultando em BTC=57, ETH=61.

**Solução**: No `calcFundamentalScore()` do `fundamentalService.js`:
```javascript
const MATURE_L1_WHITELIST = new Set(['BTC', 'ETH', 'SOL', 'BNB', 'ADA', 'AVAX', 'DOT', 'NEAR', 'ATOM', 'XRP']);
const symbol = String(detail.simbolo || '').toUpperCase();
const isNativeL1 = MATURE_L1_WHITELIST.has(symbol);

// Ajustar scores para L1s maduras
if (isNativeL1 && !secAudit) {
  segurancaBase = 9; // L1 madura sem contrato EVM = segurança alta
}
if (isNativeL1 && holderCount === null) {
  onchainBase = 8; // L1 madura com milhões de holders conhecidos publicamente
}
```

**Também corrigir** `tipoAtivo` para não classificar BTC como "Utilitário DeFi".

**Arquivos afetados**:
- `backend/src/services/fundamentalService.js` — `calcFundamentalScore()`, `getFreeHeuristicAudit()`

---

### 1.3 Resolver rate limit do CoinGecko
**Severidade**: Crítica | **Esforço**: Médio | **Impacto**: Máximo

**Problema**: PEPE e FLOKI falharam por rate limit. Em produção, falhas frequentes.

**Solução em 3 camadas**:

**Camada 1 — Cache local estático** (imediata):
```javascript
// static/coin_id_map.json — Top 500 moedas
{ "btc": "bitcoin", "eth": "ethereum", "sol": "solana", "pepe": "pepe", "floki": "floki", ... }
```
Usar antes de chamar `/search` do CoinGecko.

**Camada 2 — Cache persistente** (curto prazo):
- SQLite ou Redis para cachear resultados de `/coins/{id}` por 2-6 horas
- Reduz chamadas repetidas drasticamente

**Camada 3 — API PRO** (médio prazo):
- CoinGecko Demo/PRO key (~$130/mês) = 500 req/min
- Resolver o problema definitivamente

**Arquivos afetados**:
- `backend/src/services/fundamentalService.js` — `findCoinId()`, `fetchCoinDetail()`
- Novo: `backend/src/data/coin_id_map.json`

---

### 1.4 Exibir links oficiais do projeto
**Severidade**: Alta | **Esforço**: Baixo (frontend only) | **Impacto**: Alto

**Problema**: Website, X, Telegram, Discord, GitHub disponíveis no backend mas não renderizados.

**Solução**: Adicionar seção de links no header do token ou na seção "Perfil":
```tsx
{result.website && result.website !== 'desconhecido' && (
  <a href={result.website} target="_blank" rel="noopener"><Globe size={14} /> Site</a>
)}
// Similar para X, Telegram, Discord, GitHub
```

**Prerequisito no backend**: Incluir `links` no objeto de retorno (twitter_screen_name, telegram_channel_identifier, repos_url.github).

**Arquivos afetados**:
- `backend/src/services/fundamentalService.js` — `processAnalysisResult()` — adicionar campo `socialLinks`
- `src/components/FundamentalAnalysis.tsx` — Renderizar links
- `src/lib/fundamental-api.ts` — Adicionar tipo `socialLinks`

---

### 1.5 Exibir TODAS as flags de segurança do GoPlus
**Severidade**: Alta | **Esforço**: Baixo (frontend only) | **Impacto**: Alto

**Problema**: 6 flags (blacklist, proxy, hidden_owner, selfdestruct, external_call, isOpenSource) coletadas mas não exibidas.

**Solução**: Expandir o grid de 2 colunas na seção de segurança para incluir todas as flags:
```tsx
<InfoRow label="Blacklist" value={securityAudit.isBlacklisted ? "SIM ⚠️" : "NÃO"} />
<InfoRow label="Proxy Upgradeável" value={securityAudit.isProxy ? "SIM ⚠️" : "NÃO"} />
<InfoRow label="Owner Oculto" value={securityAudit.hiddenOwner ? "SIM ⚠️" : "NÃO"} />
<InfoRow label="Código Aberto" value={securityAudit.isOpenSource ? "SIM ✅" : "NÃO ⚠️"} />
```

**Arquivo afetado**:
- `src/components/FundamentalAnalysis.tsx` — Seção securityAudit

---

### 1.6 Configurar DropsTab API Key
**Severidade**: Alta | **Esforço**: Mínimo (devops) | **Impacto**: Médio-Alto

**Ação**: Adicionar `DROPSTAB_API_KEY` no `.env` de produção e/ou `render.yaml`.

---

## 🟠 PRIORIDADE 2 — MELHORIAS FUNCIONAIS (Pós-Lançamento Inicial)

### 2.1 Implementar score de comunidade graduado
**Esforço**: Baixo | **Impacto**: Médio

**Substituir**:
```javascript
// De:
scoreEngajamento: twitterFollowers > 50_000 ? 8 : 4
// Para:
scoreEngajamento: twitterFollowers > 500_000 ? 10 : twitterFollowers > 200_000 ? 8 : 
  twitterFollowers > 50_000 ? 6 : twitterFollowers > 10_000 ? 4 : 2
```

### 2.2 Adicionar mais categorias de tipo de ativo
**Esforço**: Baixo | **Impacto**: Médio

Expandir de 4 para 7 categorias:
- "Projeto sólido" → manter
- "Infraestrutura / L1" → NOVO
- "DeFi com produto" → NOVO (protocolo matched + TVL)
- "Utilitário DeFi" → manter
- "Promissor" → NOVO (score 60-75, sem blockers graves)
- "Especulativo" → manter
- "Possível scam" → manter

### 2.3 Exibir Reddit subscribers e GitHub stars
**Esforço**: Mínimo | **Impacto**: Baixo

Dados já coletados, basta adicionar `InfoRow` no frontend.

### 2.4 Calcular volumeFalsoDetectado
**Esforço**: Médio | **Impacto**: Médio

Heurística simples:
```javascript
const volMcapRatio = vol24h / mcap;
volumeFalsoDetectado = volMcapRatio > 1.5; // >150% vol/mcap sugere wash trading
```

### 2.5 Gerar link para explorador de blockchain
**Esforço**: Baixo | **Impacto**: Médio

```javascript
const explorerLinks = {
  'ethereum': `https://etherscan.io/token/${contrato}`,
  'binance-smart-chain': `https://bscscan.com/token/${contrato}`,
  'solana': `https://solscan.io/token/${contrato}`,
  // ...
};
```

---

## 🟡 PRIORIDADE 3 — VERSÃO PRO (Médio/Longo Prazo)

### 3.1 Comparação side-by-side entre projetos
**Esforço**: Alto | **Impacto**: Alto

Implementar:
- Botão "Comparar" que abre modal com 2 buscas
- API `/market/fundamental-compare?symbols=SOL,ETH`
- Tabela comparativa com cores indicando vencedor por categoria

### 3.2 LunarCrush / Santiment para sentimento social real
**Esforço**: Médio | **Impacto**: Alto

Substituir o score binário de comunidade por métricas de:
- Engajamento real (likes, replies, retweets por post)
- Social volume (menções em 24h)
- Influencer activity
- Detecção de bots

### 3.3 GitHub API direta
**Esforço**: Médio | **Impacto**: Médio

Consultar `/repos/{owner}/{repo}` diretamente para:
- Issues abertas/fechadas
- Releases recentes
- Linguagens de programação
- Último commit
- README
- Contribuidores ativos

### 3.4 Distribuição real de tokens via CryptoRank/Messari
**Esforço**: Alto | **Impacto**: Alto

Preencher `tokenomics.distribuicao` com dados reais de:
- Alocação para equipe (%)
- Alocação para VCs (%)
- Alocação para comunidade (%)
- Alocação para tesouraria (%)
- Alocação para liquidez (%)

### 3.5 Pesos dinâmicos por tipo de projeto
**Esforço**: Médio | **Impacto**: Alto

```javascript
const weightsByCategory = {
  memecoin: { utilidade: 0.05, tokenomics: 0.10, seguranca: 0.15, liquidez: 0.25, comunidade: 0.20, ... },
  defi: { utilidade: 0.15, tokenomics: 0.15, seguranca: 0.15, desenvolvimento: 0.15, ... },
  l1: { utilidade: 0.15, seguranca: 0.20, desenvolvimento: 0.15, ... },
};
```

### 3.6 Histórico de exploits e auditorias formais
**Esforço**: Alto | **Impacto**: Médio

Integrar CertiK Skynet API ou Rekt.news database para:
- Auditorias formais realizadas
- Histórico de hacks/exploits
- Bounty programs

### 3.7 Gráfico visual de vesting timeline
**Esforço**: Médio | **Impacto**: Alto

Chart.js ou Recharts mostrando:
- Barra de progresso destrancado vs trancado
- Timeline de próximos unlocks
- Impacto estimado no preço

---

## CRONOGRAMA SUGERIDO

| Fase | Items | Prazo | Impacto na Nota |
|------|-------|-------|-----------------|
| **Sprint 1** | 1.1, 1.4, 1.5, 1.6 | 2-3 dias | 6.0 → 7.0 |
| **Sprint 2** | 1.2, 1.3, 2.1 | 3-5 dias | 7.0 → 8.0 |
| **Sprint 3** | 2.2, 2.3, 2.4, 2.5 | 3-5 dias | 8.0 → 8.5 |
| **Versão Pro** | 3.1 a 3.7 | 4-8 semanas | 8.5 → 9.5 |

Com as correções das Sprints 1 e 2 implementadas, a aba sobe de **REPROVADO TEMPORARIAMENTE** para **APROVADO COM AJUSTES** e pode ser lançada para o público.
