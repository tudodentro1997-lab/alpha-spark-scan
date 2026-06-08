# Decisoes Importantes

## 2026-06-07 - Autoscan deve mostrar radar de observacao alem de entradas prontas

Contexto:
- Usuario pagante ficava frustrado quando o Autoscan concluia sem sinais.
- O motor podia ter encontrado candidatos promissores, mas ainda sem gatilho para entrada.
- Esconder tudo quando nao existe entrada pronta reduz valor percebido e faz parecer bug.

Decisao:
- Separar `signals` de `displayed`.
- `signals` conta entradas publicadas/aprovadas.
- `displayed` conta resultados mostrados na UI.
- Quando nao ha sinal pronto, a rota pode retornar `radarOnly` com candidatos `WATCHING`/`Aguardar`.
- `radarOnly` nunca pode ser executavel nem tratado como recomendacao de entrada.

Consequencias:
- O usuario ve ativos em observacao e entende o que falta para virar entrada.
- O app entrega valor mesmo em mercado sem gatilho imediato.
- A calibragem futura deve medir se os candidatos `radarOnly` realmente antecipam movimentos.

Links:
- [[varredura_automatica]]
- [[regras_nexus]]
- [[backtest]]

## 2026-06-07 - Autoscan de tela deve ser isolado por usuario

Contexto:
- O usuario relatou que uma conta comum ao rodar varredura recebia mensagem de WebSocket/HTTP e depois `ja existe uma varredura em andamento` com `0 sinais`.
- A conta admin deve significar isencao de creditos e acesso pessoal a Futures, nao controle operacional automatico de todo scanner.
- Cada usuario precisa conseguir rodar sua varredura de tela sem depender do estado de outra conta.

Decisao:
- O botao de Autoscan da tela usa HTTP autenticado para qualquer conta.
- A rota `/api/market/scan` chama o scanner em modo `isolated`.
- `START_SCAN` e `STOP_SCAN` via WebSocket ficam fora do botao de Autoscan de usuario.
- O scanner operacional/Nexus pode continuar global e separado.

Consequencias:
- Uma conta nao recebe falso bloqueio porque outra varredura esta ativa.
- O scan isolado nao publica progresso no WebSocket global.
- Escala futura exige fila por usuario, limite de concorrencia e cache compartilhado de candles para controlar custo de API/CPU.

Links:
- [[varredura_automatica]]
- [[regras_nexus]]
- [[auth_login]]

## 2026-06-07 - Separar conta do usuario da tela comercial de precos

Contexto:
- O clique no saldo abria diretamente a tela de venda de planos, sem explicar o saldo ou o consumo.
- Usuarios precisam auditar onde seus creditos foram usados.

Decisao:
- `AccountPlanModal` e a tela operacional da conta.
- `PricingModal` continua sendo a tela comercial para compra e upgrade.
- A API de carteira consulta exclusivamente o usuario autenticado.

Consequencias:
- Maior transparencia e menor risco de reclamacao por consumo oculto.
- O usuario consegue abrir a tela de precos a partir de Meu Plano, sem misturar as duas responsabilidades.

Links:
- [[planos_e_creditos]]
- [[seguranca]]

## 2026-06-07 - Separar inicio de scan publico e admin

Contexto:
- O WebSocket aceita assinaturas publicas para atualizacoes, mas o comando `START_SCAN` controla a varredura operacional e e exclusivo do admin.
- Recursos publicos pagos precisam passar pelo middleware HTTP de creditos.

Decisao:
- Admin pode iniciar varredura por WebSocket.
- Usuario publico inicia varredura grafica pela rota HTTP autenticada.
- Custos visuais usam componente compartilhado e admin sempre aparece como incluido.

Consequencias:
- Evita scan publico silenciosamente bloqueado pelo WebSocket.
- Mantem rastreabilidade e consumo de creditos no fluxo publico.
- Evita expor controle operacional do scanner pelo canal publico.

Links:
- [[planos_e_creditos]]
- [[varredura_automatica]]
- [[seguranca]]

## 2026-06-07 - Quality Gate separado por modo e prioridade Futures admin

Contexto:
- O Nexus ficou varios dias sem chegar ao funil de execucao.
- O Execution Watcher preparava scouts, mas o Quality Gate exigia regra de entrada cheia.
- O Trigger Spot publico tambem disputava o mesmo lock com Futures admin.

Decisao:
- Manter entrada `FULL` estrita.
- Permitir somente `SCOUT` confirmado com `SETUP_BOM+`, zero hard blockers, niveis validos e RR minimo de `1.0`.
- Priorizar operacionalmente o Trigger Futures admin.
- Manter Spot publico sem ordem real e com reavaliacao menos frequente.

Motivo:
- Restaurar o caminho de entradas pequenas sem liberar trades sem protecao.
- Evitar que uma funcao publica nao executavel reduza a capacidade do fluxo admin executavel.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[bugs_resolvidos]]
