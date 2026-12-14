# Auditoria Pré-Lançamento — Alpha Spark Scan / Andros

Data: 2026-07-25  
Branch auditada: `main`  
Commit auditado: `daffaa2600c24cc3530e4c972e5a031c80470a64`  
Tipo: revisão estática de código e arquitetura  
Impacto em produção: nenhum

## Veredito

`PUBLIC_PAID_LAUNCH_BLOCKED`

A versão atual não deve ser lançada como produto pago aberto nem com execução automática real habilitada. Existem falhas que podem:

- expor sinais premium sem pagamento;
- misturar estados Spot e Futures no Radar;
- permitir que módulos marcados como shadow alterem o Radar operacional;
- apresentar decisões diferentes entre Manual, Automático e Nexus;
- cobrar créditos sem garantir entrega ou estorno;
- manter benefícios pagos após falha de cobrança da assinatura;
- produzir análise com a versão antiga e desalinhada do ADX.

Um beta fechado é aceitável apenas após o fechamento dos P0 mínimos e com bot real, compras e Nexus operacional protegidos por feature flags.

## Limitação da auditoria

O GitHub Actions do repositório está encerrando jobs antes de criar qualquer step. Portanto, nesta rodada não foi possível executar em ambiente remoto:

- `npm ci`;
- suíte completa de testes;
- lint;
- build Vite;
- testes E2E;
- smoke de deploy.

Nenhum teste foi declarado como aprovado sem log de execução.

---

# Achados P0 — bloqueadores de lançamento

## P0-01 — WebSocket expõe canal premium para cliente anônimo

O servidor aceita conexão WebSocket sem autenticação e permite `SUBSCRIBE` para qualquer nome de canal. O método `broadcast` envia a mensagem a todos os inscritos. O scanner publica o objeto completo de análise como `SCAN_RESULT` no canal `scans`.

Impacto:

- usuário sem login pode assinar `scans`;
- pode receber símbolo, direção, score, entrada, stop, alvos, justificativa e estado operacional;
- contorna créditos e planos;
- permite coleta automatizada dos sinais.

Correção obrigatória:

- exigir autenticação para canais privados;
- criar ACL por canal;
- `scans` deve ser exclusivo do administrador ou transmitir somente progresso sanitizado;
- resultados pagos devem ser entregues individualmente após verificação de plano/desbloqueio;
- remover token de query string e usar protocolo de autenticação pós-conexão ou cookie seguro.

## P0-02 — Radar mistura Spot e Futures

O modelo `Radar` possui `symbol` com `unique: true`, enquanto `marketType` é um campo separado. O serviço consulta e atualiza com `{ symbol: fullSymbol }`, sem incluir `marketType`.

Impacto:

- BTC/USDT Spot e BTC/USDT Futures não podem coexistir;
- um fluxo pode atualizar, expirar ou substituir o outro;
- entrada, stop, score e regime podem ser associados ao mercado errado.

Correção obrigatória:

- remover unicidade isolada de `symbol`;
- criar índice único `{ symbol: 1, marketType: 1 }`;
- migrar registros existentes;
- alterar todos os `findOne`, `updateOne`, `deleteOne` e upserts para usar a identidade composta.

## P0-03 — Nexus Agents Shadow alteram o Radar operacional

O `radarService` lê `nexusAgentsShadow.final`, usa `sendToRadar`, aceita a direção dos agentes quando o motor legado retorna `NO_TRADE`, aumenta o score e altera estágio, razão e setup.

Impacto:

- um experimento chamado shadow deixa de ser observador;
- pode criar oportunidade real e influenciar usuário sem validação equivalente;
- resultados de laboratório entram silenciosamente em produção.

Correção obrigatória:

- quando `operational !== true`, o resultado shadow nunca pode alterar direção, score, estágio, fila ou execução;
- salvar comparação somente em journal/auditoria;
- promoção operacional deve exigir versão de política explicitamente aprovada.

## P0-04 — Manual calcula o Trigger Engine, mas não o usa como autoridade final

A análise manual monta `analysis.hybridTrigger`, porém o resumo e o estado executável continuam derivados principalmente de `analysis.isExecutable` e `manualEntryVerdict`. O valor `hybridTrigger.allowed` não é aplicado como trava final antes de exibir o resultado.

