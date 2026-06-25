# Infraestrutura

Nota de infraestrutura.

## Branding Atual

- PWA, titulo HTML, nome Android visivel e scripts locais passaram a exibir **Nexus**.
- O `appId` Android continua `com.alphaspark.scan` por compatibilidade ate decisao de migracao de package id.
- Firebase, authDomain, URLs, secrets e chaves internas nao foram renomeados nesta etapa.

## Historico Recente

### 2026-06-25 - Play Billing preparado no frontend

- Criado `src/lib/billing.ts` para separar checkout web/Android.
- Web usa Stripe; Android nativo nao deve usar Stripe para assinatura/creditos dentro do app.
- IDs de produtos Play preparados:
  - `nexus_plus_monthly`
  - `nexus_pro_monthly`
  - `nexus_credits_100`
  - `nexus_credits_300`
  - `nexus_credits_500`
  - `nexus_credits_1500`
- O app ainda nao concede plano/creditos via Play Billing porque falta plugin nativo, produtos no Play Console e validacao backend de recibo.
- Validacao: `npm.cmd run build` aprovado; `npm.cmd test` aprovado com 296/296.

### 2026-06-23 - Controle local admin para dev, build e ngrok

- Criado painel administrativo local para consultar portas `3001`, `8080` e `4040`.
- Adicionadas acoes fixas para abrir terminal com `npm run dev:all`, `npm run build` e `ngrok http 8080`.
- Criado `scripts/start-local-dev.cmd` para primeira partida quando o app ainda nao esta acessivel.
- Atualizacao: a acao de build agora executa `npm run build && npm run dev:all`; o dev sobe automaticamente somente se o build passar.
- Correcao: o Windows deixou de usar `cmd start` direto; o servico agora usa PowerShell `Start-Process` para abrir `cmd.exe` no diretorio correto, evitando o erro de interpretar o titulo da janela como executavel.
- Correcao: a acao `build` agora chama `scripts/build-and-restart-dev.cmd`, que roda build, libera as portas `3001` e `8080` e entao sobe `npm run dev:all`.
- A rota fica em `/api/system/dev-control/*` e exige admin pelo middleware `requireAdmin`.
- O controle fica bloqueado em `NODE_ENV=production`, salvo se `ALLOW_DEV_CONTROL=true`.
- Nao existe execucao de comando livre; somente as acoes fixas do servico local.
- O ngrok deve apontar para o frontend `8080`, nao para o backend `3001`.

## Areas

- Backend Node/Express.
- Frontend Vite/React.
- MongoDB/Mongoose.
- WebSocket/REST para dados de mercado.
- Build Android/Play Store.

## Regras

- Evitar loops pesados no servidor.
- Registrar falhas de conexao.
- Ter fallback seguro.
- Nao depender de API paga para recurso essencial antes de retorno financeiro.

Links:
- [[api_exchanges]]
- [[seguranca]]
- [[testes_pre_lancamento]]
