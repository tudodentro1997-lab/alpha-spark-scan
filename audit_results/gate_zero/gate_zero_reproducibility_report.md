# Gate Zero - Reprodutibilidade

## Configuracao congelada

- Janela: 2026-06-23T00:00:00Z a 2026-06-30T00:00:00Z
- Warmup: 30 dias
- Ativos: BTC/USDT, ETH/USDT e SOL/USDT
- Mercado: Spot
- Modos: `conservative` e `hunter`
- Analise/decisao: 15m e 1h em execucoes separadas
- Execucao: 5m
- Derivativos: `disabled`
- Seed: 0
- Commit do motor: `6038c68d0bf55a654a5836882b029e4f150a1513`

## Resultado

| Timeframe | Modo | Hash run 1 | Hash run 2 | Resultado |
| --- | --- | --- | --- | --- |
| 15m | conservative | `6dfcf0c3bc2c1b8c6d1589012f94069e185b74fd499ca2b2d411bccc26ef61e6` | igual | PASS |
| 15m | hunter | `5a50966edfee5e8229cf4e19f38ecd5a5036652b11897dda0baf382a7454e4e2` | igual | PASS |
| 1h | conservative | `f221c34b3da811e6161d7f7c0a6a851470160a859ea32f9a5d5f8d83aca511fa` | igual | PASS |
| 1h | hunter | `3c8f0d2fffe0211278d904a050dda4f3f85f6da4606e5deee1699c0adce661ef` | igual | PASS |

Todos os oito manifestos de modo ficaram `COMPLETE`, sem truncamento e com zero falhas de lookahead. `generatedAt` e caminhos absolutos nao entram no hash deterministico.

## Conclusao

O smoke e reproduzivel sob janela, commit, seed, dados e configuracao congelados. Isso aprova a repetibilidade do instrumento nessa janela; nao aprova desempenho fora dela.
