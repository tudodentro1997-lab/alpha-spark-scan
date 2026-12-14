# Andros V3 — validação adversarial do V2

## Objetivo

Esta pasta não contém uma nova implementação do motor e não substitui silenciosamente o V2. O objetivo da V3 é congelar o candidato V2 e tentar falsificá-lo por testes adversariais.

## Separação das versões

- V1: `audit_results/andros_setup_ideal_simulado/`
- V2 congelado: `audit_results/andros_setup_ideal_v2/`
- V3 adversarial: `audit_results/andros_setup_ideal_v3/`

Nenhum arquivo de uma versão deve ser sobrescrito por outra.

## Fonte dos dados

- commit do replay: `4e9bc9877fde2b676c836f71ed27c09118fba50c`
- artifact 15m: `8255004319`
- artifact 1h: `8254904462`
- janela histórica: 2026-01-02 até 2026-07-01
- falhas de lookahead registradas: 0

## Candidato congelado V2

### Regras de setup

`PULLBACK_SHORT`:

- score >= 62;
- ATR 5m <= 0,30% OU Bollinger bandwidth 5m <= 0,60%.

`BULLISH_CONTINUATION`:

- score >= 68;
- ATR 5m <= 0,24% OU Bollinger bandwidth 5m <= 1,20%.

### Momentum 2 de 3

O sinal precisa cumprir pelo menos duas confirmações:

1. ADX 15m >= 20;
2. RSI 1h alinhado à direção;
3. histograma MACD 1h alinhado à direção.

## Reprodução

Execute:

```bash
python audit_results/andros_setup_ideal_v3/andros_v3_reproduce.py \
  --replay-15m CAMINHO_REPLAY_15M.json \
  --replay-1h CAMINHO_REPLAY_1H.json \
  --output-dir audit_results/andros_setup_ideal_v3/reproduced \
  --bootstrap-iterations 30000 \
  --seed 20260721
```

Dependências:

```bash
pip install numpy pandas scipy
```

## Resultados congelados esperados

| Candidato | Trades | Win rate | PF | Expectativa |
|---|---:|---:|---:|---:|
| V1 | 27 | 88,89% | 8,16 | +0,872R |
| V2 | 24 | 95,83% | 23,16 | +1,019R |
| Pullback Short Core | 15 | 93,33% | 15,26 | +1,049R |

Uma reprodução que não alcance esses resultados deve ser tratada como divergência e investigada antes de qualquer avaliação estatística.

## Arquivos principais

- `andros_v3_manifest.json`: origem, parâmetros congelados, sementes e quantidade de testes;
- `andros_v3_reproduce.py`: reprodução independente sem importar arquivos do motor real;
- `andros_v3_candidate_summary.csv`: métricas congeladas;
- `andros_v3_parameter_landscape_summary.csv`: busca global e vizinhança local;
- `andros_v3_pbo_summary.csv`: risco de sobreajuste temporal;
- `andros_v3_weekly_block_bootstrap.csv`: reamostragem por blocos semanais;
- `andros_v3_bayesian_winrate.csv`: incerteza do win rate;
- `andros_v3_monte_carlo_risk.csv`: degradação e risco de capital;
- `andros_v3_extra_gate_repeatability_600.csv`: filtros adicionais testados;
- `andros_v3_score_correlations.csv`: calibração do score;
- `andros_v3_management_mfe_hypothesis.csv`: hipótese de gestão ainda não validada.

## Interpretação obrigatória

- O win rate histórico de 95,83% não é previsão de win rate futuro.
- A família permaneceu positiva, mas o campeão exato apresentou instabilidade de ranking temporal.
- Não continuar apertando filtros apenas para aumentar PF.
- `PULLBACK_SHORT` é o núcleo independente mais validado.
- `BULLISH_CONTINUATION` continua experimental por ausência de trades em junho.
- BTC permanece sem validação.
- A hipótese de TP fixo em 2R exige replay candle a candle próprio.

## Segurança

- `simulationOnly = true`;
- nenhum arquivo de produção foi alterado;
- este diretório não autoriza merge nem ativação no motor;
- qualquer promoção exige replay independente, amostra forward e revisão explícita.
