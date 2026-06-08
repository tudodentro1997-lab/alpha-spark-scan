# Varredura Automatica

Nota da varredura automatica/radar.

## Objetivo

Encontrar oportunidades de grafico antes ou no inicio do movimento.

## Regras

- Registrar motivo de entrada e motivo de nao entrada.
- Separar watchlist, scout, executavel e bloqueado.
- Evitar filtro global matando regimes especificos.
- Continuacao, reversao, breakout e squeeze precisam de filtros proprios.
- O Autoscan da tela deve iniciar varredura grafica por HTTP autenticado para qualquer conta.
- Admin significa isencao de credito e acesso pessoal a Futures, nao transporte diferente no botao de Autoscan.
- Admin pode usar `START_SCAN`/`STOP_SCAN` por WebSocket quando a conexao estiver viva.
- Usuario publico nao deve enviar `START_SCAN` ou `STOP_SCAN`; esse canal controla scanner operacional e exige admin.
- A rota HTTP do Autoscan deve usar scan isolado por requisicao/usuario, sem depender de `isScanning` global.
- A rota HTTP publica deve usar `fast_discovery` por padrao; `full scan` bloqueante deixa a tela sem progresso real e pode parecer travada.
- O scanner operacional/Nexus pode continuar global; ele nao deve bloquear o Autoscan de tela do usuario.
- A resposta HTTP precisa carregar estatisticas de scan para diferenciar "nenhum sinal aprovado" de "nenhum ativo analisado".
- Cancelamento HTTP fecha/aborta a requisicao local, mas nao deve dar controle operacional do scanner global ao usuario.
- `signals` deve representar entradas publicadas/aprovadas; `displayed` deve representar tudo que a tela mostra.
- Se nao houver entrada pronta, a varredura deve retornar candidatos de observacao (`radarOnly`) quando houver direcao provavel, scout, score minimo ou regime em watch/wait.
- Candidato `radarOnly` deve aparecer como `WATCHING`/`Aguardar`, nunca como executavel.
- Candidato `radarOnly` deve carregar motivo do bloqueio/gatilho faltante para o usuario entender por que ainda nao e entrada.
- A tela publica nao deve concluir com experiencia vazia quando o motor encontrou boas teses ainda sem gatilho.

## Auditoria Necessaria

- Medir sinais que bateram alvo.
- Medir stops.
- Medir oportunidades grandes perdidas.
- Medir score alto versus score baixo.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[backtest]]
