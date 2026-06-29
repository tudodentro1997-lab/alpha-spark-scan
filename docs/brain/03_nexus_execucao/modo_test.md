# Modo TEST

Nota especifica para simulacao operacional do Nexus.

## Objetivo

Simular o funil real sem enviar ordem real.

## Regras

- Nunca enviar ordem real.
- Usar mesmo pipeline de sinal, risk guard, tamanho, stop, TP e monitoramento quando possivel.
- Registrar motivo de entrada e nao entrada.
- Diferenciar TEST de auditoria simulada de sinal publicado.
- TEST nao prova edge sozinho; precisa backtest/replay.

## Deve registrar

- Ativo.
- Direcao.
- Entrada.
- Stop.
- TPs.
- Score.
- Risk Guard.
- Status.
- Resultado.
- Motivo de fechamento.

## Links

- [[nexus_execucao]]
- [[auditoria_simulada]]
- [[backtest]]
- [[risk_guard]]
