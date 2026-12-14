# Correcao da Auditoria Comparativa 1.0

**Data:** 30/07/2026
**Branch:** `fix/auditoria-comparativa-measuring-instrument-1.0`
**Escopo:** instrumento de replay e classificacao de evidencias; sem recalibracao quantitativa.

## Veredito

Os numeros anteriores de BTC 2025 foram **tecnicamente invalidados**. Eles nao provam taxa de acerto, qualidade de blockers, lucro, prejuizo ou frequencia operacional do motor.

O patch corrige o instrumento para que a proxima execucao seja comparavel e auditavel. Nenhum peso, threshold, blocker ou regra de liberacao foi afrouxado.

## Problemas corrigidos

| Prioridade | Problema anterior | Correcao |
|---|---|---|
| P0 | Posicoes abertas recebiam apenas um candle de 5m por hora | Relogio de execucao 5m independente do relogio de decisao |
| P0 | Replay rotulado 1h chamava o motor em 15m | `analysisTargetTimeframe` e validacao de divergencia |
| P0 | Workflow analisava somente a cada 4 horas | `decisionSampleStep=1` para validacao final |
| P0 | Workflow fazia patch Python no codigo em tempo de execucao | Patch removido; checkout usa o commit solicitado |
| P0 | Plano era considerado preenchido mesmo sem tocar a entrada | Estado `NOT_FILLED` e MFE/MAE somente depois do fill |
| P0 | Parcial TP seguida de stop recebia lucro sem pesos de saida | PnL fica `null` sem politica explicita; parcial nao conta como win cheio |
| P0 | Evento sem TP nem SL era bloqueio correto | Resultado passa a inconclusivo (`wasCorrectBlock=null`) |
| P1 | ADX nao seguia integralmente Wilder | ADX `WILDER_V2` com valor atual/anterior testados |
| P1 | RSI e Stochastic RSI planos retornavam 100 | Mercado plano retorna 50 neutro e versao e registrada |
| P1 | Texto contendo volume ou `available=true` confirmava fluxo | Exige score ou fluxo quantitativo alinhado com a direcao |
| P1 | Score ordinal podia parecer probabilidade | `ORDINAL_TECHNICAL_SCORE`, `probabilityCalibrated=false`, pesos V1 documentados em 1,10 |
| P1 | Evidencia nao identificava claramente codigo/configuracao | Resultado inclui commit, ref, Node, plataforma, timezone e hash de configuracao |
| P1 | Proxies de derivativos podiam parecer dados reais | Modo padrao desativado e ablacao sintetica precisa ser explicita |

## Validacao executada

- Testes focados do replay, indicadores, watcher, avaliador e rejeicoes: **53/53 PASS**.
- Testes focados de score: **4/4 PASS**.
- Build Vite de producao: **PASS**.
- `git diff --check`: **PASS**.

### Suite completa

`npm test` nao concluiu por inconsistencia preexistente de dependencias: quatro suites frontend nao encontram `@testing-library/dom`. O `package.json` tambem declara `yahoo-finance2`, mas o pacote nao possui entrada raiz correspondente no lockfile usado por `npm ci`; os testes focados que importam o backend exigiram a dependencia local ja instalada no repositorio principal. Essas lacunas nao foram mascaradas e permanecem registradas em `bugs_abertos.md`.

## Falha preexistente fora do patch

O teste `getAiSignal keeps qualified mathematical TP1 diagnostic-only without structural target` continua falhando. A expectativa e contraditoria com o contrato atual: exige ao mesmo tempo `qualifiedMathematicalTP=true` e bloqueio `TP1_MATHEMATICAL_NOT_EXECUTABLE`, enquanto a implementacao define qualificacao somente quando a execucao nao esta bloqueada. Esta regra quantitativa nao foi alterada nesta branch; deve receber decisao de produto e teste historico separado.

## Proximo teste valido

Executar novamente BTC 2025 com:

```text
executionTimeframe=5m
decisionTimeframe=1h
analysisTargetTimeframe=1h
decisionSampleStep=1
derivativesMode=disabled
endTime fixo
```

Depois, recalcular a partir dos eventos brutos:

- fills e `NOT_FILLED`;
- TP, SL e inconclusivos;
- MFE/MAE depois do fill;
- PnL apenas quando a politica de parciais estiver definida;
- utilidade de blocker sem contar inconclusivos como acerto;
- desempenho por setup, direcao, regime e periodo.

Enquanto esse replay nao for concluido, a decisao permanece **NO-GO para recalibracao e execucao automatica baseada na evidencia antiga**.
