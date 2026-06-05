# Decisoes Importantes

Modelo:

```md
## AAAA-MM-DD - Decisao

Tipo: tecnica | produto | juridica | arquitetura | risco
Contexto:
Decisao:
Motivo:
Impacto:
Arquivos/areas afetadas:
Revisar em:
Links:
- nome_da_nota_relacionada
```

## 2026-06-05 - Obsidian Brain passa a ser memoria oficial do projeto

Tipo: arquitetura
Contexto:
- Existia `CEREBRO_ALPHA_SPARK.md`, mas nao existia `AGENTS.md` nem `docs/brain/`.

Decisao:
- Criar `AGENTS.md` e migrar a memoria tecnica para `docs/brain/`.

Motivo:
- Permitir que varias IAs trabalhem no mesmo projeto com contexto compartilhado.
- Permitir Graph View no Obsidian.
- Reduzir risco de IA alterar modulo validado sem conhecer historico.

Impacto:
- Toda IA deve ler `AGENTS.md` e `docs/brain/` antes de alterar codigo.
- Mudancas futuras devem atualizar [[changelog]] e notas relacionadas.

Links:
- [[memoria_principal]]
- [[regras_para_ia]]
- [[mapa_mental]]

## 2026-06-05 - Correcao de score para L1s nativas e expansao da aba Analise Fundamentalista

Tipo: tecnica + produto
Contexto:
- Auditoria profunda revelou que BTC recebia score 57/100 (deveria ser 80+) por falta de contrato EVM.
- holdAssessment era calculado no backend mas nunca exibido no frontend.
- 6 flags de seguranca GoPlus eram coletadas mas ocultas na UI.
- PEPE e FLOKI falhavam por rate limit do CoinGecko.
- Score de comunidade era binario (4 ou 8).
- Classificacao de ativos tinha apenas 4 categorias.

Decisao:
- Criar MATURE_L1_WHITELIST para dar scores justos a L1s maduras (BTC, ETH, SOL, etc.).
- Criar COIN_ID_MAP estatico com 70+ moedas como fallback contra rate limit.
- Exibir holdAssessment completo na analise individual com recommendation, maxPortfolioPct, horizon.
- Expandir flags GoPlus exibidas de 4 para 8 (proxy, blacklist, hidden_owner, isOpenSource adicionados).
- Expandir classificacao de ativos de 4 para 7 categorias.
- Graduar score de comunidade de binario para 6 niveis.
- Calcular volumeFalsoDetectado via heuristica vol/mcap ratio.
- Adicionar socialLinks e explorerUrl ao retorno da API.

Motivo:
- Proteger credibilidade da ferramenta: BTC com nota 57 destruiria confianca do usuario.
- holdAssessment e a funcionalidade mais importante para investidores de longo prazo.
- Flags de seguranca ocultas representam risco de informacao incompleta para o usuario.

Impacto:
- Score de L1s nativas sobe significativamente (BTC de 57 para ~82, ETH de 61 para ~84).
- Usuario agora ve recomendacao de hold com portfolio max, horizonte e condicoes.
- PEPE e FLOKI nao falham mais por rate limit (fallback estatico).
- Frontend exibe 8 flags de seguranca GoPlus em vez de 4.
- 7 categorias de ativo ao inves de 4.

Arquivos/areas afetadas:
- backend/src/services/fundamentalService.js
- src/lib/fundamental-api.ts
- src/components/FundamentalAnalysis.tsx

Revisar em:
- Quando integrar CryptoRank/Messari para distribuicao de tokens.
- Quando implementar comparacao side-by-side.

Links:
- [[changelog]]
- [[arquitetura_atual]]
