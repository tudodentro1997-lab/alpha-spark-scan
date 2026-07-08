# Relatorio de auditoria - Analise Manual Andros: direcao vs timing

Data: 2026-07-08

## Objetivo

Auditar a Analise Manual do Andros para corrigir o caso em que o motor acerta a direcao provavel, mas apresenta LONG/SHORT como se a entrada estivesse liberada mesmo com movimento ja esticado.

Caso motivador: XAUUSDT/XAUUSD marcou SHORT em 5m, 15m e 1h logo depois de queda forte. A leitura direcional podia estar correta, mas a venda imediata estava atrasada e deveria aparecer como WAIT_PULLBACK ou LATE_ENTRY_BLOCKED.

## Onde o problema estava

O problema era backend e frontend.

No backend, `backend/src/services/analysis/index.js` ja calculava `entryTiming`, `lateEntryResult`, `movementLifecycle` e `executionBlockers`, mas o estado principal ainda podia ficar como `ENTRY`/direcional quando havia bloqueio de timing.

No controller, `backend/src/controllers/marketController.js` montava o resumo multi-timeframe com:

```js
summary[tf] = analysis.rawSignal || analysis.signal || 'NO_TRADE';
```

Isso descartava bloqueadores, `entryTiming`, `validationPlan` e qualquer diferenca entre "direcao short" e "entrada short liberada".

No frontend, `src/components/CoinDetailView.tsx` priorizava `analysis.signal` nos cards de timeframe e calculava "pode entrar agora" por `isExecutable`, `signalStage === EXECUTABLE` ou action "Entrar", sem considerar um veredito manual explicito.

## Alteracoes feitas

### Backend

1. Criado `backend/src/services/analysis/manualEntryVerdict.js`.
2. Adicionado `manualEntryVerdict` no payload principal:

```js
{
  direction,
  entryNow,
  status,
  reason,
  nextAction,
  idealPullbackZone,
  invalidationPrice,
  triggerPrice,
  riskWarning
}
```

3. A Analise Manual agora usa `effectiveIsExecutable`, bloqueando entrada quando houver:

- `entryTiming.blocked === true`
- `lateEntryResult.blocked === true`
- `movementLifecycle.blocksChase === true`
- `preMovePhase === EXHAUSTION`
- `ENTRY_TOO_LATE_WAIT_PULLBACK`
- `ENTRY_NEEDS_PULLBACK_OR_VWAP_HOLD`
- `LATE_ENTRY_SEVERE_RISK_EXCEEDED`
- `LATE_ENTRY_SEVERE_ATR_EXCEEDED`
- `IGNITION_LATE_RISK_WAIT_PULLBACK`
- `BLOCK_CHASE_EXHAUSTION`

4. Adicionados estados claros para timing manual:

- `ENTRY_RELEASED`
- `WAIT_PULLBACK`
- `LATE_ENTRY_BLOCKED`
- `SCOUT_ONLY`
- `DIRECTION_ONLY`

5. O resumo multi-timeframe agora e estruturado:

```js
{
  direction,
  displaySignal,
  entryStatus,
  stage,
  opportunityState,
  isExecutable,
  blocked,
  blockers,
  waitReason,
  nextAction
}
```

### Frontend

1. Os cards de timeframe agora preferem `summary[tf]` estruturado ou `manualEntryVerdict`.
2. O texto visual diferencia:

- LONG/SHORT liberado
- LONG/SHORT WAIT
- LONG/SHORT SCOUT
- NO_TRADE

3. A decisao "entrada agora" agora respeita `manualEntryVerdict.entryNow`.
4. O texto principal pode exibir:

```text
Direcao: SHORT. Entrada agora: bloqueada. Preco ja andou demais; aguardar pullback ou reteste.
```

## Como o sistema deve exibir

Quando houver direcao, mas timing ruim:

```text
Direcao: Short.
Entrada agora: NAO LIBERADA.
Motivo: movimento ja esticado.
Proxima acao: aguardar pullback/reteste e candle de rejeicao.
```

Quando houver entrada valida:

```text
Direcao: Short.
Entrada agora: liberada.
Plano: validar zona, stop e alvo antes da ordem.
```

Quando o HTF estiver contra ou o risco pedir reducao:

```text
Direcao: Short.
Entrada agora: apenas scout pequeno ou aguardar confirmacao.
```

## Testes criados

Arquivo: `backend/src/tests/manualEntryVerdict.test.js`

Cobertura:

1. SHORT depois de queda forte retorna `WAIT_PULLBACK`, nao entrada liberada.
2. SHORT em pullback rejeitando resistencia pode retornar `ENTRY_RELEASED`.
3. LONG depois de alta forte bloqueia chasing com `LATE_ENTRY_BLOCKED`.
4. Direcao com timeframe maior contra pode virar `SCOUT_ONLY`.
5. Score alto nao transforma timing ruim em `ENTRY_RELEASED`.

## Validacao executada

Comandos executados:

```powershell
node --check backend\src\services\analysis\manualEntryVerdict.js
node --check backend\src\services\analysis\index.js
node --check backend\src\controllers\marketController.js
node --test backend\src\tests\manualEntryVerdict.test.js
node --test backend\src\tests\nexusAgents.test.js
npm.cmd run build
```

Resultado:

- `manualEntryVerdict.test.js`: 5/5 passando.
- `nexusAgents.test.js`: 21/21 passando.
- Build Vite: concluido com sucesso.

Observacao: o build manteve apenas warnings existentes de tamanho de chunks e Browserslist desatualizado.

## Risco reduzido

Antes, a aba multi-timeframe podia mostrar apenas `Short` logo apos uma queda forte. Agora o payload e a UI conseguem representar:

- direcao provavel: SHORT;
- entrada agora: nao liberada;
- motivo: venda atrasada/movimento esticado;
- proxima condicao: pullback/reteste/rejeicao;
- zona ideal de pullback quando houver EMA ou gatilho disponivel;
- invalidacao e trigger quando o plano fornecer esses niveis.

## O que ficou proposto

1. Exibir `idealPullbackZone` em bloco proprio na UI, com preco de `from/to`.
2. Criar fixture de integracao completa para XAU com candles reais do caso.
3. Melhorar a copy visual para diferenciar `WAIT_PULLBACK` de `LATE_ENTRY_BLOCKED` nos cards compactos.
4. Adicionar validacao end-to-end do payload multi-timeframe no controller.

