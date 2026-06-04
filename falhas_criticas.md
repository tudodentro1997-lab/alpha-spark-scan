# Falhas Criticas - Aba Analise Fundamentalista

## CRITICO - Fallback estatico com cara de auditoria real

Arquivo: `backend/src/services/fundamentalService.js`

Funcoes/linhas:
- `generateAdvancedAudit`, linhas 168-249
- fallback para `getStaticAudit`, linhas 256-313

Problema: quando Gemini falha ou nao esta disponivel, o sistema retorna uma conclusao pronta. Para BTC/ETH/SOL, a confianca vem como "Alta"; para outros tokens, "Media".

Impacto: o usuario pode acreditar que houve auditoria atualizada de equipe, vesting e riscos quando houve apenas fallback.

Correcao: adicionar `analysisMode: "fallback"`, `confidence: "Baixa"`, `dataGaps`, cap de score e aviso visual obrigatorio.

## CRITICO - Nao existe fonte/confianca por campo

Arquivos:
- `backend/src/services/fundamentalService.js`
- `src/lib/fundamental-api.ts`
- `src/components/FundamentalAnalysis.tsx`

Problema: a tela nao distingue dado confirmado, estimado, inferido por IA e indisponivel.

Impacto: alto risco de recomendacao com aparencia institucional sem lastro.

Correcao: criar `sourceLedger` por secao e campo.

## CRITICO - Vesting/unlock real nao existe

Arquivo: `backend/src/services/fundamentalService.js`

Linhas:
- prompt sobre vesting: 215-217
- fallback generico: 305

Problema: a aba fala de desbloqueio, mas nao consulta fonte de unlock. Usa supply circulante como proxy.

Impacto: pode aprovar token antes de unlock grande de equipe/VC.

Correcao: integrar CryptoRank, DropsTab, VestLab ou TokenUnlocks; se nao houver dado, penalizar e mostrar "cronograma indisponivel".

## ALTO - Score duplicado e inconsistente

Arquivo: `src/lib/fundamental-api.ts`

Linhas:
- `calcScore`: 251-302
- render UI: `src/components/FundamentalAnalysis.tsx`, 226-231

Problema: score e calculado no frontend; maximos da UI nao batem perfeitamente com as escalas internas.

Impacto: score pode ficar visualmente enganoso.

Correcao: calcular no backend, retornar breakdown fechado e renderizar sem recalcular.

## ALTO - Hold longo prazo sem motor proprio

Arquivos:
- `src/lib/fundamental-api.ts`, linhas 337-348
- `backend/src/services/fundamentalService.js`, linhas 263-300

Problema: estrategia "Hold longo prazo" nasce de heuristica/fallback ou IA sem tese quantitativa propria.

Impacto: recomendacao pode induzir usuario a segurar projeto com risco oculto.

Correcao: criar `holdAssessmentEngine` com criterios obrigatorios e bloqueios duros.

## ALTO - On-chain e holders estao praticamente ausentes

Arquivo: `backend/src/services/fundamentalService.js`, linhas 397-400

Problema: `holders` e `topHoldersConcentracao` existem no modelo, mas retornam `null`.

Impacto: nao identifica concentracao de supply, baleias, carteira da equipe, tesouraria ou risco de dump.

Correcao: integrar explorers e GoPlus holder endpoints quando disponivel.

## ALTO - Rota aberta pode gerar custo e abuso

Arquivo: `backend/src/routes/marketRoutes.js`, linha 25

Problema: `/market/fundamental` nao exige autenticacao nem creditos, diferente de `/market/analyze` e `/market/scan`.

Impacto: custo de IA/API, abuso e rate limit publico.

Correcao: proteger a rota ou separar versao free sem Gemini e versao Pro com creditos.

## MEDIO - CoinGecko symbol matching pode escolher ativo errado

Arquivo: `backend/src/services/fundamentalService.js`, linhas 36-40

Problema: se nao encontrar simbolo exato, pega o primeiro resultado.

Impacto: em ticker ambiguo, pode auditar moeda errada.

Correcao: exigir confirmacao por id, market cap rank, contrato ou lista de candidatos quando houver ambiguidade.

## MEDIO - Comunidade pode inflar score

Arquivo: `src/lib/fundamental-api.ts`, linhas 282-284

Problema: seguidores de Twitter aumentam comunidade ate 25 pontos sem validar engajamento real ou bots.

Impacto: memecoin com hype artificial pode parecer mais saudavel.

Correcao: usar engajamento, crescimento, relacao likes/seguidores, posts recentes e fontes sociais.

## MEDIO - Dados de derivativos aparecem em aba fundamentalista

Arquivos:
- `backend/src/services/fundamentalService.js`, linhas 43-59 e 315-347
- `src/components/FundamentalAnalysis.tsx`, linhas 330-405

Problema: OI/funding sao contexto de mercado, nao fundamento de projeto.

Impacto: usuario pode confundir trade curto prazo com qualidade de hold.

Correcao: mover para bloco "Risco de mercado atual" e impedir que pese no score fundamental principal.
