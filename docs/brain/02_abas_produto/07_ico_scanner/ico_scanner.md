# Aba ICO Scanner (Pré-Vendas & Lançamentos)

A aba **ICO Scanner** é o módulo do **Nexus** projetado para descobrir e auditar tokens em fase de pré-venda (ICO) ou recém-lançados em corretoras descentralizadas (DEX), avaliando sua segurança contratual de forma adversarial para mitigar golpes.

---

## 📂 Componentes e Seções Visuais

A interface do ICO Scanner, implementada em `ICOScanner.tsx`, contém:

1. **Painel de Monitoramento de Lançamentos**:
   - Lista os projetos de pré-vendas identificados com seus respectivos detalhes de arrecadação, hard cap, e status de andamento.
2. **Ficha de Análise de Risco Contratual (`ICODetailView.tsx`)**:
   - Exibe a pontuação de segurança do contrato inteligente, discriminando riscos como honeypots, funções administrativas ocultas, proxy upgradeable e status do trancamento de liquidez (LP Lock).
3. **Seção de Alertas e Detecção de Fraudes**:
   - Apresenta de forma visual os fatores de risco apontados pela auditoria estática do backend, explicando de forma clara e amigável as ameaças encontradas.

---

## ⚙️ Funções e Endpoints Backend

*   **`GET /api/market/scan-icos`**:
    *   **Controller**: `getScanICOs` em `marketController.js`
    *   **Função**: Executa a descoberta e consolida as métricas contratuais dos tokens.
*   **Serviço de Análise (`icoService.js`)**:
    *   Mapeia contratos inteligentes contra a API de segurança GoPlus em lotes, aplicando as travas de segurança.
*   **Dicionário de Fallback de CEX (`cex_symbols_fallback.json`)**:
    *   Arquivo estático contendo os 300 principais símbolos de exchanges centralizadas para evitar a inclusão errônea de moedas maduras (como BTC, SOL) no scanner caso as exchanges fiquem offline.

---

## ⚖️ Regras de Negócio e de Produto

1. **Segurança e Caps de Score**:
   - **LP Lock Requerido**: Tokens em DEX cuja soma de liquidez trancada ou queimada seja **menor que 70%** (ou cujo campo `lp_holders` esteja vazio) são sinalizados como sem LP Lock (`lpLocked = false`). Nesses casos, o score de segurança do contrato é capado rigidamente em **1.5 / 10**.
   - **Honeypot Dinâmico**: Tokens com taxas de slippage modificáveis pelo criador (`slippage_modifiable === "1"`) ou com lógica lógica atualizável remotamente (`is_proxy === "1"`) têm seu score de segurança capado em **4.0 / 10**.
   - **Categorização de Vereditos de Risco**: Em vez de exibir um rótulo genérico de "EVITAR" ou "ALTO RISCO" para todas as moedas suspeitas, o motor do scanner detecta dinamicamente a categoria do ativo (analisando padrões no nome/símbolo como `pepe`, `dog`, etc. para categorizar como `MEMECOIN`, além de identificar setores como `DEFI`, `GAMEFI/NFT` e `IA`). Para remover a conotação negativa monótona do carimbo "EVITAR", a nomenclatura de risco foi removida, restando apenas o rótulo da própria categoria do projeto (ex: `"MEMECOIN"`, `"DEFI"`, `"GAMEFI/NFT"`, `"IA"`, `"TOKEN"`). A sinalização do nível de risco é efetuada inteiramente pela cor de bordas e badges vermelhos (`destructive`) e pela pontuação capada do score de segurança.
2. **Consumo de Nexus Credits**:
   - Executar a varredura e carregar os dados de ICOs consome **25 Nexus Credits** do usuário.
   - **Estorno em Falha**: A rota implementa estorno automático em caso de erros no servidor. O estorno de créditos **só deve ocorrer se houver falha real na varredura** (erros 5xx ou falha total de comunicação com as APIs externas).
3. **Prevenção contra Frankenstein de Dados**:
   - Projetos de pré-venda são deduplicados combinando de forma única o seu domínio/site original e o endereço do contrato inteligente para impedir que dados de dois projetos distintos se unam na interface.

---

## 🔗 Conexões Obsidian
- [[memoria_principal]]
- [[planos_e_creditos]]
- [[seguranca]]
- [[ico_scanner_melhorias]]
- [[bugs_abertos]]
- [[bugs_resolvidos]]

---

## 2026-06-27 - Due diligence sem API paga

O ICO Scanner agora trabalha com uma camada de dossie institucional leve, sem depender de APIs pagas adicionais.

Campos novos retornados pelo backend:
- `qualityScore`: nota final de qualidade aparente.
- `confidenceScore`: nivel de confianca nas evidencias disponiveis.
- `riskScore`: risco agregado do projeto.
- `evidenceScore`: media da qualidade das evidencias.
- `dueDiligence`: resumo auditavel com evidencias, bloqueadores, avisos e tipo do projeto.
- `hardBlockers`: bloqueadores fortes/criticos como honeypot, taxa abusiva, venda bloqueada, LP destravada, contrato ausente, GoPlus pendente em DEX nova e liquidez muito baixa.

