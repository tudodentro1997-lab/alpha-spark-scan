# Play Billing

Nota especifica para Google Play Billing, assinaturas Android e validacao server-side.

## Estado atual

- Play Billing real ainda nao esta liberado.
- Compra Android deve ser validada no backend antes de conceder plano/creditos.
- Web/Stripe e Android/Play Billing devem ficar separados.

## Requisitos antes do publico

- Produtos criados no Play Console.
- Plugin nativo ou provedor confiavel.
- Endpoint backend para validar purchase token.
- Restore purchases.
- Logs de fraude/duplicidade.
- Politica de privacidade e termos.

## Links

- [[planos_e_creditos]]
- [[infraestrutura]]
- [[seguranca]]
- [[testes_pre_lancamento]]
