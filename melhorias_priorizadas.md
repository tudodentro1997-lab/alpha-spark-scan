# Melhorias Priorizadas - Aba Analise Fundamentalista

## P0 - Antes de liberar publicamente

1. Criar ledger de fontes por campo.
   - Cada campo precisa de `source`, `confidence`, `updatedAt` e `warning`.
   - Campos inferidos por IA devem aparecer como "IA inferiu", nunca como fato confirmado.

2. Rebaixar e sinalizar fallback.
   - `getStaticAudit` deve retornar `analysisMode: "fallback"`.
   - `confiancaAnalise` deve ser "Baixa" quando nao houve IA/fonte externa.
   - Score deve ter cap se equipe, vesting ou seguranca estiverem desconhecidos.

3. Unificar score no backend.
   - Remover `calcScore` do frontend como fonte de verdade.
   - Backend retorna `score.total`, `score.breakdown`, `score.weights`, `score.penalties`, `score.blockers`.

4. Corrigir pesos do score.
   - Utilidade do projeto: 15%
   - Tokenomics: 15%
   - Seguranca/contrato: 15%
   - Equipe/parcerias: 10%
   - Liquidez/volume: 10%
   - Comunidade: 10%
   - Desenvolvimento/GitHub: 10%
   - On-chain/holders: 10%
   - Potencial ate 2027: 5%

5. Hard blocks de seguranca.
   - Honeypot, cannot sell all, sell tax >= 10%, contrato nao verificado em token pequeno, liquidez muito baixa ou owner perigoso devem bloquear recomendacao de hold.

6. Proteger rota fundamental.
   - Aplicar auth/creditos ou criar versao free limitada sem IA.

## P1 - Essencial para virar analise fundamental boa

1. Integrar unlocks reais.
   - CryptoRank, DropsTab, VestLab ou TokenUnlocks.
   - Mostrar proximo unlock, percentual do supply, data, beneficiario e risco.

2. Integrar on-chain/holders.
   - Etherscan/BscScan/Arbiscan/Solscan onde aplicavel.
   - Top holders, concentracao top 10, exchange wallets, team wallets, treasury.

3. Validar links oficiais.
   - Site, docs, whitepaper, X, Telegram, Discord, GitHub.
   - Marcar links ausentes ou suspeitos.

4. Integrar GitHub API.
   - Commits, releases, contributors, issues, ultima atividade.
   - Nao depender so de CoinGecko developer_data.

5. Integrar TVL/receita/uso real.
   - DefiLlama para TVL e fees.
   - Token Terminal para receita/fees quando disponivel.
   - Dune/Santiment como camada Pro.

6. Criar perfil por categoria.
   - BTC nao deve ser avaliado igual memecoin.
   - L1/L2, DeFi, oracle, RWA, AI, gaming e meme precisam criterios proprios.

## P2 - Versao Pro

1. Comparador fundamental.
   - SOL vs ETH, ARB vs OP, LINK vs PYTH, PEPE vs DOGE, AVAX vs NEAR.

2. Hold-to-2027 engine.
   - Nota de tese macro, narrativa, risco regulatorio, unlocks, receita, desenvolvimento e competencia.

3. Detector de hype artificial.
   - Social growth, engagement real, bots, discrepancia seguidores/volume/liquidez.

4. Relatorio exportavel.
   - PDF/PNG com fontes, data, score e risco.

5. Historico de revisoes.
   - Salvar analises por data para ver se fundamento melhorou ou piorou.

## Plano tecnico sugerido

### Etapa 1 - Contrato de dados seguro

Criar tipos:

```ts
type DataConfidence = "confirmed" | "estimated" | "ai_inferred" | "unavailable";

type SourcedValue<T> = {
  value: T | null;
  source: string;
  confidence: DataConfidence;
  updatedAt?: string;
  warning?: string;
};
```

### Etapa 2 - Backend como fonte unica

Novo modulo:

```txt
backend/src/services/fundamentals/
  fundamentalAggregator.js
  fundamentalScoreEngine.js
  tokenomicsUnlockService.js
  contractRiskService.js
  onchainHoldersService.js
  projectIdentityService.js
  holdAssessmentEngine.js
```

### Etapa 3 - UI com transparencia

Cada card deve mostrar:
- valor;
- fonte;
- confianca;
- dado faltante;
- impacto no score.

### Etapa 4 - Testes

Criar testes para:
- moeda sem equipe publica;
- moeda sem GitHub;
- token com honeypot;
- token com sell tax alto;
- token com FDV muito maior que market cap;
- memecoin com comunidade grande e utilidade fraca;
- L2 com unlock proximo;
- BTC sem contrato, sem penalizacao indevida;
- Solana/native assets sem GoPlus, com seguranca adaptada.

## Melhorias de produto

1. Trocar "estrategia" por recomendacao responsavel:
   - Comprar para longo prazo
   - Comprar apenas pequeno valor
   - Aguardar melhor preco
   - Apenas especulacao
   - Nao comprar
   - Evitar completamente

2. Mostrar percentual maximo sugerido da carteira:
   - BTC/ETH forte: ate limite configuravel pelo usuario
   - projetos bons com risco: pequeno/medio
   - memecoins: especulacao pequena
   - contrato perigoso: 0%

3. Mostrar "Dados faltantes que impedem confianca".

4. Separar fundamento de mercado atual:
   - Fundamento do projeto
   - Risco de mercado atual
   - Risco de contrato
   - Tese de hold

## Prioridade absoluta

Antes de qualquer melhoria visual, corrigir a confianca da informacao. Aba bonita com fundamento fraco pode prejudicar o usuario mais do que ajudar.
