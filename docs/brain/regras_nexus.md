# Regras Nexus

O Nexus e o motor de oportunidade, decisao, risco e futura execucao assistida/automatica do Alpha Spark Scan.

## Mercado e Produto

- Admin pode usar Futures com LONG e SHORT.
- Publico deve usar somente Spot.
- Publico nao deve ter short automatico.
- Execucao Spot publica real precisa de isolamento por usuario, saldo individual, risco individual, auditoria de ordens e protecao de stop/saida.

## Principios Obrigatorios

### Nada de prever o futuro

O Nexus nao pode usar dados futuros para validar entrada, saida, TP, stop, score ou classificacao.

### Candle fechado vale mais que candle aberto

Candle aberto pode ser alerta, mas nao confirmacao definitiva.

### Backtest precisa simular tempo real

O motor deve analisar cada candle usando apenas dados disponiveis ate aquele momento.

### Evitar motores paralelos

O mesmo nucleo de analise deve ser reaproveitado em:

- analise manual;
- varredura automatica;
- backtest;
- Nexus assistido;
- futura execucao automatica.

Se houver logica diferente, documentar em [[decisoes_importantes]].

## Analise

- Separar contexto macro de trigger operacional.
- Reversao, continuacao, pullback, breakout e squeeze devem ter filtros proprios.
- Score nao pode inflar por indicadores correlacionados.
- Score deve separar blocos: tendencia, momentum, volume, estrutura, liquidez, risco e timing.

## Tipos de Sinal Esperados

- continuacao de alta;
- continuacao de baixa;
- reversao de alta;
- reversao de baixa;
- rompimento;
- pullback;
- short squeeze;
- long squeeze;
- possivel pre-movimento;
- sem oportunidade clara.

## Regras de Entrada

Uma entrada forte deve combinar:

- tendencia ou estrutura clara;
- regiao tecnica relevante;
- volume coerente;
- candle de confirmacao;
- risco-retorno aceitavel;
- liquidez suficiente;
- ausencia de sinal contrario forte em timeframe maior.

## Execucao

- TEST automatico deve simular o funil real sem enviar ordem real.
- REAL nunca pode usar adapter paper.
- Toda entrada deve ter stop, alvo ou protecao virtual/fisica clara.
- Toda rejeicao deve ter motivo auditavel.
- Trade aberto precisa ficar monitoravel.

## Proibido

- Chamar continuacao de queda de `REVERSAL_SHORT` sem logica clara.
- Gerar compra apenas porque RSI esta baixo.
- Gerar venda apenas porque RSI esta alto.
- Ignorar volume.
- Ignorar timeframe maior.
- Ignorar spread/liquidez.
- Validar setup olhando resultado futuro.
- Alterar Nexus sem atualizar [[changelog]] e nota relacionada.

## Notas Relacionadas

- [[nexus_execucao]]
- [[backtest]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[bugs_abertos]]
- [[decisoes_importantes]]
