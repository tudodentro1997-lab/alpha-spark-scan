import test from 'node:test';
import assert from 'node:assert/strict';
import { createGateTestnetReadOnly } from '../services/exchange/gateTestnetReadOnly.js';

const key = 'fixture-key';
const secret = 'fixture-secret';
const makeResponse = (url, data, status = 200) => {
  const response = new Response(JSON.stringify(data), { status });
  Object.defineProperty(response, 'url', { value: url });
  return response;
};

function fake(responses, seen = []) {
  return async (url, options) => {
    seen.push({ url, options });
    const item = responses.shift();
    if (item instanceof Error) throw item;
    return makeResponse(item?.url ?? url, item?.body ?? [], item?.status ?? 200);
  };
}

test('exposure uses only three read-only Testnet requests', async () => {
  const seen = [];
  const client = createGateTestnetReadOnly({ apiKey:key, apiSecret:secret, fetchImpl:fake([{}, {}, {}], seen), now:() => 1700000000000 });
  assert.deepEqual(Object.keys(client), ['inspectExposure', 'findOrderByText', 'findFillsByOrder', 'findRecentBtcFills', 'readAccountHistory']);
  assert.deepEqual(await client.inspectExposure(), { environment:'GATE_TESTNET', positions:0, orders:0, conditionalOrders:0, paginationComplete:true, atomicSnapshot:false, executionPermission:'NOT_EVALUATED' });
  assert.equal(seen.length, 3);
  for (const {url, options} of seen) {
    assert.ok(url.startsWith('https://api-testnet.gateapi.io/api/v4/futures/usdt/'));
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers.KEY, key);
    assert.match(options.headers.SIGN, /^[0-9a-f]{128}$/);
    assert.equal(options.headers.Timestamp, '1700000000');
  }
  assert.equal(seen[0].url, 'https://api-testnet.gateapi.io/api/v4/futures/usdt/positions?holding=true');
});

test('account history is bounded, fixed to Testnet and never itself authorizes trading',async()=>{
  const seen=[];
  const client=createGateTestnetReadOnly({apiKey:key,apiSecret:secret,fetchImpl:fake([{body:[{id:'1',type:'fee',change:'-0.1'}]}],seen),now:()=>1700000000000});
  const result=await client.readAccountHistory({from:1699990000,to:1700000000});
  assert.equal(result.records.length,1);assert.equal(result.paginationComplete,true);
  assert.equal(result.executionPermission,'NOT_EVALUATED');
  assert.equal(seen[0].url,'https://api-testnet.gateapi.io/api/v4/futures/usdt/account_book?from=1699990000&to=1700000000&limit=100&offset=0');
});

test('account history refuses invalid windows before network and marks full pages incomplete',async()=>{
  const seen=[];
  const client=createGateTestnetReadOnly({apiKey:key,apiSecret:secret,fetchImpl:fake([{body:Array.from({length:100},(_,i)=>({id:String(i+1)}))}],seen),now:()=>1700000000000});
  await assert.rejects(client.readAccountHistory({from:0,to:1700000000}),/TESTNET_HISTORY_RANGE_INVALID/);
  await assert.rejects(client.readAccountHistory({from:1700000000,to:1700000001}),/TESTNET_HISTORY_RANGE_INVALID/);
  assert.equal(seen.length,0);
  assert.equal((await client.readAccountHistory({from:1699990000,to:1700000000})).paginationComplete,false);
});

for (const options of [ {}, {apiKey:key}, {apiSecret:secret}, {apiKey:' ', apiSecret:secret}, {apiKey:key, apiSecret:'\n'} ]) {
  test('missing credentials fail before any request', () => {
    assert.throws(() => createGateTestnetReadOnly(options), /TESTNET_CREDENTIALS_REQUIRED/);
  });
}

