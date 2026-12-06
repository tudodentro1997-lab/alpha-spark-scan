import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateNexusEntryReadiness } from '../services/execution/nexusEntryReadiness.js';

const signal={isExecutable:true,signalStage:'EXECUTABLE',executionBlockers:[],tradeStrategy:{}};
const input={signal,executionMode:'FULL',scoutReady:false,scoutPlan:null,hardScoutBlocker:null,finalAuthority:{allowed:true},isManual:false};
test('released FULL remains allowed',()=>assert.equal(evaluateNexusEntryReadiness(input),null));
test('final authority rejection wins',()=>assert.deepEqual(evaluateNexusEntryReadiness({...input,finalAuthority:{allowed:false,reason:'FINAL_AUTHORITY_NOT_GRANTED'}}),{error:'SIGNAL_NOT_EXECUTABLE',reason:'FINAL_AUTHORITY_NOT_GRANTED'}));
test('FULL refuses non-executable signal',()=>assert.deepEqual(evaluateNexusEntryReadiness({...input,signal:{...signal,isExecutable:false}}),{error:'SIGNAL_NOT_EXECUTABLE',reason:'SIGNAL_NOT_EXECUTABLE'}));
test('FULL retains first blocker',()=>assert.equal(evaluateNexusEntryReadiness({...input,signal:{...signal,executionBlockers:['BLOCK_1','BLOCK_2']}}).reason,'BLOCK_1'));
test('FULL rejects purely mathematical target',()=>assert.equal(evaluateNexusEntryReadiness({...input,signal:{...signal,tradeStrategy:{tpSource:'Mathematical RR 3:1'}}}).reason,'MATHEMATICAL_TP_NOT_EXECUTABLE'));
test('SCOUT requires readiness',()=>assert.deepEqual(evaluateNexusEntryReadiness({...input,executionMode:'SCOUT'}),{error:'SCOUT_NOT_READY',reason:'SCOUT_NOT_READY'}));
test('SCOUT respects hard blocker',()=>assert.equal(evaluateNexusEntryReadiness({...input,executionMode:'SCOUT',scoutReady:true,hardScoutBlocker:'RISK_GUARD'}).reason,'RISK_GUARD'));
test('SCOUT flexible target must be explicit',()=>{
  const mathematical={...signal,tradeStrategy:{tpSource:'Mathematical RR 3:1'}};
  assert.equal(evaluateNexusEntryReadiness({...input,executionMode:'SCOUT',scoutReady:true,signal:mathematical}).reason,'MATHEMATICAL_TP_NOT_EXECUTABLE');
  assert.equal(evaluateNexusEntryReadiness({...input,executionMode:'SCOUT',scoutReady:true,signal:mathematical,scoutPlan:{tier:'MICRO'}}),null);
});
test('manual path keeps existing bypass',()=>assert.equal(evaluateNexusEntryReadiness({...input,isManual:true,finalAuthority:{allowed:false},signal:{...signal,isExecutable:false}}),null));
