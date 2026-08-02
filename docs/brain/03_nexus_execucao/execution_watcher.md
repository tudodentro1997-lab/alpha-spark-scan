# Execution Watcher

Nota especifica para watcher, scout, trigger e fila prioritaria.

## Responsabilidade

Converter oportunidades do Radar em gatilhos monitoraveis, sem confundir observacao com entrada cheia.

## Estados

- `WATCHING`
- `SETUP_READY`
- `SCOUT_READY`
- `REVERSAL_SCOUT`
- `ENTRY_READY`
- `FULL_EXECUTABLE`
- `DATA_BLOCKED`

## Regras

- Scout nao e entrada cheia.
- Micro trigger deve respeitar regime.
- 1m e ruidoso; usar apenas como gatilho com contexto maior.
- Fila prioritaria pode incluir `SCOUT_READY`, `EARLY_CONTINUATION_SCOUT`, `SQUEEZE_EXPANSION_STARTED` e `fast_discovery`.
- Limite de execucao deve continuar separado do tamanho do Radar.
- Confirmacao de volume/fluxo deve vir de score quantitativo ou order flow alinhado; texto explicativo e mera disponibilidade da fonte sao apenas telemetria.

## Links

- [[varredura_automatica]]
- [[regras_nexus]]
- [[multi_timeframe]]
- [[risk_guard]]
- [[nexus_execucao]]

## Validacao operacional em replay - 2026-08-02

- O replay passou a preservar `previousPlan` e reavaliar teses entre decisoes macro.
- A decisao de 1h e o gatilho intermediario nao podem avaliar duas teses no mesmo timestamp: no tick horario, primeiro atualiza a tese e depois avalia uma vez.
- O microgatilho de replay usa 30 candles historicos de 1m e contrato `CLOSED_ONLY`.
- Q1 BTC 2025 produziu 15 eventos deduplicados com microgatilho confirmado por modo; 11 chegaram ao stop no Conservador e 12 no Cacador.
- `BTC_FLOW_CONFIRMATION_REQUIRED_55` bloqueou 8 losses em 9 eventos Conservadores e 7 losses em 7 eventos Cacador neste recorte.
- Isso nao valida o gate universalmente: derivativos historicos reais continuam ausentes. Ausencia precisa ser separada de valor zero em ablation propria.

Relatorio: `docs/audits/replay_operacional_causa_raiz_2026-08-02.md`.