test('counts positions and open orders without returning private payloads', async () => {
  const client = createGateTestnetReadOnly({apiKey:key, apiSecret:secret, fetchImpl:fake([{body:[{contract:'BTC_USDT', size:'1', private:'hidden'}]}, {body:[{id:123}]}, {body:[{id:456}]}])});
  const result = await client.inspectExposure();
  assert.equal(result.positions, 1);
  assert.equal(result.orders, 1);
  assert.equal(result.conditionalOrders, 1);
  assert.equal(JSON.stringify(result).includes('hidden'), false);
});

test('a full page is explicitly incomplete', async () => {
  const client = createGateTestnetReadOnly({apiKey:key, apiSecret:secret, fetchImpl:fake([{}, {body:Array(100).fill({})}, {}])});
  assert.equal((await client.inspectExposure()).paginationComplete, false);
});

test('HTTP errors stop the sequence', async () => {
  const seen = [];
  const client = createGateTestnetReadOnly({apiKey:key, apiSecret:secret, fetchImpl:fake([{status:403, body:{label:'FORBIDDEN'}}], seen)});
  await assert.rejects(client.inspectExposure(), /TESTNET_READ_FAILED/);
  assert.equal(seen.length, 1);
});

test('network errors do not leak details or retry', async () => {
  const seen = [];
  const client = createGateTestnetReadOnly({apiKey:key, apiSecret:secret, fetchImpl:fake([new Error('sensitive')], seen)});
  await assert.rejects(client.inspectExposure(), e => e.message === 'TESTNET_READ_FAILED');
  assert.equal(seen.length, 1);
});

test('unexpected response origin is rejected', async () => {
  const client = createGateTestnetReadOnly({apiKey:key, apiSecret:secret, fetchImpl:fake([{url:'https://api.gateio.ws/api/v4/futures/usdt/positions?holding=true'}])});
  await assert.rejects(client.inspectExposure(), /TESTNET_RESPONSE_ORIGIN_INVALID/);
});

test('non-array payload cannot be interpreted as zero exposure', async () => {
  const client = createGateTestnetReadOnly({apiKey:key, apiSecret:secret, fetchImpl:fake([{body:{}}])});
  await assert.rejects(client.inspectExposure(), /TESTNET_INVALID_RESPONSE/);
});

test('missing body is rejected', async () => {
  const client = createGateTestnetReadOnly({apiKey:key, apiSecret:secret, fetchImpl:async url => ({ok:true, url, body:null})});
  await assert.rejects(client.inspectExposure(), /TESTNET_INVALID_RESPONSE/);
});

test('oversized body is rejected', async () => {
  const client = createGateTestnetReadOnly({apiKey:key, apiSecret:secret, fetchImpl:fake([{body:['x'.repeat(131073)]}])});
  await assert.rejects(client.inspectExposure(), /TESTNET_INVALID_RESPONSE/);
});

test('invalid time does not send a request', async () => {
  const seen = [];
  const client = createGateTestnetReadOnly({apiKey:key, apiSecret:secret, fetchImpl:fake([], seen), now:() => NaN});
  await assert.rejects(client.inspectExposure(), /TESTNET_INVALID_TIME/);
  assert.equal(seen.length, 0);
});

