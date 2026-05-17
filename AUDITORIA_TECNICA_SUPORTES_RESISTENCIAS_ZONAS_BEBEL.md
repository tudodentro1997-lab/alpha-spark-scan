# Auditoria tecnica - Suportes, resistencias e zonas operacionais da Bebel

Data: 2026-05-16

Escopo auditado:
- suporte e resistencia
- swing high / swing low
- zonas de liquidez
- Order Blocks
- Fair Value Gaps
- entrada, stop e take profit
- validade visual dos niveis
- divergencia entre motor e leitura manual por candles historicos locais

## Metodo usado

1. Leitura do codigo que gera os niveis:
   - `backend/src/services/analysis/smartMoney.js`
   - `backend/src/services/analysis/marketStructureEngine.js`
   - `backend/src/services/analysis/index.js`
   - `backend/src/services/analysis/decisionEngine.js`
   - `src/lib/binance-api.ts`

2. Validacao numerica com candles locais em cache:
   - BTC/USDT 1h
   - ETH/USDT 1h
   - SOL/USDT 1h

3. Comparacao do motor contra uma leitura manual programatica:
   - pivots confirmados
   - clusters por ATR
   - recencia
   - quantidade de toques
   - suporte abaixo do preco atual
   - resistencia acima do preco atual

Importante: esta validacao usa candles historicos locais do projeto, nao TradingView em tempo real. Ela serve para auditar se a logica do motor marca regioes que batem visualmente com os candles disponiveis.

## Veredito curto

O motor acerta algumas regioes, mas ainda nao e confiavel o suficiente para dizer que suporte, resistencia, entrada, stop e TP sempre batem com o grafico manual.

O maior problema e estrutural: o sistema mistura conceitos diferentes como se fossem a mesma coisa:

- suporte/resistencia exibidos na UI vem principalmente de OBs;
- alvos vem de liquidez;
- estrutura vem de swings confirmados;
- fallback antigo ainda existe no frontend legado;
- zonas sao frequentemente tratadas como linhas.

Classificacao final: **Intermediario fraco**.

Nao e institucional ainda.

## Pontos fortes

- O motor principal usa candles fechados antes da analise em `index.js`.
- `marketStructureEngine` usa swings confirmados, reduzindo repaint estrutural.
- `detectLiquidity` agrupa swings em clusters por ATR, melhor que usar apenas ultimo topo/fundo.
- OB/FVG agora possuem invalidacao temporal basica.
- SL usa estrutura protegida ou swing recente com buffer de ATR.
- TP tenta buscar liquidez 1h/4h/1d antes de cair em alvo matematico.

## Falhas criticas

### 1. Suporte e resistencia exibidos nao representam suporte/resistencia geral

Em `index.js`, os arrays `supports` e `resistances` saem de Order Blocks:

- suporte = fundo de OB bullish
- resistencia = topo de OB bearish

Isso e limitado. Se nao houver OB valido, o painel pode ficar sem suporte/resistencia mesmo existindo pivots claros no grafico.

Impacto: o usuario pode abrir o grafico, ver suporte/resistencia obvios, e a Bebel nao exibir nada.

### 2. Liquidez e suporte/resistencia nao sao a mesma coisa

`detectLiquidity` gera clusters de BSL/SSL. Isso e bom para TP e sweep, mas nao deve ser usado sozinho como suporte/resistencia operacional.

Liquidez acima e abaixo pode estar em regioes onde o preco tende a buscar, nao necessariamente defender.

Impacto: TP pode fazer sentido como pool, mas entrada/stop perto desse nivel pode ser ruim.

### 3. Zonas ainda viram linhas em partes da UI

Mesmo quando o backend tem `min/max` no cluster ou `top/bottom` em OB/FVG, a exibicao e parte da logica ainda usam `price`, `bottom`, `top` ou `midpoint` como linha.

Impacto: nivel bom vira nivel fragil. No grafico real, suporte/resistencia tem faixa, nao preco exato.

### 4. FVG e OB tem invalidacao dura demais e mitigacao simples demais

OB bullish e invalidado se qualquer candle posterior furar o bottom. OB bearish se qualquer high posterior furar o top.

FVG bullish e invalidado se algum low posterior furar o bottom. FVG bearish se algum high posterior furar o top.

Isso remove zonas que poderiam continuar operacionais depois de mitigacao parcial, mas tambem nao classifica porcentagem de preenchimento.

