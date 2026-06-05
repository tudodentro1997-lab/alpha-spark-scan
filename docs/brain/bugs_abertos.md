# Bugs Abertos

Modelo para novo bug:

```md
## AAAA-MM-DD - Titulo

Severidade: CRITICO | ALTO | MEDIO | BAIXO
Status: ABERTO
Modulo:
Arquivo(s):
Descricao:
Impacto:
Como reproduzir:
Evidencia:
Plano de correcao:
Links:
- nome_da_nota_relacionada
```

## Lista Atual

### 2026-06-05 - Suite completa do binanceExecutor possui falhas legadas de registry em testes antigos

Severidade: MEDIO
Status: ABERTO
Modulo: Nexus / Testes
Arquivo(s): `backend/src/tests/binanceExecutor.test.js`, `backend/src/services/exchange/ExchangeRegistry.js`
Descricao: O teste especifico do TEST automatico passa, mas a suite completa do arquivo possui falhas antigas quando alguns testes legados dependem de registry nao inicializado.
Impacto: Pode dificultar validacao completa do executor.
Plano de correcao: Isolar mocks do ExchangeRegistry ou inicializar registry nos testes legados.
Links:
- [[regras_nexus]]
- [[backtest]]
