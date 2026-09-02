# Decisoes Importantes

## 2026-08-04 - Futures usa tese 15m e trigger 5m, sem redesenhar o plano

Decisao: a analise que cria uma oportunidade Futures deve fechar em 15m. O
Radar congela direcao, entrada, stop e alvos nessa fronteira. O 5m tem somente
autoridade para confirmar o gatilho, aguardar, ou reconhecer a invalidacao da
estrutura 15m; ele nao cria uma tese concorrente nem chama o executor a partir
de um plano recalculado.

Motivo: usar a reanalise de 5m para refazer a geometria introduzia ruido e
permitia que o mesmo setup mudasse silenciosamente antes da ordem.

Validacao: replay operacional Futures e shadow com candles fechados de 5m;
primeiro periodo ao vivo deve usar `NEXUS_FUTURES_15M_5M_SHADOW_ONLY=true`.

Links: [[nexus_execucao]], [[execution_watcher]], [[backtest]].

## 2026-07-20 - Dado de fluxo ausente tem estado proprio

Decisao: funding, OI, CVD e order flow ausentes nao podem ser convertidos em zero, neutro ou negativo. O contrato distingue `AVAILABLE`, `UNAVAILABLE` e evidencia direcional real. Se um guard hard depende do dado, replay sem a serie fica bloqueado por falta de evidencia, nao liberado nem penalizado como fluxo contrario.

Motivo: liberar ausencia produziu entradas negativas no replay; tratar ausencia como bearish tambem falsifica score. A regra preserva honestidade estatistica e seguranca operacional.

Links: [[score_e_filtros]], [[backtest]], [[regras_nexus]].

## 2026-07-11 - Autoridade final unica sem criar motor paralelo

Contexto:
- Regime, lifecycle, pre-move, direction e timing produziam interpretacoes parcialmente sobrepostas.
- O motor oficial precisava manter compatibilidade com Radar, Sinais Automaticos, manual e frontend.

Decisao:
- Manter `backend/src/services/analysis/index.js` como unico motor oficial.
- Criar `executionDecision.js` somente como modulo puro de contrato e consolidacao.
- Modulos anteriores nao podem declarar executabilidade; somente `buildFinalExecutionDecision()` libera `ENTRY_RELEASED`.
- V2 permanece shadow e Andros IA permanece fora do motor.

Consequencias:
- Novos campos sao aditivos e os contratos legados permanecem durante migracao.
- Precisao nao e presumida; replay e walk-forward continuam obrigatorios.

Links:
- [[auditoria_reestruturacao_motor_andros_2026_07_11]]
- [[motor_de_analise]]
- [[regras_nexus]]

## 2026-07-10 - Andros IA usa SQLite local, nao Mongo Atlas, para aprendizado

Contexto:
- O Mongo Atlas gratuito atingiu 512 MB e bloqueou escritas do Andros IA.
- O modulo produz muitas escritas de candles, snapshots, observations e timelines,
  mas e observacional e privado; nao precisa disputar quota com usuarios e Nexus.

Decisao:
- `ANDROS_INTELLIGENT_STORAGE=sqlite` passa a ser o padrao.
- O arquivo local e `backend/data/andros-intelligent/andros-learning.db`.
- Mongo continua fonte de verdade para auth, usuarios, planos, creditos, sinais e execucao.
- O historico Andros existente no Atlas nao sera migrado para SQLite, pois foi reprovado
  pela auditoria de integridade de 2026-07-10.

Consequencias:
- Desligar o PC pausa a coleta do Andros, mas preserva a memoria ja gravada no arquivo.
- Backup do `.db` passa a ser requisito operacional antes de mover, limpar ou formatar o PC.
- Uso futuro dos dados no Nexus continua condicionado a amostra limpa, replay e walk-forward.

Links:
- [[andros_ia_inteligente]]
- [[banco_de_dados]]
- [[auditoria_andros_ia_2026_07_10]]

## 2026-07-02 - Execucao automatica deve obedecer o contrato dos Sinais Automaticos

Contexto:
- O usuario decidiu que o Nexus Bot deve seguir obrigatoriamente os sinais da aba Sinais Automaticos.
- Antes, scanner, Radar/Trigger e scanner legado podiam chegar ao `binanceExecutor.executeTrade()` por caminhos diferentes, desde que passassem seus proprios gates.

