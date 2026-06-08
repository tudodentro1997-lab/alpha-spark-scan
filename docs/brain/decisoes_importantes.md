# Decisoes Importantes

## 2026-06-08 - Auditoria Nexus prioriza tipo de trade em linguagem de usuario

Contexto:
- A aba de auditoria mostrava chaves tecnicas como `SETUP`, `others` e rotas agregadas como `trend`.
- Para usuario final, esses nomes confundem e escondem a diferenca entre pullback, continuacao, reversao e rompimento.

Decisao:
- O relatorio passa a gerar `byTradeType` como corte principal da auditoria.
- A interface deve mostrar primeiro os tipos Pullback, Continuacao, Reversao, Rompimento, Compressao e Lateralizacao.
- Chaves tecnicas de estagio e score continuam existindo no backend, mas devem aparecer traduzidas na interface.

Consequencias:
- O usuario entende melhor que tipo de oportunidade o Radar encontrou.
- Pullback nao fica misturado automaticamente com continuacao apenas porque ambos usam a rota tecnica de tendencia.

## 2026-06-08 - Filtragem de Sinais do Radar Nexus no Avaliador Periódico

Contexto:
- O `signal_journal.json` armazena tanto sinais executados/publicados quanto rejeições de pré-filtro (`_rejected`) e supressões por cooldown (`_cooldown`).
- Misturar sinais que nunca entraram de fato no radar/Nexus nas avaliações periódicas distorce as métricas de eficácia (taxa de acerto, PnL médio, eficácia de blockers).

Decisão:
- Restringir a avaliação periódica e a geração de relatórios diários apenas aos sinais que de fato entraram no radar/Nexus.
- Filtrar e ignorar entradas cujo `decisionStatus === 'REJECTED'` ou cuja propriedade `source` termine com `_rejected` ou `_cooldown`.

Consequências:
- Métricas e estatísticas de relatórios 100% alinhadas com o desempenho real das oportunidades publicadas/monitoradas no Radar.
- Redução na carga de processamento e requisições à API da Exchange, evitando avaliar logs de pré-filtro ou duplicados.

## 2026-06-08 - Avaliador periódico do Radar e compartilhamento do evaluateFrozenPlan

Contexto:
- Sinais em observação (WATCHING/BLOCKED) e planos operacionais precisam de validação honesta contínua pós-publicação para calibrar o Nexus.
- Duplicar a lógica de medição de stop, alvo, MFE, MAE e same-candle entre o replay histórico e a verificação ao vivo gera risco de motores paralelos divergentes.

Decisão:
- Extração do core do avaliador do backtest (`evaluateFrozenPlan`) para um serviço compartilhado `sharedEvaluator.js`.
- Criação de um job periódico executado a cada 15 minutos (`runPeriodicEvaluation`) que busca candles de 15m reais via CCXT e resolve/avalia sinais pendentes no `signal_journal.json` em janelas de 1h, 4h, 24h e 72h.
- Geração automática de relatórios diários JSON e Markdown com métricas agrupadas por score, estágio, rota, blocker, ativo e timeframe.

Consequências:
- Unificação das regras de medição de replay e ao vivo.
- Obtenção de métricas reais de eficácia de blockers (ex: qual blocker evitou loss e qual custou gain).
- Facilidade de calibração do Nexus com base em dados de mercado reais pós-sinal.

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

## 2026-06-08 - TP1 + SL conta como acerto parcial na auditoria do Radar

Contexto:
- O avaliador periodico audita oportunidades publicadas pelo Radar/Nexus em Spot e Futures.
- Em setups com parcial, bater `TP1` e depois voltar ao stop representa acerto de leitura, mas com devolucao de parte do ganho.

Decisao:
- `WIN_TP1_THEN_SL` e outros resultados `WIN_*_THEN_SL` permanecem como vitorias no win rate.
- O relatorio passa a separar `partialWins` e `tp1ThenSl` para mostrar a qualidade da gestao sem transformar esse caso em loss puro.

Consequencias:
- O win rate continua refletindo acerto direcional e de oportunidade.
- A auditoria passa a distinguir ganho parcial de ganho total.

## 2026-06-08 - Auditoria do Radar exposta por relatorio persistido

Contexto:
- A aba NEXUS precisa permitir que o usuario veja sozinho quais oportunidades publicadas pelo Radar bateram TP, stop ou seguem pendentes.
- O avaliador periodico ja grava `radar_report_YYYY-MM-DD.json` em `backend/data/reports`.

Decisao:
- A UI deve consumir uma rota autenticada que retorna o ultimo relatorio persistido, sem recalcular candles ou resultados no frontend.
- O frontend mostra metricas agregadas e cortes do relatorio: geral, por estagio, rota, score e ativo.

Consequencias:
- A tela fica alinhada com a fonte oficial de auditoria do backend.
- A classificacao final continua dependendo da janela maxima de 72h do avaliador periodico.
