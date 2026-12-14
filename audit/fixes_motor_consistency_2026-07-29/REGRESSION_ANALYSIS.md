# Analise de regressao

## Riscos mitigados

- Shadow nao transforma `NO_TRADE` em direcao.
- Plano anterior nao sobrevive por simples ausencia de direcao atual.
- Spot/Futures/exchanges nao compartilham identidade e cooldown.
- Feed antigo deixa de parecer executavel.
- Candle fechado deixa de ser removido por posicao.

## Riscos restantes

- O novo indice exige migracao validada em Mongo isolado antes de deploy.
- A normalizacao temporal pode revelar diferencas historicas legitimas; comparar em shadow antes de recalibrar.
- Aliases de score permanecem para clientes antigos.
- Suites amplas possuem falhas anteriores que exigem triagem separada.
