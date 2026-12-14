#!/usr/bin/env python3
"""Reproduce the Andros V3 simulation-only adversarial validation.

This script never imports or modifies production engine files. It consumes the
15m and 1h exact-engine replay JSON artifacts produced by the historical audit.

Example:
  python andros_v3_reproduce.py \
    --replay-15m live_replay_15m.json \
    --replay-1h live_replay_1h.json \
    --output-dir audit_results/andros_setup_ideal_v3
"""
from __future__ import annotations

import argparse
import itertools
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy.stats import beta as beta_dist, spearmanr

SEED = 20260721
CAL_MONTHS = ["2026-01", "2026-02", "2026-03"]
VAL_MONTHS = ["2026-04", "2026-05"]
HOLD_MONTHS = ["2026-06"]


def nested(d: dict[str, Any] | None, path: list[str], default: Any = np.nan) -> Any:
    cur: Any = d
    for key in path:
        if not isinstance(cur, dict) or key not in cur:
            return default
        cur = cur[key]
    return cur


def flatten_trade(trade: dict[str, Any], decision_tf: str) -> dict[str, Any]:
    snapshot = trade.get("analysisSnapshot") or {}
    audit = trade.get("replayAudit") or snapshot.get("replayAudit") or {}
    indicators = audit.get("indicators") or {}
    summary = audit.get("analysisSummary") or snapshot.get("analysisSummary") or {}
    entry_ts = trade.get("entryTimestamp")
    exit_ts = trade.get("exitTimestamp")
    row: dict[str, Any] = {
        "id": trade.get("id"),
        "mode": trade.get("mode"),
        "decision_tf": decision_tf,
        "symbol": trade.get("symbol"),
        "side": trade.get("side"),
        "setup": trade.get("setup"),
        "entry_ts": entry_ts,
        "exit_ts": exit_ts,
        "entry_dt": pd.to_datetime(entry_ts, unit="ms", utc=True),
        "exit_dt": pd.to_datetime(exit_ts, unit="ms", utc=True),
        "score": snapshot.get("score", summary.get("score100", np.nan)),
        "resultR": trade.get("resultR"),
        "netPnl": trade.get("netPnl"),
        "closeReason": trade.get("closeReason"),
        "maxFavorableR": trade.get("maxFavorableR"),
        "maxAdverseR": trade.get("maxAdverseR"),
        "entryTimingPhase": summary.get("entryTimingPhase"),
        "regimeAction": summary.get("regimeAction"),
        "dominantRegime": summary.get("dominantRegime"),
        "earlyMove_phase": nested(summary, ["earlyMove", "phase"], "NO_EARLY_MOVE"),
        "fees": trade.get("fees", 0.0),
        "slippageCost": trade.get("slippageCost", 0.0),
        "entryPrice": trade.get("entryPrice"),
        "exitPrice": trade.get("exitPrice"),
        "riskDistance": trade.get("riskDistance"),
        "duration_hours": ((exit_ts - entry_ts) / 3_600_000) if entry_ts and exit_ts else np.nan,
    }
    for tf in ["5m", "15m", "1h", "4h", "1d"]:
        block = indicators.get(tf) or {}
        row[f"rsi_{tf}"] = block.get("rsi14", np.nan)
        row[f"adx_{tf}"] = nested(block, ["adx14", "value"])
        row[f"macd_hist_{tf}"] = nested(block, ["macd", "histogram"])
        row[f"atr_pct_{tf}"] = block.get("atrPct", np.nan)
        row[f"bb_width_{tf}"] = nested(block, ["bollinger", "bandwidth"])
        row[f"vol_ratio_{tf}"] = nested(block, ["volume", "ratio20"])
        row[f"ema_dist21_{tf}"] = nested(block, ["ema", "distanceFromEma21Pct"])
        row[f"vwap_dist_{tf}"] = nested(block, ["vwap", "distancePct"])
    return row


