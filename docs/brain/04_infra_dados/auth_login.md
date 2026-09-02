# Auth Login

## 2026-07-10 - Login retornava 500 invalido quando backend nao subia

- Sintoma no mobile/ngrok: toast "Invalid JSON response from Auth Hub: 500" ao tentar login.
- Causa real: o backend falhava no boot antes das rotas de auth por erro de sintaxe em `backend/src/services/scanner/scannerV2.js` (`try` sem `catch/finally`).
- O Auth Hub voltou a responder JSON controlado apos restaurar o fechamento do `runRotatingScanner`.
- Validacao: `node --check backend\src\services\scanner\scannerV2.js`, importacao de `backend/src/app.js` com `APP_IMPORT_OK` e chamada local a `/api/auth/login` retornando JSON `401` para credenciais falsas.

Links:
- [[varredura_automatica]]
- [[bugs_resolvidos]]

Nota de autenticacao e usuarios.

## 2026-07-10 - Renovação de Sessão Segura por Refresh Tokens e Retry Concorrente (Frontend/Backend)

- Implementado método `refreshTokens()` em `AuthService` no backend que decodifica o refresh token, valida contra o `refreshToken` e `tokenVersion` persistidos no banco de dados e gera novos tokens.
- Criado o endpoint público `POST /auth/refresh` mapeado ao `refreshToken` controller no backend.
- Refatorado o interceptador global `authFetch` no frontend (`exchange-hub-api.ts`) para interceptar erros HTTP 401. Quando detectado, pausa as chamadas concorrentes enfileirando-as em `refreshQueue`, realiza a chamada única de `/auth/refresh` com o token de renovação salvo localmente e refaz as chamadas originais com o novo access token.
- Em caso de logout ou falha na renovação dos tokens, todos os tokens (`auth_token` e `refresh_token`) são limpos do localStorage imediatamente, invalidando a sessão visual e forçando o redirecionamento.
- Migradas todas as 12 chamadas protegidas da API `auth-api.ts` para utilizarem o `authFetch` centralizado.

## 2026-07-10 - Recuperacao de senha usa backend, nao Firebase

- `src/pages/Login.tsx` deixou de usar `sendPasswordResetEmail()` do Firebase para recuperacao de senha.
- O fluxo agora chama `/api/auth/forgot-password`, recebe codigo OTP do backend e conclui com `/api/auth/reset-password`.
- A senha redefinida passa a atualizar `User.password` no Mongo, que e exatamente a senha usada por `authService.login()`.
- `resetPassword()` tambem marca `isVerified=true`, limpa OTP, remove refresh token antigo e incrementa `tokenVersion`.
- Motivo: trocar senha no Firebase nao alterava a senha backend e o usuario continuava recebendo "Credenciais invalidas." no login por e-mail.

Validacao:
- `node --check backend\src\services\auth\index.js`
- `node --check backend\src\tests\authPasswordReset.test.js`
- `node --test backend\src\tests\authPasswordReset.test.js`
- `npm.cmd run build`

Links:
- [[seguranca]]
- [[bugs_resolvidos]]

## 2026-07-10 - SMTP do Gmail rejeitando senha de app

- Teste local de `nodemailer.verify()` retornou `EAUTH` / `AUTH PLAIN`, indicando que o Gmail rejeitou a senha de app configurada.
- `backend/src/config/env.js` passou a normalizar `GMAIL_PASS` removendo espacos, porque o Google exibe app passwords em blocos e o SMTP deve receber o valor continuo.
- Mesmo apos normalizar, o Gmail continuou rejeitando a credencial atual; e necessario gerar uma nova senha de app no Google e reiniciar o backend.
- `sendOTPEmail()` agora converte `EAUTH` em erro claro: credenciais SMTP rejeitadas.
- Enquanto essa credencial nao for atualizada, OTP/codigo de recuperacao nao chegara por e-mail.

Validacao:
- `node --check backend\src\config\env.js`
- `node --check backend\src\services\auth\index.js`
- `node --test backend\src\tests\authPasswordReset.test.js`

Links:
- [[seguranca]]
- [[bugs_abertos]]

## 2026-07-10 - Admin frontend passa a respeitar flag do backend

- `AuthContext` passou a preservar `isAdmin` retornado por `/auth/me`.
- `isAdmin` no frontend agora aceita `user.isAdmin=true` ou fallback por `VITE_ADMIN_EMAIL`.
- Contas admin reconhecidas pelo backend recebem `plano=ultra` no contexto do frontend.
- Motivo: se o build/env do frontend nao tinha o mesmo e-mail admin, a conta podia estar autenticada, mas as abas admin do Nexus sumiam.

Validacao:
- `npm.cmd run build`

Links:
- [[nexus_dashboard]]
- [[seguranca]]
- [[bugs_resolvidos]]

