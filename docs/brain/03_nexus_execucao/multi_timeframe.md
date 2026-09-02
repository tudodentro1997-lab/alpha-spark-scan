# Multi-Timeframe

Nota especifica para uso de timeframes no motor.

## Funcoes por timeframe

- 1D: contexto macro.
- 4H: tendencia/contexto forte.
- 1H: setup principal.
- 15m: confirmacao/timing curto.
- 5m: microestrutura/gatilho.
- 1m: gatilho muito curto; usar com cuidado por ruido.

## Regras

- Timeframe menor pode antecipar scout, mas nao deve sozinho invalidar contexto maior.
- 1m nao pode virar tese principal.
- Falta de 4H/1D deve reduzir confianca ou bloquear execucao cheia.
- Analise manual, varredura e backtest precisam explicitar quais timeframes usaram.

## Conflitos

Quando LTF e HTF discordarem:

- Spot publico: short vira alerta/protecao, nao ordem.
- Scout pode existir contra HTF, mas entrada cheia exige justificativa.
- Reversao contra HTF exige sweep/reclaim/CHOCH e stop curto.

## Registro de mudancas

### 2026-08-03 - Tese 15m e gatilho 5m em shadow

- A pesquisa separa a tese fechada de 15m do gatilho fechado de 5m.
- Direcao, setup, entrada, stop e alvos ficam congelados no 15m.
- O 5m nao gera direcao concorrente; apenas confirma, aguarda, invalida pela estrutura ou expira.
- O primeiro candle 5m elegivel precisa fechar depois da criacao da tese.
- 1H/4H continuam contexto do motor oficial; esta camada nao os substitui.
- No Radar Futures, o scanner cria a tese fechada em 15m e a encaminha ao gatilho 5m. O executor so pode ser chamado pelo Radar apos uma confirmacao em candle 5m fechado.
- Para validacao ao vivo sem risco, `NEXUS_FUTURES_15M_5M_SHADOW_ONLY=true` registra a decisao e impede ordem real.

Links: [[execution_watcher]], [[backtest]], [[motor_continuacao]].

### 2026-07-11 - Estado contextual por timeframe

- Cada leitura MTF agora separa tendencia saudavel, pullback, compressao, ignicao, extensao, exaustao, reversao em formacao, range e falta de dados.
- RSI extremo isolado nao cria reversao nem continuacao automatica.
- Perda de MACD/ADX, rejeicao, extensao e RSI extremo formam risco de exaustao contextual.
- Conflito macro/micro retorna `WAIT` e nao transforma pullback/reversao curta em entrada oposta automatica.
- Relatorio: [[auditoria_reestruturacao_motor_andros_2026_07_11]].

### 2026-07-07 - Contexto MTF de medias moveis

- Criado `buildMultiTimeframeMAContext()` para montar leitura EMA21/50/200 por 5m, 15m, 1h, 4h e 1d usando apenas candles fechados recebidos pelo pipeline.
- `MultiTimeframeBiasAgent` passa a preferir `multiTimeframeMAContext` quando disponivel e manter `classifyBias()` como fallback.
- HTF contra nao bloqueia pre-movimento; gera alerta/reducao de confianca e deve bloquear somente confirmacao/executavel em etapa operacional futura.
- O contexto MTF de medias ainda e shadow/informativo e nao altera score oficial.

### 2026-07-03 - Adapter MTF oficial para o Mapa de Validacao

- Criado `backend/src/services/analysis/mtfAdapter.js` para ler `multiTimeframeComposite` e normalizar direcoes 1D/4H/1H em `LONG`, `SHORT` ou `NEUTRAL`.
- `generateValidationMap()` usa esse adapter quando `marketData.multiTimeframeComposite`/`mtfComposite` existir e so usa `marketData.trend` como fallback.
- Essa decisao evita que o Mapa de Validacao tenha uma segunda leitura multi-timeframe divergente do motor principal.

## Links

- [[motor_visao_geral]]
- [[motor_reversao]]
- [[motor_continuacao]]
- [[backtest]]
- [[varredura_automatica]]
