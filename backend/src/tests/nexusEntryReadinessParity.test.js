import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateNexusEntryReadiness} from '../services/execution/nexusEntryReadiness.js';

// Baseline copied from the pre-extraction executor for behavioral comparison.
function baseline({signal,executionMode,scoutReady,scoutPlan,hardScoutBlocker,finalAuthority,isManual}) {
  const executionBlockers=signal.executionBlockers || [];
  const mathematical=signal.tradeStrategy?.tpSource==='Mathematical RR 3:1' && signal.tradeStrategy?.hasStructuralTarget!==true;
  const flexible=executionMode==='SCOUT' && (scoutPlan?.allowMathematicalTarget===true || String(scoutPlan?.tier || '').toUpperCase()==='MICRO');
  if(!isManual&&!finalAuthority.allowed)return {error:'SIGNAL_NOT_EXECUTABLE',reason:finalAuthority.reason};
  const fullReady=signal.isExecutable===true&&signal.signalStage==='EXECUTABLE'&&!mathematical&&executionBlockers.length===0;
  const scoutExecutable=executionMode==='SCOUT'&&scoutReady&&(!mathematical||flexible)&&!hardScoutBlocker;
  if(!isManual&&executionMode==='FULL'&&!fullReady)return {error:'SIGNAL_NOT_EXECUTABLE',reason:executionBlockers[0]||(mathematical?'MATHEMATICAL_TP_NOT_EXECUTABLE':'SIGNAL_NOT_EXECUTABLE')};
  if(!isManual&&executionMode==='SCOUT'&&!scoutExecutable)return {error:'SCOUT_NOT_READY',reason:hardScoutBlocker||(mathematical?'MATHEMATICAL_TP_NOT_EXECUTABLE':'SCOUT_NOT_READY')};
  return null;
}
test('shared readiness preserves baseline across directional gate combinations',()=>{
  let count=0;
  for(const executionMode of ['FULL','SCOUT']) for(const isManual of [true,false]) for(const allowed of [true,false])
    for(const executable of [true,false]) for(const stage of ['EXECUTABLE','BLOCKED']) for(const blockers of [[],['DATA_BLOCK']])
      for(const math of [true,false]) for(const scoutReady of [true,false]) for(const flexible of [true,false]) for(const hard of [null,'RISK_GUARD']) {
        const input={signal:{isExecutable:executable,signalStage:stage,executionBlockers:blockers,tradeStrategy:math?{tpSource:'Mathematical RR 3:1'}:{}},
          executionMode,isManual,finalAuthority:{allowed,reason:'FINAL_BLOCK'},scoutReady,scoutPlan:flexible?{tier:'MICRO'}:null,hardScoutBlocker:hard};
        assert.deepEqual(evaluateNexusEntryReadiness(input),baseline(input));count++;
      }
  assert.equal(count,1024);
});
