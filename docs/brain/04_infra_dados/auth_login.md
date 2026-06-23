# Auth Login

Nota de autenticacao e usuarios.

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
