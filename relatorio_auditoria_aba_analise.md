# Auditoria da Aba Analise Fundamentalista - Alpha Spark Scan

Data da auditoria: 2026-06-04

Escopo: auditoria estatica do codigo real da aba Analise/Fundamentos. Nao foi feita consulta live nas APIs externas nesta etapa; a avaliacao abaixo mede o que o sistema implementa hoje, quais fontes ele chama e quais riscos existem quando essas fontes falham.

## Diagnostico Geral

Veredito brutal: a aba Analise faz uma analise parcialmente fundamentalista, mas ainda nao esta pronta para ser vendida como avaliacao confiavel de investimento de medio/longo prazo. Ela consegue buscar dados basicos de mercado, liquidez DEX, listagens, dev activity via CoinGecko, dados de derivativos da Binance Futures, seguranca parcial via GoPlus e uma conclusao por IA. Isso e util.

O problema e que ela ainda nao prova fundamentos profundos: nao verifica unlocks reais em fontes de vesting, nao consulta holders/concentracao on-chain, nao valida links oficiais, nao confirma equipe em fontes independentes, nao mede TVL/receita/usuarios via DefiLlama/Token Terminal, nao diferencia suficientemente produto real de narrativa e ainda usa fallback textual estatico quando a IA falha.

Classificacao final: REPROVADO TEMPORARIAMENTE.

Score geral da aba: 4.4/10.

## Fluxo Real da Aba

Frontend principal:
- `src/components/FundamentalAnalysis.tsx`, linhas 107-167: componente da aba, controla busca, loading, erro e renderizacao do resultado.
- `src/components/FundamentalAnalysis.tsx`, linhas 225-231: mostra score por familias: liquidez, tokenomics, unlock, seguranca, equipe e comunidade.
- `src/components/FundamentalAnalysis.tsx`, linhas 234-257: mostra market cap, FDV, supplies e percentual circulante.
- `src/components/FundamentalAnalysis.tsx`, linhas 259-301: mostra perfil tecnico/contrato e auditoria GoPlus quando existe.
- `src/components/FundamentalAnalysis.tsx`, linhas 308-340: mostra liquidez DEX, volume, OI e funding.
- `src/components/FundamentalAnalysis.tsx`, linhas 426-540: mostra comunidade, dev activity, idade, equipe e vesting.
- `src/components/FundamentalAnalysis.tsx`, linhas 545-604: conclusao final de analista.

API frontend:
- `src/lib/fundamental-api.ts`, linhas 10-24: fetcher retorna `null` em erro, sem expor motivo granular de falha para a tela.
- `src/lib/fundamental-api.ts`, linhas 29-204: tipos do payload fundamentalista.
- `src/lib/fundamental-api.ts`, linhas 251-302: recalcula score no frontend.
- `src/lib/fundamental-api.ts`, linhas 351-418: chama `/market/fundamental`, converte dados e recalcula derivados.

Rota e controller:
- `backend/src/routes/marketRoutes.js`, linha 25: `/market/fundamental` esta exposta apenas com `apiLimiter`, sem `requireAuth` nem creditos.
- `backend/src/controllers/marketController.js`, linhas 811-815: chama `fundamentalService.analyze(symbol)` e devolve o resultado.

Servico real:
- `backend/src/services/fundamentalService.js`, linhas 11-13: fontes implementadas: CoinGecko, DexScreener e Binance Futures.
- `backend/src/services/fundamentalService.js`, linhas 36-40: resolve moeda no CoinGecko por simbolo ou primeiro resultado.
- `backend/src/services/fundamentalService.js`, linhas 62-74: busca pares DEX via DexScreener.
- `backend/src/services/fundamentalService.js`, linhas 94-100: coleta CoinGecko detail, DexScreener, historico BTC/ETH e Binance Futures.
- `backend/src/services/fundamentalService.js`, linhas 110-126: seleciona um contrato em redes suportadas e chama GoPlus.
- `backend/src/services/fundamentalService.js`, linhas 145-165: GoPlus verifica honeypot, taxas, cannot sell all, open source, mint e owner renounced.
- `backend/src/services/fundamentalService.js`, linhas 168-249: usa Gemini para equipe, vesting e conclusao, com prompt anti-alucinacao.
- `backend/src/services/fundamentalService.js`, linhas 256-313: fallback estatico quando Gemini falha.
- `backend/src/services/fundamentalService.js`, linhas 377-451: monta resultado final com tokenomics, liquidez, comunidade, contrato, setor, devData e securityAudit.

