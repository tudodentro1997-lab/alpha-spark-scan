# Auth Login

Nota de autenticacao e usuarios.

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
