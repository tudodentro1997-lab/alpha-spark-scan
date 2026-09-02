# Replay 30d e 90d

Nota especifica para resultados e metodologia de replays historicos.

## Regra central

Replay final deve ser sem lookahead e com `decisionSampleStep=1`.

## Deve registrar

- Periodo.
- Ativos.
- Timeframes.
- Modo testado.
- Custos, taxa e slippage quando avaliar execucao.
- Resultado global.
- Resultado por ativo.
- Resultado por setup.
- Oportunidades perdidas.
- Bugs/metodologia.

## Relacao com [[backtest]]

[[backtest]] guarda as regras gerais. Esta nota guarda execucoes e resumos especificos de 30/90 dias.

## 2026-08-03 - Spot 90d com analise 15m e execucao 5m

- Janela: 90 dias encerrados em `2026-07-31T00:00:00Z`, com 30 dias de warmup.
- Ativos: BTC, ETH, SOL, DOGE, XRP, BNB, PEPE, WIF, LINK e AVAX Spot.
- Relogios: decisao `15m`, alvo de analise `15m`, execucao `5m` e
  `decisionSampleStep=1`.
- Integridade: `COMPLETE`, `LOOKAHEAD=0`, custos e slippage ativos, derivativos
  historicos desabilitados e gate `PARTIAL_PARITY`.
- Conservador: 60 trades, 24 positivos/36 negativos, win rate 40,00%, PF 0,573,
  retorno -3,56%, media -0,275R e drawdown maximo 4,15%.
- Hunter: 67 trades, 34 positivos/33 negativos, win rate 50,75%, PF 0,851,
  retorno -1,33%, media -0,092R e drawdown maximo 3,02%.
- Hunter tocou TP1 em 34 trades, TP2 em 20 e fechou TP3 em 9; 44 trades
  terminaram no stop, sendo 11 depois de parcial. Conservador tocou TP1 em 24,
  TP2 em 15 e fechou TP3 em 6; 45 terminaram no stop, 9 depois de parcial.
- Custos: Conservador 1,6030 em taxas e 0,1328 em slippage; Hunter 2,1213 em
  taxas e 0,1838 em slippage.
- O Hunter melhorou contra o baseline com decisao em 5m (PF 0,747 para 0,851 e
  retorno -2,67% para -1,33%), mas ambos os modos continuam sem edge positivo.
- Os unicos setups executados no Spot foram `PULLBACK_LONG`,
  `BULLISH_CONTINUATION` e um `BREAKOUT`; shorts foram apenas oportunidades
  observadas porque o perfil e Spot.
- Auditoria causal posterior mostrou que os 76.174 casos sem plano eram todos
  snapshots `WATCH` abaixo do score de scout; nao eram candidatos executaveis
  com plan builder quebrado.
- O atraso real sinal->fill foi 3,67 minutos no Conservador e 3,51 minutos no
  Hunter. O valor superior a oito horas do `movementCaptureAnalyzer` liga o
  episodio a qualquer trade posterior do mesmo simbolo/direcao em 24h e nao
  deve ser chamado de latencia operacional.
- A geometria dos trades Hunter teve stop mediano de 2,99 ATR 15m e TP1 mediano
  de 0,95R. Portanto, o recorte nao indica stop curto; indica risco estrutural
  largo diante de primeiro alvo pequeno, especialmente em continuacao.
- O replay fecha losses no stop e nao reproduz saidas antecipadas por
  deterioracao do Trade Monitor. Esse problema ao vivo exige teste separado.
- Shadow posterior mediu qualidade do plano por setup. Continuacao Hunter teve
  19 trades, PF 0,763, media -0,130R e somente oito trades nos holdouts;
  Conservador teve 15 trades, PF 0,416 e sete nos holdouts.
- Nenhum dos quatro folds atingiu cinco trades de continuacao. Todas as
  politicas ficaram `EVIDENCIA_INSUFICIENTE`, inclusive TP1/R >= 1,2, entrada
  nao late e distancia ate 1,5 ATR da EMA21.
- Veredito shadow:
  `SHADOW_COMPLETE_RECALIBRATION_BLOCKED_INSUFFICIENT_SAMPLE`.

Artefato:

- `audit_results/replay_runs/spot_90d_10_assets_analysis15m_execution5m_v1/2026-08-03T07-58-27-023Z_04f8f24/run_manifest.json`
- `audit_results/replay_runs/spot_90d_10_assets_analysis15m_execution5m_v1/2026-08-03T07-58-27-023Z_04f8f24/DIAGNOSTICO_ANALISE_15M_EXECUCAO_5M.md`
- `audit_results/replay_runs/spot_90d_10_assets_analysis15m_execution5m_v1/2026-08-03T07-58-27-023Z_04f8f24/plan_quality_shadow/PLAN_QUALITY_SHADOW_REPORT.md`

## 2026-08-02 - Baseline Spot 90d versionado

