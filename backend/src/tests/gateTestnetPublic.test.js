import test from 'node:test';
import assert from 'node:assert/strict';
import { createGateTestnetPublic } from '../services/exchange/gateTestnetPublic.js';

const url='https://api-testnet.gateapi.io/api/v4/futures/usdt/contracts/BTC_USDT';
const contract={name:'BTC_USDT',in_delisting:false,enable_decimal:false,order_size_min:'1',order_size_max:'1000000',quanto_multiplier:'0.0001',order_price_round:'0.1'};
const body=text=>new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode(text));controller.close();}});
const response=(payload=contract,extra={})=>({ok:true,status:200,url,headers:new Headers(),body:body(JSON.stringify(payload)),...extra});
const reader=payload=>createGateTestnetPublic({fetchImpl:async()=>response(payload)});

test('requests public contract only from fixed Testnet endpoint without credentials',async()=>{
  let request;
  const api=createGateTestnetPublic({fetchImpl:async (target,options)=>{request={target,options};return response();}});
  const result=await api.getContract('BTC_USDT');
  assert.equal(request.target,url); assert.equal(request.options.method,'GET');
  assert.equal(request.options.redirect,'error'); assert.equal(request.options.credentials,'omit');
  assert.deepEqual(request.options.headers,{'X-Gate-Size-Decimal':'1'});
  assert.equal(result.name,'BTC_USDT'); assert.equal(result.quantoMultiplier,'0.0001');
  assert.deepEqual(Object.keys(api),['getContract']);
});
for(const symbol of ['BTC/USDT','../BTC_USDT','BTC_USD','btc_USDT','BTC_USDT?x=1','']) test(`rejects invalid symbol ${symbol}`,async()=>{
  let calls=0; const api=createGateTestnetPublic({fetchImpl:async()=>{calls++;return response();}});
  await assert.rejects(()=>api.getContract(symbol),/INVALID_TESTNET_CONTRACT/); assert.equal(calls,0);
});
for(const [name,payload] of [
  ['wrong identity',{...contract,name:'ETH_USDT'}],
  ['missing delisting state',{...contract,in_delisting:null}],
  ['missing decimal state',{...contract,enable_decimal:null}],
  ['negative multiplier',{...contract,quanto_multiplier:'-1'}],
  ['invalid price precision',{...contract,order_price_round:'0'}],
  ['fractional minimum without decimal support',{...contract,order_size_min:'0.1'}],
  ['minimum larger than maximum',{...contract,order_size_min:'1000001'}]
]) test(`rejects ${name}`,async()=>assert.rejects(()=>reader(payload).getContract('BTC_USDT'),/INVALID_TESTNET_CONTRACT_DATA/));
test('recognizes delisting without treating it as trade permission',async()=>{
  const result=await reader({...contract,in_delisting:true}).getContract('BTC_USDT');
  assert.equal(result.inDelisting,true); assert.equal(result.executionPermission,'NOT_EVALUATED');
});
test('rejects redirect to another endpoint',async()=>{
  const api=createGateTestnetPublic({fetchImpl:async()=>response(contract,{url:'https://api.gateio.ws/api/v4/futures/usdt/contracts/BTC_USDT'})});
  await assert.rejects(()=>api.getContract('BTC_USDT'),/TESTNET_RESPONSE_ORIGIN_INVALID/);
});
test('rejects HTTP failure without falling back to live Gate',async()=>{
  const api=createGateTestnetPublic({fetchImpl:async()=>response(contract,{ok:false,status:503})});
  await assert.rejects(()=>api.getContract('BTC_USDT'),/TESTNET_PUBLIC_REQUEST_FAILED/);
});
test('rejects malformed JSON',async()=>{
  const api=createGateTestnetPublic({fetchImpl:async()=>response(contract,{body:body('{bad json')})});
  await assert.rejects(()=>api.getContract('BTC_USDT'),/INVALID_TESTNET_CONTRACT_DATA/);
});
test('rejects an oversized response body',async()=>{
  const api=createGateTestnetPublic({fetchImpl:async()=>response(contract,{body:body('x'.repeat(65537))})});
  await assert.rejects(()=>api.getContract('BTC_USDT'),/INVALID_TESTNET_CONTRACT_DATA/);
});
test('rejects an oversized declared body',async()=>{
  const api=createGateTestnetPublic({fetchImpl:async()=>response(contract,{headers:new Headers({'content-length':'999999999999999999999'})})});
  await assert.rejects(()=>api.getContract('BTC_USDT'),/INVALID_TESTNET_CONTRACT_DATA/);
});
test('accepts documented fractional contracts without numeric rounding',async()=>{
  const result=await reader({...contract,enable_decimal:true,order_size_min:'0.1',order_size_max:'1.5'}).getContract('BTC_USDT');
  assert.equal(result.minimumContracts,'0.1'); assert.equal(result.maximumContracts,'1.5');
});