Impacto: zonas boas podem sumir cedo; zonas parcialmente mitigadas nao recebem score correto.

### 5. TP ainda cai em matematico quando nao encontra liquidez boa

O motor tenta bloquear TP1 matematico, mas ainda existe caminho para alvo matematico qualificado. Backtests mostram muitos TPs longe de suporte/resistencia manual.

Impacto: alvo bonito de RR pode nao bater com a proxima zona real do grafico.

## Validacao numerica - niveis atuais por cache local 1h

Classificacao:
- Excelente: diferenca < 0.15%
- Aceitavel: 0.15% a 0.50%
- Ruim: 0.50% a 1.00%
- Critico: > 1.00%

| Ativo | Item | Valor motor | Valor manual | Diferenca | Status |
|---|---:|---:|---:|---:|---|
| BTC/USDT | Suporte liquidez | 93833.00 | 96202.75 | 2.463% | Critico |
| BTC/USDT | Resistencia liquidez | 97388.00 | 97325.00 | 0.065% | Excelente |
| ETH/USDT | Suporte liquidez | 1812.00 | 1831.30 | 1.054% | Critico |
| ETH/USDT | Suporte OB/UI | 1819.42 | 1831.30 | 0.648% | Ruim |
| ETH/USDT | Resistencia liquidez | 1857.00 | 1842.15 | 0.806% | Ruim |
| SOL/USDT | Suporte liquidez | 147.66 | 147.66 | 0.000% | Excelente |
| SOL/USDT | Resistencia liquidez | 150.23 | 149.00 | 0.824% | Ruim |

Conclusao da amostra:
- Suporte acertou bem em SOL.
- Resistencia acertou muito bem em BTC.
- Suporte falhou de forma critica em BTC e ETH.
- Resistencias em ETH e SOL ficaram deslocadas.
- OBs muitas vezes nao existem, entao a UI fica sem suporte/resistencia mesmo com pivots manuais.

## Validacao de entrada, stop e TP em trades historicos

| Ativo | Direcao | Entrada | Zona manual de entrada | Dif. entrada | Status | Stop atras da estrutura? | TP | Zona manual TP | Dif. TP | Status TP |
|---|---|---:|---:|---:|---|---|---:|---:|---:|---|
| BTC/USDT | SHORT | 98908.22 | 99419.43 | 0.514% | Ruim | Sim | 94027.47 | 98744.00 | 4.777% | Critico |
| BTC/USDT | SHORT | 96781.59 | 97564.50 | 0.802% | Ruim | Sim | 92832.79 | 95214.70 | 2.502% | Critico |
| BTC/USDT | SHORT | 98220.37 | 99950.00 | 1.730% | Critico | Nao | 94460.97 | 95986.15 | 1.589% | Critico |
| ETH/USDT | LONG | 3347.62 | 3344.19 | 0.103% | Excelente | Sim | 3572.33 | 3362.68 | 6.235% | Critico |
| ETH/USDT | SHORT | 3634.57 | N/A | N/A | N/A | Nao | 3475.56 | 3581.44 | 2.956% | Critico |
| ETH/USDT | SHORT | 3663.05 | 3674.71 | 0.317% | Aceitavel | Sim | 3484.28 | 3609.00 | 3.456% | Critico |

Conclusao da amostra:
- Entradas as vezes ficam perto da zona manual, mas ainda entram deslocadas em varios shorts.
- Stops muitas vezes ficam atras da estrutura, ponto positivo.
- TPs foram o pior item: varios alvos ficaram muito longe da proxima zona manual.

## Suportes detectados

O motor detecta suporte por tres caminhos:

1. Clusters de SSL em `detectLiquidity`.
2. OB bullish em `detectSmartMoneyZones`.
3. Swing/protected low em `marketStructureEngine`.

Problema: esses tres conceitos nao sao consolidados em uma unica zona operacional rankeada.

Hoje a Bebel nao responde claramente:

- suporte principal
- suporte secundario
- suporte HTF
- suporte ja rompido
- suporte mitigado
- suporte com volume
- suporte com cluster de toques

## Resistencias detectadas

O motor detecta resistencia por:

1. Clusters de BSL em `detectLiquidity`.
2. OB bearish em `detectSmartMoneyZones`.
3. Swing/protected high em `marketStructureEngine`.

Ponto positivo: resistencia de BTC bateu muito bem na amostra.

Problema: em ETH/SOL, resistencias ficaram 0.8% deslocadas, o que e operacionalmente relevante em 1h.

