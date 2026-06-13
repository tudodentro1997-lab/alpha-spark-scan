---
name: nexus-backtest-audit
description: Executa e audita replays e backtests do Alpha Spark Nexus com metodologia reproduzivel, comparacao de baseline, metricas liquidas e verificacao anti-lookahead. Use quando o usuario pedir backtest, replay, calibracao de score, comparacao de modos, avaliacao de edge, oportunidades perdidas ou validacao antes de alterar regras de execucao.
---

# Nexus Backtest Audit

Produza evidencia reproduzivel. Um resultado melhor nao autoriza automaticamente execucao real nem afrouxamento de filtros.

## Preparacao Obrigatoria

1. Ler `AGENTS.md` e o brain obrigatorio.
2. Ler:
   - `docs/brain/backtest.md`
   - `docs/brain/regras_nexus.md`
   - `docs/brain/motor_de_analise.md`
   - `docs/brain/bugs_abertos.md`
3. Confirmar que o motor oficial e `backend/src/services/analysis/index.js`.
4. Registrar antes da execucao:
   - hipotese;
   - baseline;
   - periodo;
   - ativos;
   - mercado;
   - timeframe de decisao;
   - modos;
   - parametros alterados;
   - criterio de aprovacao.

## Escolher O Replay

Usar 30 dias para diagnostico inicial e 90 dias/10 ativos para validacao mais ampla.

Diagnostico 30d:

```powershell
node --use-system-ca backend/scripts/liveReplayBinance30d.mjs --days=30 --warmup-days=30 --decision-timeframe=5m --decision-sample-step=1 --modes=conservative,hunter --lifecycle-compare
```

Validacao 90d:

```powershell
node --use-system-ca backend/scripts/liveReplayBinance90d10symbols.mjs --modes=conservative,hunter --decision-timeframe=5m --decision-sample-step=1 --lifecycle-compare
```

Os replays acessam dados externos. Solicitar a permissao de rede necessaria quando o ambiente exigir.

## Integridade

- Reprovar imediatamente se `LOOKAHEAD` ou `lookaheadFailures` for maior que zero.
- Usar somente candles disponiveis ate o instante da decisao.
- Nao usar candle aberto como confirmacao definitiva.
- Tratar toque simultaneo de TP e SL conservadoramente sem timeframe menor.
- Separar PnL realizado de MFE potencial.
- Incluir taxas, spread e slippage quando o teste avaliar execucao.
- Nao comparar experimentos com periodos, ativos ou parametros diferentes sem destacar a diferenca.
- Nao otimizar e validar no mesmo periodo como prova de edge.

## Metricas Minimas

Comparar baseline e candidato por:

- trades;
- win rate;
- profit factor;
- expectancy;
- capital final ou PnL liquido;
- max drawdown;
- perdas e ganhos por setup/regime;
- oportunidades executadas, perdidas e corretamente evitadas;
- atraso medio de entrada;
- resultados por ativo e timeframe;
- falhas de lookahead.

## Veredito

Classificar o resultado como:

- `REPROVADO`: lookahead, integridade quebrada ou regressao material.
- `INCONCLUSIVO`: amostra pequena, melhora isolada ou trade-off sem criterio claro.
- `PROMISSOR PARA WALK-FORWARD`: melhora consistente, ainda sem autorizacao real.
- `VALIDADO FORA DA AMOSTRA`: somente apos walk-forward reproduzivel e metricas liquidas aceitaveis.

Nunca afirmar edge financeiro com base em um unico replay.

## Depois Da Execucao

1. Preservar caminhos dos JSONs, relatorios e auditorias gerados.
2. Explicar diferencas entre baseline e candidato.
3. Atualizar `docs/brain/backtest.md` e `docs/brain/changelog.md` quando houver mudanca ou conclusao relevante.
4. Atualizar `docs/brain/bugs_abertos.md` se encontrar falha de integridade.
5. Reportar riscos restantes e o proximo experimento minimo.
