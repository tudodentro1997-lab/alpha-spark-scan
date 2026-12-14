# Checklist de Liberação — Andros

Marque somente com evidência anexada: teste, log, screenshot, hash ou relatório.

## P0 obrigatório

- [ ] WebSocket rejeita assinatura anônima de `scans` e canais privados.
- [ ] WebSocket não recebe JWT por query string.
- [ ] `SCAN_RESULT` completo não é transmitido em canal compartilhado.
- [ ] Radar usa índice único `{symbol, marketType}` e migração foi executada.
- [ ] Todas as consultas Radar usam símbolo + mercado.
- [ ] Nexus Agents com `operational=false` não alteram Radar, score, fila ou execução.
- [ ] Manual, Automático e Nexus usam um `ExecutionVerdict` final único.
- [ ] Automático não chama executor sem Trigger Engine aprovado.
- [ ] ADX `WILDER_V2` está na branch de produto com vetores de referência aprovados.
- [ ] Stripe rebaixa/bloqueia benefícios em estados não elegíveis.
- [ ] Débito e desbloqueio são idempotentes e possuem estorno garantido.
- [ ] Pendências de desbloqueio têm recuperação automática.
- [ ] Bot real está desabilitado por padrão e possui preflight fail-closed.

## Segurança e autenticação

- [ ] Logout envia bearer token e invalida `tokenVersion`.
- [ ] OTP usa `crypto.randomInt`, hash, tentativas e consumo único.
- [ ] Nodemailer valida TLS.
- [ ] CSP não usa `unsafe-eval` em produção.
- [ ] Variáveis críticas de produção falham no boot quando ausentes.
- [ ] `ADMIN_EMAIL` não possui fallback em produção.
- [ ] Erros 500 não revelam mensagem interna.
- [ ] `/api/*` desconhecida retorna JSON 404.
- [ ] Readiness público não revela host/nome do banco.

## Créditos e pagamentos

- [ ] Checkout Stripe testado com usuário correto e sessão de terceiro.
- [ ] Webhook repetido não duplica plano ou créditos.
- [ ] `past_due`, `unpaid`, cancelamento e recuperação foram testados.
- [ ] Falha após débito gera estorno exatamente uma vez.
- [ ] Corrida de dois desbloqueios simultâneos foi testada.
- [ ] Regra de acúmulo diário foi aprovada comercialmente.

## Qualidade operacional

- [ ] `npm ci` aprovado em checkout limpo.
- [ ] `npm test` aprovado.
- [ ] `npm run lint` aprovado.
- [ ] `npm run build` aprovado.
- [ ] Login, Google, OTP, reset e logout testados no frontend real.
- [ ] Manual testado em Spot/Futures e todos os timeframes.
- [ ] Automático testado sem execução real.
- [ ] Radar testado com Spot e Futures do mesmo ativo simultaneamente.
- [ ] Cache, timeout, rate limit e indisponibilidade de exchange testados.
- [ ] Android/Capacitor usa URL de API e WebSocket corretas.

## Produto e jurídico

- [ ] Termos de uso publicados.
- [ ] Política de privacidade publicada.
- [ ] Aviso claro: análise não é garantia nem recomendação financeira personalizada.
- [ ] Processo de suporte, estorno e exclusão de conta definido.
- [ ] Tela informa origem, atualização e indisponibilidade dos dados.

## Veredito

- [ ] Todos os P0 fechados.
- [ ] Zero regressões críticas.
- [ ] Evidências anexadas ao PR de lançamento.
- [ ] Execução real permanece fora do lançamento público inicial.