## 2026-07-09 - Sessao frontend exige token backend confirmado

- `AuthContext` deixou de considerar `user` local como autenticacao operacional.
- `isAuthenticated` agora depende de usuario backend, `localStorage.auth_token` e `/auth/me` respondendo com sucesso.
- Login Google mantem `firebaseUserLocal` separado; se `authApi.googleLogin()` ou `/auth/me` falhar, o usuario nao entra no app e recebe a mensagem: "Login Google conectado, mas não foi possível autenticar no servidor. Tente novamente."
- Login por e-mail e OTP continuam salvando o token no mesmo padrao `localStorage.auth_token`, mas a sessao so fica ativa depois da confirmacao em `/auth/me`.
- `authFetch` bloqueia chamadas protegidas sem token antes de chamar o backend e limpa a sessao local quando recebe `AUTH_REQUIRED` ou `AUTH_INVALID`.
- Chamadas de analise manual, varredura, sinal por print e Sinais Automaticos passam pelo contrato de Bearer token antes de acessar rotas protegidas.

Validacao:
- `node --check backend/src/middlewares/auth.js`
- `node --check backend/src/routes/marketRoutes.js`
- `node node_modules/vitest/vitest.mjs run src/lib/exchange-hub-api.test.ts`
- `npm.cmd run build`

Links:
- [[seguranca]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[bugs_resolvidos]]

## 2026-06-25 - Frontend AuthModal alinhado ao backend

- `src/components/AuthModal.tsx` deixou de usar `register()`/`login()` locais de `src/lib/auth.ts` para criar sessao e plano no `localStorage`.
- Login e cadastro por e-mail agora chamam `AuthContext.loginWithEmail()`, `registerWithEmail()` e `verifyEmailCode()`, todos conectados a `src/lib/auth-api.ts` e ao backend.
- O login/cadastro por e-mail exige OTP quando o backend solicitar; o usuario so entra apos validacao do codigo.
- O login com Google continua via `AuthContext.loginWithGoogle()` e sincronizacao backend/Firebase.
- O login com Facebook foi desativado no app publico porque ainda nao existe fluxo backend seguro equivalente; nao cria mais usuario local falso.
- `UpgradeModal` deixou de simular plano ULTRA/localStorage e agora apenas abre o modal oficial de planos.
- Validacao: `npm.cmd run build` aprovado; `npm.cmd test` aprovado com 296/296.

Risco restante:
- `src/pages/Login.tsx` ainda existe como pagina legada com `@ts-nocheck`; antes da Play Store, deve ser removida do roteamento ou alinhada ao mesmo fluxo do `AuthModal`.
- `src/lib/auth.ts` permanece como fonte de tipos/validacoes legadas; deve ser separado futuramente em arquivo de tipos/validadores para evitar confusao.

Links:
- [[planos_e_creditos]]
- [[seguranca]]
- [[infraestrutura]]

## 2026-06-25 - Cadastro backend por e-mail corrigido

- `backend/src/models/User.js` passou a persistir `password`, `otpCode` e `otpExpires`, campos usados pelo fluxo backend de e-mail/senha.
- `backend/src/services/auth/index.js` agora normaliza e-mail no cadastro, gera `uid` interno no formato `email:<email>` e cria o usuario com `isVerified: false`.
- Motivo: o schema exigia `uid`, mas `register()` criava usuario sem UID; tambem tentava salvar senha/OTP em campos que nao existiam no schema.
- Google/Firebase continua podendo sincronizar `uid` real no login social.
- Validacao: `npm.cmd test` aprovado com 296/296; `npm.cmd run build` aprovado.

Risco restante:
- O frontend ainda possui fluxo legado em `src/lib/auth.ts`/`AuthModal.tsx`; antes da Play Store, o login publico precisa ser unificado no fluxo backend/Firebase e remover simulacoes locais de plano.

Links:
- [[banco_de_dados]]
- [[seguranca]]
- [[changelog]]

## Branding Atual

- E-mails de OTP e recuperacao de senha usam remetente e assunto **Nexus**.
- Telas de login/cadastro exibem **Nexus** como nome publico.
- Chaves antigas de onboarding/localStorage podem permanecer para compatibilidade de dados existentes.

## Regras

- Usuario publico deve ter plano/assinatura verificados.
- Admin deve manter permissoes especiais.
- Recursos premium devem respeitar assinatura.
- Execucao publica real nao deve aparecer como disponivel se estiver em breve.
- Primeiro acesso deve orientar o usuario sem liberar recurso bloqueado pelo plano.
- Onboarding pode direcionar aba, mercado e perfil de filtro, mas nao deve alterar motores de analise ou regras de execucao.

## Onboarding

