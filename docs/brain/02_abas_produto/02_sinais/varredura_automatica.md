# Varredura Automática (Autoscan) e Nexus Radar

## 2026-07-29 - Auditoria de consistencia operacional

- O Autoscan cripto chama o motor oficial depois dos pre-filtros, mas seu pre-filtro pode analisar uma vela fechada a menos que a Analise Manual.
- `radarService.addToRadar()` pode substituir `NO_TRADE` por LONG/SHORT a partir de saida shadow; isso viola a autoridade do motor central e pode contaminar watcher e execucao.
- A identidade persistida do Radar ainda usa `symbol` unico. Spot e Futures do mesmo ativo podem colidir em consultas, upserts e cooldown.
- `buildRadarDisplayCandidate()` usa LONG como fallback visual para direcao desconhecida, criando vies de apresentacao.
- O feed posterior bloqueou corretamente hard blocker no teste controlado, mas isso nao neutraliza a promocao anterior feita pelo Radar.
- A rota publica `market=all` inclui Futures para usuario nao-admin; limitar quantidade nao substitui filtragem de permissao.
- Evidencias e matriz completa: `audit/motor_analysis_consistency_2026-07-29/`.

Prioridade antes do lancamento: autoridade direcional unica, chave composta `{symbol, marketType}`, bloqueio Futures publico no backend e contrato unico de candle fechado.

Links:
- [[motor_de_analise]]
- [[analise_manual]]
- [[bugs_abertos]]
- [[changelog]]

## 2026-06-28 - Guardrail de entrada/stop/alvo para mercados tradicionais

- `scannerV2.js` deixou de calcular plano tradicional por percentual fixo simples dentro de `adaptTraditionalAnalysisToSignal`.
- Forex, Acoes e Commodities agora usam `backend/src/services/analysis/traditionalTradePlanEngine.js` para montar plano informativo com:
  - suporte/resistencia;
  - distancia minima contra ruido;
  - custo estimado por mercado;
  - RR bruto e RR liquido;
  - blockers quando stop/alvo nao compensam.
- Quando o plano tradicional nao passa, o resultado fica em `WATCHING` e recebe `TRADITIONAL_TRADE_PLAN_NOT_OPERATIONAL`.
- A mudanca reduz o risco de mostrar entrada, stop e TP artificiais para GOLD, forex ou acoes.
- Validacao focada: `node --check` no helper e no scanner; `node --test backend/src/tests/traditionalTradePlanEngine.test.js`.

Links:
- [[motor_de_analise]]
- [[market_intelligence_engine]]
- [[changelog]]

## 2026-07-02 - Sinais Automaticos viram contrato obrigatorio de execucao

- `autoSignalFeedService.js` agora exporta `buildAutoSignalExecutionContract()`.
- A execucao automatica so pode chamar `binanceExecutor.executeTrade()` depois que o sinal passar pelo mesmo filtro do feed automatico: `ENTRY` ou `EXECUTABLE`, score minimo, direcao, entrada, stop, TP1 e geometria coerente.
- Scanner rotativo, Radar/Trigger e scanner legado foram alinhados para bloquear execucao com `AUTO_SIGNAL_CONTRACT_BLOCKED` quando o sinal nao entraria nos Sinais Automaticos.
- O contrato trava `entryPrice`, `stopLoss`, `takeProfit1/2/3`, `tradeStrategy` e `executionPlan.levels`.
- O executor recebe `strictSignalPlan=true` e nao pode recalcular alvos de scout nem inventar TP2/TP3 quando o plano veio do contrato automatico.
- `WATCHING`, `SETUP`, radar-only, plano bloqueado, geometria invalida ou sinal sem TP1 continuam podendo aparecer como observacao, mas nao podem abrir trade automatico.

Links:
- [[nexus_execucao]]
- [[regras_nexus]]
- [[entrada_stop_tp]]

## 2026-07-02 - Ativos fixos obrigatorios por ciclo

- A varredura automatica passou a incluir ativos fixos em todo ciclo, alem da rotacao/hot lane.
- Crypto Spot/Futures: `BTC` e `ETH` entram sempre no lote quando existirem no universo carregado da exchange.
- Ouro/XAU: o scanner reconhece `XAU`, `XAU/USD`, `XAUUSD`, `GOLD` e `GC=F`; no provedor Yahoo atual, o ouro aparece como `GOLD`/`GC=F`.
- Ativos fixos recebem `fixedCycleAsset=true`, prioridade maxima no ranking de candidatos e bypass do filtro inicial de volume como se fossem foco operacional.
- A regra nao cria simbolo artificial: se o ativo nao existir no universo daquele mercado/provedor, o ciclo segue sem quebrar e o ativo entra no mercado compatível.

