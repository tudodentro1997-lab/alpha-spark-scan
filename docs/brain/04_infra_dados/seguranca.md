# Seguranca

## 2026-07-07 - Sanitizacao de secrets no .env.example

- `.env.example` deixou de conter `JWT_SECRET` realista e credenciais reais de Gmail.
- Valores exemplo agora usam placeholders: `change-me-in-production`, `your-email@example.com` e `your-app-password`.
- App password/senha de Gmail que estava exposta em exemplo deve ser rotacionada imediatamente no provedor.
- Arquivos de exemplo nao devem conter e-mail pessoal, token real, senha, app password ou segredo reutilizavel.

## 2026-06-29 - Guardrails do Andros IA Inteligente

- O [[andros_ia_inteligente]] e admin-only e suas rotas ficam em `/api/admin/andros-intelligent/*`.
- O scheduler permanece desligado por padrao com `ANDROS_INTELLIGENT_ENABLED=false`.
- O modulo e observador privado: nao envia sinais, nao executa ordens, nao promete lucro e nao altera o motor principal sozinho.
- Respostas do chat admin devem usar somente dados salvos; quando a amostra for pequena, o resultado deve ser tratado como hipotese.

Nota de seguranca.

## 2026-06-25 - Remocao de auth/plano local falso no fluxo principal

- `src/components/AuthModal.tsx` nao cria mais usuario, sessao ou plano em `alpha_spark_users`/`alpha_spark_session`.
- Cadastro/login por e-mail passam pelo backend e OTP.
- Facebook foi desativado no fluxo publico por falta de sincronizacao backend segura.
- `UpgradeModal` nao altera mais plano localmente e nao simula assinatura ULTRA.
- `src/components/PricingModal.tsx` usa camada `src/lib/billing.ts`.
- Android nativo bloqueia checkout real ate existir Play Billing com validacao backend de recibo.

Riscos restantes antes de Play Store:
- Remover ou alinhar `src/pages/Login.tsx` se ainda estiver roteavel.
- Separar tipos/validacoes de `src/lib/auth.ts` para evitar uso acidental do auth local legado.
- Implementar validacao server-side de compras Google Play antes de conceder plano ou creditos.

Validacao:
- `npm.cmd run build`: aprovado.
- `npm.cmd test`: 296/296 aprovados.

Links:
- [[auth_login]]
- [[planos_e_creditos]]
- [[infraestrutura]]

## 2026-06-25 - Logs de mercado protegidos por admin

- `GET /api/market/logs` passou a usar `requireAdmin` em `backend/src/routes/marketRoutes.js`.
- Antes, a rota chamava `marketController.getLogs` sem autenticação e podia expor linhas de `combined.log`/`error.log`.
- A correcao reduz risco de vazamento de detalhes operacionais, erros internos e eventuais dados sensiveis em logs.
- Validacao: `npm.cmd test` aprovado com 296/296; `npm.cmd run build` aprovado.

Riscos restantes antes de Play Store:
- Remover ou restringir token em query string para WebSocket em producao.
- Ajustar CORS/allowed origins e Android cleartext no build release.
- Remover pagina/validadores legados de auth local que ainda sobraram fora do fluxo principal.

Links:
- [[auth_login]]
- [[infraestrutura]]
- [[changelog]]

## Historico Recente

### 2026-06-23 - Dev Control nao permite comando livre

- O controle local de terminal/ngrok foi limitado a acoes fixas: `build`, `dev-all` e `ngrok`.
- A API exige `requireAdmin`.
- A funcao e desabilitada em producao por padrao.
- Nao deve aceitar argumentos arbitrarios vindos do frontend.
- Nao deve registrar secrets, tokens ou credenciais de ngrok.
- A acao `build` usa script fixo `scripts/build-and-restart-dev.cmd`; ela pode parar processos nas portas locais `3001` e `8080`, mas nao aceita porta/comando arbitrario via request.

## Regras Criticas

- Nunca expor API keys, tokens, secrets, cookies ou dados sensiveis.
- Nao logar credenciais.
- Publico nao deve ter Futures automatico.
- Spot publico real exige isolamento por usuario.
- Qualquer executor real precisa de kill switch, auditoria e logs.

Links:
- [[api_exchanges]]
- [[auth_login]]
- [[nexus_execucao]]

## 2026-06-23 - Market Intelligence Sem Vazamento De Erro Interno

- `marketIntelligenceController` deixou de retornar `details: error.message` em producao.
- Mensagem interna de erro fica disponivel apenas fora de producao.
- `saasGate` passou a proteger o endpoint de Market Intelligence por plano, reduzindo bypass via chamada direta.
- Mocks de desenvolvimento passam a ser marcados como baixa confianca e sem score operacional.

Links:
- [[market_intelligence_engine]]
- [[planos_e_creditos]]

## 2026-10-22 - Auditoria antes de publicar o repositorio

- **NO-GO para tornar `alpha-spark-scan` publico por enquanto.** O commit anterior a `14b8672` conserva `.env` com `MONGO_URI`, `JWT_SECRET`, `GMAIL_USER` e `GMAIL_PASS`. Um `.env.example` antigo tambem conservou credenciais de e-mail. Apagar no HEAD nao apaga o historico Git.
- Revogar/substituir a senha de app Gmail, usuario/senha MongoDB e segredo JWT em todos os ambientes que os usam; invalidar sessoes emitidas com o segredo antigo e verificar acessos. Nunca registrar os valores nos documentos de auditoria.
- Antes de qualquer publicacao, auditar todos os branches, tags e historico com scanner de segredos, revisar arquivos gerados e dados pessoais e publicar a partir de uma arvore/historico limpos. O repositorio atual inclui caches de mercado grandes e relatorios gerados; `.gitignore` nao remove arquivos ja rastreados.
- No HEAD, `.env.example` continha um JWT fixo e `backend/scratch/test_send_email.js` imprimia `GMAIL_PASS`. Removidos nesta PR. Foram removidos os segredos padrao do codigo legado e `rejectUnauthorized: false` nos fluxos de e-mail revisados.
- `src/lib/firebase.ts` e `android/app/google-services.json` incluem a chave de cliente Firebase. Esta chave de identificacao e publica por desenho quando restrita aos servicos adequados; revisar restricoes da chave, regras Firebase e App Check no console antes da publicacao.
- Esta revisao do HEAD e dos caminhos historicos identificados **nao equivale a uma auditoria exaustiva de todos os commits, branches, arquivos ou ambientes**. O `main` observado teve ultimo push em 2026-09-02; confirmar qual branch representa o Andros atual.
