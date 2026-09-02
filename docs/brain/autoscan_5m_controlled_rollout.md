# Autoscan 5m - Promocao controlada

## Modos

`AUTOSCAN_5M_MODE=off` preserva o scanner 15m e nao calcula a rota 5m.

`AUTOSCAN_5M_MODE=shadow` calcula o 5m com candles fechados, desativa o Auto Learner para essa rota, registra o snapshot e nao publica nem executa.

`AUTOSCAN_5M_MODE=feed` publica o 5m com `AUTOSCAN_5M_FEED_ONLY`. O card informa que a leitura esta em validacao e o contrato de execucao permanece bloqueado.

`AUTOSCAN_5M_MODE=operational` torna o 5m elegivel para os mesmos contratos finais, cooldown, Risk Guard e deduplicacao do executor. O scheduler usa esse modo por padrao apos a aprovacao de 2026-08-09.

Chamadas avulsas sem perfil explicito continuam resolvendo para `off`. O perfil oficial do scheduler define `operational`; um valor de ambiente valido pode substituir esse padrao.

## Politica operacional aprovada

- Descoberta Futures a cada 5 minutos.
- Tese estrutural em 15m; gatilho operacional em candle 5m fechado.
- Score minimo 70 no 5m e alinhamento direcional com 15m de score pelo menos 55.
- Entrada somente com plano oficial aprovado, alvo estrutural ou consciente do setup e sem blocker de timing.
- Rota direta limitada a `SCOUT`, com multiplicador padrao de 0,25 e teto de 0,35.
- Gestao `fast_5m_scalp`: 80% no TP1, 15% no TP2, 5% no TP3 e protecao antecipada por break-even.

O campo `maxHoldMinutes: 45` e informativo nesta etapa. Nao existe encerramento forcado por tempo; a saida continua dependente das ordens de protecao e do monitor de trades.

## Evidencia

Os snapshots sao append-only e ficam, por padrao, em:

`backend/.data/autoscan-5m-shadow/snapshots.jsonl`

Cada registro congela a decisao 5m, a baseline 15m, plano, blockers, qualidade dos dados e ledger anti-repaint. O resultado futuro permanece nulo no snapshot original.

Resumo da coleta:

```powershell
npm.cmd run audit:autoscan-5m
```

Replay com candles historicos fechados:

```powershell
npm.cmd run replay:autoscan-5m -- <snapshots.jsonl> <candles.json> <custo-percentual>
```

O replay entra somente na abertura do candle posterior ao candle de decisao. Se TP e stop forem tocados no mesmo candle, considera stop primeiro. MFE e MAE param no primeiro encerramento.

## Gate de acompanhamento

Mesmo em `operational`, coletar casos independentes e deduplicados, LONG e SHORT, diferentes ativos e regimes. Comparar 5m, 15m e 5m alinhado ao 15m por expectativa em R, Profit Factor, drawdown, MFE, MAE, custos, timing e acerto direcional em 30m, 2h, 4h e 8h.

Reverter para `shadow` se surgir lookahead, geometria invalida, alvo apenas matematico executavel, conflito 5m/15m encaminhado para execucao ou degradacao relevante do tempo do scanner.

Essa liberacao aumenta a capacidade de encontrar e administrar trades curtos. Ela nao comprova lucratividade; resultado financeiro deve ser medido em replay, shadow e operacao controlada com custos reais.
