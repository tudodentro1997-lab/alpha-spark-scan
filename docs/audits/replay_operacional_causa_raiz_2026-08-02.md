# Replay Operacional BTC Q1 2025 - Causa Raiz

**Data:** 02/08/2026  
**Branch:** `fix/auditoria-comparativa-measuring-instrument-1.0`  
**Motor:** `backend/src/services/analysis/index.js`  
**Periodo:** 01/01/2025 a 01/04/2025  
**Mercado:** BTC/USDT Futures  
**Veredito:** o resultado de zero trades deixou de ser explicavel apenas por falha de relogio. O funil atual gera scouts, mas nenhum passa todos os gates. Os scouts com microgatilho real de 1m tiveram baixa qualidade no Q1. O replay ainda nao mede lucratividade de producao porque derivativos historicos reais estao ausentes e gates finais adicionais nao foram reproduzidos.

## Correcoes do instrumento

- Posicoes recebem todo candle fechado de 5m.
- Contexto principal roda em 1h.
- Teses persistem entre decisoes e sao reavaliadas no relogio operacional.
- O tick horario atualiza a tese antes de avaliar o gatilho; a tese antiga nao e executada no mesmo timestamp.
- O microgatilho recebe candles fechados sem remover o ultimo candle valido.
- O replay passou a usar candles historicos reais de 1m, em vez do proxy de 5m.
- O semanal usa candles reais de 1w, em vez de copiar 1d.
- Pullback usa `plannedEntry`; continuacao usa entrada corrente.
- Direcao aprovada pelo hibrido vence `NO_TRADE` observacional somente depois de `allowed=true`.
- A promocao de early move usada pelo replay e pelo Radar passou a ter uma unica implementacao pura.

## Funil Q1

| Metrica | Conservador | Cacador |
|---|---:|---:|
| Decisoes 1h | 2.160 | 2.160 |
| Candles de execucao 5m | 25.920 | 25.920 |
| Avaliacoes do watcher | 23.845 | 23.880 |
| Avaliacoes de microgatilho | 21.586 | 21.622 |
| Microgatilhos confirmados | 1.661 | 1.665 |
| Observacoes `SCOUT_READY` intermediarias | 147 | 157 |
| Scouts liberados | 0 | 0 |
| Trades abertos | 0 | 0 |
| Erros de reanalise | 0 | 0 |
| Lookahead | 0 | 0 |

`SCOUT_READY` e uma observacao de estado a cada 5m, nao um trade independente. Agrupando mesma direcao e setup com intervalo maximo de 60 minutos, restaram 100 eventos no Conservador e 106 no Cacador.

## Eventos com microgatilho real de 1m

Depois de exigir `microConfirmed=true` e deduplicar por 60 minutos:

| Resultado contrafactual em 24h | Conservador | Cacador |
|---|---:|---:|
| Eventos independentes | 15 | 15 |
| `LOSS_SL` | 11 | 12 |
| `WIN_TP3` | 1 | 1 |
| `WIN_TP1_THEN_SL` | 1 | 1 |
| `WIN_TP1_EXPIRED` | 0 | 1 |
| `EXPIRED` | 2 | 0 |

Esses resultados nao sao trades executados e nao formam uma carteira. Servem para medir a utilidade dos gates sobre planos congelados. PnL/PF nao foi calculado porque o avaliador ainda retorna PnL indisponivel em alguns caminhos com parcial seguida de stop ou expiracao.

### Gate de fluxo BTC

- Conservador: 9 eventos microconfirmados bloqueados por `BTC_FLOW_CONFIRMATION_REQUIRED_55`; 8 foram `LOSS_SL` e 1 expirou.
- Cacador: 7 eventos; os 7 foram `LOSS_SL`.

Conclusao: a ausencia de derivativos historicos precisa ser representada como indisponivel, nao como fluxo zero. Porem remover o gate neste recorte teria liberado somente resultados ruins. A regra nao deve ser afrouxada com base neste Q1.

## Principais bloqueios

O estado dominante continuou `CONTEXT_BLOCKED`. No gate scout:

- Conservador: `SCOUT_PLAN_NOT_READY` 21.439; fluxo BTC 87; qualidade ruim 31; RR baixo 19.
- Cacador: `SCOUT_PLAN_NOT_READY` 21.465; fluxo BTC 69; qualidade ruim 67; RR baixo 10.

As contagens sao avaliacoes de 5m e nao oportunidades independentes. Elas indicam onde o watcher permanece, nao quantos trades foram perdidos.

## O que o teste prova

1. O replay antigo realmente perdia gatilhos por relogio e candle.
2. Depois das correcoes, o motor encontra e acompanha teses em alta frequencia.
3. Zero trades no Q1 OHLCV-only e comportamento reproduzivel dos gates atuais, nao ausencia de varredura.
4. Os scouts mais proximos da entrada tiveram qualidade fraca; aumentar frequencia ou remover blockers globalmente nao resolve assertividade.
5. O proxy de 5m superestimava microconfirmacoes: no smoke de sete dias, elas cairam de 232 para 97 ao usar 1m real.

## O que ainda nao prova

- Nao prova quantos trades o Radar live abriria com CVD, OI, funding e order flow historicos reais.
- Nao reproduz ainda Opportunity Quality Gate, contrato final dos Sinais Automaticos, Risk Guard completo do executor e sessao operacional. Esses gates podem apenas reduzir a conversao posterior.
- Nao calcula PF confiavel dos scouts bloqueados enquanto todos os outcomes parciais nao tiverem PnL em R definido.
- A deduplicacao de 60 minutos e diagnostica. O agrupador economico definitivo deve usar estrutura protegida, faixa de preco e tese.
- Um unico ativo e trimestre nao permite recalibrar o motor.

## Proxima ordem correta

1. Corrigir ledger de ordens pendentes e PnL de parciais para todos os outcomes.
2. Marcar fluxo ausente como `UNAVAILABLE`, mantendo o estudo principal bloqueado e criando ablation separada.
3. Reproduzir os gates finais em funcoes puras no replay.
4. Criar deduplicacao economica deterministica.
5. Rodar ablation pareada por blocker e setup com 1m real.
6. Somente depois executar 90 dias multiativo e walk-forward.

Nao alterar thresholds, score ou blockers de producao com base neste recorte.

## Artefato

- `audit_results/live_replay_btc_2025/q1/live_replay_binance_30d_2026-08-02T14-05-49-740Z.json`
- Resumo reproduzivel: `node backend/scripts/summarizeOperationalScoutReplay.mjs <arquivo.json> 60`

Links: [[backtest]], [[execution_watcher]], [[replay_30d_90d]], [[bugs_abertos]]