- Janela encerrada em `2026-07-31T00:00:00Z`, 10 ativos Spot, decisao e execucao
  5m, analise principal 15m, `decisionSampleStep=1` e derivativos desabilitados.
- Conservador: 72 trades, win rate 40,28%, PF 0,556 e drawdown 5,17%.
- Hunter: 78 trades, win rate 47,44%, PF 0,747 e drawdown 4,39%.
- `LOOKAHEAD=0`, mas o resultado e somente baseline OHLCV. Nao reproduziu CVD,
  OI/funding, book, noticias, prefilters, ranking, cooldown, contrato dos Sinais,
  Risk Guard integral nem fills reais.
- Veredito metodologico: `PARCIALMENTE_CONFIAVEL`; nao usar para recalibrar
  Futures ou alterar thresholds de producao.

Artefato:

- `audit_results/replay_runs/spot_90d_10_assets_baseline_v1/2026-08-02T17-08-28-022Z_65af13d/run_manifest.json`

## Links

- [[backtest]]
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[regras_nexus]]
## 2026-08-03 - Smoke 7d de sinal 15m com gatilho 5m

- Ativos: BTC, ETH e SOL Spot.
- Janela: sete dias encerrados em 2026-07-31, com warmup de 60 dias.
- Analise/tese: 15m; gatilho shadow e acompanhamento: 5m.
- Zero falhas anti-lookahead.
- Conservador: 159 teses, 87 gatilhos, 29 TP, 27 stop, 31 sem desfecho no horizonte, PF diagnostico 1,132 e +0,041R medio antes de custos.
- Cacador: 159 teses, 89 gatilhos, 28 TP, 29 stop, 32 sem desfecho, PF diagnostico 1,110 e +0,036R medio antes de custos.
- O fluxo oficial permaneceu negativo e teve apenas dois trades por modo; shadow nao equivale a executavel.
- O perfil de 90 dias foi executado e terminou `COMPLETE` com zero lookahead.
- Em 90 dias, o Conservador gerou 6.161 teses e 3.206 gatilhos; PF diagnostico 1,593 e +0,165R medio antes de custos.
- O Cacador gerou 6.140 teses e 3.261 gatilhos; PF diagnostico 1,660 e +0,183R medio antes de custos.
- As observacoes ainda precisam ser deduplicadas por movimento economico e passar por custos, portfolio e walk-forward.

Links: [[backtest]], [[execution_watcher]], [[multi_timeframe]].

## 2026-08-14 - BTC Futures 30d, plano preenchido de forma estrita

- Perfil V2 separado do baseline V1: BTC/USDT Futures, julho de 2026, warmup 60d, tese/decisao 15m e execucao observada em 5m.
- `LOOKAHEAD=0`; derivados, fluxo, book e noticias historicos ficaram indisponiveis. Classificacao: `PARTIAL_PARITY`.
- O avaliador de oportunidade passou a exigir toque real da entrada (`limit_touch_strict`) e a marcar a ambiguidade de entrada/stop/alvo no mesmo candle, sem declarar win ou loss.
- Operacionalmente, Conservador e Cacador liberaram zero trades. Nao existe estatistica de acerto do bot executavel neste recorte.
- Nos planos candidatos preenchidos, o Conservador teve TP antes do stop em 32,8% e stop antes de TP em 34,4%; o Cacador, 29,2% e 36,5%, respectivamente. Metricas brutas, sem custos e sem deduplicacao de movimentos; nao representam PnL de carteira.
- Veredito: `REPLAY_COMPLETE_ENGINE_EXECUTION_ZERO_AND_PLAN_GEOMETRY_NEGATIVE`.

Artefato: `audit_results/replay_runs/futures_30d_btc_signal15m_trigger5m_shadow_v2/2026-08-14T01-29-07-138Z_469d215/RESULTADO_RESUMIDO.md`.

Links: [[backtest]], [[entrada_stop_tp]], [[execution_watcher]].

### Complemento: auditoria do plan builder e watcher

- A contagem anterior de `PLANO_SEM_SL_TP_VALIDO` estava inflada por ordem incorreta de classificacao no replay.
- Apos corrigir a medicao, os blockers dominantes foram `ENTRY_TOO_LATE_WAIT_PULLBACK` (424), `SCORE_BELOW_DIRECTIONAL_MINIMUM` (372), `RANGING_STRUCTURE` (214) e `AGAINST_ASSET_4H_TREND` (141) no Conservador.
- O plan builder gerou 318/319 planos validos; nao foi o gargalo primario.
- O shadow que observou gatilho 5m sem os gates oficiais ficou negativo nos dois modos, logo afrouxamento global foi rejeitado.
- Relatorio final: `audit_results/replay_runs/futures_30d_btc_signal15m_trigger5m_shadow_v2/2026-08-14T10-11-08-267Z_469d215/AUDITORIA_PLAN_BUILDER_WATCHER.md`.
