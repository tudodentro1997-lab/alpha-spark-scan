# Trade Monitor

Nota especifica para monitoramento de trades TEST/REAL/simulados.

## Objetivo

Evitar fechamento cedo demais por ruido e evitar segurar trade morto.

## Deve monitorar

- PnL.
- MFE.
- MAE.
- Tempo em trade.
- Health score.
- Momentum contra.
- CHOCH contra.
- VWAP perdida/recuperada.
- Volume contrario.
- Falha de continuacao.
- Necessidade de break-even/trailing/reducao.

## Auditoria pos-stop

Quando um trade operacional fecha em stop/perda, o sistema deve registrar uma auditoria em `StopLossAudit` sem alterar o resultado do trade.

A auditoria compara o plano original com o comportamento posterior do ativo em 5m, 15m, 30m e 1h, classifica possiveis causas como liquidez, fake breakout, stop curto, volatilidade, erro de entrada, conflito multi-timeframe ou perda normal, e salva hipoteses para estudo estatistico.

Essas conclusoes nao podem recalibrar automaticamente o motor principal. Qualquer ajuste futuro precisa de amostra suficiente, replay/walk-forward e validacao separada.

## Regras por tipo de trade

- Continuacao/pullback: nao fechar so por candle contrario de 1m.
- Reversao: exigir resposta mais rapida e stop mais curto.
- Breakout: se perder aceite/reteste, reduzir ou sair.
- Squeeze: cuidado com fakeout e volatilidade inicial.

## Links

- [[entrada_stop_tp]]
- [[risk_guard]]
- [[auditoria_simulada]]
- [[nexus_execucao]]
- [[backtest]]

## 2026-08-19 - Monitor pessoal Binance Spot

- `personalSpotExecutionService.monitorPersonalSpotOpenTrades()` roda a cada 30 segundos em timer separado do `TradeMonitorEngine` global.
- O monitor usa exclusivamente a credencial criptografada vinculada ao `userId`/`exchangeAccountId` da conta pessoal autorizada.
- Consulta os dois order IDs filhos da OCO. Fill de TP ou stop fecha o `Trade` local com preco, quantidade, taxa em USDT, PnL e indicador `pnlReliable`.
- OCO degradada dispara cancelamento das ordens remanescentes e venda a mercado de emergencia. Falha inconclusiva desarma novas entradas e grava `DESYNC_REQUIRES_ATTENTION`.
- Tres erros consecutivos de sincronizacao desarmam novas entradas, mas uma falha isolada de rede nao fabrica fechamento.
- O saldo total da moeda base deve cobrir pelo menos 98% da quantidade protegida; divergencia desarma o executor e bloqueia nova compra.
- Um fill persistido como `PENDING/ENTRY_FILLED` sem IDs filhos da OCO e recuperado pelo monitor com saida de emergencia.
- Antes de nova entrada, o executor aplica limite de operacoes em 24h, perda em 24h, perda em 7 dias e bloqueia PnL fechado nao confiavel ate revisao.
- Saida antecipada por deterioracao analitica permanece proposta; nao foi ligada sem replay/shadow.
