# Infraestrutura

Nota de infraestrutura.

## Branding Atual

- PWA, titulo HTML, nome Android visivel e scripts locais passaram a exibir **Nexus**.
- O `appId` Android continua `com.alphaspark.scan` por compatibilidade ate decisao de migracao de package id.
- Firebase, authDomain, URLs, secrets e chaves internas nao foram renomeados nesta etapa.

## Historico Recente

### 2026-07-02 - Shell mobile mais proximo de aplicativo nativo

- Reformulado o shell mobile do frontend sem alterar backend, APIs ou regras de negocio.
- `src/pages/Index.tsx` agora oculta elementos desktop no mobile, como ticker e mapa tecnico de fundo, e adiciona cabecalho contextual por aba.
- `src/components/MobileBottomNav.tsx` recebeu bottom navigation encapsulada, com area segura Android/iOS, estados ativos mais claros e toque mais parecido com app.
- `src/index.css` adicionou camada `andros-mobile-shell` e `andros-mobile-hero` para fundo preto premium, cards com profundidade discreta e melhor leitura em telas pequenas.
- Atualizacao APK-only: `Index.tsx` passou a usar `useCapacitor()` para aplicar `andros-apk-shell` somente quando o app roda nativo no Capacitor; a camada CSS exclusiva ajusta densidade, inputs, cards, tabs, safe touch e listas apenas no APK.
- Objetivo: reduzir a percepcao de "site empacotado em APK" antes da preparacao para AAB/Play Store.
- Validacao: `npm.cmd run build` aprovado apos a camada mobile e novamente apos a camada APK-only.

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

## Certificados e memoria no servidor local - 2026-08-04

- Os scripts `npm run server` e `npm start` usam `node --use-system-ca` para validar MongoDB Atlas e WebSocket Binance com a cadeia de certificados do Windows.
- O limite de heap continua explicito, mas aumentar heap nao e solucao para consultas sem limite. O adapter SQLite do Andros deve sempre aplicar filtros e limites no banco antes de hidratar JSON.
- Um timeout `querySrv ETIMEOUT` depois da validacao TLS indica falha DNS/rede ao resolver o SRV do MongoDB, nao erro de senha nem falta de heap.

## Rate limit do painel administrativo - 2026-08-04

- O `adminLimiter` continua protegido por `requireAdmin` e nao libera rotas para o publico.
- A chave passou a combinar IP e usuario autenticado, evitando que tunel, celular e outras sessoes compartilhem a mesma cota administrativa.
- A cota foi ajustada de 60 para 180 requisicoes em 15 minutos para suportar polling do painel, sem remover protecao contra abuso.

## Observabilidade administrativa - 2026-09-02

- `METRICS_ENABLED=false` mantem o backend sem endpoint Prometheus; quando ligado, `GET /internal/metrics` exige admin.
- Bull Board e opcional, somente leitura e interno: `BULL_BOARD_ENABLED=false`, `BULL_BOARD_READ_ONLY=true` e `/admin/internal/queues`.
- O painel nao inicia worker nem cria jobs; falha de Redis ou do painel nao deve impedir o boot.

Link: [[open_source_quality_audit_2026-09-02]]

## Splash nativo Android - 2026-08-13

- O splash anterior usava o recurso padrao do Capacitor e apresentava fundo claro, icone rasterizado e barras do sistema destoantes do Andros.
- O tema Android agora usa fundo escuro, icone vetorial Andros, fade-out curto e barras de status/navegacao escuras.
- O fallback do plugin usa o layout `andros_splash_screen`, com wordmark e assinatura `INTELIGENCIA DE MERCADO`.
- O icone adaptativo moderno passou a usar a marca Andros vetorial; recursos operacionais, WebView e backend nao foram alterados.
- Validacao: `npm.cmd run build`, `npx cap sync android` e `:app:assembleDebug` aprovados; APK universal gerado em `android/app/build/outputs/apk/debug/app-universal-debug.apk`.
