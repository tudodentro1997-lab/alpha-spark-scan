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

## 2026-08-17 - Executor Spot pessoal isolado (desativado por padrao)

- `personalSpotExecutionService.js` atende uma unica conta administrativa. O UID pode ser fixado por `NEXUS_PERSONAL_SPOT_OWNER_UID`; sem essa variavel, o armamento admin persistido assume a titularidade unica. Nao altera Futures, Radar ou Auto Signals publicos.
- Compra somente aceita contrato recente `AUTO_SIGNAL_FEED`, Spot, LONG, com entrada/stop/alvo coerentes e preco ainda na zona. SHORT, sinal antigo, chase e plano sem geometria sao bloqueados.
- A alocacao maxima e 95% do USDT livre, com uma posicao pessoal aberta por vez. A reserva cobre taxa, precisao e minimo da Binance.
- Apos o fill, o backend cria uma OCO SELL nativa da Binance. Falha da OCO solicita venda de emergencia e deixa o trade em erro auditavel; ele nunca registra protecao sem OCO confirmada.
- O recurso exige admin, UID dono, chave criptografada com permissao Spot e armamento explicito. `POST /api/nexus/me/spot/disarm` impede novas entradas, mas nao cancela protecoes abertas.
- Ainda nao existe monitor pessoal dedicado para trailing e reconciliacao de fills/OCO. A primeira liberacao usa somente o stop/alvo fisico da OCO; nao representa venda preditiva.

## 2026-08-19 - Rollout mecanico de US$10 e reconciliacao

- O modo padrao `VALIDATION` limita cada compra a US$10, mesmo com alocacao maxima configurada em 95%. `FULL` precisa ser promovido manualmente depois de 3 a 5 ciclos completos auditados.
- A quantidade protegida desconta eventual taxa cobrada na moeda base antes de enviar a OCO.
- O fill da entrada e persistido antes da OCO. Se o processo cair nesse intervalo, o monitor recupera a posicao `PENDING` e solicita venda de emergencia.
- A OCO so e considerada criada quando a Binance confirma os IDs filhos de stop e take profit.
- O monitor pessoal reconcilia fills, saldo e fechamento local sem usar o cliente global Futures.
- A frase anterior sobre ausencia de reconciliacao fica superada por esta versao; trailing/saida analitica continua desativado ate validacao separada.
- A conexao e o armamento ficaram acessiveis em Perfil > Meu Nexus Spot apenas para admin. Chaves sao enviadas ao cofre autenticado e nunca devem ser informadas em chat ou log.

## Links

- [[memoria_principal]]
- [[regras_nexus]]
- [[nexus_execucao]]
- [[risk_guard]]
- [[planos_e_creditos]]