Decisao:
- O contrato dos Sinais Automaticos passa a ser gate obrigatorio antes de qualquer execucao automatica.
- Um sinal automatico executavel precisa estar em `ENTRY` ou `EXECUTABLE`, ter direcao, entrada, stop, TP1, score minimo e geometria coerente.
- O executor ainda aplica Risk Guard, spread, late-entry, limites e protecao, mas nao pode inventar plano operacional quando `strictSignalPlan=true`.
- `WATCHING`, `SETUP`, radar-only e planos incompletos podem ser observados, mas nao podem abrir trade automatico.

Consequencias:
- A UI de Sinais Automaticos e o bot passam a falar a mesma lingua operacional.
- Uma ordem automatica deve ser rastreavel ate o plano exibivel: entrada, stop e TP.
- A mudanca reduz divergencia entre Radar, feed automatico e executor, mas nao aprova REAL por si so; replay/walk-forward ainda e obrigatorio antes de liberar dinheiro real.

Links:
- [[varredura_automatica]]
- [[nexus_execucao]]
- [[regras_nexus]]

## 2026-06-29 - Andros IA Inteligente tem cerebro separado e nao operacional

Contexto:
- O usuario pediu um agente privado chamado Andros IA Inteligente para observar mercados, registrar indicadores, candles, padroes, rejeicoes, continuacoes e reversoes ate formar conhecimento por repeticao.
- O produto ja usa Andros/ANDROS AI como marca/interface, e o Nexus/Radar possui motor oficial proprio.

Decisao:
- Criar o Andros IA Inteligente como cerebro privado separado, com namespace `androsIntelligent` e models Mongo `AndrosIntelligent*`.
- O modulo e observacional: nao gera sinal para usuario, nao executa ordem, nao altera o motor oficial e nao promete lucro.
- O scheduler fica desligado por padrao via `ANDROS_INTELLIGENT_ENABLED=false`.
- Qualquer uso futuro dos padroes aprendidos no motor principal exige auditoria, replay/walk-forward e aprovacao explicita.

Consequencias:
- O sistema pode aprender por observacao sem contaminar Radar, autoscan, analise manual, executor ou auditoria simulada.
- O admin pode consultar observacoes, padroes e relatorios privados.
- Baixa amostra continua sendo hipotese, nunca regra operacional.

Links:
- [[andros_ia_inteligente]]
- [[arquitetura_atual]]
- [[motor_de_analise]]
- [[api_exchanges]]

## 2026-06-23 - Marca publica passa de Alpha Spark Scan para Nexus

Contexto:
- O usuario aprovou mudar o nome publico do produto de Alpha Spark Scan para Nexus.
- A mudanca deve melhorar clareza de marca sem quebrar login, Firebase, Android package id, chaves antigas ou dados locais.

Decisao:
- A marca exibida para usuarios passa a ser **Nexus**.
- `Alpha Radar` passa a ser exibido como **Nexus Radar**.
- `Spark Credits` passa a ser exibido como **Nexus Credits**.
- O repositorio, pasta, `appId` Android `com.alphaspark.scan`, Firebase, authDomain, secrets, storage keys e chaves locais legadas permanecem inalterados ate uma migracao tecnica planejada.

Consequencias:
- Usuario ve Nexus no app, PWA, Android, login, planos, e-mails, Telegram, relatórios e renderizadores visuais.
- A mudanca nao altera motores, scan, score, stop, TP, regras de plano, admin Futures ou publico Spot.
- Qualquer migracao futura de package id/domínio/arte/arquivo de logo deve ser tratada como tarefa separada.

Links:
- [[memoria_principal]]
- [[arquitetura_atual]]
- [[infraestrutura]]
- [[planos_e_creditos]]
- [[auth_login]]
- [[sinais]]
- [[nexus_dashboard]]

## 2026-06-23 - Auditoria simulada mede sinal publicado, nao execucao real

Contexto:
- O usuario pediu que as abas Auditoria e Auditoria Auto registrassem os sinais gerados pela IA como se fossem trades reais simulados.
- O objetivo e medir se entrada, stop e TP sugeridos pelo Nexus teriam batido alvo ou stop, sem enviar ordem real.

