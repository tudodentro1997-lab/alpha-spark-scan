# Linhagem do score

## Scores existentes

| Nome | Escala | Origem | Uso |
|---|---:|---|---|
| `rawScore` | aproximadamente 0-10 | `smartMoney.calculateFinalScore` | confluencia SMC inicial |
| `directionalScores.long/short` | 0-100 | `decisionEngine` | escolha da direcao |
| `preCalibrationScore100` | 0-100 | mistura 55% score SMC + 45% direcional | entrada na calibracao |
| `scoreCalibration.finalConfidence` | 0-100 | `scoreCalibration.js` | `confidenceScore` final |
| `opportunityScore` | 0-100 | execution watcher | Radar |
| `triggerScore` | 0-100 | hybrid trigger | microconfirmacao |
| `qualityScore` | 0-100 | opportunity quality | gate adicional |

## Formula operacional v1

Em `scoreCalibration.js:321-333`:

```text
0.16 technicalConfluence
+ 0.16 directionalEdge
+ 0.16 regimeSpecificEdge
+ 0.16 executionTiming
+ 0.12 riskRewardQuality
+ 0.11 riskPlanQuality
+ 0.10 flowConfirmation
+ 0.04 dataIntegrity
+ 0.09 smcLifecycleQuality
```

Os pesos somam **1,10**, nao 1,00. O resultado e limitado a 100 e depois recebe caps, mas componentes altos inflacionam o pre-cap e reduzem a interpretabilidade. Esse score nao e probabilidade calibrada.

## Versoes

- V1 e operacional por padrao.
- V2 e ativada globalmente por `SCORE_CALIBRATION_V2_ENABLED=true` (`scoreCalibration.js:373-380`).
- A resposta inclui a versao, mas cache e identidade de feed nao incorporam a versao.

## Thresholds em camadas

- Motor: `userMinScore` 85, ou 75 no Hunter, depois ajustado por DNA.
- Stage ENTRY: `max(60, requiredMinScore - 5)`.
- Autoscan: publica SETUP/ENTRY/EXECUTABLE sem threshold proprio adicional.
- Sinais Automaticos: minimo estatico 70.
- Radar/watcher: thresholds proprios para radar, scout, micro-scout e full entry.

Nao e uma contradicao matematica automatica porque cada threshold representa outra etapa, mas os nomes e escalas nao deixam isso claro. O mesmo valor 70 pode significar SETUP no motor, publicavel no feed controlado e insuficiente para execucao cheia.