Impacto:

- Manual pode mostrar “entrada liberada” quando o mesmo ativo estaria em espera no Nexus;
- usuário recebe decisões conflitantes dentro do mesmo produto.

Correção obrigatória:

- criar um `ExecutionVerdict` único;
- diferenciar claramente `tese`, `setup`, `watch`, `entrada liberada` e `execução`;
- nenhum módulo pode chamar entrada de liberada sem passar pela mesma autoridade operacional.

## P0-05 — Sinais Automáticos podem executar sem passar pelo mesmo Trigger Engine do Radar

O scanner seleciona sinais pelos contratos do feed automático e chama `binanceExecutor.executeTrade`. Esse caminho não exige a mesma decisão do watcher/hybrid trigger do Radar.

Impacto:

- o Automático pode executar algo que o Nexus manteria em `WATCH`, `WAIT_BREAK`, `WAIT_RETEST` ou `WAIT_VOLUME`;
- múltiplas autoridades liberam entrada com regras diferentes.

Correção obrigatória:

- toda execução deve passar por uma única função pura de autorização;
- o contrato do feed deve ser transporte, não autoridade alternativa;
- Manual, Automático e Nexus podem detectar de formas diferentes, mas a liberação final deve ser única e auditável.

## P0-06 — Produção ainda usa ADX anterior ao `WILDER_V2`

O Gate Zero comprovou que o cálculo anterior ignorava a primeira atualização Wilder e deslocava ADX atual/anterior. A correção está apenas em PR de pesquisa e não está na `main`.

Impacto:

- thresholds como ADX >= 20 podem aceitar ou rejeitar sinais incorretamente;
- score, regime e força de tendência podem mudar;
- backtests antigos não validam o comportamento atual corrigido.

Correção obrigatória:

- portar somente a correção de indicador e testes de referência para uma branch de produto;
- versionar o indicador;
- executar testes de regressão;
- recalcular qualquer política dependente de ADX antes de afirmar taxa de acerto.

## P0-07 — Assinatura com pagamento falho pode continuar com benefícios pagos

No webhook `customer.subscription.updated`, o sistema atualiza `planStatus`, mas não rebaixa `user.plano` quando a assinatura fica `past_due`, `unpaid`, `incomplete` ou outro estado não elegível. Diversos gates verificam somente `plano`.

Impacto:

- usuário inadimplente pode manter Plus/Pro/Ultra;
- perda financeira e divergência entre Stripe e banco.

Correção obrigatória:

- criar uma função central `isSubscriptionEntitled`;
- gates devem exigir plano compatível e status elegível;
- tratar `past_due`, `unpaid`, `incomplete_expired`, `paused` e cancelamento;
- reconciliar periodicamente Stripe x MongoDB.

## P0-08 — Créditos podem ser debitados sem concluir o desbloqueio

Nos desbloqueios, o fluxo é: criar `UserUnlock` pendente, debitar créditos, salvar `completed` e atualizar o usuário. Se ocorrer falha depois do débito, o código apaga o bloqueador, mas não estorna o saldo.

Impacto:

- usuário perde créditos e não recebe o sinal;
- suporte manual e risco de reclamação/chargeback.

Correção obrigatória:

- usar transação MongoDB quando disponível ou saga idempotente;
- registrar débito e desbloqueio com a mesma idempotency key;
- executar estorno garantido em falha posterior;
- criar rotina de reconciliação de `pending` antigos.

## P0-09 — Ativação do bot real não possui preflight obrigatório

O endpoint de ativação grava `bot_active=true` e dispara imediatamente scanner Futures com `executeNexus:true`. Não há, nesse ponto, uma trava obrigatória comprovando:

- modo TEST x REAL;
- chave somente-trade, sem saque;
- permissões e conectividade;
- risco máximo;
- stop obrigatório;
- aceite de risco;
- kill switch saudável.

Correção obrigatória:

- manter bot real desabilitado no lançamento;
- implementar `canEnableRealExecution()` fail-closed;
- exigir confirmação explícita de modo real e checklist completo;
- nunca ativar execução como efeito colateral de simples alteração de status.

---

# Achados P1 — graves, corrigir antes de escala