Decisao:
- A auditoria simulada nasce do `signal_journal`, usando `recordSignal()` como fonte oficial do que o Nexus publicou.
- Apenas sinais com `LONG` ou `SHORT`, entrada, stop e TP principal com geometria valida viram `SimulatedNexusTrade`.
- Sinais rejeitados, visual-only, bloqueados, no-trade ou sem plano completo ficam fora da simulacao para nao inflar estatistica.
- O monitoramento posterior fecha em TP ou stop usando dados posteriores ao sinal; TP e stop no mesmo candle contam stop de forma conservadora.
- Essa auditoria e separada de execucao real e separada do modo TEST do executor.

Consequencias:
- As abas podem responder se o sinal teria dado lucro/prejuizo no plano sugerido.
- O resultado passa a medir qualidade do sinal/SL/TP, nao fill real, slippage ou protecao na exchange.
- Qualquer decisao futura de liberar execucao real deve continuar dependendo de replay/backtest e nao apenas desta auditoria ao vivo.

Links:
- [[nexus_dashboard]]
- [[nexus_execucao]]
- [[backtest]]
- [[regras_nexus]]

## 2026-06-23 - Controle local de terminal deve ser admin, fixo e desabilitado em producao

Contexto:
- O usuario pediu botoes para iniciar `npm run dev:all`, `npm run build` e `ngrok` pela interface.
- Uma API que executa terminal pode virar risco critico se aceitar comando livre ou ficar exposta ao publico.

Decisao:
- O controle local de desenvolvimento so pode existir como ferramenta administrativa.
- As acoes permitidas sao fixas: `build`, `dev-all` e `ngrok`.
- A API deve exigir `requireAdmin`.
- Em producao, o recurso fica desabilitado por padrao, salvo liberacao explicita por `ALLOW_DEV_CONTROL=true`.
- O ngrok padrao deve apontar para o frontend `8080`, nao para o backend `3001`.

Consequencias:
- O admin consegue subir ambiente local mais facil.
- Usuarios publicos nao recebem controle de infraestrutura.
- Nenhuma IA deve trocar isso por execucao de comando arbitrario.

Links:
- [[infraestrutura]]
- [[seguranca]]
- [[changelog]]

## 2026-06-22 - WhatsApp retirado do Alpha Spark

Contexto:
- A integracao estava desativada para envio, mas mantinha um worker de varredura proprio.
- O worker duplicava o trabalho do Autoscan compartilhado e prejudicava a pontualidade do feed principal.

Decisao:
- Remover WhatsApp da interface e da API.
- Nao manter worker, scan ou polling exclusivo para canal externo desativado.
- Preservar temporariamente apenas o campo legado no schema para compatibilidade com documentos existentes.

Consequencias:
- As decisoes anteriores que mantinham WhatsApp opt-in ficam substituidas.
- Uma integracao futura de notificacao devera consumir snapshots do feed compartilhado, nunca iniciar outro scanner.

Links:
- [[varredura_automatica]]
- [[bugs_resolvidos]]
- [[changelog]]

## 2026-06-18 - Feed da aba Sinais usa scan compartilhado de 15 minutos

Contexto:
- O usuário precisa receber oportunidades automáticas na aba Sinais sem clicar em varrer e sem manter o aplicativo aberto.
- Rodar uma varredura completa por usuário a cada 15 minutos multiplicaria custo, rate limit e inconsistência.
- O WhatsApp já possui ciclo próprio de 30 minutos por usuário, mas não resolve a persistência visual no produto.

Decisao:
- Usar o scheduler compartilhado existente, com snapshots persistidos por mercado/modo.
- A consulta do feed não consome créditos; somente a varredura manual sob demanda continua cobrada.
- Publicar apenas estágios `ENTRY`/`EXECUTABLE` com score, entrada, stop, TP e geometria válidos.
- Não publicar `WATCHING`, `SETUP`, plano bloqueado ou snapshot com mais de 45 minutos.
- Manter alertas de WhatsApp separados, opt-in e com intervalo mínimo de 30 minutos.
- SHORT público em Spot é alerta de venda/proteção, não execução automática.

