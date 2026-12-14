# Veredito final

## `MOTOR_CONSISTENCY_FAILED`

### 1. Os tres usam o mesmo motor?

**Nao integralmente.** Manual e Autoscan cripto compartilham `analysis/index.js`; Sinais Automaticos sao uma politica posterior do Autoscan. Manual e Autoscan tradicional usam motores diferentes. Radar reanalisa com o motor central, mas depois pode substituir sua direcao.

### 2. Partes compartilhadas

Indicadores, estrutura, padroes, candlesticks, decision engine, smart-money plan, regime, timing e score calibrado sao compartilhados em cripto quando o candidato passa pelos prefiltros.

### 3. Duplicidades

Remocao de candle, range/chop, timing/anti-FOMO, MTF, score, stage, plano e direcao do Radar aparecem em mais de uma camada.

### 4. Thresholds diferentes

Volume/spread por prefilter; score direcional 38/45; edge 5/8; RiskGuard 75/85 mais DNA; feed 70; Radar/scout/micro thresholds proprios; RR varia por Hunter/conservador.

### 5. Contradicoes

`NO_TRADE` pode virar direcao no Radar; `Long` cai em validationMap de espera; dados ausentes viram zero; Autoscan pode mostrar ENTRY/SETUP que o feed rejeita; Spot/Futures compartilham Radar.

### 6. A ordem muda o resultado?

**Sim.** Prefilter remove/descarta antes do motor; Manual timing muda stage; feed reconstrui faixa; Radar promove depois do motor; watcher preserva plano anterior.

### 7. Autoridade LONG/SHORT

- Motor: `decisionEngine.buildDirectionalDecision`, validado por `smartMoney.getAiSignal` e regime em `analysis/index.js`.
- Manual: mesmo rawSignal, com politica de timing/plan tradicional posterior.
- Autoscan cripto: mesmo rawSignal apos prefiltros.
- Sinais Automaticos: prioriza `rawSignal` do Autoscan e nao recalcula indicadores.
- Radar: `radarService`/`executionWatcher` podem sobrepor a autoridade central.

### 8. Existe viés?

Nao foi provado viés estatistico de acerto. Existe viés de apresentacao LONG explicito no fallback de `buildRadarDisplayCandidate`.

### 9. Manual pode aprovar o que Autoscan rejeita?

**Sim.** Autoscan pode parar em volume/spread/estrutura antes do motor. Nos snapshots, baixa liquidez foi esse caso.

### 10. Autoscan pode publicar o que Manual aguardaria?

**Sim na apresentacao.** Houve 9/22 derivas de stage com direcao e score iguais; a politica de publicacao do Autoscan nao inspeciona blockers diretamente.

### 11. Feed difere do contrato executavel?

O feed atual valida blocker e geometria, mas cria faixa de entrada e persiste itens por ate 45 minutos. O contrato atual de execucao usa essa faixa derivada.

### 12. Score inflado?

A formula v1 soma pesos de 1.10. Isso comprova inflacao do pre-cap, mas nao prova dupla contagem estatistica de edge sem estudo historico.

### 13. Hard blockers anulados?

No feed, **nao reproduzido**. No Radar, uma direcao `NO_TRADE` pode reaparecer por shadow/promotion, o que e uma anulacao operacional da autoridade central, mesmo que nao remova literalmente o array de blockers.

### 14. Filtros rigorosos ou permissivos?

- Rigor potencial: prefilter + remocao duplicada de candle + timing em varias camadas.
- Permissividade comprovada: promocao Radar, fallback LONG visual e retencao de sinal nao reobservado.
- Utilidade financeira individual dos filtros permanece `INCONCLUSIVE` ate replay/auditoria de outcomes.

### 15. Regras mortas/antigas

ValidationMap executavel e inalcançavel; score v1/v2 competem por flag global; fallback antigo de direcao permanece em `getAiSignal`; MTF flag nao governa o uso real.

### 16. Spot/Futures separados?

**Nao.** Feed por mercado e separado, mas Radar/cooldown nao; o consolidado publico inclui Futures.

### 17. Timeframes corretos?

Manual chama explicitamente 5m/15m/1h/4h/1d. Autoscan normal declara `multi`, executa internamente em 1h e usa 15m como trigger; fast lane usa 15m. Essa semantica existe no resultado, mas o produto precisa exibi-la sem chamar `multi` de um unico timeframe.

### 18. Candle aberto/lookahead/repaint?

Nao foi encontrado uso de futuro no runner. O motor tenta evitar candle aberto removendo o ultimo item, mas o contrato e incorreto para arrays ja fechados e cria atraso. Portanto: **sem lookahead reproduzido, com data-input drift comprovado**.

### 19. Fluxo mais confiavel

O contrato de Sinais Automaticos e o mais estrito para publicacao atual: rejeitou score baixo, blocker e geometria invalida. Ele ainda depende do Autoscan e modifica faixa/freshness.

### 20. Maior risco operacional

Radar Nexus, por direcao shadow/promocao, estado anterior e identidade Spot/Futures compartilhada.

### 21. P0 antes do lancamento

1. Proibir shadow/promotion de alterar direcao operacional.
2. Migrar Radar/cooldown para identidade composta de mercado.
3. Bloquear Futures no feed publico consolidado.

### 22. Melhorias externas que fazem sentido

- fechamento por `closeTime/asOfTime`, conforme Binance/CCXT;
- indice composto unico, conforme MongoDB;
- score ordinal ou calibracao por reliability/Brier, conforme scikit-learn;
- CVD iniciado explicitamente no bootstrap, conforme semantica de avaliacao ESM;
- holdout e controle de multiplas tentativas antes de recalibrar, conforme literatura de backtest overfitting.

### 23. Comprovado versus hipotese

Comprovados: tres P0, candle drift, case bug, soma 1.10, plan/freshness drift, stage drift, missing-as-zero, motores tradicionais diferentes e CVD side effect.

Hipoteses: impacto em PnL, quantidade de ordens afetadas e thresholds ideais. Nenhum parametro deve ser recalibrado com base apenas nesta auditoria.

## Decisao de lancamento

Nao lancar execucao/Radar operacional enquanto os P0 permanecerem. Manual e Autoscan podem continuar em ambiente controlado/beta com avisos, mas ainda precisam dos P1 de consistencia antes de serem apresentados como leituras equivalentes.

