#!/usr/bin/env python3
from __future__ import annotations
import argparse, json
from pathlib import Path
import pandas as pd

def audit(path: Path):
    data=json.loads(path.read_text(encoding="utf-8"))
    rows=[]
    for mode in data.get("modes",[]):
        capture=mode.get("movementCapture") or {}
        rows.append({
            "file":str(path),
            "decision_tf":data.get("decisionTimeframe"),
            "mode":mode.get("key"),
            "decisionsCount":mode.get("decisionsCount",0),
            "decisionsStored":len(mode.get("decisions") or []),
            "rejectedStored":len(mode.get("rejected") or []),
            "opportunityAuditRowsStored":len(mode.get("opportunityAuditRows") or []),
            "movementEpisodesStored":len(capture.get("episodes") or []),
            "topMissedStored":len(capture.get("topMissed") or []),
            "latestEntriesStored":len(capture.get("latestEntries") or []),
            "lookaheadFailures":data.get("lookaheadFailures",0),
        })
    return rows

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("replays",nargs="+",type=Path)
    parser.add_argument("--output",type=Path,default=Path("replay_readiness.csv"))
    args=parser.parse_args()
    rows=[]
    for replay in args.replays:
        rows.extend(audit(replay))
    frame=pd.DataFrame(rows)
    frame.to_csv(args.output,index=False)
    print(frame.to_string(index=False))
    incomplete=(
        (frame["decisionsStored"]<frame["decisionsCount"]) |
        frame["rejectedStored"].eq(0) |
        frame["opportunityAuditRowsStored"].eq(0)
    )
    if incomplete.any():
        raise SystemExit("BLOCKED: full rejected-opportunity replay data is not present in the artifacts.")

if __name__=="__main__":
    main()
