# Auditoria Andros IA - 2026-07-10

Links: [[andros_ia_inteligente]], [[andros_ia_index]], [[bugs_abertos]], [[changelog]], [[banco_de_dados]]

## Veredito

**REPROVADO para recalibrar o motor principal.** A arquitetura observacional existe,
mas os dados atuais nao sao confiaveis para alterar score, RSI, MACD, EMAs ou regras
do Nexus.

## Evidencias coletadas

Consulta somente leitura ao Mongo Atlas e logs locais em 2026-07-10:

| Colecao | Total |
| --- | ---: |
| Candles | 265.892 |
| Snapshots | 2.489 |
| Observations | 5.517 |
| Outcomes | 3.356 |
| Timelines | 3.353 |
| LearningStats | 19.124 |
| PatternAggregates | 3.017 |
| MarketStatePatterns | 9.063 |
| Reports | 5 |

- Observations: 1.599 abertas, 1.142 resolvidas e 2.776 inconclusivas.
- Outcomes: 895 confirmados, 343 falhos e 2.214 inconclusivos.
- 96 outcomes possuem simultaneamente `confirmed=true` e `failed=true`.
- 564 observations `inconclusive` nao possuem outcome associado.
- LearningStats somam 63.923 ocorrencias, mas 3.353 timelines com sete indicadores
  poderiam produzir no maximo 23.471 associacoes unicas.
- 5.546 LearningStats tem `occurrences` diferente de `sourceTimelineKeys.length`.
- A media de janelas disponiveis nas timelines e 2,87 de 8.

## Bugs bloqueantes

1. **Outcome nao exclusivo.** `evaluateAndrosIntelligentOutcome()` aceita ao mesmo
   tempo MFE favoravel e fechamento contrario. O mesmo caso passa a ser confirmado e
   falho. Arquivo: `backend/src/services/androsIntelligent/androsIntelligentBrain.js`.
2. **LearningStats contaminados.** A atualizacao nao fornece garantia forte de
   processamento exatamente uma vez; os contadores atuais estao inflados.
3. **Snapshot repetido para o mesmo candle primario.** O cache reaproveita candles,
   mas `observeAsset()` grava um novo snapshot em cada ciclo. Foram observadas copias
   repetidas por candle: crypto ate 24, forex ate 4, stock ate 10 e commodity ate 13.
4. **Mongo Atlas sem espaco.** Logs registram `512 MB of 512 MB` e `Writes are
   blocked`; o scheduler continua tentando a cada dois minutos, mas nao aprende.
5. **Observations sem outcome.** O estado final nao e auditavel para 564 registros.

## Limitacoes de aprendizado

- O Andros registra eventos, mas nao uma base neutra completa de momentos sem evento.
  Logo, nao mede falso positivo contra todo o universo de mercado.
- Somente crypto/15m e mercados tradicionais/1h criam observations. Os outros sete
  timeframes sao contexto, nao amostras independentes.
- RSI, MACD, EMA, ADX, volume, estrutura e candle possuem LearningStats, porem a
  amostra esta contaminada. ATR, Bollinger e OBV sao armazenados, mas nao possuem
  estatistica lead/lag individual. As EMAs tambem sao agregadas em um unico bloco.
- Snapshots nao armazenam funding, open interest, liquidacoes, Fear & Greed, BTC
  Dominance, DXY, SP500 ou Nasdaq.

## Pontos comprovadamente bons

- O modulo e isolado do motor oficial e nao envia ordem.
- O universo e fixo e deterministico: 120 ativos e oito timeframes.
- O coletor filtra candle ainda aberto antes do snapshot.
- A suite `backend/src/tests/androsIntelligentBrain.test.js` passou com 26 testes em
  2026-07-10. Ela nao cobre os problemas de integridade acima.

## Decisao operacional

Nao usar LearningStats, PatternAggregates ou MarketStatePatterns atuais para
recalibrar o Nexus. Corrigir o funil, limpar/reconstruir o historico e somente depois
coletar uma nova janela saudavel de pelo menos 30 a 60 dias com validacao walk-forward.

## Nota

Nota atual: **3/10**. Potencial apos as correcoes e validacao: **7,5/10** como
sistema observacional; nao como decisor operacional autonomo.