Consequencias:
- Todos os usuários consultam a mesma fotografia auditável do mercado em vez de disparar scanners concorrentes.
- Um ciclo sem oportunidade limpa o feed anterior e impede sinal velho de parecer atual.
- A interface pode ficar vazia quando não houver entrada válida; qualidade continua acima de quantidade.

Links:
- [[varredura_automatica]]
- [[sinais]]
- [[motor_de_analise]]

## 2026-06-17 - Alertas externos da varredura devem ser opt-in por usuario

Contexto:
- O produto precisa avisar o usuario quando a varredura automatica encontrar uma entrada valida.
- Alerta financeiro externo pode virar spam ou parecer ordem automatica se for enviado para radar-only ou setup incompleto.
- A varredura publica HTTP roda autenticada e isolada por requisicao, entao o destinatario correto e o usuario que iniciou o scan.

Decisao:
- WhatsApp e opt-in por usuario, salvo em `User.settings.whatsappAlerts`.
- O sistema so envia alerta para sinais `LONG`/`SHORT` com estagio minimo `ENTRY` ou `EXECUTABLE`, score minimo, entrada e stop presentes.
- Radar-only, `WATCHING`, `NO_TRADE`, sinal sem stop/entrada ou abaixo do score minimo nao gera WhatsApp.
- O provedor inicial e Twilio WhatsApp. Sem credenciais no `.env`, a funcao fica configuravel na UI, mas o envio real permanece desabilitado sem quebrar a varredura.
- A mensagem deve conter ativo, direcao, status, setup, score, entrada, stop, TPs e invalidacao, com disclaimer informativo.
- Autoscan recorrente de WhatsApp deve ter intervalo minimo de 30 minutos. Intervalos menores aumentam spam, custo de API e risco de sinais repetidos.
- O autoscan recorrente usa scan compartilhado por perfil de mercado/modo para evitar rodar uma varredura por usuario.

Consequencias:
- Cada usuario controla se quer ou nao receber alertas.
- O scanner continua seguro contra disparo de oportunidades apenas em observacao.
- A etapa futura pode adicionar confirmacao manual ou outros provedores sem mudar a regra de elegibilidade do sinal.

Links:
- [[varredura_automatica]]
- [[sinais]]

## 2026-06-10 - Brain deve registrar mudancas por modulo, nao misturar tudo em decisoes

Contexto:
- O usuario apontou que quase todas as mudancas estavam indo para `decisoes_importantes.md`, misturando assuntos e dificultando a leitura do cerebro.
- O brain ja tinha notas para alguns modulos, mas faltavam notas especificas para Live Pro e Alpha News.
- `decisoes_importantes.md` estava sendo usado de forma parecida com changelog, o que nao escala.

Decisao:
- Toda mudanca relevante deve atualizar a nota especifica do modulo afetado.
- `changelog.md` continua como indice cronologico geral.
- `decisoes_importantes.md` fica reservado para decisoes estruturais, juridicas, produto, risco ou arquitetura.
- Mudancas comuns de UI, texto, ajuste fino, bugfix local ou melhoria isolada nao devem ser registradas em `decisoes_importantes.md`, salvo quando mudarem uma regra futura do projeto.

Consequencias:
- O brain passa a ficar mais navegavel no Obsidian.
- Cada IA deve consultar a nota do modulo antes de mexer nele.
- Auditorias futuras conseguem separar historico de Live Pro, Alpha News, Nexus, backtest, planos e demais areas sem garimpar um arquivo unico gigante.

Links:
- [[mapa_mental]]
- [[regras_para_ia]]
- [[changelog]]
- [[live_pro]]
- [[alpha_news]]

## 2026-06-10 - Alpha News deve ser informativa, auditavel e nao recomendacao direta de trade

Contexto:
- A auditoria da aba de noticias mostrou que o fluxo antigo buscava noticias reais, mas tinha confirmacao fraca, pouco contexto para usuario e sugeria LONG/SHORT por palavra-chave.
- O objetivo do produto e ter uma central de noticias confiavel, com fonte, link, impacto, resumo e cautela, sem confundir noticia com sinal executavel.

