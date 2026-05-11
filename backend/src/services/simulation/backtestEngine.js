import { BacktestEngineReal } from './BacktestEngineReal.js';

// Compatibility wrapper: the legacy engine imported a removed smartMoney.analyze()
// function and no longer represented the live Bebel engine. Existing scripts can
// keep importing BacktestEngine while using the production analysis pipeline.
export class BacktestEngine extends BacktestEngineReal {}
