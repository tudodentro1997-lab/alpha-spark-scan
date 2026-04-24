import test from 'node:test';
import assert from 'node:assert';
import { 
  initTrade, 
  activateTrade, 
  applyBreakEven, 
  applyTrailing, 
  handlePartials, 
  checkExit, 
  updateTrade 
} from '../services/lifecycle/tradeLifecycle.js';

test('initTrade: valid trade', (t) => {
  const trade = initTrade({
    direction: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits: [105, 115, 130],
    tpSource: 'structural'
  });

  assert.strictEqual(trade.direction, 'LONG');
  assert.strictEqual(trade.state, 'WAITING');
  assert.strictEqual(trade.risk, 10);
  assert.strictEqual(trade.reward, 30);
  assert.strictEqual(trade.partialsExecuted.length, 3);
  assert.strictEqual(trade.partialsExecuted[0], false);
});

test('initTrade: invalid trade missing TP', (t) => {
  assert.throws(() => {
    initTrade({ direction: 'LONG', entry: 100, stopLoss: 90, takeProfits: [] });
  }, /takeProfits array cannot be empty/);
});

test('initTrade: invalid trade risk <= 0', (t) => {
  assert.throws(() => {
    initTrade({ direction: 'SHORT', entry: 100, stopLoss: 100, takeProfits: [90] });
  }, /Risk must be greater than 0/);
});

test('activateTrade: LONG activa quando price >= entry, e SHORT <= entry', (t) => {
  let longTrade = initTrade({ direction: 'LONG', entry: 100, stopLoss: 90, takeProfits: [110], tpSource: 'structural' });
  longTrade = activateTrade(longTrade, 99);
  assert.strictEqual(longTrade.state, 'WAITING', 'Não ativa LONG abaixo do entry');
  
  longTrade = activateTrade(longTrade, 100);
  assert.strictEqual(longTrade.state, 'ACTIVE', 'Ativa LONG no entry');

  let shortTrade = initTrade({ direction: 'SHORT', entry: 100, stopLoss: 110, takeProfits: [90], tpSource: 'structural' });
  shortTrade = activateTrade(shortTrade, 101);
  assert.strictEqual(shortTrade.state, 'WAITING', 'Não ativa SHORT acima do entry');

  shortTrade = activateTrade(shortTrade, 99);
  assert.strictEqual(shortTrade.state, 'ACTIVE', 'Ativa SHORT abaixo do entry');
});

test('applyBreakEven: Só move SL se o move favorável atingir o trigger', (t) => {
  let trade = initTrade({ direction: 'LONG', entry: 100, stopLoss: 90, takeProfits: [120], tpSource: 'structural' });
  trade = activateTrade(trade, 100);
  // Risk = 10. BreakEven = 1R = 110.
  
  trade = applyBreakEven(trade, 105);
  assert.strictEqual(trade.state, 'ACTIVE', 'Não ativa breakeven cedo demais');

  trade = applyBreakEven(trade, 110);
  assert.strictEqual(trade.state, 'PROTECTED');
  assert.strictEqual(trade.stopLoss, 100);
});

test('applyTrailing: Atualiza SL progressivamente', (t) => {
  let trade = initTrade({ direction: 'LONG', entry: 100, stopLoss: 90, takeProfits: [150], tpSource: 'structural' });
  trade = activateTrade(trade, 100);
  trade = applyBreakEven(trade, 110); // SL agora é 100, state = PROTECTED
  
  trade = applyTrailing(trade, { currentPrice: 115, newHigherLow: 105 });
  assert.strictEqual(trade.state, 'TRAILING');
  assert.strictEqual(trade.stopLoss, 105);

  trade = applyTrailing(trade, { currentPrice: 120, newHigherLow: 112 });
  assert.strictEqual(trade.state, 'TRAILING');
  assert.strictEqual(trade.stopLoss, 112, 'Atualiza SL consecutivamente');

  trade = applyTrailing(trade, { currentPrice: 115, newHigherLow: 108 });
  assert.strictEqual(trade.stopLoss, 112, 'Não diminui o SL no caso do LONG (apenas sobe)');
});

test('handlePartials: Dispara no R correto e não repete', (t) => {
  let trade = initTrade({ direction: 'LONG', entry: 100, stopLoss: 90, takeProfits: [140], tpSource: 'structural' });
  trade = activateTrade(trade, 100);
  // Risk = 10. partialLevels[0] = 0.5R = 105
  // partialLevels[1] = 1.5R = 115
  // partialLevels[2] = 3.0R = 130
  
  trade = handlePartials(trade, 105);
  assert.strictEqual(trade.partialsExecuted[0], true);
  assert.strictEqual(trade.partialsExecuted[1], false);

  trade = handlePartials(trade, 105); // Chama de novo
  assert.strictEqual(trade.logs.filter(l => l.includes('Partial hit')).length, 1, 'Log só aparece uma vez por parcial');

  trade = handlePartials(trade, 135);
  assert.strictEqual(trade.partialsExecuted[1], true);
  assert.strictEqual(trade.partialsExecuted[2], true);
});

test('checkExit: Stop loss finaliza o trade e TP final também', (t) => {
  let slTrade = initTrade({ direction: 'LONG', entry: 100, stopLoss: 90, takeProfits: [120], tpSource: 'structural' });
  slTrade = activateTrade(slTrade, 100);
  slTrade = checkExit(slTrade, 89);
  assert.strictEqual(slTrade.state, 'CLOSED');
  assert.ok(slTrade.logs[slTrade.logs.length-1].includes('Stop Loss atingido'));

  let tpTrade = initTrade({ direction: 'SHORT', entry: 100, stopLoss: 110, takeProfits: [90, 80], tpSource: 'structural' });
  tpTrade = activateTrade(tpTrade, 100);
  tpTrade = checkExit(tpTrade, 80);
  assert.strictEqual(tpTrade.state, 'CLOSED');
  assert.ok(tpTrade.logs[tpTrade.logs.length-1].includes('Take Profit final atingido'));
});

test('updateTrade: Funciona com objetos imutáveis mantendo histórico', (t) => {
  const originalTrade = initTrade({ direction: 'LONG', entry: 100, stopLoss: 90, takeProfits: [120], tpSource: 'structural' });
  
  const updated1 = updateTrade(originalTrade, { currentPrice: 100 });
  assert.strictEqual(originalTrade.state, 'WAITING', 'Mutação inibida no original');
  assert.strictEqual(updated1.state, 'ACTIVE', 'Novo objeto ativado');

  const updated2 = updateTrade(updated1, { currentPrice: 115, newHigherLow: 102 });
  // Passa pelo breakeven (110) e move para PROTECTED
  // Depois passa pelo trailing (102 > 100) e move para TRAILING
  // Depois passa pelo partial (105 e 115 atingidos)
  
  assert.strictEqual(updated2.state, 'TRAILING');
  assert.strictEqual(updated2.stopLoss, 102);
  assert.strictEqual(updated2.partialsExecuted[0], true);
  assert.strictEqual(updated2.partialsExecuted[1], true);
  assert.strictEqual(updated2.partialsExecuted[2], false); // 130 não atingido
});
