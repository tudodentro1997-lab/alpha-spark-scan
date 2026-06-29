# Melhorias Planejadas — ICO & Pre-Sales Scanner

Este documento reúne o planejamento de evolução técnica, de segurança e de produto para o módulo **ICO Scanner** do **Nexus**, divididos em Sprints e prioridades claras.

O objetivo é transformar a versão inicial em um scanner de nível institucional e alta resiliência contra golpes on-chain.

---

## 🔴 PRIORIDADE 1 — CORREÇÕES CRÍTICAS E DE SEGURANÇA (Sprint 1)

Essas correções resolvem os problemas urgentes identificados na auditoria de 2026-06-15 e devem ser implementadas imediatamente antes de qualquer nova funcionalidade.

### 1.1 Correção de Case-Sensitivity no Batch da GoPlus
* **Componente**: `backend/src/services/analysis/icoService.js` (`checkGoPlusSecurityBatch`)
* **Problema**: O lookup de chaves usa `results[addr.toLowerCase()]`. Caso a API da GoPlus retorne chaves mixed-case (checksummed), a verificação falha silenciosamente, tratando tokens de alto risco como seguros.
* **Solução**: Tornar o lookup insensível a maiúsculas/minúsculas sobre as chaves do objeto de resposta:
  ```javascript
  const resKey = Object.keys(results).find(k => k.toLowerCase() === addr.toLowerCase());
  const data = resKey ? results[resKey] : null;
  ```

### 1.2 Estorno de Créditos em Falhas da Rota (SaaS Credit Refund)
* **Componente**: `backend/src/routes/marketRoutes.js`
* **Problema**: O endpoint `/scan-icos` consome 30 créditos do usuário, mas não aciona `{ refundOnFailure: true }` no middleware `requireCredits`.
* **Solução**: Garantir o estorno automático adicionando as opções do middleware:
  ```javascript
  router.get('/scan-icos', requireAuth, requireCredits('scan_icos', { refundOnFailure: true }), apiLimiter, marketController.getScanICOs);
  ```

### 1.3 Preservação de Cache em Falha Total (Fault Tolerance)
* **Componente**: `backend/src/services/analysis/icoService.js` (`getICOs`)
* **Problema**: Se todas as fontes externas falharem ou forem filtradas, o backend retorna `[]` imediatamente, ignorando e descartando o cache de 12 horas anterior.
* **Solução**: Retornar o cache em caso de falha de refresh:
  ```javascript
  } else {
    logger.warn('[ico] Todas as fontes falharam. Retornando cache anterior.');
    return this.cache.data || [];
  }
  ```

### 1.4 Refinamento da Deduplicação de Pré-Vendas
* **Componente**: `backend/src/services/analysis/icoService.js` (`deduplicate`)
* **Problema**: A unificação baseada em `${sym}-${nameHash}` (4 primeiros caracteres do nome) gera colisões de tokens distintos com o mesmo ticker (ex: `Aiga Protocol` e `Aigard Finance` → `ai-aiga`).
* **Solução**: Modificar a chave de deduplicação para usar o nome completo ou incluir o hostname do site oficial (`item.links.website`) para garantir unicidade absoluta de dados.

---

## 🟡 PRIORIDADE 2 — MITIGAÇÃO DE FRAUDES E RESILIÊNCIA (Sprint 2)

### 2.1 Verificação de LP Lock (Bloqueio de Liquidez)
* **Objetivo**: Detectar e penalizar duramente projetos que permitam remoção imediata da liquidez pelos criadores (Rug Pull).
* **Solução**: Para listagens novas em DEX (DexScreener), verificar se os tokens de liquidez (LP) estão bloqueados em Smart Contracts reputados (Unicrypt, PinkLock, Mudra) ou enviados para a carteira nula (`0x000...dead`).
* **Regra de Score**: Se a liquidez não estiver bloqueada, aplicar cap automático na nota de segurança para **1.5 / 10**.