const lookupText = `t-${'a'.repeat(28)}`;
test('lookup validates Gate text, contract and identity without inferring fills', async () => {
  const seen = [];
  const client = createGateTestnetReadOnly({apiKey:key, apiSecret:secret, fetchImpl:fake([{body:{id_string:'9007199254740999', text:lookupText, contract:'BTC_USDT', status:'finished', left:'0'}}], seen)});
  const result = await client.findOrderByText({text:lookupText,contract:'BTC_USDT'});
  assert.deepEqual(result,{state:'FOUND',id:'9007199254740999',text:lookupText,contract:'BTC_USDT',orderStatus:'finished',executionPermission:'NOT_EVALUATED'});
  assert.equal(seen[0].options.method,'GET');
  assert.equal(seen[0].url,`https://api-testnet.gateapi.io/api/v4/futures/usdt/orders/${lookupText}`);
});
test('lookup preserves a string order ID without numeric conversion', async () => {
  const client=createGateTestnetReadOnly({apiKey:key,apiSecret:secret,fetchImpl:fake([{body:{id:'9007199254740999',text:lookupText,contract:'BTC_USDT',status:'open'}}])});
  assert.equal((await client.findOrderByText({text:lookupText,contract:'BTC_USDT'})).id,'9007199254740999');
});
for (const body of [
  {id:123,text:'t-wrong',contract:'BTC_USDT',status:'open'},
  {id:123,text:lookupText,contract:'ETH_USDT',status:'open'},
  {id_string:'0',text:lookupText,contract:'BTC_USDT',status:'open'},
  {id:123,text:lookupText,contract:'BTC_USDT',status:'unknown'},
  []
]) {
  test('inconsistent lookup never confirms an order', async () => {
    const client = createGateTestnetReadOnly({apiKey:key,apiSecret:secret,fetchImpl:fake([{body}])});
    assert.equal((await client.findOrderByText({text:lookupText,contract:'BTC_USDT'})).state,'UNKNOWN');
  });
}
test('404 and network failure remain ambiguous and never trigger a retry', async () => {
  for (const entry of [{status:404,body:{}}, new Error('timeout')]) {
    const seen=[];
    const client=createGateTestnetReadOnly({apiKey:key,apiSecret:secret,fetchImpl:fake([entry],seen)});
    assert.deepEqual(await client.findOrderByText({text:lookupText,contract:'BTC_USDT'}),{state:'UNKNOWN',reason:'ORDER_NOT_CONFIRMED'});
    assert.equal(seen.length,1);
  }
});
test('lookup rejects unsafe paths before any request', async () => {
  const seen=[];
  const client=createGateTestnetReadOnly({apiKey:key,apiSecret:secret,fetchImpl:fake([],seen)});
  await assert.rejects(client.findOrderByText({text:'../orders',contract:'BTC_USDT'}),/TESTNET_ORDER_ID_INVALID/);
  await assert.rejects(client.findOrderByText({text:lookupText,contract:'../../prod'}),/TESTNET_ORDER_ID_INVALID/);
  assert.equal(seen.length,0);
});
test('lookup keeps an int64 order ID exact from the response source',async()=>{
  const fetchImpl=async url=>{const r=new Response(`{"id":9007199254740993,"text":"${lookupText}","contract":"BTC_USDT","status":"open"}`);Object.defineProperty(r,'url',{value:url});return r;};
  const client=createGateTestnetReadOnly({apiKey:key,apiSecret:secret,fetchImpl});
  assert.equal((await client.findOrderByText({text:lookupText,contract:'BTC_USDT'})).id,'9007199254740993');
});
test('fill lookup is a fixed authenticated Testnet GET for an exact numeric order ID',async()=>{
  const seen=[];const client=createGateTestnetReadOnly({apiKey:key,apiSecret:secret,fetchImpl:fake([{body:[]}],seen)});
  assert.deepEqual(await client.findFillsByOrder({orderId:'123'}),[]);
  assert.equal(seen[0].url,'https://api-testnet.gateapi.io/api/v4/futures/usdt/my_trades?contract=BTC_USDT&order=123&limit=100');
  assert.equal(seen[0].options.method,'GET');
  await assert.rejects(client.findFillsByOrder({orderId:'123&foo=bar'}),/TESTNET_ORDER_ID_INVALID/);
  assert.equal(seen.length,1);
});
test('recent BTC fills use the fixed Testnet endpoint',async()=>{
  const seen=[];const client=createGateTestnetReadOnly({apiKey:key,apiSecret:secret,fetchImpl:fake([{body:[]}],seen)});
  assert.deepEqual(await client.findRecentBtcFills(),[]);
  assert.equal(seen[0].url,'https://api-testnet.gateapi.io/api/v4/futures/usdt/my_trades?contract=BTC_USDT&limit=100');
});