Regras atualizadas:
- Categoria (`MEMECOIN`, `DEFI`, `GAMEFI/NFT`, `IA`, `TOKEN`) nao substitui mais veredito de risco.
- Vereditos explicitos voltam a ser usados: `RISCO CRITICO`, `EVITAR`, `AGUARDAR DADOS`, `MONITORAR`, `POTENCIAL - VALIDAR`.
- Projeto com boa aparencia, mas baixa confianca ou dados criticos ausentes, fica em `AGUARDAR DADOS`.
- Projeto com bloqueador critico fica em `RISCO CRITICO`, mesmo que outros campos parecam bons.
- Custo real da rota `scan_icos`: 30 Nexus Credits.

Enriquecimento gratuito:
- DexScreener agora preserva contrato, chain, chainId, pairAddress, dexId, URL, preco, liquidez, FDV, market cap, volume 24h, compras/vendas e idade aproximada do par quando esses campos existem.
- Foundico e ICODrops preservam `contract.address` quando a fonte fornece contrato.

## 2026-06-27 - Persistencia global para produto publico

O ICO Scanner passou a gravar projetos e snapshots no MongoDB em colecoes globais, nao vinculadas a um usuario especifico.

Novos models:
- `ICOProject`: registro canonico global do projeto, deduplicado por contrato + rede, site oficial + simbolo, ou fallback por nome normalizado.
- `ICOScanSnapshot`: historico imutavel de cada auditoria executada para o projeto.

Regras de arquitetura:
- Auditorias frescas sao reaproveitadas globalmente por ate 12h antes de chamar fontes externas novamente.
- Se o MongoDB estiver indisponivel, o scanner continua usando o fluxo antigo em memoria e fontes externas.
- Cada projeto guarda `firstSeenAt`, `lastSeenAt`, `lastScanAt`, `scanCount` e `globalChangeLog`.
- O historico registra mudancas relevantes de veredito, score, confianca, risco, queda de liquidez e novos bloqueadores criticos.
- A persistencia global e compartilhada entre usuarios; preferencias, favoritos e interacoes por usuario devem ficar em outra camada futura.

## 2026-06-29 - Cobertura gratuita ampliada de discovery

O ICO Scanner passou a usar duas fontes gratuitas adicionais dentro do funil existente:

- `GeckoTerminal New Pools`: monitora novos pools DEX e normaliza contrato, rede, par, DEX, preco, liquidez, FDV, market cap, volume 24h, compras/vendas e idade aproximada.
- `CoinGecko Trending`: fallback gratuito que ja existia no codigo, mas agora participa de `getICOs()` quando as fontes principais nao retornam projetos.

Regras mantidas:

- Novos pools DEX entram como `DEX_NEW_LISTING`, nao como recomendacao de compra.
- Quando houver contrato EVM suportado, o scanner tenta anexar evidencias da GoPlus em lote.
- Fonte sem contrato, site, whitepaper, equipe ou tokenomics deve permanecer com baixa confianca e score conservador.
- A deduplicacao agora considera contrato + rede tambem para fontes alem do DexScreener.
- A aba Hold/Fundamentalista nao foi alterada.

Validacao:

- `node --check backend/src/services/analysis/icoService.js`
- `node --test backend/src/tests/icoService.test.js` com 15 testes aprovados.

## 2026-06-29 - Launch/funding discovery gratuito e evidencias publicas

O ICO Scanner recebeu uma segunda camada sem custo para aumentar descoberta inicial sem depender de APIs pagas:

- `CoinPaprika New Assets`: identifica ativos novos ou sem rank consolidado como `MARKET_DISCOVERY`.
- `DeFiLlama Raises`: identifica projetos com rounds/funding recentes como `FUNDING_DISCOVERY`.
- `publicEvidence`: perfil leve de evidencias publicas com site dedicado, docs/whitepaper, redes sociais, referencia externa e evidencia institucional.

Regras de seguranca:

- `MARKET_DISCOVERY` e `FUNDING_DISCOVERY` recebem caps conservadores de score.
- Funding/raise nao valida contrato, tokenomics, liquidez ou seguranca.
- Ativo novo em agregador nao prova que e seguro ou bom; serve apenas como radar de pesquisa.
- Presenca publica fraca reduz confianca e entra no due diligence; nao vira aprovacao automatica.
- A aba Hold/Fundamentalista continua fora do escopo e nao foi alterada.

Validacao:

- `node --check backend/src/services/analysis/icoService.js`
- `node --test backend/src/tests/icoService.test.js` com 18 testes aprovados.
- `npm.cmd run build` aprovado.
