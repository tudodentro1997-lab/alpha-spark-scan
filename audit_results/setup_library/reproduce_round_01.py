#!/usr/bin/env python3
from __future__ import annotations
import argparse, json
from pathlib import Path
import numpy as np
import pandas as pd

def nested(d, path, default=np.nan):
    cur=d
    for key in path:
        if not isinstance(cur,dict) or key not in cur:return default
        cur=cur[key]
    return cur

def flatten(t,tf):
    snap=t.get("analysisSnapshot") or {}
    audit=t.get("replayAudit") or snap.get("replayAudit") or {}
    ind=audit.get("indicators") or {}
    summary=audit.get("analysisSummary") or {}
    row={
        "mode":t.get("mode"),"symbol":t.get("symbol"),"side":t.get("side"),"setup":t.get("setup"),
        "decision_tf":tf,"entry_ts":t.get("entryTimestamp"),"exit_ts":t.get("exitTimestamp"),
        "entry_dt":pd.to_datetime(t.get("entryTimestamp"),unit="ms",utc=True),
        "exit_dt":pd.to_datetime(t.get("exitTimestamp"),unit="ms",utc=True),
        "score":snap.get("score",summary.get("score100",np.nan)),"resultR":t.get("resultR"),
        "entryTimingPhase":summary.get("entryTimingPhase"),"earlyMove_phase":nested(summary,["earlyMove","phase"],"NO_EARLY_MOVE")
    }
    for tf2 in ["5m","15m","1h","4h"]:
        b=ind.get(tf2) or {}
        row[f"rsi_{tf2}"]=b.get("rsi14",np.nan)
        row[f"adx_{tf2}"]=nested(b,["adx14","value"])
        row[f"macd_hist_{tf2}"]=nested(b,["macd","histogram"])
        row[f"atr_pct_{tf2}"]=b.get("atrPct",np.nan)
        row[f"bb_width_{tf2}"]=nested(b,["bollinger","bandwidth"])
        row[f"vol_ratio_{tf2}"]=nested(b,["volume","ratio20"])
        row[f"ema_dist21_{tf2}"]=nested(b,["ema","distanceFromEma21Pct"])
    return row

def load(paths):
    rows=[]
    for p in paths:
        d=json.loads(Path(p).read_text())
        for mode in d["modes"]:
            for t in mode["trades"]: rows.append(flatten(t,d["decisionTimeframe"]))
    df=pd.DataFrame(rows)
    keys=["entry_dt","symbol","decision_tf","side","setup"]
    hunter=df[df["mode"].eq("hunter")].set_index(keys).index
    cons=df["mode"].eq("conservative")
    df.loc[cons,"hunter_consensus"]=df.loc[cons].set_index(keys).index.isin(hunter)
    df["hunter_consensus"]=df["hunter_consensus"].fillna(False)
    return df.sort_values(["entry_dt","symbol","decision_tf"])

def portfolio(df):
    opened=[]; days={}; out=[]
    for i,r in df.iterrows():
        opened=[x for x in opened if x[1]>r.entry_dt]
        day=r.entry_dt.date()
        if days.get(day,0)>=5 or sum(x[0]==r.symbol for x in opened)>=1 or len(opened)>=3:continue
        out.append(i); opened.append((r.symbol,r.exit_dt)); days[day]=days.get(day,0)+1
    return df.loc[out]

def metrics(df):
    r=df.resultR.to_numpy(float)
    if not len(r):return {"n":0,"wr":0,"pf":0,"avgR":0,"sumR":0}
    gp=r[r>0].sum(); gl=-r[r<0].sum()
    return {"n":len(r),"wr":float((r>0).mean()*100),"pf":float(gp/gl) if gl else 999.0,"avgR":float(r.mean()),"sumR":float(r.sum())}

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--replay-15m",required=True)
    ap.add_argument("--replay-1h",required=True)
    args=ap.parse_args()
    df=load([args.replay_15m,args.replay_1h])
    pl=df[df["mode"].eq("conservative") & df.setup.eq("PULLBACK_LONG")]
    pl_exp=portfolio(pl[(pl.adx_1h<=30)&(pl.ema_dist21_5m<=0.25)&(pl.vol_ratio_1h<=1.25)])
    bc=df[df["mode"].eq("conservative") & df.setup.eq("BULLISH_CONTINUATION") & df.hunter_consensus]
    mom=(bc.adx_15m.ge(20).astype(int)+bc.rsi_1h.ge(50).astype(int)+bc.macd_hist_1h.ge(0).astype(int))
    bc_exp=portfolio(bc[bc.score.ge(68)&(bc.atr_pct_5m.le(.24)|bc.bb_width_5m.le(1.2))&mom.ge(2)])
    print(json.dumps({
        "pullback_long_exploratory":metrics(pl_exp),
        "bullish_continuation_exp_v1":metrics(bc_exp)
    },indent=2))

if __name__=="__main__":main()
