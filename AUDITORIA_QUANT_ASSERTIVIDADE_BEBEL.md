# Auditoria Quantitativa de Assertividade - Alpha Spark / Bebel

Data: 2026-05-13

## Base Usada

- Backtest real completo disponivel: `backend/backtest_results_real.json`, gerado em 2026-05-11.
- Backtest legado/otimista: `backend/backtest_results.json`, usado apenas como comparacao suspeita.
- Journal atual: `backend/data/signal_journal.json`.
- Smoke backtest do motor atual pos-correcao: `audit_current_quick.json`, periodo 2024-01-01 a 2024-03-01, BTC/ETH/SOL, cache local.

Limitacao critica: o backtest real completo disponivel nao grava `score` por trade. Portanto, nao e possivel validar calibracao de score por bucket com PnL nesse arquivo. O journal grava score, mas todos os outcomes estao `PENDING`.

## Metricas Principais - Backtest Real Completo

| Universo | Trades | Win Rate | PF | Expectancy | Avg Win | Avg Loss | Max Loss Seq | Sharpe/trade aprox. |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| BTC/ETH/SOL | 27 | 22.22% | 0.85 | -2.25 | 56.50 | -19.03 | 7 | -0.33 |

Por ativo:

| Ativo | Trades | WR | PF | Net % | Max DD | Expectancy |
|---|---:|---:|---:|---:|---:|---:|
| BTC | 14 | 14.29% | 0.29 | -59.66% | 69.98% | -8.52 |
| ETH | 8 | 25.00% | 0.92 | -6.33% | 49.49% | -1.58 |
| SOL | 5 | 40.00% | 1.96 | +35.63% | 37.21% | +14.25 |

Por direcao:

| Direcao | Trades | WR | PF | Expectancy | Net |
|---|---:|---:|---:|---:|---:|
| LONG | 13 | 30.77% | 1.53 | +7.17 | +93.15 |
| SHORT | 14 | 14.29% | 0.31 | -10.99 | -153.89 |

## Smoke Backtest - Motor Atual Pos-Correcao

Periodo: 2024-01-01 a 2024-03-01, BTC/ETH/SOL.

| Ativo | Sinais Auditados | Aceitos | Trades | Rejeitados por Score | TP1 Matematico | NO_TRADE |
|---|---:|---:|---:|---:|---:|---:|
| BTC | 213 | 0 | 0 | 175 | 19 | 19 |
| ETH | 268 | 0 | 0 | 236 | 28 | 4 |
| SOL | 260 | 0 | 0 | 223 | 18 | 19 |
| Total | 741 | 0 | 0 | 634 | 65 | 42 |

Distribuicao dos scores auditados no motor atual:

| Bucket | Sinais |
|---|---:|
| 90-100 | 1 |
| 80-89 | 181 |
| 70-79 | 277 |
| 60-69 | 267 |
| 50-59 | 15 |

Conclusao dessa amostra: o motor atual ficou extremamente conservador. Ele nao perdeu dinheiro no periodo porque nao operou, mas tambem nao provou edge executavel.

## Score

O score ainda nao e estatisticamente confiavel.

Evidencias:

- Backtest real completo: 0/27 trades com `score` gravado.
- Backtest legado: 0/994 trades com `score` gravado.
- Journal atual: 1843 sinais com score, mas 1843 outcomes `PENDING`.
- Motor atual: 181 sinais com score 80-89 e 1 sinal 90+, todos rejeitados no smoke test.

Sem outcome fechado por score, nao existe calibracao probabilistica. Score alto hoje significa "confluencia interna", nao probabilidade validada de lucro.

## Pontos Fortes

- O motor novo reduziu falso positivo executavel: 741 sinais auditados, 0 executados no smoke test.
- LONG historicamente performou melhor que SHORT no backtest real completo: PF 1.53 contra PF 0.31.
- O filtro de TP estrutural bloqueia muitos sinais que antes virariam trades com alvo matematico fragil.
- O journal agora registra `setupType`, `longScore`, `shortScore`, `edgeDelta` e `noTradeReason` para auditoria futura.

## Falhas Criticas

- O backtest real completo historico e negativo: PF 0.85, expectancy -2.25, WR 22.22%.
- SHORT destruiu PnL: PF 0.31, expectancy -10.99, net -153.89.
- BTC foi catastrofico: -59.66%, DD 69.98%, PF 0.29.
- O score nao pode ser validado porque nao existe score por trade nos resultados completos.
- O journal nao fecha outcomes; logo nao mede MFE, MAE, hit rate real, nem calibracao por bucket.
- O motor atual pode estar over-filtered: no smoke test, nenhum trade passou.

## Riscos Estruturais

- Amostra real completa pequena demais: 27 trades nao sustentam conclusao institucional.
- Smoke atual com 0 trades prova disciplina, nao edge.
- OI/funding/order flow ficaram indisponiveis no backtest por falha de rede; esses filtros nao foram validados.
- Backtest legado parece otimista demais versus backtest real: PF 1.40 e 994 trades no legado contra PF 0.85 e 27 trades no real.

## Setups Mais Lucrativos

Nao ha base fechada suficiente por setup. No journal atual, setup aparece majoritariamente como `REVERSAL` e `CONTINUATION`, mas outcomes estao pendentes. Qualquer ranking por setup agora seria chute.

## Setups Mais Perigosos

Com base indireta:

- SHORT historico e o setup/direcao mais perigoso: PF 0.31.
- Sinais com `TP1_MATHEMATICAL_NOT_EXECUTABLE` sao suspeitos: 65 bloqueios no smoke atual e 469 rejeicoes no journal.
- Entradas contra HTF/BTC guard aparecem recorrentemente como bloqueio; sem esse bloqueio, tenderiam a aumentar overtrading.

## Veredito Quantitativo

1. Edge estatistico provado: nao.
2. Lucrativo apos custos reais: nao no backtest real completo disponivel.
3. Score confiavel: nao validado.
4. LONG ou SHORT melhor: LONG, por margem enorme.
5. Sobreviveria anos em producao: nao comprovado; versao antiga perderia, versao nova ainda nao opera o bastante.
6. Maior vazamento de edge: SHORT + alvo matematico/entrada sem TP estrutural.
7. Maior risco oculto: acreditar no score sem outcome fechado.
8. Nivel atual: Intermediario em arquitetura, Basico/nao comprovado em edge estatistico.

## Melhorias Prioritarias

1. Fechar outcomes do `signal_journal` automaticamente com MFE, MAE, hit TP, hit SL e tempo ate alvo.
2. Regerar backtest completo com score, setupType, directionalScores, blockers e regime em cada trade.
3. Separar calibracao LONG e SHORT; SHORT deve ficar desabilitado ou com threshold proprio ate provar PF > 1.2.
4. Validar score por bucket com no minimo 100 trades por bucket.
5. Fazer walk-forward por regime: BTC bullish, bearish, lateral, alta/baixa volatilidade.
6. Remover ou rebaixar qualquer sinal cujo TP1 seja apenas matematico.
