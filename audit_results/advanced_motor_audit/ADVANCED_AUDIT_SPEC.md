# Backtest Avancado e Auditoria Operacional — Manual, Automatico e Nexus

Status: `SPEC_FROZEN_PENDING_IMPLEMENTATION`

Base instrumental: `research/gate-zero-replay-integrity`.

## Regra principal

Os tres motores devem receber exatamente o mesmo snapshot de candles fechados e o mesmo contexto disponivel no timestamp da decisao. Nenhum resultado pode usar candle futuro, candle aberto, pivô confirmado retroativamente ou dado de derivativos sintetico no estudo historico principal.

## Separacao dos motores

- `MANUAL`: chama o motor oficial `analyzeAsset` diretamente, com `backtestMode=true`, `skipAI=true`, `skipAutoLearner=true` e Nexus shadow desativado.
- `AUTOMATIC`: executa a triagem `stageOneQuickScan`, chama `analyzeAsset(..., 'multi')` somente quando a triagem permite e aplica o contrato real de publicacao do feed automatico.
- `NEXUS`: parte da mesma analise-base, mas registra e evolui a oportunidade em uma maquina de estados pura: ignorar, watchlist, esperar rompimento, esperar reteste, esperar volume, scout, entrada moderada e entrada conservadora. Nenhuma persistencia ou ordem real e permitida.

## Fases obrigatorias

1. Smoke deterministico no commit final.
2. Baseline historico real, separado por motor.
3. Simulacao sintetica controlada, separada por regime.
4. Rotulagem de padroes, candlesticks, contexto e qualidade tradavel.
5. Simulacao de entrada unica e entrada em camadas.
6. Custos baixos, realistas e agressivos.
7. Walk-forward 60/20/20.
8. Deduplicacao por evento economico.
9. Auditoria de oportunidades perdidas.
10. Relatorio brutalmente honesto.

## Universo historico minimo

Ativos: BTC, ETH, SOL, DOGE, XRP, BNB, PEPE, WIF, LINK e AVAX.

Timeframes de observacao: 5m, 15m, 1h e 4h.

Relogio de execucao: 5m.

Janela inicial: 90 dias, warmup 60 dias, end-time fixo.

## Regimes sinteticos

- forte alta;
- forte baixa;
- continuacao;
- reversao de topo;
- reversao de fundo;
- range limpo;
- chop;
- breakout real;
- bull trap;
- bear trap;
- squeeze;
- pump;
- dump;
- movimento fraco sem volume;
- movimento forte com volume;
- reteste perfeito;
- reteste falho;
- absorcao;
- exaustao;
- sweep de liquidez antes da reversao.

## Estados de oportunidade

`DETECTED -> MONITORED -> CONFIRMED -> RELEASED -> FILLED -> CLOSED`

Estados terminais alternativos: `IGNORED_CORRECTLY`, `MISSED_PROFITABLE`, `EXPIRED`, `INVALIDATED`, `REJECTED_CONTEXT`, `REJECTED_RISK`.

## Saidas obrigatorias

- manifestos completos com hashes;
- decisoes e rejeicoes completas;
- oportunidades e transicoes de estado;
- fills, outcomes, MFE, MAE e resultado em R;
- labels de padrao grafico, candlestick e regime;
- erros classificados por causa raiz;
- oportunidades perdidas;
- tabelas por motor, ativo, timeframe, setup, padrao, candle e regime;
- equity, drawdown, 20 melhores/piores trades e 20 melhores oportunidades perdidas;
- veredito separado para Manual, Automatico e Nexus.

## Proibicoes

- nao misturar historico real e sintetico;
- nao exigir 800 trades por fabricacao: baixa frequencia real deve ser reportada como resultado;
- nao chamar padrao visual de sucesso;
- nao otimizar no bloco cego;
- nao promover motor por win rate isolado;
- nao alterar producao;
- nao publicar sinais;
- nao executar ordens;
- nao esconder falhas ou amostra insuficiente.