Decisao:
- Renomear a aba para Alpha News.
- Priorizar fontes gratuitas e oficiais quando possivel.
- Exibir confianca, confirmacao, fonte, ativos relacionados e flags de risco.
- Nao usar noticia isolada como recomendacao operacional; alertas de noticia devem orientar cautela e contexto.
- Persistir noticias normalizadas no Mongo quando disponivel para permitir auditoria futura.

Consequencias:
- O usuario entende melhor a origem e qualidade da noticia.
- O app reduz risco de parecer que recomenda trade baseado apenas em manchete.
- Uma integracao futura com API paga/LLM pode substituir o resumo conservador, mas deve manter os campos de auditoria.

Links:
- [[arquitetura_atual]]
- [[changelog]]

## 2026-06-09 - Nexus deve destravar oportunidade por estagio, nao por afrouxamento geral

Contexto:
- O usuario questionou se o Nexus estava medroso e perdia movimentos rapidos, mas tambem demonstrou preocupacao com entradas atrasadas, stops curtos e losses por ruido.
- A auditoria do motor oficial `backend/src/services/analysis/index.js` mostrou que o sistema ja detecta `earlyMove`, `movementLifecycle`, scout e entrada reduzida, mas a execucao cheia continua travada por score, alvo estrutural, timing, guardas e blockers.
- Pesquisa externa sobre multi-timeframe, pyramiding/scaling e stops por volatilidade reforcou que a melhora correta e entrar por estagio com risco menor, nao simplesmente reduzir filtros globais.

Decisao:
- Nao afrouxar score geral do Nexus.
- Separar a leitura em estados de oportunidade: `WATCHING`, `SCOUT_READY`, `REVERSAL_SCOUT`, `ENTRY_READY`, `FULL_EXECUTABLE`, `DATA_BLOCKED`.
- Usar timeframe maior para tese/contexto e timeframe menor para timing, preservando candle fechado.
- Impedir execucao cheia quando faltar contexto 4H/1D ou candles suficientes no timeframe de execucao.
- Add-on real em producao continua proibido ate validacao em replay/paper e travas por ativo/risco.

Consequencias:
- O Radar pode mostrar oportunidades cedo sem dizer que sao entrada cheia.
- O backtest/paper pode medir separadamente scouts, entradas prontas e executaveis.
- A execucao real continua protegida contra overtrade e contra dados incompletos.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[backtest]]
- [[varredura_automatica]]

## 2026-06-09 - `server/` marcado como legado e fora do fluxo oficial

Contexto:
- Foi auditada a funcao de `server/utils/AnalysisEngine.js` e surgiu a duvida se esse arquivo ainda era o motor principal do Alpha Spark/Nexus.
- O `package.json` raiz usa `npm start -> backend/server.js`.
- O `render.yaml` usa `startCommand: npm start`, portanto producao tambem sobe `backend/server.js`.
- O backend atual registra rotas em `backend/src/app.js` e usa `backend/src/services/analysis/index.js` como motor de analise principal.
- O arquivo `server/utils/AnalysisEngine.js` e importado apenas por `server/routes/market.js`, dentro da arvore antiga `server/`.

Decisao:
- A fonte oficial de verdade para analise manual, varredura automatica, Radar e Nexus e `backend/src/services/analysis/index.js`.
- A pasta `server/` fica classificada como legado, sem apagar arquivos neste momento.
- `server/utils/AnalysisEngine.js` recebeu aviso no cabecalho para nao ser tratado como motor Nexus oficial.

Consequencias:
- Auditorias futuras nao devem usar `server/utils/AnalysisEngine.js` para avaliar o Nexus atual, salvo se o servidor legado for explicitamente reativado.
- Antes de remover fisicamente a pasta `server/`, verificar se nao ha scripts antigos, testes manuais ou deploys externos usando esse caminho.

Links:
- [[arquitetura_atual]]
- [[regras_nexus]]
- [[varredura_automatica]]
- [[analise_manual]]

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

## 2026-06-11 - RadarDecisionTrace deve ser explicita e nao middleware generico

Contexto:
- A auditoria do Radar Nexus mostrou que a decisao passa por analise, pre-filtro, score, quality gate, watcher, trigger, execution plan, permissao de usuario e painel.
- Gerar a trace automaticamente no model parece conveniente, mas muitos updates sao parciais e poderiam sobrescrever a ultima trace completa com informacao incompleta.

