// Shared executor readiness checks; never grants execution authority by itself.
export function evaluateNexusEntryReadiness({ signal, executionMode, scoutReady, scoutPlan, hardScoutBlocker, finalAuthority, isManual }) {
  const blockers=signal.executionBlockers || [];
  const mathematical=signal.tradeStrategy?.tpSource==='Mathematical RR 3:1' && signal.tradeStrategy?.hasStructuralTarget!==true;
  const flexible=executionMode==='SCOUT' && (scoutPlan?.allowMathematicalTarget===true || String(scoutPlan?.tier || '').toUpperCase()==='MICRO');
  if(!isManual && !finalAuthority.allowed) return {error:'SIGNAL_NOT_EXECUTABLE',reason:finalAuthority.reason};
  const fullReady=signal.isExecutable===true && signal.signalStage==='EXECUTABLE' && !mathematical && blockers.length===0;
  const scoutExecutable=executionMode==='SCOUT' && scoutReady && (!mathematical || flexible) && !hardScoutBlocker;
  if(!isManual && executionMode==='FULL' && !fullReady) return {error:'SIGNAL_NOT_EXECUTABLE',reason:blockers[0] || (mathematical?'MATHEMATICAL_TP_NOT_EXECUTABLE':'SIGNAL_NOT_EXECUTABLE')};
  if(!isManual && executionMode==='SCOUT' && !scoutExecutable) return {error:'SCOUT_NOT_READY',reason:hardScoutBlocker || (mathematical?'MATHEMATICAL_TP_NOT_EXECUTABLE':'SCOUT_NOT_READY')};
  return null;
}
