# Resultados dos testes

## Caracterizacao nova

Comando:

```text
node --test --test-force-exit audit\motor_analysis_consistency_2026-07-29\snapshot_characterization.test.mjs
```

Resultado: **4 aprovados, 0 falhos**.

Cobertura:

- 21 definicoes de cenario (o requisito “um ponto abaixo e um acima” foi separado em dois, totalizando 21);
- 22 observacoes por Spot/Futures;
- nenhum candle declarado aberto;
- nenhum dado futuro;
- CVD autostart desativado antes do import;
- derivativos desativados;
- sem noticias, order book atual ou IA generativa;
- thresholds de feed 69/70/71;
- hard blocker com score 95;
- identidade Spot/Futures observada separadamente no runner.

Resultados principais:

- direcao Manual/Autoscan coincidiu sempre que ambos analisaram;
- score Manual/Autoscan coincidiu nos cenarios naturais;
- 9/22 observacoes tiveram `STAGE_DRIFT`;
- baixa liquidez foi prefiltrada pelo Autoscan;
- hard blocker nao atravessou Auto Signal;
- Auto Signal publicou 70 e 71, rejeitou 69.

## Limitacoes

- Candles sinteticos validam contratos e ordem de filtros, nao lucratividade.
- O cenario ADX encontrou `20.0448`, o valor deterministico mais proximo na busca; nao foi arredondado artificialmente para 20.
- Score boundary e probe controlado da politica posterior, nao resultado natural dos candles.
- Radar exige banco/watch loop; seus overrides foram provados por analise estatica e precisam de teste de integracao antes da correcao.

## Infraestrutura

- `npm.cmd install --no-save`: falhou por erro interno do npm (`Exit handler never called!`).
- Foi usado junction para o `node_modules` ja instalado da copia principal.
- O primeiro import, antes da mitigacao no runner, abriu CVD WS; isso gerou P2-012. Depois, `CVD_DISABLE_AUTOSTART=true` impediu a conexao.

## Testes adicionais

Testes existentes focados nos tres fluxos:

```text
node --test --test-force-exit backend\src\tests\manualAnalysisPipeline.test.js backend\src\tests\scannerQualityPolicy.test.js backend\src\tests\autoSignalFeedService.test.js backend\src\tests\signalCooldown.test.js backend\src\tests\executionWatcher.test.js
```

Resultado: **40 aprovados, 0 falhos**.

Validacoes de artefatos:

- `findings.json`: JSON valido, 13 achados;
- `snapshot_comparison.json`: JSON valido, 22 observacoes;
- `git diff --check`: aprovado.

Build:

- `npm.cmd run build`: **nao validado** por instalacao local incompleta de dependencias;
- `npm.cmd install --no-save` falhou dentro do npm com `Exit handler never called!`;
- a copia principal de `node_modules` tambem nao continha `vite/bin/vite.js` nem `esbuild` utilizavel;
- nenhum codigo de producao foi alterado para contornar o ambiente.

O bloqueio de build e de infraestrutura local, nao uma aprovacao implicita. O CI do PR deve executar o build com instalacao limpa antes de qualquer merge.