Decisao:
- Criar `RadarDecisionTrace` como contrato central de auditoria do sinal.
- `Radar` model deve armazenar `decisionTrace`.
- A montagem da trace deve ser feita por helper explicito chamado pelo `radarService.js` nos pontos com snapshot completo.
- Updates parciais nao devem degradar uma trace completa existente.

Consequencias:
- O Radar passa a poder explicar por que um ativo esta em watch, scout, full, pullback aguardando, bloqueado ou expirado.
- O painel pode exibir diagnostico sem recomputar logica de negocio.
- A separacao Spot/Futures deve fazer parte da identidade da trace e do registro.

Links:
- [[auditoria_radar_nexus_2026_06_11]]
- [[plano_correcao_radar_nexus_2026_06_11]]
- [[varredura_automatica]]
- [[nexus_execucao]]
- [[regras_nexus]]

## 2026-06-14 - Seguranca logica nao equivale a edge comprovado

Contexto:
- Guardrails removeram relaxamento de threshold, stop/alvo fabricados, publicacao forcada e aprendizado sem holdout.
- O replay de 30 dias foi lucrativo, mas o replay de 90 dias terminou com PF abaixo de 1 nos dois modos.

Decisao:
- Manter guardrails ativos.
- Manter score v2 e auto learner desligados.
- Nao liberar execucao automatica real.
- Exigir validacao cronologica e fora da amostra antes de qualquer ativacao de calibracao.

Consequencias:
- O Radar pode entregar observacao e diagnostico sem transformar quantidade em sinal.
- Melhorias futuras devem ser aprovadas por generalizacao, nao pelo melhor recorte.

Links:
- [[calibracao_motor_sinais_2026_06_14]]
- [[backtest]]

## 2026-06-14 - Fundamentalista exige identidade canonica e elegibilidade conservadora

Contexto:
- A auditoria provou que buscas por simbolo podiam misturar identidade e liquidez de tokens diferentes.
- Fundamental Score alto podia gerar recomendacao positiva mesmo com Risk Score extremo ou Data Confidence insuficiente.
- Percentuais fixos de carteira eram exibidos sem conhecer o perfil do usuario.

Decisao:
- Identidade canonica por CoinGecko ID, blockchain e contrato passa a ser pre-condicao.
- Liquidez DEX sem correspondencia de contrato/rede e descartada.
- Fundamental Score, Risk Score, Data Confidence e qualidade controlam juntos a elegibilidade.
- Remover percentuais de carteira e linguagem de recomendacao de compra.
- IA fica limitada a explicacao; nao decide score ou elegibilidade.
- Score permanece rotulado como heuristico nao validado.

Consequencias:
- Simbolos ambiguos sao recusados e exigem CoinGecko ID explicito.
- A varredura pode retornar zero oportunidades e deve informar cobertura parcial.
- Falhas HTTP das rotas fundamentalistas estornam creditos.

Links:
- [[analise_fundamentalista]]
- [[planos_e_creditos]]
- [[api_exchanges]]
- [[regras_nexus]]

## 2026-06-15 - Hold Scan separa aprovacao conservadora de relevancia para pesquisa

Contexto:
- A varredura podia retornar zero porque mostrava somente ativos aprovados para estudo de hold.
- Projetos relevantes desapareciam quando ainda tinham risco moderado/alto ou dados pendentes.
- O universo inicial deixava projetos core fora da rodada padrao.

Decisao:
- Manter o filtro conservador de aprovacao sem reduzir thresholds.
- Exibir projetos relevantes ainda nao aprovados em `researchWatchlist` separada e claramente rotulada.
- Nunca colocar `AVOID`, contrato critico ou risco extremo na watchlist de pesquisa.
- Usar universo inicial balanceado com core, estabelecidos e discovery.

Consequencias:
- Zero aprovados continua sendo um resultado valido, mas nao esconde projetos relevantes.
- A interface diferencia projeto bom para aprofundar de ativo aprovado pelo filtro de hold.
- O scanner preserva seguranca sem parecer vazio ou quebrado.

Links:
- [[analise_fundamentalista]]
- [[changelog]]
- [[bugs_resolvidos]]

## 2026-06-15 - Descoberta fundamentalista usa funil de duas etapas

