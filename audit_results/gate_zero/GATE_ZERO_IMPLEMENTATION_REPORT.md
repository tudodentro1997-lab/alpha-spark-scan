# Gate Zero - Relatorio de Implementacao

Data: 2026-07-22
Branch: `research/gate-zero-replay-integrity`
Commit executado no smoke: `6038c68d0bf55a654a5836882b029e4f150a1513`

## Veredito

`GATE_ZERO_PASSED`

O veredito aprova o instrumento de replay nos gates exigidos e na janela smoke deterministica. Ele nao aprova nenhum setup, threshold, resultado financeiro ou promocao para producao.

## Respostas obrigatorias

1. **O replay processava todos os candles de 5m?** Nao. O simulador era chamado apenas nos ticks de decisao. Agora o relogio de execucao processa os 2.016 candles fechados de 5m de cada ativo exatamente uma vez, enquanto a analise roda em seu proprio relogio.
2. **O replay 1h chamava o motor em 1h?** Nao. O alvo estava fixo em `15m`. Agora `decisionTimeframe`, `analysisTargetTimeframe` e `executionTimeframe` sao explicitos, e divergencia declarada/real falha o replay.
3. **O ADX anterior estava correto?** Nao. A primeira atualizacao Wilder era pulada, deslocando a serie. `calcADX` agora segue Wilder e retorna valor atual/anterior alinhados sob a versao `WILDER_V2`.
4. **Qual o impacto do ADX?** Em 2.526 comparacoes do smoke, ocorreram 71 mudancas de lado no threshold ADX 20, todas em 15m. O delta absoluto medio foi 1,1128 em 15m e 0,0012 em 1h. Isso mede o indicador, nao atribui sozinho uma mudanca final de decisao.
5. **Proxies sinteticos influenciavam decisoes?** Podiam influenciar: funding, OI, delta e imbalance derivados de OHLCV eram apresentados como disponiveis. Agora o padrao e `disabled`/`DISABLED_FOR_REPLAY`; sintese somente existe em `synthetic-ablation` explicitamente marcada.
6. **Quantas decisoes e rejeicoes sao exportadas?** Por modo: 2.016 decisoes e 1.006 rejeicoes no replay 15m; 504 decisoes e 252 rejeicoes no replay 1h. Todos os totais esperados e exportados coincidem.
7. **A execucao e reproduzivel?** Sim, para o smoke fixo de sete dias, tres ativos, dois modos e dois timeframes.
8. **Os hashes batem?** Sim. Os quatro pares modo/timeframe produziram o mesmo hash deterministico nas duas execucoes.
9. **Resultados historicos foram invalidados?** Sim, como evidencia de promocao. Relogio acoplado, timeframe rotulado incorretamente, ADX antigo e derivativos sinteticos impedem usar V1/V2/V3 como prova de desempenho. Eles permanecem uteis apenas como origem de hipoteses.
10. **Quais pesquisas devem ser repetidas?** Pullback Short Core, V2 Momentum 2 de 3, Pullback Long provisorio, Bullish Continuation experimental e qualquer comparacao Conservador/Cacador baseada no replay anterior.
11. **Pullback Short ainda e hipotese valida?** Sim, como hipotese congelada para shadow/replay completo. Nao como politica aprovada.
12. **Gate Zero foi aprovado?** Sim nos requisitos instrumentais implementados e testados. O replay longo de 180 dias continua pendente e nao faz parte da aprovacao de edge.

## Correcoes implementadas

- Relogios independentes em `replayClock.js` e `liveReplayEngine.js`.
- Execucao fixa em 5m sem depender de `decisionSampleStep`.
- Timeframe real passado ao motor e registrado no manifesto.
- ADX Wilder corrigido, testado e versionado.
- Derivativos desativados por padrao e ablacoes identificadas.
- Seis datasets exportados: decisoes, oportunidades, rejeicoes, fills, outcomes e manifesto.
- Falha fechada para truncamento, IDs orfaos/duplicados, proof hash reutilizado e lookahead.
- SHA-256 por dataset e hashes de motor, configuracao, janela e simbolos.
- Identidade deterministica e anotacao de evento economico sem apagar observacoes.

## Smoke deterministico

Janela: 2026-06-23T00:00:00Z a 2026-06-30T00:00:00Z
Warmup: 30 dias
Ativos: BTC/USDT, ETH/USDT e SOL/USDT
Modos: Conservador e Cacador
Execucao: 5m
Derivativos: desativados
Seed: 0

| Analise | Modo | Decisoes | Rejeitadas | Oportunidades | Lookahead | Hash |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 15m | conservative | 2.016 | 1.006 | 1.128 | 0 | `6dfcf0c3bc2c1b8c6d1589012f94069e185b74fd499ca2b2d411bccc26ef61e6` |
| 15m | hunter | 2.016 | 1.006 | 1.128 | 0 | `5a50966edfee5e8229cf4e19f38ecd5a5036652b11897dda0baf382a7454e4e2` |
| 1h | conservative | 504 | 252 | 275 | 0 | `f221c34b3da811e6161d7f7c0a6a851470160a859ea32f9a5d5f8d83aca511fa` |
| 1h | hunter | 504 | 252 | 275 | 0 | `3c8f0d2fffe0211278d904a050dda4f3f85f6da4606e5deee1699c0adce661ef` |

## Validacao

- Testes focados: 27 aprovados, 0 falhos.
- Build Vite: aprovado.
- Repeticao smoke: quatro de quatro hashes identicos.
- Manifestos: oito de oito `COMPLETE` e zero falhas de lookahead.
- Eventos: 5.040 observacoes preservadas, 4.765 eventos economicos e 275 observacoes secundarias anotadas.
- GitHub Actions: duas tentativas falharam antes de qualquer step (`steps: []`). Nenhum teste remoto foi executado; a falha foi registrada como infraestrutura indisponivel, nao como sucesso ou regressao de codigo.

## Limite da conclusao

O smoke prova relogio, contrato, completude e reproducibilidade na janela testada. Nao mede robustez de 180 dias, nao valida `historical-real` para derivativos e nao permite anunciar win rate, Profit Factor ou setup vencedor.
