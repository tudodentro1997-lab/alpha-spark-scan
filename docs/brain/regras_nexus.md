<<<<<<< HEAD
# Regras Nexus

Regras obrigatorias para qualquer alteracao no Nexus.

## Mercado e Produto

- Admin pode usar Futures com LONG e SHORT.
- Publico deve usar somente Spot.
- Publico nao deve ter short automatico.
- Execucao Spot publica real precisa de isolamento por usuario, saldo individual, risco individual, auditoria de ordens e protecao de stop/saida.

## Execucao

- TEST automatico deve simular o funil real sem enviar ordem real.
- REAL nunca pode usar adapter paper.
- Toda entrada deve ter stop, alvo ou protecao virtual/fisica clara.
- Toda rejeicao deve ter motivo auditavel.
- Trade aberto precisa ficar monitoravel.

## Analise

- Nao usar candle futuro.
- Nao usar candle aberto como confirmacao definitiva.
- Separar contexto macro de trigger operacional.
- Reversao, continuacao, breakout e squeeze devem ter filtros proprios.

## Notas Relacionadas

- [[nexus_execucao]]
- [[backtest]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[bugs_abertos]]
=======
# Regras do Nexus — Alpha Spark Scan

## Função do Nexus

O Nexus é o motor de oportunidade do Alpha Spark Scan.

Ele deve buscar oportunidades com base em:

- tendência;
- suportes e resistências;
- rompimentos;
- retestes;
- volume;
- indicadores técnicos;
- padrões gráficos;
- candles de confirmação;
- volatilidade;
- liquidez;
- risco-retorno;
- contexto do mercado.

## Princípios obrigatórios

### 1. Nada de prever o futuro

O Nexus não pode usar dados futuros para validar entrada, saída, TP ou stop.

### 2. Candle fechado vale mais que candle aberto

Sinais fortes devem usar candle fechado para confirmação. Candle aberto pode ser usado como alerta, mas não como confirmação definitiva.

### 3. Backtest precisa simular tempo real

O motor deve analisar o candle atual usando apenas dados disponíveis até aquele momento.

### 4. Evitar motores paralelos

O mesmo núcleo de análise deve ser reaproveitado em:

- análise manual;
- varredura automática;
- backtest;
- Nexus assistido;
- futura execução automática.

Se houver lógica diferente, ela precisa ser documentada.

### 5. Score não pode ser enganoso

O score não deve subir apenas porque vários indicadores parecidos confirmam a mesma coisa.

Exemplo ruim:

- EMA confirma tendência;
- MACD confirma tendência;
- RSI confirma força;
- tudo pontua como se fossem informações independentes.

O ideal é separar blocos:

- tendência;
- momentum;
- volume;
- estrutura;
- risco;
- liquidez;
- timing.

## Tipos de sinal

O Nexus pode classificar sinais como:

- continuação de alta;
- continuação de baixa;
- reversão de alta;
- reversão de baixa;
- rompimento;
- pullback;
- short squeeze;
- long squeeze;
- possível pré-movimento;
- sem oportunidade clara.

## Regras de entrada

Uma entrada só deve ser considerada forte quando houver combinação entre:

- tendência ou estrutura clara;
- região técnica relevante;
- volume coerente;
- candle de confirmação;
- risco-retorno aceitável;
- liquidez suficiente;
- ausência de sinal contrário forte em timeframe maior.

## Regras de saída

Saídas devem considerar:

- stop técnico;
- ATR;
- suporte/resistência;
- parcial em TP1;
- break-even após avanço relevante;
- perda de estrutura;
- volume contrário;
- invalidação do setup.

## Gestão de risco

Regras recomendadas:

- limitar trades por dia;
- pausar após sequência de perdas;
- limitar perda diária;
- evitar operar ativo com liquidez ruim;
- considerar slippage e fees;
- evitar entrada atrasada após movimento já esticado.

## Proibido

- Chamar continuação de queda de `REVERSAL_SHORT` sem lógica clara.
- Gerar sinal de compra apenas porque RSI está baixo.
- Gerar sinal de venda apenas porque RSI está alto.
- Ignorar volume.
- Ignorar timeframe maior.
- Ignorar spread/liquidez.
- Validar setup olhando o resultado futuro.

## Meta do Nexus

O Nexus deve se comportar como um trader técnico disciplinado: não precisa acertar tudo, mas precisa evitar burrice estatística, setup forçado e sinal bonito só no print.
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265