Contexto:
- O usuario espera que a varredura encontre projetos menores com fundamentos, nao apenas moedas ja conhecidas.
- Auditar profundamente dezenas de moedas por rodada ultrapassa o limite da API publica do CoinGecko.
- Market cap pequeno isolado nao prova qualidade e aumenta risco de promover microcaps perigosas.

Decisao:
- O Hold Scan padrao usa pre-selecao dinamica de projetos menores e auditoria profunda separada.
- `preScreened` e apenas radar inicial; nao equivale a aprovacao fundamental.
- `discoveries` exige auditoria profunda, identidade confirmada, fundamento minimo, risco aceitavel, dados suficientes e nenhum blocker critico.
- Porte pequeno gera somente contexto de expansao, nunca aprovacao sozinho.
- Nenhuma descoberta pode ser apresentada como ativo que certamente vai explodir.

Consequencias:
- O produto entrega descoberta real sem esconder limitacoes das fontes.
- O usuario consegue ver mais projetos menores, mas distingue claramente pre-selecao de auditoria aprovada.
- Rate limit reduz cobertura profunda da rodada, nao a visibilidade do radar inicial.

Links:
- [[analise_fundamentalista]]
- [[bugs_abertos]]
- [[changelog]]

## 2026-06-14 - Paridade do replay vem antes de calibracao

Contexto:
- O primeiro replay de 90 dias usou `sampleStep=3` e nao reproduzia os bloqueios horarios do Risk Guard.
- A politica de scout executou todos os trades, enquanto scanner, FULL, Asset DNA e auto learner ficaram fora da medicao.

Decisao:
- Validacao final de execucao deve usar `sampleStep=1`.
- Risk Guard e replay devem compartilhar a mesma politica horaria.
- Resultado de uma rota nao pode ser apresentado como validacao de todo o funil.
- Nao bloquear setups ou ajustar thresholds usando o mesmo periodo que revelou a hipotese; exigir holdout/walk-forward.

Consequencias:
- Replays rapidos continuam permitidos para diagnostico, mas devem ser rotulados como preliminares.
- A proxima calibracao deve testar variantes de scout em janelas cronologicas isoladas.

Links:
- [[calibracao_motor_sinais_2026_06_14]]
- [[backtest]]
## 2026-06-15 - Fundamento e momento de entrada sao decisoes separadas

Contexto:
- Uma moeda encontrada pelo radar podia abrir com a mensagem `Nao elegivel: risco extremo`, parecendo contradizer a propria descoberta.
- O usuario nao conseguia distinguir projeto interessante para hold de preco interessante para comprar agora.
- Falhas ou ambiguidades ao clicar em `Auditar` devolviam a interface para a lista sem explicar o ocorrido.

Decisao:
- Preservar os bloqueios de risco, mas usar linguagem que explique que a tese ainda nao foi confirmada.
- Criar `holdTiming` separado da elegibilidade fundamental, com estados para esperar correcao, esperar estabilizacao, observar acumulacao e contexto neutro.
- Nunca tratar queda isolada como confirmacao de compra ou fundo.
- Reabrir resultados auditados pelo CoinGecko ID canonico e manter o radar visivel durante carregamento/erro.

Consequencias:
- Um projeto pode ser bom para pesquisa de hold e ainda estar caro, esticado ou em queda perigosa.
- O usuario recebe orientacao pratica sem transformar heuristica de preco em sinal automatico.
- O botao `Auditar` passa a mostrar progresso e falha contextual em vez de aparentar retorno silencioso.

Links:
- [[analise_fundamentalista]]
- [[bugs_resolvidos]]
- [[changelog]]
## 2026-06-15 - Radar fundamental compartilhado e lista de hold pessoal

Contexto:
- Recalcular o mesmo radar para cada usuario desperdicaria chamadas externas e agravaria rate limits.
- Usuarios precisam acompanhar projetos diferentes sem misturar suas escolhas com as de outras contas.

Decisao:
- Manter a descoberta fundamental compartilhada e cacheada.
- Persistir `Minha lista de hold` separadamente por `uid + coinGeckoId`.
- Salvar um snapshot do contexto no momento da inclusao, sem tratar esse snapshot como recomendacao permanente.
- Nao cobrar creditos para listar, salvar ou remover; nova auditoria continua usando o custo normal da analise.