## P1-01 — Logout do frontend não invalida sessão no servidor

O frontend chama `/logout` sem `Authorization`, mas a rota exige autenticação. O token é removido do navegador, porém o backend não incrementa `tokenVersion`. Um token copiado continua válido por até sete dias.

Correção: enviar bearer token no logout e testar invalidação imediata.

## P1-02 — Token WebSocket em query string

O frontend coloca `?token=` na URL do WebSocket e o servidor aceita `token`/`access_token`. URLs podem aparecer em logs de proxy, observabilidade e histórico técnico.

Correção: autenticação por mensagem inicial com timeout curto, cookie HttpOnly ou subprotocolo seguro.

## P1-03 — OTP criptograficamente fraco e armazenado em texto puro

OTP usa `Math.random()`, fica salvo diretamente no usuário e não existe contador específico de tentativas por código.

Correção: `crypto.randomInt`, hash do OTP, contador de tentativas, consumo único e bloqueio progressivo.

## P1-04 — Validação TLS de e-mail desativada

O Nodemailer usa `rejectUnauthorized: false`.

Correção: remover essa opção em produção e validar certificados normalmente.

## P1-05 — CSP permissiva somada a JWT no `localStorage`

A CSP permite `unsafe-inline` e `unsafe-eval`, e o JWT fica no `localStorage`. Uma vulnerabilidade XSS teria acesso direto à sessão.

Correção: retirar `unsafe-eval`, reduzir inline scripts, revisar dependências e preferir cookie HttpOnly/SameSite quando a arquitetura permitir.

## P1-06 — Débito e ledger podem ficar inconsistentes

`consumeCredits` debita a carteira e depois cria a transação. Se o ledger falhar, o saldo já foi reduzido. O estorno também não possui índice único próprio para impedir corrida concorrente.

Correção: transação/saga, referência única para usage/refund e reconciliação periódica.

## P1-07 — Desbloqueio pendente pode ficar preso para sempre

`UserUnlock` não possui `updatedAt`, expiração ou recuperação de pendências. Um crash entre criação e conclusão pode bloquear novas tentativas permanentemente.

Correção: timestamps, TTL lógico e job de reconciliação.

## P1-08 — Créditos diários acumulam por todos os dias ausentes

Ao retornar após vários dias, o usuário recebe `dailyGrant * daysPassed`. Contas dormentes podem acumular grande quantidade e reduzir incentivo de compra.

Correção: confirmar regra comercial; limitar carry-over ou usar saldo diário separado com teto.

## P1-09 — Configuração de produção aceita defaults perigosos

- `ADMIN_EMAIL` possui fallback fixo;
- `ALLOWED_ORIGIN=*` gera apenas warning;
- `VITE_APP_URL` pode cair em localhost;
- `.env.example` contém segredo previsível de exemplo;
- preço Stripe ausente só falha quando usuário tenta comprar.

Correção: validação fail-fast em produção para todas as variáveis críticas.

## P1-10 — API desconhecida pode retornar HTML 200

O fallback SPA ocorre antes de um 404 específico para `/api`. Clientes podem receber `index.html` em vez de JSON de erro.

Correção: adicionar `app.use('/api', apiNotFoundHandler)` antes dos arquivos estáticos.

## P1-11 — Erros internos são enviados ao cliente

O error handler devolve `err.message` em respostas 500.

Correção: mensagem genérica em produção, correlation ID e detalhes apenas nos logs.

## P1-12 — Endpoint público de readiness revela detalhes internos

`/api/system/ready` inclui host e nome do MongoDB e estados internos de componentes.

Correção: resposta pública mínima; detalhes apenas em endpoint admin.

## P1-13 — Feed automático inventa faixa de entrada de tolerância

Quando não existe zona técnica explícita, o feed cria `auto_tolerance`. Isso pode parecer ao usuário uma zona validada.

Correção: tolerância apenas visual; `ENTRY/EXECUTABLE` deve exigir origem técnica declarada.

## P1-14 — Scanner favorece moedas que já se moveram

Hot lane e fast discovery usam variação de 24h como componente central. Isso melhora continuidade, mas aumenta sinais atrasados e reduz pré-movimentos silenciosos.

Correção: lane separada de compressão/ignição e relatório por lane.

