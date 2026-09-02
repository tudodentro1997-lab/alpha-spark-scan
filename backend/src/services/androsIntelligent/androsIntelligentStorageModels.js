import { AndrosIntelligentAsset as mongoAsset } from '../../models/AndrosIntelligentAsset.js';
import { AndrosIntelligentCandle as mongoCandle } from '../../models/AndrosIntelligentCandle.js';
import { AndrosIntelligentSnapshot as mongoSnapshot } from '../../models/AndrosIntelligentSnapshot.js';
import { AndrosIntelligentObservation as mongoObservation } from '../../models/AndrosIntelligentObservation.js';
import { AndrosIntelligentOutcome as mongoOutcome } from '../../models/AndrosIntelligentOutcome.js';
import { AndrosIntelligentPattern as mongoPattern } from '../../models/AndrosIntelligentPattern.js';
import { AndrosIntelligentReport as mongoReport } from '../../models/AndrosIntelligentReport.js';
import { AndrosIntelligentTimeline as mongoTimeline } from '../../models/AndrosIntelligentTimeline.js';
import { AndrosIntelligentLearningStat as mongoLearningStat } from '../../models/AndrosIntelligentLearningStat.js';
import { AndrosIntelligentMarketStatePattern as mongoMarketStatePattern } from '../../models/AndrosIntelligentMarketStatePattern.js';
import { AndrosIntelligentPatternAggregate as mongoPatternAggregate } from '../../models/AndrosIntelligentPatternAggregate.js';
import { createAndrosIntelligentLocalModel, isAndrosIntelligentLocalStorageEnabled } from './androsIntelligentLocalStore.js';

const local = isAndrosIntelligentLocalStorageEnabled();

const localDefaults = Object.freeze({
  observations: {
    phase: 'during',
    status: 'open',
    outcomeId: null,
    expectedDirection: 'neutral',
    regime: 'unknown'
  },
  outcomes: {
    confirmed: false,
    failed: false,
    inconclusive: false,
    resolvedAt: () => new Date()
  },
  timelines: {
    status: 'pending_future',
    expectedDirection: 'neutral',
    windows: [],
    leadLag: [],
    learningAppliedAt: null
  }
});

const localModel = collectionName => createAndrosIntelligentLocalModel(collectionName, {
  defaults: localDefaults[collectionName] || {}
});

export const AndrosIntelligentAsset = local ? localModel('assets') : mongoAsset;
export const AndrosIntelligentCandle = local ? localModel('candles') : mongoCandle;
export const AndrosIntelligentSnapshot = local ? localModel('snapshots') : mongoSnapshot;
export const AndrosIntelligentObservation = local ? localModel('observations') : mongoObservation;
export const AndrosIntelligentOutcome = local ? localModel('outcomes') : mongoOutcome;
export const AndrosIntelligentPattern = local ? localModel('patterns') : mongoPattern;
export const AndrosIntelligentReport = local ? localModel('reports') : mongoReport;
export const AndrosIntelligentTimeline = local ? localModel('timelines') : mongoTimeline;
export const AndrosIntelligentLearningStat = local ? localModel('learning_stats') : mongoLearningStat;
export const AndrosIntelligentMarketStatePattern = local ? localModel('market_state_patterns') : mongoMarketStatePattern;
export const AndrosIntelligentPatternAggregate = local ? localModel('pattern_aggregates') : mongoPatternAggregate;
