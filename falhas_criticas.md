# Falhas Críticas — Auditoria Profunda da Aba Análise Fundamentalista

**Data**: 2026-06-04 | **Auditor**: Antigravity AI  
**Severidade**: 🔴 Crítico | 🟠 Alto | 🟡 Médio | 🟢 Baixo

---

## 🔴 FALHA CRÍTICA #1: holdAssessment calculado mas NUNCA exibido

**Arquivo afetado**: [FundamentalAnalysis.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/FundamentalAnalysis.tsx)

**O que acontece**: O backend calcula `holdAssessment` (linhas 984-1035 de `fundamentalService.js`) com:
- `recommendation`: "Boa para hold", "Apenas especulação", "Evitar completamente"
- `maxPortfolioPct`: 0% a 8% da carteira
- `horizon`: "medio/longo prazo ate 2027"
- `reasons[]` e `risks[]`
- `conditionsToImprove[]`

O frontend **NUNCA renderiza** esses dados na análise individual. Grep por `holdAssessment` no componente retorna ZERO resultados.

**Impacto**: O investidor vê score, riscos e oportunidades, mas **não recebe a recomendação direta de hold que é a pergunta principal** da aba. A funcionalidade mais importante está invisível.

**Risco para o usuário**: Tomar decisão de investimento sem orientação clara de alocação.

---

## 🔴 FALHA CRÍTICA #2: Score inconsistente para L1s nativas

**Arquivos afetados**: [fundamentalService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/fundamentalService.js) linhas 869-982

**O que acontece**: BTC, ETH e SOL não possuem contrato EVM → GoPlus retorna null → `holders: null`, `topHoldersConcentracao: null`, `securityAudit: null` → Scores de on-chain e segurança caem para mínimos.

**Resultados absurdos nos testes**:
- **BTC = 57/100** (Deveria ser 80+)
- **ETH = 61/100** (Deveria ser 80+)
- **NEAR = 43/100** → classificado como "Apenas especulação"

**Impacto**: O usuário vê Bitcoin com nota medíocre e pode desconfiar de toda a ferramenta. NEAR classificado como "especulação" é irresponsável.

**Correção necessária**: Whitelist de L1s maduras com scores mínimos garantidos de segurança (9/10) e on-chain (8/10).

---

## 🔴 FALHA CRÍTICA #3: Rate limit do CoinGecko causa falha total

**Arquivo afetado**: [fundamentalService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/fundamentalService.js) linhas 73-85

**O que acontece**: A rota `/search` do CoinGecko (gratuita) impõe rate limit de ~10 req/min. Quando atingido, `findCoinId()` retorna null e a análise inteira aborta com "Moeda não encontrada".

**Testes falhados**: **PEPE** e **FLOKI** — dois dos maiores memecoins do mercado — falharam completamente.

**Impacto**: Em produção com múltiplos usuários simultâneos, a maioria das buscas vai falhar em horários de pico.

**Correção urgente**: 
1. Cache persistente (Redis/SQLite) com ID das top 500 moedas
2. JSON estático local com mapeamento símbolo→ID como fallback
3. API PRO do CoinGecko (key paga)

---

## 🔴 FALHA CRÍTICA #4: Distribuição de tokens SEMPRE null

**Arquivo afetado**: [fundamentalService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/fundamentalService.js) linha 1196

```javascript
distribuicao: null, // SEMPRE null
```

**O que acontece**: O campo `tokenomics.distribuicao` (equipe, investidores, comunidade, liquidez) **nunca é preenchido** por nenhuma fonte. O CoinGecko não fornece essa informação, e nenhuma outra API é consultada.

**Impacto**: 15% do peso do score (tokenomics) opera sem dados de alocação. O sistema não pode responder:
- "Os insiders têm tokens demais?"
- "Qual % vai para a equipe?"
- "Existe risco de dump por VC?"

O frontend exibe um alerta de distribuição ausente — o que é bom — mas o dado NUNCA será preenchido no estado atual.

---

## 🟠 FALHA ALTA #5: 6 flags de segurança GoPlus coletadas mas ocultas na UI

