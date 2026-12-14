#!/usr/bin/env python3
from pathlib import Path


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f'{label}: esperado 1 alvo, encontrado {count}')
    return text.replace(old, new, 1)


indicators = Path('backend/src/services/analysis/indicators.js')
indicator_text = indicators.read_text(encoding='utf-8')

indicator_text = replace_once(
    indicator_text,
    "  const getRSIValue = (g, l) => (l === 0 ? 100 : 100 - 100 / (1 + g / l));",
    """  const getRSIValue = (g, l) => {
    if (g === 0 && l === 0) return 50;
    if (l === 0) return 100;
    if (g === 0) return 0;
    return 100 - 100 / (1 + g / l);
  };""",
    'RSI flat neutral',
)

old_adx = """  const dxValues = [];
  for (let i = period; i < tr.length; i++) {
    if (i > period) {
      atr14 = atr14 - (atr14 / period) + tr[i];
      pDM14 = pDM14 - (pDM14 / period) + pDMs[i];
      nDM14 = nDM14 - (nDM14 / period) + nDMs[i];
    }
    const pDI = atr14 > 0 ? (pDM14 / atr14) * 100 : 0;
    const nDI = atr14 > 0 ? (nDM14 / atr14) * 100 : 0;
    const diSum = pDI + nDI;
    dxValues.push(diSum > 0 ? (Math.abs(pDI - nDI) / diSum) * 100 : 0);
  }"""

new_adx = """  const dxValues = [];
  const pushDx = () => {
    const pDI = atr14 > 0 ? (pDM14 / atr14) * 100 : 0;
    const nDI = atr14 > 0 ? (nDM14 / atr14) * 100 : 0;
    const diSum = pDI + nDI;
    dxValues.push(diSum > 0 ? (Math.abs(pDI - nDI) / diSum) * 100 : 0);
  };

  pushDx();
  for (let i = period; i < tr.length; i++) {
    atr14 = atr14 - (atr14 / period) + tr[i];
    pDM14 = pDM14 - (pDM14 / period) + pDMs[i];
    nDM14 = nDM14 - (nDM14 / period) + nDMs[i];
    pushDx();
  }"""

indicator_text = replace_once(indicator_text, old_adx, new_adx, 'ADX Wilder seed/update')
indicators.write_text(indicator_text, encoding='utf-8')

replay = Path('backend/src/backtest/liveReplayEngine.js')
replay_text = replay.read_text(encoding='utf-8')

replay_text = replace_once(
    replay_text,
    '  const derivatives = buildDerivativeProxy(closed5m);',
    "  const derivatives = { available: false, fundingRate: null, openInterest: null, openInterestUsd: null, oiHistory: [], orderFlow: { available: false }, replayProxy: false };",
    'desativar derivativos sinteticos',
)

replay_text = replace_once(
    replay_text,
    "      klines1w: rawByTimeframe['1d'],",
    "      klines1w: [],",
    'remover falso semanal derivado de 1D',
)

replay_text = replace_once(
    replay_text,
    "    const firstDetectionTime = new Map();\n    const lastSeenTime = new Map();",
    "    const firstDetectionTime = new Map();\n    const lastSeenTime = new Map();\n    const previousPlans = new Map();",
    'mapa de estado anterior do watcher',
)

replay_text = replace_once(
    replay_text,
    '        const plan = buildExecutionWatcherDecision(analysis, null, mode.watcherOptions);',
    """        const planKey = `${mode.key}:${displaySymbol}`;
        const previousPlan = previousPlans.get(planKey) || null;
        const plan = buildExecutionWatcherDecision(analysis, previousPlan, mode.watcherOptions);
        if (plan.state === 'INVALIDATED') previousPlans.delete(planKey);
        else previousPlans.set(planKey, plan);""",
    'preservar estado do watcher',
)

replay.write_text(replay_text, encoding='utf-8')

print('Integrity patch aplicado somente no checkout efemero da pesquisa.')