### 2.2 Detecção de Alteração Dinâmica de Taxas (Honeypot Evasion)
* **Objetivo**: Evitar fraudes onde o desenvolvedor lança o token com taxas baixas e depois altera as taxas de venda para 100%.
* **Solução**: Capturar e processar os campos `slippage_modifiable` e `is_proxy` retornados pela API GoPlus. Flaggar e reduzir o score de segurança em tokens upgradeáveis ou com slippage editável sem aviso.

### 2.3 Cache de Fallback para Filtro de CEX
* **Objetivo**: Impedir que moedas já consolidadas (ex: BTC, SOL) apareçam no scanner caso a inicialização da Bybit/Binance falhe.
* **Solução**: Salvar em cache persistente local as moedas ativas nas CEXs ou ter um dicionário básico de grandes capitalizações de mercado.

---

### 2.4 Discovery gratuito extra via GeckoTerminal e CoinGecko
* **Status**: IMPLEMENTADO em 2026-06-29.
* **Componente**: `backend/src/services/analysis/icoService.js`.
* **Resultado**: `getICOs()` agora consulta `GeckoTerminal New Pools` e ativa `fetchCoinGeckoFallback()` dentro do funil normal.
* **Protecao**: Resultados continuam passando por deduplicacao, score, caps conservadores, filtro de CEX e due diligence. Novo pool DEX nao vira recomendacao automaticamente.
* **Proximo passo**: adicionar launchpads/fair launches gratuitos e heuristicas de site/whitepaper/comunidade sem API paga.

### 2.5 Funding discovery e evidencia publica sem API paga
* **Status**: IMPLEMENTADO em 2026-06-29.
* **Componente**: `backend/src/services/analysis/icoService.js`.
* **Resultado**: adicionadas fontes `CoinPaprika New Assets` e `DeFiLlama Raises`.
* **Protecao**: `MARKET_DISCOVERY` e `FUNDING_DISCOVERY` ficam capados e entram como radar de pesquisa, nao como recomendacao.
* **Due diligence**: criado `publicEvidence` para medir site dedicado, docs, comunidade, referencia externa e evidencia institucional.
* **Proximo passo**: integrar fontes reais de launchpad/fair launch quando houver endpoint publico estavel ou contrato on-chain confiavel para consulta.

---

## 🔵 PRIORIDADE 3 — FUNCIONALIDADES PREMIUM (Sprint 3 / Versão Pro)

### 3.1 Tokenomics Interativo e Timeline de Vesting
* **Objetivo**: Substituir o estado de "Aguardar Dados" e unificar o gráfico e cronograma visual de desbloqueio de forma real.
* **Solução**: Integrar com a API pública do CryptoRank (curry / funding / unlocks) para ler a distribuição das carteiras de Advisors, Time e VCs, além das datas de Cliff e desbloqueio.
* **UX**: Renderizar gráficos de área (Recharts) interativos que mostram a emissão de inflação nos próximos 12 meses.

### 3.2 Detector de Clones e Phishing
* **Objetivo**: Impedir golpes de typosquatting onde domínios quase idênticos a marcas famosas são usados.
* **Solução**: Rodar algoritmo de Distância de Levenshtein entre o domínio oficial do token e a lista dos principais protocolos DeFi. Emitir alertas para domínios parecidos.

### 3.3 Carregamento Instantâneo via SWR (Stale-While-Revalidate)
* **Objetivo**: Eliminar spinners de carregamento de 15 segundos para o usuário.
* **Solução**: Implementar SWR no backend e frontend. O usuário abre o scanner e vê a lista anterior de imediato (0ms). Uma tarefa de segundo plano do servidor executa o refresh e atualiza a interface via WebSocket ou REST silencioso.

---

## Links Conectados
- [[ico_scanner]]
- [[memoria_principal]]
- [[bugs_abertos]]
- [[planos_e_creditos]]
- [[seguranca]]
