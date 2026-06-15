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
- Separar PnL realizado de MFE potencial. MFE nao e lucro realizado.
- `EXPIRED` sem TP deve valer 0R realizado, mesmo que tenha andado 0.5R ou mais a favor.
- Relatorios do Radar devem separar origem do sinal: Radar Nexus, analise manual, varredura automatica, fast discovery, spot publico, scheduler e execucao.

## Correcoes Registradas

### 2026-06-14 - Full scan deixa de publicar por quantidade

- Removidos fallbacks que forcavam cobertura minima de candidatos e analises profundas.
- `WATCHING` permanece observacao e nao entra na lista de sinais aprovados.
- Full scan respeita cooldown.
- Stop/alvo sem base tecnica bloqueiam a publicacao executavel.
- A qualidade logica melhorou, mas o replay de 90 dias continua sem edge: [[calibracao_motor_sinais_2026_06_14]].

### 2026-06-13 - Plano operacional explicito no Alpha Radar

- Cada card passou a responder cinco perguntas: qual e o setup ideal, onde a entrada foi planejada, onde a tese invalida, qual e a primeira saida e o que falta confirmar.
- O painel usa apenas `executionPlan.levels.entry`, `stopLoss`, `takeProfit1`, `keyLevel` e `invalidation` calculados pelo motor.
- Quando um nivel nao existe, a interface deve informar que ele ainda nao foi confirmado; nunca deve inventar preco para completar o card.
- `SCOUT_CANDIDATE` e movimento inicial devem mostrar `Ainda nao entrar`.
- `SCOUT_READY` pode mostrar entrada pequena e o percentual reduzido quando disponivel.
- A explicacao de interface nao substitui a `RadarDecisionTrace` auditavel ainda pendente no service.

### 2026-06-12 - Filtro de spread e auditoria completa da aba de Sinais

- `fetchMarketOverview` passou a propagar bid, ask e spread quando a exchange fornece os dados.
- O prefilter passou a rejeitar spread acima de 0,6% no modo normal e 0,9% no fast discovery.
- Rejeicao por spread virou hard blocker e nao pode ser reintroduzida pelo fallback de cobertura do full scan.
- Permanecem abertos: profundidade minima de book, idade de listagem, blacklist de stablecoins/tokens alavancados e politica por classe de ativo.
- Auditoria completa: [[auditoria_sinais_2026_06_12]].

### 2026-06-10 - Auditoria do Radar corrigida para PnL conservador

- `backend/src/services/sharedEvaluator.js` passou a retornar `pnlR` conservador/realizado e `potentialPnlR` separado.
- `backend/src/services/periodicEvaluator.js` passou a recalcular PnL realizado nos agregados, protegendo relatorios antigos com `pnl` inflado por MFE.
- `src/components/RadarAuditPanel.tsx` passou a exibir `PnL real` e `MFE potencial`.
- Resultado regenerado do dia 2026-06-10 mostrou Radar Nexus com 300 sinais, 18 fechados, 3 wins, 15 losses, `-8.9441R` realizado e `147.5598R` de MFE potencial.
- Leitura correta: o Radar encontrou muito movimento potencial, mas a realizacao por alvo/stop ainda esta ruim.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[backtest]]

### 2026-06-11 - Auditoria estrutural do Radar Nexus

- Auditoria registrada em [[auditoria_radar_nexus_2026_06_11]].
- Plano registrado em [[plano_correcao_radar_nexus_2026_06_11]].
- Falhas principais: identidade `symbol` sem `marketType`, `WAIT_PULLBACK` sem rechecagem garantida, trigger com ciclos pulados, backoff de exchange por fase inteira, RR ruim ocupando slot e painel com baixa explicabilidade.
- Direcao aprovada: `RadarDecisionTrace` explicita, montada pelo service com contexto completo.
- Nao gerar trace automaticamente por middleware generico do model.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[bugs_abertos]]
- [[decisoes_importantes]]