Arquivos:
- `backend/src/services/scanner/fixedCycleAssets.js`
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/tests/scannerFixedCycleAssets.test.js`

Validacao:
- `node --check backend/src/services/scanner/scannerV2.js`
- `node --check backend/src/services/scanner/fixedCycleAssets.js`
- `node --test backend/src/tests/scannerFixedCycleAssets.test.js`

## 2026-07-02 - Revalidacao do Sinal Automatico antes da ordem

- O Sinal Automatico e a origem da oportunidade operacional, mas nao autoriza execucao cega.
- Depois que o sinal gera direcao, zona de entrada, stop e TP, o Nexus busca o preco atual no executor e valida se o plano ainda esta vivo antes de enviar ordem.
- O feed e o contrato carregam `entry`, `entryLow`, `entryHigh` e `entryRange`; quando o motor nao fornece uma zona explicita, o backend deriva uma faixa pequena ao redor da entrada ideal, limitada por stop e TP.
- O painel deve exibir "Zona de entrada" em vez de passar a sensacao de uma ordem presa a um preco unico.
- Bloqueios novos no executor:
  - `AUTO_SIGNAL_STALE`: contrato antigo demais para executar sem nova confirmacao.
  - `AUTO_SIGNAL_INVALIDATED_BY_STOP_ZONE`: preco atual ja perdeu/rompeu a zona de stop.
  - `AUTO_SIGNAL_TARGET_ALREADY_REACHED`: TP1 ja foi atingido antes da entrada.
  - `AUTO_SIGNAL_LIVE_RR_TOO_LOW`: RR ao vivo ficou ruim apos o movimento.
  - `AUTO_SIGNAL_ENTRY_TOO_LATE_AFTER_MOVE`: preco consumiu demais o caminho ate o alvo.
- Variaveis de ajuste:
  - `AUTO_SIGNAL_EXECUTION_MAX_AGE_MS` padrao 20 minutos.
  - `AUTO_SIGNAL_MIN_LIVE_RR` padrao 0.8.
  - `AUTO_SIGNAL_MIN_REMAINING_REWARD_PCT` padrao 0.35.
- O executor continua respeitando o plano original do sinal e nao recalcula stop/TP; ele apenas decide se ainda pode executar ou deve esperar novo ciclo.
- Se o preco atual estiver fora da faixa, o Nexus nao executa e aguarda nova confirmacao/ciclo, evitando perseguir preco.

Arquivos:
- `backend/src/services/binanceExecutor.js`
- `backend/src/tests/binanceExecutor.test.js`

Validacao:
- `node --check backend/src/services/binanceExecutor.js`
- `node --check backend/src/tests/binanceExecutor.test.js`
- `node --test backend/src/tests/autoSignalFeedService.test.js`

## 2026-07-03 - Sinal Automatico pronto vira candidato oficial do Nexus

- O scanner rotativo deixou de usar o corte legado `elite >= MIN_SCORE_ENTRY` como segundo portao antes de chamar o Nexus.
- A fonte oficial para a fila de execucao passa a ser `getAutoSignalExecutableContracts()`, centralizada em `backend/src/services/autoSignalFeedService.js`.
- Resultado pratico: todo sinal que apareceria como entrada pronta na aba Sinais Automaticos (`ENTRY` ou `EXECUTABLE`, score minimo 70, direcao, entrada, stop, TP1 e geometria valida) entra como candidato de execucao do Nexus.
- Os ciclos agendados Futures que publicam feed (`scheduler_boot`, `scheduler_scan` e `futures_fast_discovery`) chamam `runRotatingScanner(... executeNexus: true)`.
- Isso nao libera execucao cega: `bot_active`, mercado Spot bloqueado, mercados tradicionais sem executor, limite de trades simultaneos, correlation guard e revalidacao ao vivo do `binanceExecutor` continuam ativos.
- `WATCHING`, `SETUP`, radar-only, bloqueado por guard ou plano invalido seguem fora da execucao automatica.
- O retorno do scanner agora expõe `autoExecutableSymbols` para auditar quais sinais passaram no contrato automatico; `legacyEliteSymbols` fica apenas como diagnostico comparativo do corte antigo.

Arquivos:
- `backend/src/services/autoSignalFeedService.js`
- `backend/src/services/scanner/scannerV2.js`
- `backend/src/services/schedulerService.js`
- `backend/src/tests/scannerAutoSignalExecution.test.js`

Validacao:
- `node --check backend/src/services/scanner/scannerV2.js`
- `node --check backend/src/services/autoSignalFeedService.js`
- `node --check backend/src/services/schedulerService.js`
- `node --test backend/src/tests/scannerAutoSignalExecution.test.js`
- `node --test backend/src/tests/autoSignalFeedService.test.js`

## 2026-06-25 - Isolamento de scan publico e snapshot vencido

- `backend/src/services/scanner/scannerV2.js` deixou de chamar `radarService.addToRadar(analysis)` quando `options.isolated === true`.
- Resultado pratico: varreduras HTTP/sob demanda de usuarios comuns retornam candidatos na propria resposta, mas nao contaminam o Radar global usado pelo Nexus operacional/admin.
- Scans globais nao isolados continuam podendo publicar no Radar operacional.
- `backend/src/services/autoSignalFeedService.js` corrigiu `safeTp3`, que referenciava a propria variavel antes da inicializacao.
- Snapshots do feed automatico com mais de 45 minutos agora retornam `status: STALE` e ocultam `signals`/`watchlist`, evitando exibir oportunidades antigas como ativas.
- Validacao: `npm.cmd test` aprovado com 296/296; `npm.cmd run build` aprovado.

Links:
- [[bugs_resolvidos]]
- [[seguranca]]
- [[changelog]]

## 2026-06-22 - WhatsApp removido do produto

- A opcao de alertas por WhatsApp foi removida da interface, API e fluxo de varredura.
- O scheduler nao inicia mais `WhatsappAutoScanService`.
- A varredura HTTP nao tenta mais processar ou retornar alertas de WhatsApp.
- Os services e testes exclusivos de WhatsApp foram removidos.
- O campo legado `User.settings.whatsappAlerts` permanece apenas no schema para compatibilidade com documentos antigos; ele nao e lido, exposto ou executado.
- Esta decisao substitui as regras historicas de WhatsApp registradas abaixo.
- Motivo operacional: o worker continuava disparando scans isolados de ate 70 ativos mesmo com o envio globalmente desativado, concorrendo com Futures, Spot e o feed agendado e provocando atraso/circuit breaker.

Links:
- [[bugs_resolvidos]]
- [[decisoes_importantes]]
- [[changelog]]

O motor de **Varredura Automática (Autoscan)** é o serviço responsável por analisar paralelamente o universo de criptomoedas em busca de setups gráficos institucionais e confluências de Smart Money Concepts.

## Nexus Radar — Toggle Ligar/Desligar (2026-06-20)

O Nexus Radar agora possui um botão de ligar/desligar com cobrança de créditos, idêntico ao Autoscan.

### Campos de banco (User.js)
- `alphaRadarEnabled: Boolean` — estado do Radar por usuário.
- `lastAlphaRadarBilling: Date` — data da última cobrança.

### Custo (saasRules.js)
- `alpha_radar_hourly: 5` Nexus Credits por hora ativa.

### Endpoints (authRoutes.js)
- `POST /auth/me/alpha-radar/toggle` — `{ enabled: boolean }`.

### Comportamento
- Quando **desligado**: exibe tela de ativação com descrição do serviço, custo e aviso de rigor. Polling para completamente.
- Quando **ligado**: exibe badge "ATIVO · 5 créditos/hora" no cabeçalho, botão "Desligar" vermelho, polling a cada 15s.
- Estado persiste no banco; ao reabrir o app, o estado é restaurado via `getMe()` (igual ao Autoscan).
- Admin não é cobrado.

### Arquivos alterados
- `backend/src/config/saasRules.js`
- `backend/src/models/User.js`
- `backend/src/services/auth/index.js`
- `backend/src/controllers/authController.js`
- `backend/src/routes/authRoutes.js`
- `src/lib/auth.ts`
- `src/lib/auth-api.ts`
- `src/components/RadarPanel.tsx`

---



## 📂 Fluxo e Funcionamento Técnico

1. **Gatilho de Entrada (HTTP vs WebSocket)**:
   - **Administrador**: Usa conexões permanentes via WebSocket (`START_SCAN` / `STOP_SCAN`) para gerenciar o scanner global de produção e o executor operacional Nexus.
   - **Usuário Público**: Dispara a varredura sob demanda via requisições HTTP autenticadas. Cada requisição executa um escaneamento isolado por requisição/usuário, eliminando problemas de concorrência com a variável `isScanning` global.
2. **Tipos de Escopo (`scanScope`)**:
   - **`fast_discovery`**: Modo padrão rápido usado na interface pública. Descobre padrões rápidos sem travar a tela ou causar timeout HTTP.
   - **`full_scan`**: Análise completa e profunda, sujeita a cooldowns rígidos para evitar rate limit de APIs de exchanges.
3. **Mapeamento de Candidatos**:
   - Se o motor encontra um ativo com direção provável mas sem gatilho de preço imediato confirmado, ele o categoriza como `radarOnly` e envia-o para a interface no estágio `WATCHING`.
   - Se os filtros e regras de stop/alvo técnicos forem aprovados, o ativo é publicado como sinal ativo (`signals`).

---

## ⚙️ Funções e Componentes Associados

*   **Painel de Progresso (`ScanProgressModal.tsx`)**:
    - Exibe o progresso percentual estimado da varredura (`scanProgress`) e logs informativos do servidor em tempo real (`scanLogs`).
*   **Serviço Backend (`radarService.js`)**:
    - Gerencia o loop de monitoramento em background e a consolidação de dados de múltiplos timeframes (15m, 1h, 4h, 1D).
*   **Avaliador Compartilhado (`sharedEvaluator.js`)**:
    - Executa o cálculo dos filtros técnicos de spread, volume mínimo e profundidade de livro de ordens.

---

## ⚖️ Regras de Negócio e de Produto

1. **Taxas e Créditos**:
   - Executar uma varredura automática consome **25 Nexus Credits** do saldo do usuário comum.
   - O middleware de cobrança aplica a política de estorno (`refundOnFailure`). Em caso de falha majoritária nas APIs públicas ou se o scanner retornar erro de rede, o saldo de créditos do usuário é reembolsado instantaneamente.
2. **Rejeição por Spread**:
   - A varredura descarta ativos com spread de bid/ask excessivo: limite máximo de **0,6%** para varredura comum e **0,9%** no modo fast discovery. Essa rejeição atua como barreira rígida (hard blocker).
3. Limitação de Resultados Públicos (Modo Admin Alinhado):
   - O radar e feed de sinais automáticos exibem resultados de Futuros e Spot alinhados com o modo da conta Admin para evitar escassez de dados.
   - A exibição respeita os limites de cada plano: plano PLUS exibe até 5 moedas no radar (fatiamento de até 10 no feed do backend), plano PRO tem limite de 30 moedas, e usuários ULTRA/Admin possuem acesso ilimitado.
4. **Política Anti-Lookahead e Cooldown**:
   - Varreduras completas executadas no backend respeitam intervalos mínimos de cooldown por ativo para poupar recursos do servidor e proteger contra lookahead bias em dados de replay.

---

## 🔗 Conexões Obsidian
- [[sinais]]
- [[busca_manual]]
- [[motor_de_analise]]
- [[nexus_dashboard]]
- [[planos_e_creditos]]

## 2026-06-18 - P0 de integridade do Radar

- O avaliador periodico passou a excluir explicitamente o candle 15m ainda aberto e a usar o fechamento do candle para delimitar a janela.
- O signal journal passou a usar IDs estaveis e merge por ID antes de salvar o batch, evitando apagar eventos gravados durante uma avaliacao longa.
- A fila regular do watcher passou a reservar capacidade para `WAIT_PULLBACK` antigo, preservando prioridade para entradas prontas.
- A regra experimental que obrigava todo scout levemente atrasado a esperar novo reteste foi reprovada no replay de 30 dias e permanece desligada.
- Validacao focada: 145 testes aprovados e `LOOKAHEAD=0` no replay pareado.
- A execucao automatica real continua bloqueada por falta de edge sustentado em 90 dias.

Links:
- [[backtest]]
- [[motor_de_analise]]
- [[bugs_resolvidos]]

## 2026-06-18 - Feed automático de sinais a cada 15 minutos

- O scheduler compartilhado executa os perfis Spot e Futures seguros a cada 15 minutos usando o mesmo `scannerV2`; não existe um motor paralelo.
- O feed Spot usa o escopo oficial `fast_discovery` para priorizar movimento nascente e concluir dentro da janela, mas a publicação final continua sujeita ao motor completo e aos mesmos bloqueios.
- O resultado válido é compactado e persistido em `Settings` por mercado/modo por `autoSignalFeedService.js`.
- A rota autenticada `GET /api/market/auto-signals` apenas consulta o snapshot compartilhado e não consome créditos.
- O feed aceita somente `ENTRY` e `EXECUTABLE` com score mínimo 70, direção, entrada, stop e TP1.
- A geometria é obrigatória: LONG exige `stop < entrada < TP1`; SHORT exige `TP1 < entrada < stop`.
- `WATCHING`, `SETUP`, sinais bloqueados, planos incompletos e níveis invertidos não aparecem como oportunidade.
- Cada ciclo substitui o snapshot anterior, inclusive por uma lista vazia. Snapshot com mais de 45 minutos é ocultado como desatualizado.
- O ciclo Spot possui trava contra sobreposição e não envia ordem real.
- Para usuário comum, SHORT no feed Spot significa `Venda / Proteção`, nunca short automático.
- O feed da interface atualiza por polling a cada 60 segundos; a análise de mercado continua no ciclo de 15 minutos.
- O Autoscan de WhatsApp permanece separado, opt-in e com intervalo mínimo de 30 minutos para controle de spam/custo.
- Botão HTTP, botão WebSocket admin, scheduler Spot/Futures e Autoscan WhatsApp compartilham `GLOBAL_AUTOSCAN_PROFILE`: universo global, `fast_discovery`, sem modo Focus e limite padrão de até 70 ativos prioritários por ciclo (`SCAN_FAST_DISCOVERY_LIMIT`, entre 10 e 120).
- O universo de exchanges é carregado por inteiro; o pré-filtro prioriza para leitura profunda os ativos com liquidez e movimento compatíveis. A interface mostra `priorizados de monitorados` para não confundir lote profundo com tamanho do universo.
- O job visual Futures respeita o mesmo ciclo de 15 minutos do feed. Ele não deve reiniciar a cada 60 segundos nem impor um limite próprio menor que o botão manual.
- Snapshot vencido deve aparecer como `atualização atrasada`, não como `nenhuma entrada válida`; o contador não pode permanecer em `00:00` depois do horário previsto.
- O snapshot separa `signals` (`ENTRY`/`EXECUTABLE`) de `watchlist` (`SETUP`). A UI mostra `SETUP` como `AGUARDAR`, com plano técnico e confirmação pendente; ele nunca pode parecer entrada liberada.
- Enquanto o scanner global Futures estiver executando, a rota preserva o estado e o conteúdo do último snapshot concluído e informa `refreshing` separadamente. Uma atualização em background nunca substitui o feed por carregamento permanente.
- A varredura é iniciada por `backend/server.js -> schedulerService.init()` e continua no servidor sem página, navegador ou usuário conectado. O polling do frontend apenas consulta snapshots persistidos e nunca dispara o ciclo compartilhado.

Arquivos:
- `backend/src/services/autoSignalFeedService.js`
- `backend/src/services/schedulerService.js`
- `backend/src/controllers/marketController.js`
- `src/components/AutoSignalFeed.tsx`

---

## 2026-06-19 - Botão de ativação (ON/OFF) e cobrança periódica de créditos

- A funcionalidade de Sinais Automáticos (Autoscan 15 minutos) passa a ser opcional e ativada pelo botão Liga/Desliga no frontend.
- O estado de ativação é armazenado na propriedade `user.autoSignalsEnabled` (boolean).
- Quando os sinais estão desligados, a interface de feed exibe uma tela premium de ativação mostrando o custo, a descrição do serviço, o saldo atual e o botão "Ligar Sinais Automáticos".
- A ativação do serviço consome **5 Nexus Credits** imediatamente para cobrir a primeira hora e define `user.lastAutoSignalsBilling = new Date()`.
- Se o usuário não tiver o saldo mínimo de 5 créditos, o botão de ativação é desabilitado e uma mensagem de saldo insuficiente é exibida.
- O scheduler periódico de faturamento verifica os usuários com sinais ativos a cada hora. Cada hora ativa debita **5 Nexus Credits** do saldo de créditos mensais/avulsos do usuário.
- Se o saldo do usuário cair abaixo de 5 créditos na verificação periódica, a funcionalidade é desativada automaticamente no banco de dados e o feed é bloqueado até novo recarregamento e ativação.
- O usuário pode desligar os sinais a qualquer momento através do botão "Desligar Sinais" no cabeçalho do feed. A desativação interrompe a cobrança imediata e recorrente.
- Administradores (`admin@alphaspark.com` ou com `isAdmin: true` no Firebase) estão isentos de validação e cobrança de créditos, mas podem ligar e desligar na UI para validar o fluxo visual.
- Adicionado aviso explícito de custo e rigor da varredura na UI em ambos os estados (ativo e inativo), alertando sobre o consumo de 5 créditos por hora, a severidade do Quality Gate (que pode não exibir muitos sinais por dia) e orientando o usuário a desligar a varredura para gerenciar e preservar seus créditos.

---

## 2026-06-17 - Alertas por WhatsApp

Regra implementada:
- A varredura HTTP autenticada pode enviar alerta para o WhatsApp do usuario que iniciou o scan.
- O envio e opt-in por usuario em `User.settings.whatsappAlerts`.
- Configuracao via `GET /api/auth/me/whatsapp-alerts` e `PATCH /api/auth/me/whatsapp-alerts`.
- O backend so dispara para sinais direcionais `LONG`/`SHORT` com estagio minimo configurado (`ENTRY` ou `EXECUTABLE`), score minimo, entrada e stop loss presentes.
- Ativos `WATCHING`, radar-only, `NO_TRADE`, sem stop, sem entrada ou abaixo do score minimo nao disparam WhatsApp.
- O provedor atual e Twilio WhatsApp, ativado por `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` e `TWILIO_WHATSAPP_FROM`.
- Sem essas variaveis, a varredura continua normal e o envio e registrado como provedor desabilitado.
- O usuario pode ativar `autoScan.enabled` para o servidor rodar varredura recorrente e enviar WhatsApp somente quando existir entrada valida.
- Intervalo minimo: 30 minutos. Opcoes de UI: 30, 60 e 120 minutos.
- Usuario comum fica restrito a Spot; Futuros seguem restritos ao admin.
- O servico roda um scan compartilhado por perfil de mercado/modo e notifica os usuarios vencidos, evitando uma varredura separada para cada usuario.

---

## 2026-07-03 - Separacao obrigatoria entre entrada pronta e setup observado

- A UI de Sinais Automaticos separa explicitamente `feed.signals` de `feed.watchlist`.
- `feed.signals` representa entradas prontas para revalidacao Nexus e pode ser encaminhado para execucao automatica.
- `feed.watchlist` representa somente setup observado/condicional; nao e ordem, nao e entrada pronta e nao deve ser chamado de sinal executavel.
- Cards bloqueados recebem `stage` e `readyToTrade` para exibir "ENTRADA PRONTA", "SETUP EM OBSERVACAO" ou "AGUARDAR GATILHO" sem revelar preco/stop/alvos.
- Mensagens de varredura manual/WS foram ajustadas para nao chamar setups em observacao de "sinais publicados".

Servico associado:
- `backend/src/services/whatsappSignalService.js`
- `backend/src/services/whatsappAutoScanService.js`

Anti-spam:
- Cooldown padrao de 60 minutos por usuario/simbolo/direcao/entrada.
- Cooldown configuravel entre 15 e 1440 minutos.
- A mensagem inclui ativo, direcao, status, setup, score, entrada, stop, TP1/TP2/TP3, invalidacao e aviso de uso informativo.

---

## 2026-06-19 - Proteção contra timeouts e rate limits no scanner
- Adicionado timeout guard de 12 segundos usando `Promise.race` na busca de dados multi-timeframe de ativos finalistas em `scannerV2.js`. Caso a busca de dados de um ativo exceda o tempo devido a rate limits ou socket hangs, o ativo é pulado de forma limpa, evitando travar todo o lote da rotação e do ciclo de Autoscan.
- Otimizada a seleção de exchanges ativas em `getActiveExchanges()` no `exchange.js`: Bybit e OKX são ignoradas se não possuírem chaves de API configuradas no ambiente e seus mercados não tiverem sido carregados. Isso poupa requisições públicas excessivas e previne rate limits sistemáticos.

## 2026-06-20 - Correção de timeouts no scanner e upgrade do Gemini model
- Corrigidos timeouts na análise profunda de Stage 2 em `scannerV2.js` através de duas correções:
  1. Adicionado check rápido de existência do par na corretora (`exchange.hasMarket`) antes de disparar consultas de rede. Se o par não existir no mercado carregado da corretora (ex: DEX memecoins ou ativos sem suporte linear em futuros), ele é pulado instantaneamente, evitando chamadas inúteis.
  2. Roteamento da chamada de `fetchTicker` através da classe centralizada `exchange.fetchTicker(symbol, source, marketType)` em vez de chamar diretamente o cliente CCXT sem controle. Isso garante que a requisição seja enfileirada e respeite o Circuit Breaker e o controle de RPM.
- Atualizado o modelo padrão do Gemini de `gemini-3.5-flash` para o estável `gemini-1.5-flash` em `geminiService.js`. Isso aumenta significativamente os limites de cota da API (15 RPM / 1500 RPD na free tier) e elimina os erros HTTP 429 nas auditorias profundas/fundamentalistas.

## 2026-06-21 - Banner promocional PRO no feed de Sinais Automáticos
- Adicionado banner informativo e interativo no feed ativo de Sinais Automáticos (`AutoSignalFeed.tsx`) para usuários não-PRO.
- A mensagem exibe "PARA MAIS SINAIS ASSINAR PRO PARA USAR ALPHA RADAR" com ícone animado.
- Ao clicar no banner, dispara o evento global `open-pricing-modal` para abrir o modal comercial de upgrade/planos.

## 2026-06-21 - Resolução de timeouts de análise profunda e vazamento de créditos
- Ajustada a concorrência no Estágio 2 de `scannerV2.js` reduzindo `chunkSize` de 3 para 2, mitigando o acúmulo de requisições na fila de rate limit do CCXT.
- Aumentada a proteção de timeout de análise profunda de 12 para 25 segundos para tolerar latência de rede/proxy.
- Corrigido o vazamento de créditos Spark adicionando `{ refundOnFailure: true }` nas rotas `/scan`, `/analyze` e `/chart-screenshot` em `marketRoutes.js`, prevenindo perda de saldo do usuário comum em caso de erro externo.

## 2026-06-22 - Suporte a Mercados Tradicionais (Forex, Ações e Commodities)
- Implementada a integração com o Yahoo Finance (via biblioteca `yahoo-finance2`) como adaptador de mercado tradicional (`YahooFinanceAdapter`) no backend para obter cotações e velas históricas (OHLCV).
- Adicionada segmentação ativa por usuário (`settings.activeSegment` nas opções de perfil) entre `['crypto', 'forex', 'stock', 'commodity']` com persistência no banco e no contexto do frontend.
- O Autoscan e o feed de sinais automáticos (`GET /api/market/auto-signals`) filtram reativamente as oportunidades com base no segmento de mercado ativo do usuário.
- O scheduler periódico de varredura de mercados tradicionais (`traditionalMarketsTimer`) realiza buscas a cada 15 minutos e é executado apenas em dias de semana (segunda a sexta), já que os mercados tradicionais fecham aos finais de semana.
- A exibição do feed de sinais no frontend foi atualizada para formatar as cotações com base no tipo de mercado ativo (5 casas decimais de precisão para Forex e 2 casas decimais para Ações/Commodities).
- Ativos padrão suportados:
  - **Forex**: `EURUSD=X` (EUR/USD), `GBPUSD=X` (GBP/USD), `USDJPY=X` (USD/JPY), `AUDUSD=X` (AUD/USD).
  - **Ações**: `AAPL` (Apple), `TSLA` (Tesla), `MSFT` (Microsoft), `NVDA` (Nvidia), `PETR4.SA` (Petrobras), `VALE3.SA` (Vale), `ITUB4.SA` (Itaú).
  - **Commodities**: `GC=F` (Ouro), `BZ=F` (Petróleo Brent), `CL=F` (Petróleo WTI), `SI=F` (Prata).

---

## 🔍 Auditoria Operacional
- O roteiro de auditoria adversarial completo para este motor de processamento background está estruturado em [[audit_prompt_autoscan]].
