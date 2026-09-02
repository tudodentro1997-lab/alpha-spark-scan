# Planos e Creditos

Nota de planos, assinatura e creditos.

## 2026-07-10 - Auditoria Andros - Centralização de Carteiras e Custos Dinâmicos

- Centralizada a lógica de inicialização de créditos na função `getOrCreateWallet` do `saasManager.js` que consome as quotas de `saasRules.js` eliminando valores hardcoded no fluxo de OTP/login.
- Removido bônus fixo de +7 no heartbeat diário de créditos do `schedulerService.js`.
- Refatorados os desbloqueios em `marketController.js` (`unlockAutoSignal`, `unlockOpportunity` e `unlockPatternHunterCard`) para lerem os custos dinamicamente de `FEATURE_COSTS` em `saasRules.js`.
- Adicionado controle de idempotência por header `X-Idempotency-Key` e estornos no evento HTTP `close` no `saasCreditMiddleware.js` para mitigar perda por request interrompido.

## 2026-06-25 - Preparacao Play Billing sem concessao falsa

- Criado `src/lib/billing.ts` como camada unica de checkout.
- Produtos preparados:
  - `nexus_plus_monthly`
  - `nexus_pro_monthly`
  - `nexus_credits_100`
  - `nexus_credits_300`
  - `nexus_credits_500`
  - `nexus_credits_1500`
- Web continua usando Stripe via `/stripe/create-checkout-session`.
- Android nativo agora bloqueia checkout real e informa que Google Play Billing ainda precisa ser ativado antes de liberar compra.
- `src/components/PricingModal.tsx` passou a usar `startBillingCheckout()` e nao chama Stripe diretamente no app Android nativo.
- `src/components/AuthModal.tsx` removeu a simulacao de upgrade ULTRA/localStorage.
- Downgrade FREE no modal visual foi desabilitado para nao chamar produto inexistente.

Risco restante antes de vender na Play Store:
- Criar os produtos/subscricoes no Google Play Console com os IDs acima.
- Instalar e configurar plugin de billing nativo ou RevenueCat.
- Criar endpoint backend de validacao de recibo/token de compra.
- Conceder plano/creditos somente apos recibo valido no backend.
- Implementar restore purchases.

Validacao:
- `npm.cmd run build`: aprovado.
- `npm.cmd test`: 296/296 aprovados.

Links:
- [[auth_login]]
- [[infraestrutura]]
- [[seguranca]]

## Branding Atual

- Creditos exibidos ao usuario passam a se chamar **Nexus Credits**.
- O painel comercial passa a usar **Nexus Plans** e **Nexus Radar**.
- As chaves internas de consumo e regras em `saasRules.js` podem permanecer tecnicas; a mudanca e de linguagem publica.

## Preços de Planos e Assinaturas (Mensal apenas)

| Plano | Valor Mensal | Crédito Inicial / Assinatura | Créditos Diários (Resets) |
| --- | :---: | :---: | :---: |
| FREE | Grátis | 65 | 7 |
| PLUS | R$ 29,90 | 130 | 26 |
| PRO | R$ 49,90 | 390 | 39 |

*Nota: Planos ULTRA, trimestrais e anuais foram removidos temporariamente por decisão do produto.*

## Regras

- Admin nao deve consumir creditos.
- Publico deve ver apenas recursos liberados para seu plano.
- Nao mostrar execucao real publica se ainda estiver em breve.
- Se um recurso custa creditos, isso precisa estar visivel na UI.
- O saldo exibido deve ser atualizado depois de cada recurso pago.
- Varredura publica deve usar a rota HTTP autenticada com `requireCredits`.
- O comando de varredura por WebSocket permanece exclusivo do admin.

## Acesso por Plano (Regras de UI)

| Recurso / Aba | FREE | PLUS | PRO | ADMIN |
| --- | :---: | :---: | :---: | :---: |
| Overview | ✅ | ✅ | ✅ | ✅ |
| Aba Sinais (busca manual + autoscan feed) | ✅* | ✅ | ✅ | ✅ |
| Sinais Automáticos (Autoscan feed) | 🔒 | ✅ | ✅ | ✅ |
| Live Pro | 🔒 | ✅ | ✅ | ✅ |
| Análise Institucional | 🔒 | ✅ | ✅ | ✅ |
| Nexus (Nexus Radar) | 🔒 | ⚠️** | ✅ | ✅ |
| ICO Scanner | 🔒 | 🔒 | ✅ | ✅ |
| Alpha News | ✅ | ✅ | ✅ | ✅ |

*FREE vê a aba Sinais mas o Autoscan exibe CTA de upgrade.
**PLUS tem acesso ao Nexus Radar e Feed (incluindo mercado de Futuros para evitar escassez) com limite de até 5 moedas no radar e 10 no feed; PRO tem acesso ilimitado ao Radar e 30 moedas no feed. Sub-abas de Controle/Histórico/Auditoria são exclusivas de Admin.

Implementação: `src/pages/Index.tsx` (gates por `user?.plano`) e `src/components/AutoSignalFeed.tsx` (`isFreePlan`).

## Custos atuais

| Recurso | Custo |
| --- | ---: |
| Analise grafica manual | 10 |
| Analise fundamentalista individual | 15 |
| Sinal por print | 15 |
| Varredura grafica global | 20 |
| Varredura fundamentalista de hold | 25 |
| Scanner de ICO | 30 |

Fonte de verdade do backend: `backend/src/config/saasRules.js`.
Espelho visual centralizado: `src/lib/feature-costs.ts`.

## Atualizacao de saldo

- `GET /api/auth/me` retorna o perfil e o saldo atual.
- `GET /api/auth/wallet` retorna plano, composicao do saldo, custos e historico recente da propria conta.
- `AuthContext.refreshProfile()` sincroniza o saldo apos uma acao paga.
- Admin recebe a indicacao `Incluido para admin` em vez de um custo enganoso.

## Interface Meu Plano

- Clicar no badge do plano abre `AccountPlanModal`.
- No desktop, clicar no saldo tambem abre o modal.
- O modal mostra plano atual, saldo do plano, creditos comprados, concessao diaria, custos e historico.
- O historico nunca pode retornar transacoes de outro usuario.
- Novas concessoes diarias sao registradas no ledger como `daily_grant`.
- Analise e varredura fundamentalista usam estorno automatico quando a rota termina com erro HTTP.
- Varredura fundamentalista com maioria das fontes indisponiveis retorna erro para nao cobrar por cobertura insuficiente.

Links:
- [[auth_login]]
- [[seguranca]]
- [[roadmap]]

## 2026-06-23 - Gate Backend Para Market Intelligence

- `PLAN_LIMITS` ganhou a chave `marketIntelligence`.
- FREE: bloqueado no backend.
- PLUS, PRO e ULTRA: liberado.
- Admin: liberado via bypass administrativo do `saasGate`.
- A rota `/api/market-intelligence/analyze` agora usa `requireSaasFeature('marketIntelligence')`.
- Esta mudanca alinha backend com a intencao da interface, evitando que usuario FREE chame a API diretamente.
- A rota ainda nao consome creditos; se virar recurso pago por uso, adicionar `requireCredits` com regra clara na UI.

Links:
- [[market_intelligence_engine]]
- [[seguranca]]
