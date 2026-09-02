# Regras Nexus

O Nexus e o motor de oportunidade, decisao, risco e futura execucao assistida/automatica do Nexus.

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
- `SCOUT_READY` ou `REVERSAL_SCOUT` nao significam entrada cheia; sao estados para observar forte, paper/teste ou tamanho reduzido sob regra explicita.
- `FULL_EXECUTABLE` so pode existir com dados suficientes, plano de risco valido, alvo/stop coerentes e sem hard blockers.
- Se faltar 4H/1D ou candles suficientes no timeframe de execucao, o motor deve marcar `DATA_BLOCKED`/bloqueio por dados e nao liberar execucao cheia.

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

## Estados Operacionais Esperados

- `WATCHING`: oportunidade fraca ou contexto em observacao.
- `SETUP_READY`: setup tecnico existe, mas ainda precisa gatilho.
- `SCOUT_READY`: oportunidade cedo com risco reduzido, ainda sem entrada cheia.
- `REVERSAL_SCOUT`: reversao em formacao; exige cautela e validacao posterior.
- `ENTRY_READY`: gatilho proximo, mas ainda nao necessariamente executavel.
- `FULL_EXECUTABLE`: entrada cheia liberada pelo funil de qualidade e risco.
- `DATA_BLOCKED`: leitura existe, mas execucao bloqueada por dados insuficientes.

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

## Configuracao Obrigatoria Atual

- Manter score v2 desligado; ele permanece apenas candidato sombra.
- Manter `DECISION_AUTO_LEARNER_ENABLED` ausente ou `false`; validacao cronologica e opt-in explicito sao obrigatorios para ativacao.
- Nao liberar execucao automatica real enquanto o replay de 90 dias tiver profit factor abaixo de 1.
- Nao afrouxar threshold para compensar reducao de quantidade causada pelos guardrails.
- Tratar resultado lucrativo de 30 dias como insuficiente quando nao se sustenta em 90 dias.
- A V2 de score nao pode ser promovida por variavel de ambiente; permanece shadow ate validacao fora da amostra.
- `ENTRY_RELEASED` exige `tradePlan.planExecutionApproved=true` e decisao positiva da autoridade final.
- TP exclusivamente matematico e diagnostico e nao autoriza execucao.
- `ANDROS_AI_ENGINE_INTEGRATION_ENABLED` nao pode alterar o resultado operacional.

## Auditoria Simulada de Sinais

- Todo sinal Nexus publicado com direcao, entrada, stop e TP validos pode virar `SimulatedNexusTrade`.
- A auditoria simulada deve medir o plano do sinal como se fosse trade, mas nunca enviar ordem real.
- `REJECTED`, `VISUAL_ONLY`, `NO_TRADE`, sinais bloqueados ou sem geometria valida nao podem virar trade simulado.
- O monitor deve fechar o trade somente depois da emissao do sinal, usando candles/preco posteriores.
- TP e stop no mesmo candle devem ser resolvidos de forma conservadora pelo stop quando nao houver timeframe menor provando a ordem real dos eventos.
- O resumo diario deve ficar separado da execucao real e do modo TEST do executor.

## Notas Relacionadas

- [[nexus_execucao]]
- [[backtest]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[bugs_abertos]]
- [[decisoes_importantes]]
- [[calibracao_motor_sinais_2026_06_14]]