## Fontes Realmente Usadas

Usadas hoje:
- CoinGecko: busca, detalhes do ativo, market data, tickers, community data, developer data, historico 7d.
- DexScreener: pares DEX, liquidez e volume por par.
- Binance Futures: open interest, historico de OI e funding.
- GoPlus Security: seguranca de contrato em algumas redes EVM.
- Gemini: inferencia de equipe, vesting e conclusao.

Nao usadas hoje no fluxo da aba:
- CoinMarketCap, DefiLlama, Messari, Token Terminal, CryptoRank, ICODrops, VestLab, DropsTab, Dune, LunarCrush, Santiment, GitHub API direta, Etherscan/BscScan/Solscan/Arbiscan diretos, CertiK, Hacken, PeckShield, SlowMist, RugDoc, TokenSniffer, Dextools, GeckoTerminal.

## O Que Esta Implementado Corretamente

1. O sistema nao depende apenas de preco. Ele coleta market cap, FDV, supply, volume, listagens, comunidade, dev activity, liquidez DEX e seguranca parcial.
2. Existe tentativa real de evitar alucinacao no prompt Gemini. Em `backend/src/services/fundamentalService.js`, linhas 211-219, o prompt manda nao inventar equipe nem unlocks.
3. GoPlus cobre riscos graves para tokens EVM suportados: honeypot, taxas altas, cannot sell all, mint e owner.
4. A tela mostra alerta quando distribuicao de equipe/investidores nao foi verificada, em `src/components/FundamentalAnalysis.tsx`, linhas 254-256.
5. A aba distingue parcialmente memecoin de projetos de infraestrutura pelo setor em `src/lib/fundamental-api.ts`, linhas 237-248.

## O Que Esta Parcial

1. Identificacao do projeto: pega nome, simbolo, categorias, site, whitepaper e contrato pelo CoinGecko, mas nao valida se os links sao oficiais ou atuais.
2. Tokenomics: pega supply, circulating supply, market cap e FDV, mas nao pega alocacao real, equipe, investidores, tesouraria, proximo unlock e pressao vendedora.
3. Seguranca: GoPlus e bom para EVM suportado, mas nao cobre todos os contratos, nao valida explorador diretamente e nao cruza CertiK/Hacken/PeckShield/SlowMist.
4. Liquidez: pega volume e liquidez DEX, mas nao mede profundidade de book, spread real, concentracao de liquidez nem volume falso de forma robusta.
5. Comunidade: pega numeros basicos, mas nao mede engajamento real, bots, qualidade dos comentarios ou crescimento.
6. Desenvolvimento: usa `developer_data` do CoinGecko, mas nao valida GitHub diretamente, releases, issues, docs, SDKs ou repos privados.
7. Recomendacao de hold: existe campo `estrategia`, mas falta recomendacao disciplinada com horizonte, perfil de risco, percentual maximo de carteira e condicoes que mudariam a tese.

## Falhas Criticas

### CRITICO - Fallback estatico pode parecer analise real

Onde: `backend/src/services/fundamentalService.js`, linhas 256-313.

O que esta errado: se Gemini falha, o sistema retorna textos estaticos com `confiancaAnalise: "Alta"` para BTC/ETH/SOL e `confiancaAnalise: "Media"` para outros tokens.

Impacto: a tela pode mostrar uma conclusao confiante sem auditoria atualizada de equipe, vesting ou riscos recentes.

Correcao: o fallback deve vir com `analysisQuality: "degraded"`, `sourceConfidence: "low"`, `dataGaps`, score limitado e aviso visual. Nunca usar "Alta" no fallback.

### CRITICO - Nao existe ledger de fontes por campo

Onde: payload de `fundamentalService.analyze` e tipos em `src/lib/fundamental-api.ts`, linhas 172-204.

O que esta errado: a tela nao sabe se um campo veio de CoinGecko, DexScreener, GoPlus, Gemini, heuristica ou fallback.

Impacto: usuario nao consegue diferenciar dado confirmado de inferencia.

Correcao: adicionar `sources`, `sourceConfidence`, `dataQuality`, `missingData` por secao.

### CRITICO - Unlock real nao e consultado

Onde: `backend/src/services/fundamentalService.js`, linhas 215-217 e 305; `src/components/FundamentalAnalysis.tsx`, linhas 492-540.