def load_replays(paths: list[Path]) -> pd.DataFrame:
    rows: list[dict[str, Any]] = []
    for path in paths:
        data = json.loads(path.read_text(encoding="utf-8"))
        tf = data["decisionTimeframe"]
        for mode in data["modes"]:
            for trade in mode["trades"]:
                rows.append(flatten_trade(trade, tf))
    df = pd.DataFrame(rows)
    keys = ["entry_dt", "symbol", "decision_tf", "side", "setup"]
    hunter_index = df[df["mode"].eq("hunter")].set_index(keys).index
    cons = df["mode"].eq("conservative")
    df.loc[cons, "exact_hunter"] = df.loc[cons].set_index(keys).index.isin(hunter_index)
    df["exact_hunter"] = df["exact_hunter"].fillna(False).astype(bool)
    df["month"] = df["entry_dt"].dt.to_period("M").astype(str)
    df["week"] = df["entry_dt"].dt.to_period("W-SUN").astype(str)
    df["dow"] = df["entry_dt"].dt.day_name()
    df["hour_utc"] = df["entry_dt"].dt.hour
    return df


def metrics(df: pd.DataFrame, column: str = "resultR", extra_cost: float = 0.0) -> dict[str, float]:
    if df.empty:
        return {"n": 0, "wins": 0, "losses": 0, "wr": 0.0, "pf": 0.0, "avgR": 0.0, "sumR": 0.0, "maxDD": 0.0}
    r = df[column].astype(float).to_numpy() - extra_cost
    gross_profit = r[r > 0].sum()
    gross_loss = -r[r < 0].sum()
    equity = np.cumsum(r)
    peak = np.maximum.accumulate(np.r_[0.0, equity])
    drawdown = peak[1:] - equity
    return {
        "n": int(len(r)),
        "wins": int((r > 0).sum()),
        "losses": int((r < 0).sum()),
        "wr": float((r > 0).mean() * 100),
        "pf": float(gross_profit / gross_loss) if gross_loss > 0 else (999.0 if gross_profit > 0 else 0.0),
        "avgR": float(r.mean()),
        "sumR": float(r.sum()),
        "maxDD": float(drawdown.max()) if len(drawdown) else 0.0,
    }


def portfolio_filter(
    frame: pd.DataFrame,
    max_open: int = 3,
    max_per_symbol: int = 1,
    max_trades_day: int = 5,
    cooldown_hours: int = 0,
    one_per_symbol_day: bool = False,
) -> pd.DataFrame:
    frame = frame.sort_values(["entry_dt", "symbol", "decision_tf"]).copy()
    open_positions: list[dict[str, Any]] = []
    day_counts: dict[Any, int] = {}
    symbol_day: set[tuple[Any, str]] = set()
    last_exit: dict[str, pd.Timestamp] = {}
    accepted: list[Any] = []
    for idx, row in frame.iterrows():
        now = row.entry_dt
        open_positions = [position for position in open_positions if position["exit_dt"] > now]
        day = now.date()
        reject = False
        if day_counts.get(day, 0) >= max_trades_day:
            reject = True
        elif sum(position["symbol"] == row.symbol for position in open_positions) >= max_per_symbol:
            reject = True
        elif len(open_positions) >= max_open:
            reject = True
        elif one_per_symbol_day and (day, row.symbol) in symbol_day:
            reject = True
        elif cooldown_hours and row.symbol in last_exit and now < last_exit[row.symbol] + pd.Timedelta(hours=cooldown_hours):
            reject = True
        if reject:
            continue
        accepted.append(idx)
        open_positions.append({"symbol": row.symbol, "exit_dt": row.exit_dt})
        day_counts[day] = day_counts.get(day, 0) + 1
        symbol_day.add((day, row.symbol))
        last_exit[row.symbol] = row.exit_dt
    return frame.loc[accepted].copy()


def momentum_flags(frame: pd.DataFrame, adx_threshold: float = 20, rsi_threshold: float = 50) -> pd.DataFrame:
    adx = frame["adx_15m"].ge(adx_threshold)
    rsi = np.where(frame.side.eq("LONG"), frame.rsi_1h.ge(rsi_threshold), frame.rsi_1h.le(100 - rsi_threshold))
    macd = np.where(frame.side.eq("LONG"), frame.macd_hist_1h.ge(0), frame.macd_hist_1h.le(0))
    return pd.DataFrame({"adx": adx, "rsi": np.asarray(rsi, dtype=bool), "macd": np.asarray(macd, dtype=bool)}, index=frame.index)