## Swing high / swing low

Ponto forte:
- `findConfirmedSwings` exige candles futuros, entao evita marcar pivot antes da confirmacao.

Ponto fraco:
- isso gera atraso natural;
- lookback fixo por timeframe nao adapta por volatilidade do ativo;
- nao ha filtro de distancia minima entre pivots por ATR;
- nao ha score por volume/rejeicao no pivot;
- pivots fracos podem entrar no cluster.

Veredito: pivots sao aceitaveis, mas ainda nao institucionais.

## Zonas vs linhas

O backend tem algumas zonas:

- liquidez: `min/max`
- OB: `top/bottom`
- FVG: `top/bottom`

Mas a decisao e a UI ainda usam muitas linhas:

- midpoint do OB
- bottom/top isolado
- price do cluster

Isso e uma falha operacional. Suporte/resistencia deve ser faixa com buffer por ATR, nao linha unica.

## Order Blocks

Pontos bons:
- exige candle oposto seguido de displacement;
- exige proximidade de swing estrutural;
- invalida se a zona for rompida depois.

Falhas:
- nao mede volume real do candle de origem;
- `volume_score` e fixo em 1.2;
- nao diferencia mitigado, parcialmente mitigado e invalido;
- nao guarda idade/recencia com peso claro;
- nao rankeia por qualidade.

Veredito: melhorou, mas ainda e OB heuristico.

## FVGs

Pontos bons:
- usa regra de tres candles;
- exige tamanho minimo por ATR;
- remove gap invalidado por preenchimento extremo.

Falhas:
- nao calcula fill percentage;
- nao diferencia FVG fresco, mitigado, parcialmente preenchido ou morto;
- nao exige displacement/volume forte no candle central;
- nao rankeia por contexto HTF.

Veredito: FVG basico, nao institucional.

## Multi-timeframe

O sistema usa liquidez 1h, 4h e 1d para TP:

- TP1: 1h
- TP2: 4h
- TP3: 1d

Isso e conceitualmente bom.

Problema: suporte/resistencia exibidos no painel nao parecem consolidar 15m/1h/4h/1d em uma unica lista operacional. HTF influencia decisao, mas nao vira mapa visual/rankeado de zonas.

## Entradas avaliadas

Entradas nao sao calculadas como "esperar preco voltar a zona". O retorno de `getAiSignal` usa `entry: currentPrice`.

Isso significa:
- a entrada e no preco atual;
- a qualidade da entrada depende do timing guard;
- se o preco ja afastou da zona, o trade pode ser bloqueado ou apenas receber warning.

Veredito: entrada ainda e reativa. Precisa virar ordem planejada por zona.

## Stops avaliados

Pontos bons:
- usa protected low/high ou swing recente;
- adiciona buffer ATR;
- limita stop muito distante.

Falhas:
- quando stop passa de 5%, corta para 5% matematico, podendo sair da estrutura real;
- usa min/max de swings recentes, nao necessariamente o pivot estrutural mais correto;
- nao valida se ha liquidez obvia logo atras do stop.

Veredito: melhor que varejo basico, mas ainda nao institucional.

## TPs avaliados

Pontos bons:
- tenta usar liquidez 1h/4h/1d;
- bloqueia TP1 matematico sem qualificacao;
- aplica limite por ADR.

Falhas:
- amostra historica mostrou TPs criticamente distantes da zona manual;
- pool de liquidez nao e sempre alvo operacional de realizacao;
- TP matematico ainda aparece em cenarios qualificados;
- TP2/TP3 podem virar extensoes matematicas se nao houver liquidez.

Veredito: TP e o maior vazamento de edge nesta auditoria.

## Niveis corretos

- BTC/USDT resistencia 1h: excelente contra leitura manual.
- SOL/USDT suporte 1h: excelente contra leitura manual.
- Alguns stops historicos ficaram corretamente atras da estrutura.

## Niveis errados

- BTC/USDT suporte 1h: critico.
- ETH/USDT suporte 1h: critico.
- SOL/USDT resistencia 1h: ruim.
- TPs historicos auditados: majoritariamente criticos contra zonas manuais.

## Niveis duvidosos

- OBs ausentes: quando o motor nao acha OB, a UI pode nao exibir suporte/resistencia.
- FVGs sem fill percentage.
- Liquidity clusters sem invalidacao por rompimento/flip.
- Suportes/resistencias derivados de uma unica fonte sem rank multi-timeframe.