## P1-15 — Radar mantém pipeline duplicado

Existem caminhos paralelos de watcher/trigger no Radar. Uma correção pode atingir um fluxo e não outro.

Correção: extrair uma única função central de processamento.

## P1-16 — Não existe evidência atual de build/test da `main`

O commit atual não possui status checks e o Actions não inicia steps. A suíte descrita em `package.json` é ampla, mas não foi comprovada nesta revisão.

Correção: liberar runner ou executar pipeline na infraestrutura admin e armazenar logs/hashes.

---

# Achados P2 — corrigir antes de crescer

1. Access token dura sete dias, mas não há fluxo real de refresh identificado.
2. Graceful shutdown não encerra explicitamente scheduler, heartbeat WebSocket, conexões de exchange e MongoDB.
3. Arquivo central do frontend usa `@ts-nocheck`, reduzindo proteção de tipos em API crítica.
4. Projeto mantém versão `0.0.0`, sem versão de release auditável.
5. Rate limiting em memória funciona em instância única, mas quebra a consistência ao escalar horizontalmente.
6. Status do bot aceita valor `active` sem validação booleana explícita.
7. Chaves API alteradas pelo admin ficam apenas em `process.env` do processo e precisam de política clara de persistência/cofre.

---

# Controles positivos encontrados

- HTTP não aceita token por query string.
- JWT interno consulta o usuário real e valida `tokenVersion`.
- Login Google verifica ID token no Firebase Admin.
- Rotas administrativas principais usam `requireAdmin` e rate limit.
- Existe sanitização contra NoSQL injection/prototype pollution.
- Stripe valida assinatura do webhook.
- Verificação de checkout confirma que a sessão pertence ao usuário autenticado.
- Compra Stripe possui idempotência por session ID.
- Débito de saldo usa atualização atômica básica.
- Spot público está bloqueado para execução automática real.
- Executor possui verificações adicionais e limite de posições.
- Print é marcado como visual e exige confirmação por candles reais.

Esses controles são bons, mas não compensam os P0.

---

# Plano mínimo para liberar beta fechado

## Gate A — segurança e cobrança

- corrigir ACL do WebSocket;
- corrigir logout;
- corrigir débito/desbloqueio/estorno;
- corrigir entitlement Stripe;
- tornar env de produção fail-fast.

## Gate B — consistência dos motores

- corrigir identidade Spot/Futures do Radar;
- impedir shadow operacional;
- criar uma única autoridade de execução;
- portar ADX `WILDER_V2` com testes;
- manter bot real desligado.

## Gate C — validação executável

Executar e armazenar:

- `npm ci`;
- `npm test`;
- `npm run lint`;
- `npm run build`;
- smoke das rotas críticas;
- teste de login, logout, OTP e reset;
- checkout Stripe test mode + webhook repetido;
- concorrência de desbloqueio;
- conexão WebSocket anônima e autenticada;
- teste de Spot/Futures simultâneos;
- teste de falha e estorno de crédito;
- teste de bot obrigatoriamente desligado.

## Configuração permitida para beta

- acesso por convite;
- Manual em modo informativo;
- Automático sem execução real;
- Nexus em shadow/watchlist sem mutação por agentes experimentais;
- Stripe em test mode ou compras desabilitadas até Gate A;
- limite pequeno de usuários;
- logs e alertas administrativos ativos.

---

# Critério para lançamento público pago

Somente liberar quando:

- todos os P0 estiverem fechados com teste de regressão;
- nenhum canal premium puder ser lido anonimamente;
- cobrança e entrega forem idempotentes e reconciliáveis;
- Stripe e plano local tiverem uma única regra de entitlement;
- Manual, Automático e Nexus tiverem estados coerentes;
- build, testes e smoke tiverem logs reproduzíveis;
- termos, privacidade, aviso de risco e suporte estiverem publicados;
- execução real continuar separada do produto público até auditoria própria.

## Decisão final

- Lançamento público pago hoje: **NÃO**.
- Beta fechado após P0 mínimos: **SIM**.
- Execução automática com dinheiro real: **NÃO**.
- Prioridade imediata: **WebSocket, cobrança/desbloqueio, Radar Spot/Futures, shadow, autoridade de execução e ADX**.
