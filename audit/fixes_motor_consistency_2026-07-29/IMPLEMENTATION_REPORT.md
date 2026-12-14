# Relatorio de implementacao

- `rawSignal`, `technicalScore`, `analysisStage` e `decisionSnapshot` representam a decisao tecnica.
- Actions de Manual, Autoscan, Sinais Automaticos e Radar nao recalculam a tese.
- Shadow permanece em telemetria e nao cria direcao, plano, scout ou entrada.
- `normalizeClosedCandles()` usa `closeTime <= asOfTime` e detecta aberto, duplicata, gap e desordem.
- Radar usa `exchange + marketType + symbol`; derivativos usam contrato tri-state.
- Sinal nao reobservado vira historico com `REVALIDATION_REQUIRED`.
- CVD inicia explicitamente no servidor e permanece inerte no import/backtest.
- Cache manual inclui mercado, exchange, versoes, config e ultimo candle fechado.

Nenhum threshold, peso, executor real, credito, pagamento ou autenticacao foi alterado.
