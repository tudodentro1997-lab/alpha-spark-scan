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