Consequencias:
- Todos podem receber o mesmo radar, mas cada conta possui sua propria lista.
- Simbolos ambiguos nao misturam ativos salvos.
- A lista pessoal sobrevive a logout, troca de dispositivo e reinicio do servidor quando o MongoDB esta disponivel.

Links:
- [[analise_fundamentalista]]
- [[changelog]]
## 2026-07-28 - Historico Andros V2 nao reconstrui outcomes legados

Decisao:
- dados novos usam contrato versionado com status explicito, ancora de candle fechado, horizonte completo e timeline madura;
- observacoes antigas sem status devem ser marcadas como `legacy_unresolved` somente por migracao operacional com backup;
- e proibido inferir outcomes retrospectivos para transformar volume legado em amostra de calibracao;
- apenas registros V2 completos podem participar de futuras avaliacoes estatisticas.

Motivo:
- o legado nao preserva toda a cadeia causal necessaria para provar qual dado estava disponivel no momento da observacao;
- fabricar outcomes criaria lookahead e falsa confianca estatistica.

Impacto:
- a calibracao deve aguardar nova amostra V2 ampla, diversa por ativo, timeframe e regime;
- o Andros continua observacional e isolado do motor operacional.

Links:
- [[andros_ia_fluxo_de_aprendizado]]
- [[bugs_abertos]]
- [[bugs_resolvidos]]

## 2026-08-19 - Spot pessoal real usa rollout manual e monitor isolado

Decisao:
- execucao Spot real permanece exclusiva de uma unica conta admin; `NEXUS_PERSONAL_SPOT_OWNER_UID` pode fixar o dono e, sem pin, o armamento persistido resolve um unico admin;
- o primeiro estagio obrigatorio e `VALIDATION`, com no maximo US$10 por ordem e uma posicao simultanea;
- promover para `FULL` e ate 95% do saldo livre exige decisao manual depois de 3 a 5 ciclos completos auditados;
- toda posicao pessoal usa OCO fisica e reconciliador proprio; o monitor e as credenciais globais de Futures nao podem gerir `PERSONAL_REAL`;
- saida antecipada por deterioracao do motor somente pode ser promovida depois de replay/shadow com candles fechados.

Motivo:
- validar primeiro compra, taxa, OCO, fechamento, saldo e journal reduz o risco de escalar um erro mecanico para todo o saldo;
- tres a cinco operacoes validam o encanamento, mas nao comprovam vantagem estatistica da estrategia.

Links:
- [[spot_vs_futures]]
- [[trade_monitor]]
- [[nexus_execucao]]

## 2026-09-01 - Providers open-source ficam atrás de fallback e sem autoridade operacional

Decisao:
- CoinPaprika pode resolver identidade e dados básicos apenas quando o caminho CoinGecko falhar; o resultado permanece marcado como fallback/estimado e não fabrica histórico, contrato, score ou decisão.
- A IA narrativa passa por `AIProviderRouter`; Ollama é opcional, não baixa modelo e não pode controlar sinais, entrada, TP/SL, Risk Guard ou execução. Gemini e a heurística existente continuam como fallback.
- Métricas de provider ficam disponíveis somente em rota administrativa. Catálogos de APIs, MCP público e Langflow não entram no runtime.
- Scrapling fica adiado até existir serviço Python desacoplado, contrato interno, testes de paridade, avaliação de termos e feature flag.

Motivo:
- A arquitetura oficial deve ter uma única fonte de verdade determinística, com disponibilidade maior e custo potencialmente menor sem aumentar a superfície operacional ou alterar regras financeiras.
- Providers alternativos só são aceitos quando resolvem uma lacuna concreta e preservam `source`, `confidence`, `fallbackUsed` e `isEstimated`.

Reversao:
- Use `AI_PROVIDER=gemini`, mantenha `OLLAMA_BASE_URL`/`OLLAMA_MODEL` vazios e remova o fallback de configuração somente após revisão; o caminho CoinPaprika pode ser desativado retirando o adapter da chamada de `FundamentalService`.

Links:
- [[open_source_cost_reduction_audit]]
- [[arquitetura_atual]]
