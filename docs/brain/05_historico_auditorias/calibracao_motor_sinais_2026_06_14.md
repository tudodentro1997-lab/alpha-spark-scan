# Calibracao do Motor de Sinais - 2026-06-14

## Objetivo

Corrigir falhas que podiam fabricar qualidade aparente e validar se o motor possui edge suficiente para execucao automatica.

## Correcoes Aplicadas

- Asset DNA nao pode reduzir o threshold minimo configurado pelo usuario.
- Stop loss passou a fazer parte do historico de risco do Asset DNA.
- Auto learner inicia desligado e so pode ser ativado apos treino e validacao cronologicos sem sobreposicao.
- Stop tecnico largo nao pode ser cortado artificialmente para caber em limite percentual.
- Ausencia de stop tecnico bloqueia o plano; ATR fallback nao fabrica protecao executavel.
- Alvo matematico/ADR sem nivel estrutural permanece diagnostico e nao libera execucao.
- Full scan nao usa fallback de quantidade para publicar ativos fracos.
- `WATCHING` permanece radar/observacao e nao vira sinal aprovado.
- Full scan nao ignora cooldown.
- Score v2 foi implementado como candidato sombra, separado em qualidade tecnica, timing, risco, fluxo e integridade de dados.

## Configuracao Aprovada

- `SCORE_CALIBRATION_V2_ENABLED`: manter ausente ou `false`.
- `DECISION_AUTO_LEARNER_ENABLED`: manter ausente ou `false`; mesmo pesos validados nao podem operar sem esse opt-in.
- Sinais sem stop e alvo tecnicos: bloquear.
- `WATCHING`: somente observacao, nunca executavel.
- Execucao automatica real: nao liberar com os resultados atuais.

## Validacao

Suite:

- Frontend: 7/7 testes passaram.
- Backend: 225/225 testes passaram.
- Build de producao passou.
- Lookahead detectado pelos replays: 0.
- Lint global permanece reprovado por divida tecnica preexistente fora do escopo.

Replay Futures, 10 simbolos, decisao 5m, sample step 3:

| Periodo / Modo | Trades | Win rate | Profit factor | Saldo final | Max DD |
| --- | ---: | ---: | ---: | ---: | ---: |
| 30d Conservador v1 | 47 | 61,70% | 1,73 | 103,33 | 1,72 |
| 30d Hunter v1 | 46 | 60,87% | 1,60 | 102,79 | 1,65 |
| 30d Conservador v2 sombra | 50 | 64,00% | 1,87 | 103,99 | 1,40 |
| 30d Hunter v2 sombra | 50 | 60,00% | 1,42 | 102,28 | 1,91 |
| 90d Conservador preliminar, sample step 3 | 107 | 41,12% | 0,55 | 92,89 | 7,24 |
| 90d Hunter preliminar, sample step 3 | 112 | 41,07% | 0,59 | 93,18 | 6,96 |
| 90d Conservador, paridade horaria e sample step 1 | 107 | 40,19% | 0,55 | 93,05 | 7,24 |
| 90d Hunter, paridade horaria e sample step 1 | 112 | 42,86% | 0,67 | 94,78 | 6,05 |

## Leitura Tecnica

- O recorte de 30 dias parece lucrativo, mas nao se sustenta em 90 dias.
- O score v2 melhora o Conservador em 30 dias, mas piora o Hunter; nao existe evidencia para ativacao global.
- As correcoes reduziram fabricacao de stop/alvo e publicacao forcada, mas nao criaram edge duravel.
- O motor esta mais honesto e seguro, mas continua sem calibracao comprovada para dinheiro real.
- A validacao correta deve usar `sampleStep=1`; o replay preliminar com `sampleStep=3` nao deve ser tratado como decisivo.
- O replay agora compartilha os bloqueios horarios de producao: 11:00-13:00 UTC e 23:00-24:00 UTC.
- Todos os trades executados no replay foram `SCOUT`; portanto o resultado nao valida entrada `FULL`.
- O replay usa `skipDnaProfile` e `skipAutoLearner`; as mudancas desses modulos sao guardrails, nao melhorias de PnL validadas.
- O replay chama o motor diretamente e nao mede a selecao inicial do scanner.
- Apenas AVAX, LINK, ETH e SOL geraram trades fechados; dez simbolos foram analisados, mas a diversificacao executada foi baixa.
- No Hunter, `PULLBACK_SHORT` teve PF 1,11, enquanto continuations e pullbacks long perderam. O comportamento mudou entre metades da janela, entao bloquear setups com base nesses mesmos 90 dias seria overfitting.
- Scouts que recebem plano alternativo por regime agora registram `SCOUT_REGIME_TARGET_PLAN` e preservam o bloqueio original em `executionOverride`, evitando a contradicao de executar algo rotulado como nao executavel.

## Triagem Walk-forward da Politica SCOUT

Metodologia:

- Replay fonte final com `LOOKAHEAD=0` e `decisionSampleStep=1`.
- Quatro folds cronologicos com 30 dias de treino e 15 dias de holdout, passo de 15 dias.
- Criterio para avancar: PF agregado >= 1,10, PnL e R medios positivos, estabilidade entre folds e nenhum fold elegivel com PF < 0,80.
- A triagem filtra trades congelados; nao mede trades substitutos nem mudancas de capacidade/Risk Guard.

Resultado:

| Politica | Conservador PF / PnL holdout | Hunter PF / PnL holdout | Status |
| --- | ---: | ---: | --- |
| Todos os scouts | 0,69 / -3,2508 | 0,80 / -2,1368 | Reprovado |
| Somente alvo estrutural | 0,68 / -3,1713 | 0,80 / -1,9017 | Reprovado |
| Sem continuacao crua | 0,91 / -0,5593 | 0,97 / -0,2002 | Reprovado |
| Sem override de rejeicao | 0,77 / -2,0018 | 0,90 / -0,8704 | Reprovado |
| Somente pullback/reteste | 0,99 / -0,0471 | 1,01 / +0,0481 | Reprovado |
| Pullback/reteste com alvo estrutural | 0,97 / -0,1639 | 0,97 / -0,1880 | Reprovado |

Conclusao:

- Nenhuma politica merece replay completo como candidata de producao.
- O problema nao e resolvido apenas bloqueando uma categoria de scout.
- A alternancia forte entre folds aponta para instabilidade de timing/regime; o proximo experimento deve melhorar a condicao de entrada por contexto, nao apenas remover setups depois do resultado.

Relatorio:

- `audit_results/live_replay_binance_30d/scout_policy_walk_forward_2026-06-14T19-03-55-949Z.md`

## Veredito

Status: REPROVADO para execucao automatica real.

As variantes simples da politica SCOUT foram reprovadas no walk-forward. O proximo trabalho deve diagnosticar e testar gatilhos de entrada condicionados por regime/timing, com hipotese definida antes do replay e novo holdout. Nenhum threshold deve ser afrouxado ou setup bloqueado apenas para melhorar os mesmos 90 dias usados no diagnostico.

Links:
- [[backtest]]
- [[motor_de_analise]]
- [[regras_nexus]]
- [[varredura_automatica]]
- [[nexus_execucao]]
- [[bugs_abertos]]
