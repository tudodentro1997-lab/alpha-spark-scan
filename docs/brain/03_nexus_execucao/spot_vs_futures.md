# Spot vs Futures

Nota especifica para separar comportamento publico Spot e admin Futures.

## Regras fixas

- Admin pode manter Futures com LONG e SHORT.
- Publico deve operar somente Spot.
- Publico nao deve ter short automatico.
- Executor Spot publico real ainda exige isolamento por usuario antes de liberar compra/venda real.

## Analise grafica

- A analise pode apontar risco de queda em Spot.
- Em Spot publico, direcao SHORT deve ser apresentada como:
  - evitar compra;
  - realizar lucro;
  - proteger posicao;
  - aguardar suporte;
  - alerta de risco.

## Execucao

- Futures admin pode executar LONG/SHORT se Risk Guard permitir.
- Spot publico automatico real permanece bloqueado ate existir executor seguro por usuario.
- Modo TEST pode simular funil real, sem enviar ordem.

## Politica operacional centralizada - 2026-07-29

- Analise manual Futures continua acessivel ao publico como leitura informativa.
- Sinais Automaticos e execucao Futures publica permanecem bloqueados.
- Admin mantem analise e operacao Futures LONG/SHORT condicionadas ao Risk Guard.
- A verificacao deve usar `marketAccessPolicy.js`, evitando regras `isAdmin` divergentes.

## Links

- [[memoria_principal]]
- [[regras_nexus]]
- [[nexus_execucao]]
- [[risk_guard]]
- [[planos_e_creditos]]