- `src/components/OnboardingModal.tsx` guia o primeiro uso.
- O estado principal fica salvo no backend em `User.settings.onboardingCompleted`.
- `localStorage` por e-mail (`alpha_spark_onboarding_v1_<email>`) e apenas fallback local para evitar reabrir antes da sincronizacao.
- Ao pular ou concluir, o frontend chama `PATCH /api/auth/me/onboarding`.
- O botao de ajuda no cabecalho reabre o guia.
- Publico fica em Spot mesmo se a tela mencionar Futures como bloqueado.
- Admin pode escolher Futures no onboarding.

## Servico de E-mail (Recuperacao de Senha & OTP)

- O envio de e-mails de acesso (OTP) e recuperação de senha é gerenciado via **Nodemailer** no backend.
- Requer as variáveis de ambiente `GMAIL_USER` (e-mail remetente) e `GMAIL_PASS` (Senha de App do Google) configuradas no arquivo `.env`.
- **Bypass de SSL local**: Adicionada a configuração `tls: { rejectUnauthorized: false }` no transportador para evitar falhas de conexão no ambiente de desenvolvimento causadas por certificados autoassinados injetados por antivírus ou proxies de rede (`Error: self-signed certificate in certificate chain`).

## Segmentação de Mercado Ativo (Multi-Mercado)

- Implementada a preferência `activeSegment` no modelo de usuário (`User.settings.activeSegment`), suportando os segmentos: `['crypto', 'forex', 'stock', 'commodity']`.
- Rota criada: `POST /api/auth/me/active-segment` para atualizar a preferência do usuário logado.
- Os feeds de AutoSignals e Autoscan são filtrados e focam exclusivamente no segmento selecionado pelo usuário.

Links:
- [[planos_e_creditos]]
- [[seguranca]]
- [[banco_de_dados]]
- [[varredura_automatica]]

## 2026-07-10 - Tela de login usa sessao backend confirmada

- `src/pages/Login.tsx` nao pode chamar Firebase e `setUser()` diretamente para login, cadastro ou OTP.
- Login por e-mail usa `loginWithEmail()`, que grava o token e confirma `/auth/me` antes da navegacao.
- Cadastro encaminha para OTP do backend; a confirmacao usa `verifyEmailCode()` antes de abrir o app.
- Isso preserva a regra: sucesso visual so existe quando ha `auth_token` backend e sessao validada.

## 2026-07-11 - Bypass de Nodemailer SMTP para Dev & Correção de Credenciais

- **Causa da Rejeição de Credenciais**: A conta admin `tudodentro1997@gmail.com` havia sido criada originalmente por Login Social (Google) e, por isso, não possuía o campo `password` preenchido no MongoDB (`Has Password: false`). O login por e-mail e senha exigia a senha, retornando `Credenciais inválidas.`.
- **Script de Redefinição Direta**: Criado o script `backend/scratch/set_user_password.js` que atualiza diretamente a senha da conta do admin Robson para `"123"` com hash bcrypt no MongoDB, liberando o login manual imediato.
- **Bypass SMTP de Nodemailer**:
  - Modificado o método `sendOTPEmail` em `backend/src/services/auth/index.js` para imprimir o código OTP gerado no console com logs garrafais de bypass.
  - Se `config.isProduction` for falso (ambiente local de desenvolvimento), eventuais falhas de envio SMTP do Nodemailer (como o erro `EAUTH` de senha de app do Gmail expirada) não geram mais interrupção com `throw new Error`. Em vez disso, o erro é registrado como log de aviso (`logger.warn`) e o fluxo de cadastro e redefinição continua normalmente no frontend, bastando ler o código OTP diretamente no console.

Links:
- [[bugs_resolvidos]]
- [[seguranca]]
- [[banco_de_dados]]

## 2026-08-13 - Login protegido contra MongoDB indisponivel

- A rota `/api/auth` usa `requireDatabase` antes de executar consultas em `User`.
- Quando o MongoDB nao esta pronto, o backend retorna `503 DATABASE_UNAVAILABLE` com mensagem operacional curta, sem expor `users.findOne()` ou o timeout do Mongoose.
- `sendError()` tambem normaliza falhas de selecao/rede e buffering que ocorram depois da verificacao inicial.
- O frontend reconhece `DATABASE_UNAVAILABLE` e mostra que o servidor esta temporariamente indisponivel, sem atribuir o problema a senha incorreta.
- Respostas 5xx sem JSON tambem sao convertidas para mensagem de indisponibilidade; o APK nao mostra mais `Invalid JSON response from Auth Hub`.
- Validacao: teste isolado de middleware/serializacao 2/2 e chamada real contra o app Express local retornando JSON 503 controlado.

Limite operacional:
- A conexao direta ao MongoDB Atlas falhou por servidor nao liberado no Network Access. E necessario liberar a origem real do backend no Atlas e reiniciar o processo antes de o login voltar a consultar usuarios.