O que esta errado: a aba fala de vesting, mas nao integra TokenUnlocks/CryptoRank/VestLab/DropsTab. O risco e inferido por circulating supply.

Impacto: pode recomendar hold de token com grande unlock proximo.

Correcao: integrar fonte de unlock real e, se indisponivel, marcar `unlockStatus: "unknown"` e penalizar forte.

### ALTO - Hold de longo prazo pode ser recomendado por heuristica fraca

Onde: `src/lib/fundamental-api.ts`, linhas 337-348, e fallback backend linhas 267-295.

O que esta errado: market cap alto ou projeto conhecido tende a virar "Hold longo prazo" sem checar tese ate 2027, receita, TVL, roadmap, competencia e risco regulatorio.

Impacto: recomendacao pode ficar irresponsavel.

Correcao: criar motor de hold separado com pesos para utilidade, receita/uso, seguranca, unlocks, liquidez, equipe, desenvolvimento, narrativa e concentracao on-chain.

### ALTO - Score e recalculado no frontend

Onde: `src/lib/fundamental-api.ts`, linhas 251-302.

O que esta errado: o backend coleta dados e o frontend recalcula nota. Isso duplica regra e cria risco de divergencia entre API, painel e futuras telas.

Impacto: usuarios podem ver score diferente do que o backend considera.

Correcao: score final deve nascer no backend, com breakdown auditavel. Frontend apenas renderiza.

### ALTO - Campo de holders e concentracao existe mas fica nulo

Onde: `src/lib/fundamental-api.ts`, linhas 63-70; backend `fundamentalService.js`, linhas 397-400.

O que esta errado: o modelo promete holders e concentracao, mas o servico retorna `holders: null` e `topHoldersConcentracao: null`.

Impacto: nao detecta baleias, concentracao de supply, carteiras da equipe ou risco de dump.

Correcao: integrar exploradores e GoPlus holder analysis quando disponivel.

### ALTO - Rota fundamental esta aberta sem autenticacao/creditos

Onde: `backend/src/routes/marketRoutes.js`, linha 25.

O que esta errado: `/market/fundamental` usa apenas rate limiter. Outras rotas de analise exigem auth/creditos.

Impacto: pode gerar custo de IA/API e abuso publico.

Correcao: aplicar `requireAuth` e plano/creditos ou criar endpoint free limitado sem Gemini.

## Score Fundamentalista Atual

Score exibido: 0 a 100 por familias:
- liquidez: max 25
- tokenomics: max 20 na UI, mas a funcao retorna ate 15
- unlock: max 20 na UI, mas a funcao retorna ate 15
- seguranca: max 15
- equipe: max 10 na UI, mas a funcao pode retornar 15
- comunidade: max 10 na UI, mas a funcao pode retornar 25

Problema matematico: os maximos exibidos na UI nao batem exatamente com a funcao `calcScore`. Em `src/components/FundamentalAnalysis.tsx`, linhas 226-231, os maximos visuais sao 25/20/20/15/10/10. Em `src/lib/fundamental-api.ts`, linhas 259-284, os scores reais podem somar 15/15/15/15/15/25. Isso distorce leitura visual e pesos.

Problema conceitual: o score nao tem peso explicito para utilidade real, produto, receita, TVL, desenvolvimento robusto, on-chain, holders, roadmap, parcerias verificadas e potencial ate 2027.

## Teste de Alucinacao

O backend tem uma boa instrucao anti-alucinacao no prompt Gemini, mas a protecao nao e suficiente:

- Se Gemini retorna JSON plausivel com nomes errados, nao ha validador externo.
- Se Gemini falha, `getStaticAudit` preenche conclusao.
- O frontend nao mostra quais frases vieram de IA.
- A tela nao obriga `dados indisponiveis` em equipe, vesting e hold quando as fontes primarias estao ausentes.

Classificacao: risco alto de conclusao bonita demais em ativos pequenos.

## Teste por Tipo de Moeda

Grandes como BTC, ETH, SOL, BNB e LINK:
- A aba tende a funcionar melhor porque CoinGecko tem mais dados, tickers, historico e dev activity.
- Ainda falta analise de tese ate 2027, receita, TVL e comparacao competitiva.

Medias como ARB, OP, INJ, NEAR e AVAX:
- A aba captura market data e categorias.
- Falha em unlocks reais e pressao de VC, que sao cruciais nesses ativos.