## Teste visual obrigatorio

1. O nivel aparece visualmente no grafico?
   - Alguns sim. BTC resistencia e SOL suporte bateram bem.

2. Houve rejeicao nessa regiao?
   - Manual programatico encontrou clusters com toques, mas o motor nem sempre escolheu o cluster mais proximo/operacional.

3. Houve volume nessa regiao?
   - O motor nao usa volume do cluster de suporte/resistencia com peso suficiente.

4. O preco respeitou a regiao antes?
   - Parcialmente. Falta ranking por reteste/rejeicao.

5. A regiao ainda esta valida?
   - Para OB/FVG existe invalidacao simples. Para liquidez/suporte/resistencia geral, nao ha validade forte.

6. O nivel foi rompido?
   - Liquidity clusters nao carregam historico suficiente para dizer se virou flip.

7. O nivel virou suporte/resistencia invertida?
   - Nao ha logica clara de flip.

8. O nivel esta perto demais?
   - As entradas usam preco atual; timing guard tenta controlar, mas nao transforma entrada em zona.

9. O nivel esta longe demais?
   - TPs historicos ficaram longe demais da zona manual.

10. O nivel e operacional?
   - Alguns sim; o conjunto ainda nao e confiavel.

## O que remover

- Fallback legado de suporte/resistencia percentual em `src/lib/binance-api.ts`.
- Uso de suporte/resistencia como linha unica.
- Exibir suporte/resistencia somente a partir de OB.
- TP matematico como primeira opcao operacional.
- OB com `volume_score` fixo.

## Melhorias prioritarias

1. Criar um `ZoneEngine` unico.
   - Deve consolidar swing clusters, OB, FVG, VWAP, EMA, volume profile e liquidez.

2. Transformar todos os niveis em zonas.
   - Cada zona deve ter `top`, `bottom`, `midpoint`, `source`, `timeframe`, `touches`, `lastTouch`, `volumeScore`, `freshness`, `mitigation`, `validity`.

3. Rankear zonas.
   - HTF maior peso que LTF.
   - Mais toques/rejeicao/volume = mais peso.
   - Zona rompida sem flip confirmado perde validade.

4. Separar liquidez de suporte/resistencia.
   - Liquidez e alvo/sweep.
   - Suporte/resistencia e defesa/rejeicao.

5. Fazer TP1 escolher zona operacional, nao apenas pool distante.
   - Se a proxima zona manual/cluster esta perto, TP1 deve respeitar isso.

6. Entrada deve ser planejada por zona.
   - `entry=currentPrice` deve virar excecao para breakout confirmado, nao regra geral.

7. Adicionar flip logic.
   - resistencia rompida e retestada vira suporte.
   - suporte perdido e retestado vira resistencia.

8. Adicionar validacao visual automatica.
   - Para cada nivel: distancia do candle, toques, rejeicoes, volume, rompimento, idade e status.

## Respostas finais

1. O motor acerta suporte e resistencia?
   - Parcialmente. Acerta alguns niveis, erra outros de forma operacionalmente relevante.

2. Os valores batem com o grafico manual?
   - Nao consistentemente. Na amostra, houve diferencas criticas em suporte e TP.

3. Os niveis sao operacionais?
   - Alguns sao. O sistema ainda nao garante operacionalidade.

4. Os stops fazem sentido?
   - Em geral fazem mais sentido que os TPs. Ainda falham quando viram corte matematico.

5. Os TPs fazem sentido?
   - Este e o ponto mais fraco. Muitos TPs historicos ficaram longe da zona manual.

6. O sistema usa zonas ou linhas frageis?
   - Tem zonas no backend, mas ainda usa linhas demais na decisao/UI.

7. Existe repaint?
   - Estrutura principal reduz repaint com pivots confirmados e candle fechado. Liquidity/OB/FVG podem mudar conforme novos candles invalidam zonas, o que e normal, mas precisa ser versionado como lifecycle.

8. Existe candle aberto contaminando nivel?
   - No motor principal, a analise usa candle fechado. No grafico live, o candle aberto aparece visualmente, mas nao deveria confirmar estrutura.

9. O maior erro esta onde?
   - TPs e consolidacao de zonas. O sistema nao tem um mapa unico e rankeado de zonas operacionais.

10. Classificacao final:
   - **Intermediario fraco**.
   - Melhor que varejo basico em estrutura, mas ainda longe de institucional em zonas, TP e validacao visual.
