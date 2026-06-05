# CEREBRO ALPHA SPARK

Este arquivo agora e historico.

A memoria oficial foi migrada para:

- `AGENTS.md`
- `docs/brain/README.md`
- `docs/brain/memoria_principal.md`
- `docs/brain/mapa_mental.md`

Antes de qualquer nova alteracao, leia `AGENTS.md` e `docs/brain/`.

---

Conteudo legado abaixo.

Este arquivo era a memoria operacional do projeto.

Regra obrigatoria:

1. Antes de qualquer nova alteracao, ler este arquivo.
2. Antes de mexer em modulo validado, confirmar se existe restricao registrada aqui.
3. Depois de qualquer alteracao relevante, registrar uma nova entrada no log abaixo.
4. Cada registro deve informar: data, objetivo, arquivos alterados, decisao tecnica, validacao feita, riscos restantes.
5. Nao usar este arquivo para substituir testes, logs ou auditorias. Ele serve para contexto e continuidade.

## Regras Fixas Atuais

- A conta admin pode manter Futures com LONG e SHORT.
- O publico deve operar somente Spot; short publico nao deve ser liberado.
- O executor Spot publico real ainda precisa de executor isolado por usuario antes de compra/venda real.
- A analise Hold/Fundamentalista ja foi validada pelo usuario; nao mexer nela sem pedido explicito.
- O modo TEST do Nexus automatico deve simular o funil real, mas nunca enviar ordem real.
- Mudancas em execucao, risco, stop, TP, monitor ou exchange devem ter teste ou validacao objetiva.

## Log de Atualizacoes

### 2026-06-05 - Nexus TEST automatico alinhado ao pipeline real paper

Objetivo:
- Avaliar se o modo TEST do Nexus funcionava como conta real.
- Corrigir divergencia em que o TEST automatico apenas logava a simulacao e retornava antes de criar trade.

Arquivos alterados:
- `backend/src/services/binanceExecutor.js`
- `backend/src/services/exchange/PaperExchangeAdapter.js`
- `backend/src/tests/binanceExecutor.test.js`

Decisao tecnica:
- O TEST automatico deixou de retornar `mode: simulation` antes do funil real.
- Agora ele passa por validacoes do executor, sizing, margem/leverage simulados, ordem paper, registro no banco e estado monitoravel.
- `PaperExchangeAdapter` ganhou facade `ccxt` paper com:
  - `fetchBalance`
  - `fetchPositions`
  - `fetchTicker`
  - `fetchOrderBook`
  - `amountToPrecision`
  - `priceToPrecision`
  - `setMarginMode`
  - `setLeverage`
- `binanceExecutor.reinit()` agora recarrega `ExchangeRegistry` para evitar modo REAL/TEST antigo em memoria.

Validacao feita:
- `node --check backend/src/services/binanceExecutor.js`
- `node --check backend/src/services/exchange/PaperExchangeAdapter.js`
- `node --test --test-name-pattern "TEST automatic" backend/src/tests/binanceExecutor.test.js`
- `npm.cmd run build`

Resultado:
- TEST automatico cria `Trade` com `mode: TEST`, `status: OPEN`, `orderState: PROTECTED_VIRTUAL`.
- Nenhuma ordem real e enviada em TEST.

Riscos restantes:
- TEST paper nao simula perfeitamente partial fill, rejeicao real da Binance, slippage real ou book real em condicao extrema.
- Analise manual em TEST ainda usa fluxo simulado proprio antigo.
- A suite completa `binanceExecutor.test.js` ainda tem falhas legadas ligadas a `ExchangeRegistry` nao inicializado em alguns testes antigos.
