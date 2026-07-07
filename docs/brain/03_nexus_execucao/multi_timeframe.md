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
