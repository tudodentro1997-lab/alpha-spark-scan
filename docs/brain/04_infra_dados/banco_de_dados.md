# Banco de Dados

## 2026-07-10 - Auditoria Andros - Monitoramento de Quota e Arquivamento Reativo (MongoDB)

- Criada a função `getDbQuotaStatus()` no `dbArchiveService.js` para monitorar a cota de 512 MB do MongoDB gratuito M0, listando coleções em ordem decrescente de tamanho e capturando erros de escrita recentes.
- Configurada verificação periódica a cada 10 minutos no `schedulerService.js`: se o uso de cota atingir >= 85%, o arquivamento reativo automático é iniciado. Se atingir >= 95%, é acionada uma limpeza agressiva das coleções pesadas (`Logs`, `NotificationHistory`, `AuditSimulada`, `HistoricalDna`).
- Disponibilizado o endpoint `/list` no `adminArchiveController.js` para fornecer esses dados de cota à interface do administrador.

## 2026-06-29 - Persistencia do Andros IA Inteligente

- Criadas colecoes `AndrosIntelligent*` para manter o cerebro privado do [[andros_ia_inteligente]] separado de Radar, sinais, executor e auditoria simulada.
- `AndrosIntelligentTimeline` salva a leitura antes/durante/depois de cada observacao resolvida, usando snapshots ja persistidos para classificar indicadores como antecipados, confirmados, atrasados ou falhos.
- `AndrosIntelligentLearningStat` agrega estatisticas por mercado, ativo, timeframe, evento, indicador, papel e regime, sem gerar sinal operacional.
- `AndrosIntelligentMarketStatePattern` agrega repeticoes de estados completos antes/do evento, incluindo classe do ativo, tags, faixas de RSI, MACD, ADX, EMAs, volume, ATR, candle, estrutura, regime e contexto multi-timeframe.
- A persistencia cobre ativos monitorados, candles fechados, snapshots multi-timeframe, observacoes, outcomes, padroes aprendidos e relatorios.
- O modulo nao altera colecoes `Radar`, `Trade` ou `SimulatedNexusTrade`.

## 2026-07-10 - Andros IA usa SQLite local por padrao

- Persistencia observacional migrada para `backend/data/andros-intelligent/andros-learning.db`.
- O SQLite local substitui Mongo apenas para `AndrosIntelligent*`; banco Mongo continua
  fonte de verdade de usuarios, planos, creditos, sinais e execucao.
- O arquivo opera com WAL e nao exige API ou servico pago.
- Configuracao: `ANDROS_INTELLIGENT_STORAGE=sqlite` (padrao) ou `mongo` para o legado.
- Historico antigo do Atlas nao deve ser usado para calibrar o Nexus devido aos problemas
  registrados em [[auditoria_andros_ia_2026_07_10]].

Nota de banco e persistencia.

## 2026-06-25 - User schema alinhado ao auth backend

- `backend/src/models/User.js` agora possui campos `password`, `otpCode` e `otpExpires`.
- O campo `uid` continua obrigatorio e unico; para cadastro por e-mail/senha, `authService.register()` cria UID interno `email:<email_normalizado>`.
- Isso evita falha de validacao no Mongo/Mongoose e impede que senha/OTP sejam descartados pelo schema.
- Validacao: `npm.cmd test` aprovado com 296/296; `npm.cmd run build` aprovado.

Links:
- [[auth_login]]
- [[seguranca]]
- [[changelog]]

## Areas

- Usuarios.
- Assinaturas.
- Trades.
- Logs.
- Configuracoes.
- Memoria operacional quando aplicavel.

## Regras

- Trade aberto no banco deve bater com estado monitorado.
- Trade fechado nao deve aparecer como ativo.
- Modo TEST e REAL devem ser separados.
- Admin e usuarios publicos devem ter escopos separados.

Links:
- [[nexus_execucao]]
- [[auth_login]]
- [[seguranca]]

## NexusRadarDetection

- Historico enxuto de pre-movimentos do Nexus Radar, sem candles nem snapshots completos de indicadores.
- Indice composto para consulta por mercado, simbolo normalizado, direcao, timeframe, status e horario da deteccao.
- TTL remove registros apos a janela historica; `radarEntryId` unico impede duplicacao em corridas concorrentes.

## 2026-07-15 - Identidade composta do Radar

- O schema `Radar` usa indice unico `exchange + symbol + marketType`; `symbol` isolado nao e mais unico.
- Updates de entradas ja carregadas usam `_id`, evitando que Spot e Futures do mesmo ativo se sobrescrevam.
- Criacao, remocao e gatilho CVD usam a identidade completa.
- `backend/scripts/migrateRadarIdentity.mjs` permanece dry-run por padrao. A aplicacao no Mongo ativo exige revisar duplicatas e executar explicitamente com `--apply`.
- Dry-run de 2026-07-15 com `node --use-system-ca`: 25 entradas, 25 atualizacoes planejadas e zero duplicatas.
- O `--apply` nao foi executado sem aprovacao explicita para alterar o Mongo compartilhado. Ate isso ocorrer, a correcao esta validada em codigo, mas o indice ativo continua pendente.

## 2026-08-13 - Guard de disponibilidade para autenticacao

- `backend/src/middlewares/database.js` bloqueia as rotas de autenticacao enquanto `mongoose.connection.readyState` nao for `connected`.
- `backend/src/config/db.js` mantem uma unica tentativa de conexao em voo e um unico retry agendado, evitando consultas em buffer e timers duplicados.
- A causa observada nesta maquina foi falha de selecao do cluster Atlas, compativel com origem/IP fora do Network Access.
- A aplicacao nao altera whitelist, credenciais ou URI automaticamente; a liberacao deve ser feita no painel do Atlas para a origem real do backend.
