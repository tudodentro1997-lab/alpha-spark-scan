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
