# Auth Login

Nota de autenticacao e usuarios.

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

Links:
- [[planos_e_creditos]]
- [[seguranca]]
- [[banco_de_dados]]