**Arquivo afetado**: [FundamentalAnalysis.tsx](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/src/components/FundamentalAnalysis.tsx) linhas 360-397

**Flags coletadas pelo backend mas NÃO exibidas**:
1. `isBlacklisted` — Contrato pode bloquear endereços
2. `isProxy` — Contrato pode ser atualizado (rug pull via upgrade)
3. `hiddenOwner` — Proprietário oculto
4. `externalCall` — Chamadas externas (risco de exploit)
5. `selfdestruct` — Contrato pode se autodestruir
6. `isOpenSource` — Se o código é verificável

**Flags exibidas**: buyTax, sellTax, hasMint, ownershipRenounced, isHoneypot, cannotSellAll

**Impacto**: Um token com proxy upgradeável e hidden owner pode parecer "CONTRATO SEGURO" na UI porque os checks exibidos passam, mas o backend sabe que há flags perigosas que o usuário não vê.

---

## 🟠 FALHA ALTA #6: Links oficiais do projeto não exibidos

**O que acontece**: O CoinGecko retorna `links.homepage`, `links.twitter_screen_name`, `links.telegram_channel_identifier`, `links.subreddit_url`, `links.repos_url.github` etc. O backend tem esses dados via `detail.links`.

O frontend exibe apenas o `website` de forma truncada no campo "Contrato". **Não exibe links para X/Twitter, Telegram, Discord, GitHub, Reddit nem Medium.**

**Impacto**: O usuário não pode verificar autenticidade do projeto acessando canais oficiais. Para detecção de scam, isso é essencial.

---

## 🟠 FALHA ALTA #7: DropsTab API Key não configurada

**Arquivo afetado**: [fundamentalService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/fundamentalService.js) linhas 443-448

**O que acontece**: Sem `DROPSTAB_API_KEY`, todo o módulo de vesting/unlock opera em modo degradado (proxy por supply circulante). O peso de unlock no score (20 pontos) opera sem fonte dedicada.

**Impacto**: O investidor pode comprar uma moeda sem saber que 30% do supply será desbloqueado na semana seguinte.

---

## 🟡 FALHA MÉDIA #8: Score de comunidade binário

**Arquivo afetado**: [fundamentalService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/fundamentalService.js) linha 1213

```javascript
scoreEngajamento: twitterFollowers > 50_000 ? 8 : 4
```

**O que acontece**: O score de engajamento é 4 (abaixo de 50K followers) ou 8 (acima). Sem gradação. Sem análise de engajamento real, bots, crescimento ou qualidade.

**Impacto**: Um projeto com 200K seguidores falsos recebe score 8, igual a um com 200K orgânicos.

---

## 🟡 FALHA MÉDIA #9: volumeFalsoDetectado nunca calculado

**Arquivo afetado**: [fundamentalService.js](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/backend/src/services/fundamentalService.js) linha 1203

```javascript
volumeFalsoDetectado: null, // SEMPRE null
```

**O que acontece**: O campo existe na interface `LiquidityData` mas nunca é preenchido. Nenhum algoritmo de detecção de wash trading está implementado.

---

## 🟡 FALHA MÉDIA #10: Sem funcionalidade de comparação

**O que acontece**: A aba não permite comparar dois projetos lado a lado. Não existe:
- Botão de comparar
- Tela side-by-side
- API de comparação
- Tabela comparativa

---

## EXISTE ALUCINAÇÃO OU INVENÇÃO DE DADOS?

### ✅ NÃO — Sistema confirmado como anti-alucinação

Evidências:
1. Prompt do Gemini contém 6 regras explícitas contra fabricação (linhas 595-626)
2. `missingData[]` rastreia TODAS as lacunas automaticamente
3. `buildMissingData()` verifica 14 campos individualmente
4. `SourceTrustPanel` exibe transparência de fontes com nível de confiança
5. Blockers impedem notas altas sem dados confirmados
6. Fallback heurístico usa APENAS dados verificados + dicionário estático

**A aba NÃO inventa equipe, parceria, auditoria ou tokenomics. Quando não sabe, declara "Desconhecido" ou "N/A".**