Memecoins como PEPE, FLOKI, BONK e WIF:
- A aba penaliza parcialmente setores meme.
- Ainda pode mostrar oportunidades e score razoavel se liquidez/comunidade forem fortes.
- Deve ter modo memecoin separado com foco em contrato, liquidez, holders, CEX, comunidade artificial e risco de ciclo.

Microcaps:
- Hoje e o caso mais perigoso. Sem fonte oficial, sem GoPlus ou com DexScreener errado, a aba pode ficar dependente de heuristica e IA.

## Perguntas Obrigatorias

1. A aba Analise realmente faz analise fundamentalista?
Parcialmente. Ela coleta fundamentos basicos, mas nao e auditoria fundamental completa.

2. Ela mistura analise grafica com fundamento?
Sim, parcialmente. Funding, OI, performance 7d e sentimento de mercado sao dados de mercado/trading, nao fundamentos de hold. Podem ficar, mas precisam ser rotulados como "risco de mercado", nao como fundamento.

3. Ela consegue explicar o que o projeto faz?
Depende da descricao do CoinGecko e da IA. Nao valida produto real.

4. Ela identifica utilidade real do token?
Muito parcialmente. `calcNotaUtilidade` usa categorias e palavras-chave, nao analisa captura de valor do token.

5. Ela verifica contrato e seguranca?
Parcialmente via GoPlus para redes EVM suportadas.

6. Ela verifica tokenomics e unlocks?
Tokenomics basica sim. Unlock real nao.

7. Ela identifica liquidez fraca?
Parcialmente via DexScreener e volume 24h.

8. Ela identifica equipe anonima?
So se Gemini inferir ou fallback disser. Nao verifica fonte oficial/LinkedIn.

9. Ela identifica projeto abandonado?
Parcialmente por `developer_data` do CoinGecko. Nao confirma GitHub diretamente.

10. Ela identifica hype sem fundamento?
Ainda fraco. Comunidade grande pode aumentar score.

11. Ela diferencia moeda solida de especulativa?
Parcialmente por categoria, market cap e IA.

12. Ela recomenda hold com responsabilidade?
Ainda nao. Falta recomendacao com limite de carteira, horizonte, condicoes e dados faltantes.

13. Ela inventa dados?
O prompt tenta evitar, mas o fallback estatico pode mascarar ausencia de dados. Sem ledger de fonte, o usuario nao sabe.

14. Ela usa fontes confiaveis?
Usa algumas fontes boas, mas faltam fontes fundamentais essenciais.

15. Ela da nota coerente?
Nem sempre. Pesos visualmente inconsistentes e falta de dados podem gerar nota enganosa.

16. Ela esta pronta para o publico?
Nao, se for vendida como analise fundamentalista de hold. Pode ir ao publico apenas como "beta informativo" com avisos fortes e sem recomendacao de compra.

17. O que precisa corrigir antes do lancamento?
Fonte por campo, fallback degradado, unlock real, seguranca/holders, score backend unico, recomendacao de hold responsavel.

## Notas 0-10

| Capacidade | Nota |
|---|---:|
| Qualidade das fontes | 5 |
| Identificacao do projeto | 6 |
| Analise de utilidade | 4 |
| Tokenomics | 4 |
| Seguranca | 5 |
| Liquidez | 6 |
| Comunidade | 4 |
| Equipe | 3 |
| Desenvolvimento | 5 |
| On-chain | 2 |
| Recomendacao de hold | 3 |
| Clareza para usuario comum | 6 |
| Robustez geral | 4 |

## Veredito Final

A aba Analise tem uma boa base de produto, mas ainda esta mais perto de um "painel de dados + conclusao IA" do que de uma auditoria fundamentalista institucional.

Pode usar para publico hoje?
Nao como recomendacao de investimento. So como beta informativo.

Pode dizer se uma moeda e boa para hold ate 2027?
Ainda nao com confianca. Falta unlock real, holders, produto/receita, equipe verificada e tese comparativa.

Os 5 pontos que precisam ser corrigidos antes de liberar:
1. Adicionar fonte/confianca/dados faltantes em cada campo.
2. Remover conclusao confiante de fallback e marcar modo degradado.
3. Integrar unlock/vesting real.
4. Integrar holders/concentracao/contrato/explorer com penalidades duras.
5. Mover score para backend, corrigir pesos e criar recomendacao de hold responsavel.