def v1_raw(df: pd.DataFrame) -> pd.DataFrame:
    universe = df[df["mode"].eq("conservative") & df["exact_hunter"]]
    pullback = universe.setup.eq("PULLBACK_SHORT") & universe.score.ge(62) & (
        universe.atr_pct_5m.le(0.30) | universe.bb_width_5m.le(0.60)
    )
    bullish = universe.setup.eq("BULLISH_CONTINUATION") & universe.score.ge(68) & (
        universe.atr_pct_5m.le(0.24) | universe.bb_width_5m.le(1.20)
    )
    return universe[pullback | bullish].copy()


def build_candidates(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    raw_v1 = v1_raw(df)
    v1 = portfolio_filter(raw_v1)
    flags = momentum_flags(raw_v1)
    raw_v2 = raw_v1[flags.sum(axis=1).ge(2)]
    v2 = portfolio_filter(raw_v2)
    universe = df[df["mode"].eq("conservative") & df["exact_hunter"]]
    raw_core = universe[
        universe.setup.eq("PULLBACK_SHORT")
        & universe.score.ge(63)
        & universe.atr_pct_5m.le(0.30)
        & universe.adx_15m.ge(20)
    ]
    core = portfolio_filter(raw_core)
    return v1, v2, core


def gate_ablation(raw_v1: pd.DataFrame) -> pd.DataFrame:
    flags = momentum_flags(raw_v1)
    variants = {
        "NONE": pd.Series(True, index=raw_v1.index),
        "ADX_ONLY": flags.adx,
        "RSI_ONLY": flags.rsi,
        "MACD_ONLY": flags.macd,
        "ANY_1_OF_3": flags.sum(axis=1).ge(1),
        "ANY_2_OF_3": flags.sum(axis=1).ge(2),
        "ALL_3_OF_3": flags.sum(axis=1).ge(3),
        "ADX_AND_RSI": flags.adx & flags.rsi,
        "ADX_AND_MACD": flags.adx & flags.macd,
        "RSI_AND_MACD": flags.rsi & flags.macd,
    }
    rows: list[dict[str, Any]] = []
    for name, mask in variants.items():
        candidate = portfolio_filter(raw_v1[mask])
        row = {"gate": name, **metrics(candidate)}
        for label, months in [("cal", CAL_MONTHS), ("val", VAL_MONTHS), ("hold", HOLD_MONTHS)]:
            result = metrics(candidate[candidate.month.isin(months)])
            row.update({f"{label}_{key}": result[key] for key in ["n", "wr", "pf", "avgR", "sumR"]})
        rows.append(row)
    return pd.DataFrame(rows)


def threshold_sensitivity(raw_v1: pd.DataFrame) -> pd.DataFrame:
    rows: list[dict[str, Any]] = []
    for adx in [15, 18, 20, 22, 25, 28, 30]:
        for rsi in [48, 50, 52, 55]:
            flags = momentum_flags(raw_v1, adx, rsi)
            for minimum in [1, 2, 3]:
                candidate = portfolio_filter(raw_v1[flags.sum(axis=1).ge(minimum)])
                result = metrics(candidate)
                cal = metrics(candidate[candidate.month.isin(CAL_MONTHS)])
                val = metrics(candidate[candidate.month.isin(VAL_MONTHS)])
                hold = metrics(candidate[candidate.month.isin(HOLD_MONTHS)])
                row = {
                    "adx_threshold": adx,
                    "rsi_direction_threshold": rsi,
                    "minimum_of_3": minimum,
                    **{f"all_{key}": result[key] for key in ["n", "wr", "pf", "avgR", "sumR", "maxDD"]},
                    **{f"cal_{key}": cal[key] for key in ["n", "pf", "avgR", "sumR"]},
                    **{f"val_{key}": val[key] for key in ["n", "pf", "avgR", "sumR"]},
                    **{f"hold_{key}": hold[key] for key in ["n", "pf", "avgR", "sumR"]},
                }
                row["robust"] = bool(
                    result["n"] >= 18
                    and result["pf"] >= 3
                    and cal["avgR"] > 0
                    and val["avgR"] > 0
                    and hold["n"] >= 3
                    and hold["avgR"] > 0
                    and result["maxDD"] <= 3
                )
                rows.append(row)
    return pd.DataFrame(rows)


def weekly_block_bootstrap(candidate: pd.DataFrame, candidate_name: str, iterations: int, rng: np.random.Generator) -> pd.DataFrame:
    periods = pd.period_range("2026-01-01", "2026-06-30", freq="W-SUN")
    blocks = [candidate[candidate.entry_dt.dt.to_period("W-SUN").eq(period)].sort_values("entry_dt").resultR.astype(float).tolist() for period in periods]
    rows: list[dict[str, Any]] = []
    for block_length in [1, 2, 4]:
        samples: list[tuple[float, float, float, float, float]] = []
        count = len(blocks)
        for _ in range(iterations):
            selected: list[int] = []
            while len(selected) < count:
                start = int(rng.integers(0, count))
                for offset in range(block_length):
                    selected.append((start + offset) % count)
                    if len(selected) >= count:
                        break
            returns: list[float] = []
            for index in selected:
                returns.extend(blocks[index])
            if not returns:
                samples.append((0, 0, 0, 0, 0))
                continue
            values = np.asarray(returns, dtype=float)
            gross_profit = values[values > 0].sum()
            gross_loss = -values[values < 0].sum()
            pf = gross_profit / gross_loss if gross_loss > 0 else 999.0
            equity = np.cumsum(values)
            peak = np.maximum.accumulate(np.r_[0.0, equity])
            drawdown = float((peak[1:] - equity).max())
            samples.append((len(values), values.sum(), values.mean(), pf, drawdown))
        array = np.asarray(samples)
        rows.append({
            "candidate": candidate_name,
            "block_weeks": block_length,
            "iterations": iterations,
            "trades_p05": np.quantile(array[:, 0], 0.05),
            "trades_median": np.quantile(array[:, 0], 0.50),
            "trades_p95": np.quantile(array[:, 0], 0.95),
            "sumR_p025": np.quantile(array[:, 1], 0.025),
            "sumR_median": np.quantile(array[:, 1], 0.50),
            "sumR_p975": np.quantile(array[:, 1], 0.975),
            "avgR_p025": np.quantile(array[:, 2], 0.025),
            "avgR_median": np.quantile(array[:, 2], 0.50),
            "avgR_p975": np.quantile(array[:, 2], 0.975),
            "pf_p025": np.quantile(array[:, 3], 0.025),
            "pf_median": np.quantile(array[:, 3], 0.50),
            "maxDD_p95": np.quantile(array[:, 4], 0.95),
            "maxDD_p99": np.quantile(array[:, 4], 0.99),
            "prob_sumR_le_0": np.mean(array[:, 1] <= 0),
            "prob_pf_lt_1": np.mean(array[:, 3] < 1),
        })
    return pd.DataFrame(rows)


def bayesian_win_rate(candidate: pd.DataFrame, candidate_name: str) -> pd.DataFrame:
    wins = int(candidate.resultR.gt(0).sum())
    losses = int(candidate.resultR.lt(0).sum())
    average_win = float(candidate.loc[candidate.resultR.gt(0), "resultR"].mean())
    average_loss = float(-candidate.loc[candidate.resultR.lt(0), "resultR"].mean())
    breakeven = average_loss / (average_win + average_loss)
    rows = []
    for name, alpha0, beta0 in [("Jeffreys", 0.5, 0.5), ("Moderate_Beta_2_2", 2, 2), ("Skeptical_Beta_5_5", 5, 5)]:
        alpha = wins + alpha0
        beta = losses + beta0
        low, median, high = beta_dist.ppf([0.025, 0.5, 0.975], alpha, beta)
        rows.append({
            "candidate": candidate_name,
            "prior": name,
            "wins": wins,
            "losses": losses,
            "avg_win_r": average_win,
            "avg_loss_r": average_loss,
            "breakeven_win_rate": breakeven,
            "win_rate_p025": low,
            "win_rate_median": median,
            "win_rate_p975": high,
            "prob_wr_above_breakeven": 1 - beta_dist.cdf(breakeven, alpha, beta),
            "prob_wr_above_70pct": 1 - beta_dist.cdf(0.70, alpha, beta),
            "prob_wr_above_80pct": 1 - beta_dist.cdf(0.80, alpha, beta),
            "prob_wr_above_90pct": 1 - beta_dist.cdf(0.90, alpha, beta),
        })
    return pd.DataFrame(rows)


def portfolio_sensitivity(raw_v2: pd.DataFrame) -> pd.DataFrame:
    rows: list[dict[str, Any]] = []
    for max_open in [1, 2, 3, 5]:
        for max_day in [1, 3, 5, 10]:
            for cooldown in [0, 4, 12, 24]:
                candidate = portfolio_filter(raw_v2, max_open=max_open, max_trades_day=max_day, cooldown_hours=cooldown)
                result = metrics(candidate)
                val = metrics(candidate[candidate.month.isin(VAL_MONTHS)])
                hold = metrics(candidate[candidate.month.isin(HOLD_MONTHS)])
                rows.append({
                    "max_open": max_open,
                    "max_trades_day": max_day,
                    "cooldown_hours": cooldown,
                    **result,
                    "val_n": val["n"],
                    "val_avgR": val["avgR"],
                    "hold_n": hold["n"],
                    "hold_avgR": hold["avgR"],
                })
    return pd.DataFrame(rows)


def regime_segments(candidate: pd.DataFrame, candidate_name: str) -> pd.DataFrame:
    frame = candidate.copy()
    frame["adx15_bucket"] = pd.cut(frame.adx_15m, [-np.inf, 25, 35, np.inf], labels=["<25", "25-35", ">35"])
    frame["vol5_bucket"] = pd.cut(frame.vol_ratio_5m, [-np.inf, 0.75, 1.25, np.inf], labels=["low<0.75", "normal", "high>1.25"])
    frame["hour_session"] = pd.cut(frame.hour_utc, [-1, 7, 15, 23], labels=["00-07 UTC", "08-15 UTC", "16-23 UTC"])
    rows: list[dict[str, Any]] = []
    for dimension in ["setup", "symbol", "decision_tf", "entryTimingPhase", "regimeAction", "earlyMove_phase", "adx15_bucket", "vol5_bucket", "hour_session", "dow"]:
        for key, group in frame.groupby(dimension, observed=False, dropna=False):
            rows.append({"candidate": candidate_name, "dimension": dimension, "key": str(key), **metrics(group)})
    return pd.DataFrame(rows)


def score_calibration(df: pd.DataFrame, v2: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    consensus = df[df["mode"].eq("conservative") & df["exact_hunter"]].copy()
    universes = [("CONSENSUS_BASELINE", consensus), ("V1_RAW", v1_raw(df)), ("V2_PORTFOLIO", v2)]
    bins_rows = []
    corr_rows = []
    for name, frame in universes:
        local = frame.copy()
        local["score_bin"] = pd.cut(local.score, [49, 59, 64, 69, 74, 100], labels=["50-59", "60-64", "65-69", "70-74", "75+"])
        for (setup, score_bin), group in local.groupby(["setup", "score_bin"], observed=True):
            bins_rows.append({"universe": name, "setup": setup, "score_bin": str(score_bin), **metrics(group)})
        for setup, group in local.groupby("setup"):
            if len(group) < 3:
                continue
            test = spearmanr(group.score, group.resultR, nan_policy="omit")
            corr_rows.append({
                "universe": name,
                "setup": setup,
                "n": len(group),
                "score_min": group.score.min(),
                "score_max": group.score.max(),
                "spearman_r": test.statistic,
                "spearman_p": test.pvalue,
                "avgR": group.resultR.mean(),
                "win_rate": group.resultR.gt(0).mean() * 100,
            })
    return pd.DataFrame(bins_rows), pd.DataFrame(corr_rows)


def movement_hit_rates(candidate: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for target in [0.5, 1.0, 1.5, 2.0, 2.5, 3.0]:
        hit = candidate.maxFavorableR.ge(target)
        rows.append({
            "target_r": target,
            "trades": len(candidate),
            "hit_count": int(hit.sum()),
            "hit_rate": float(hit.mean()),
            "not_hit_count": int((~hit).sum()),
        })
    return pd.DataFrame(rows)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--replay-15m", required=True, type=Path)
    parser.add_argument("--replay-1h", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--bootstrap-iterations", type=int, default=30000)
    parser.add_argument("--seed", type=int, default=SEED)
    args = parser.parse_args()

    output = args.output_dir
    output.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(args.seed)

    data = load_replays([args.replay_15m, args.replay_1h])
    raw_v1 = v1_raw(data)
    flags = momentum_flags(raw_v1)
    raw_v2 = raw_v1[flags.sum(axis=1).ge(2)].copy()
    v1, v2, core = build_candidates(data)

    summary = pd.DataFrame([
        {"candidate": "V1_SETUP_SPECIFIC", **metrics(v1)},
        {"candidate": "V2_MOMENTUM_2_OF_3", **metrics(v2)},
        {"candidate": "PULLBACK_SHORT_CORE", **metrics(core)},
    ])
    summary.to_csv(output / "andros_v3_candidate_summary.csv", index=False)
    gate_ablation(raw_v1).to_csv(output / "andros_v3_gate_ablation.csv", index=False)
    threshold_sensitivity(raw_v1).to_csv(output / "andros_v3_threshold_sensitivity.csv", index=False)
    pd.concat([
        weekly_block_bootstrap(v2, "V2_COMBINED", args.bootstrap_iterations, rng),
        weekly_block_bootstrap(core, "PULLBACK_SHORT_CORE", args.bootstrap_iterations, rng),
    ], ignore_index=True).to_csv(output / "andros_v3_weekly_block_bootstrap.csv", index=False)
    pd.concat([
        bayesian_win_rate(v2, "V2_COMBINED"),
        bayesian_win_rate(core, "PULLBACK_SHORT_CORE"),
    ], ignore_index=True).to_csv(output / "andros_v3_bayesian_winrate.csv", index=False)
    portfolio_sensitivity(raw_v2).to_csv(output / "andros_v3_portfolio_sensitivity.csv", index=False)
    pd.concat([
        regime_segments(v2, "V2_COMBINED"),
        regime_segments(core, "PULLBACK_SHORT_CORE"),
    ], ignore_index=True).to_csv(output / "andros_v3_regime_segments.csv", index=False)
    score_bins, score_corr = score_calibration(data, v2)
    score_bins.to_csv(output / "andros_v3_score_bins.csv", index=False)
    score_corr.to_csv(output / "andros_v3_score_correlations.csv", index=False)
    movement_hit_rates(v2).to_csv(output / "andros_v3_mfe_target_hit_rates.csv", index=False)
    v2.to_csv(output / "andros_v3_v2_frozen_trades.csv", index=False)
    core.to_csv(output / "andros_v3_pullback_short_core_trades.csv", index=False)

    manifest = {
        "simulationOnly": True,
        "productionFilesChanged": False,
        "seed": args.seed,
        "bootstrapIterations": args.bootstrap_iterations,
        "sourceFiles": [str(args.replay_15m), str(args.replay_1h)],
        "v2Expected": {"trades": 24, "winRatePct": 95.8333333333, "profitFactor": 23.1622480129, "avgR": 1.0187067333},
        "pullbackShortCoreExpected": {"trades": 15, "winRatePct": 93.3333333333, "profitFactor": 15.2643859363, "avgR": 1.0490795693},
    }
    (output / "andros_v3_manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(summary.to_string(index=False))


if __name__ == "__main__":
    main()
