#!/usr/bin/env python3
"""Build deterministic BTCUSDT futures caches from Binance Vision monthly archives."""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import json
import pathlib
import time
import urllib.request
import zipfile


DAY_MS = 86_400_000
TF_MS = {
    "5m": 300_000,
    "15m": 900_000,
    "1h": 3_600_000,
    "4h": 14_400_000,
    "1d": 86_400_000,
}
QUARTERS = {
    "q1": ("2025-04-01T00:00:00+00:00", 90),
    "q2": ("2025-07-01T00:00:00+00:00", 91),
    "q3": ("2025-10-01T00:00:00+00:00", 92),
    "q4": ("2026-01-01T00:00:00+00:00", 92),
}


def month_range():
    year, month = 2024, 5
    while (year, month) <= (2025, 12):
        yield f"{year:04d}-{month:02d}"
        month += 1
        if month == 13:
            year += 1
            month = 1


def sha256(path: pathlib.Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def download_archives(download_dir: pathlib.Path) -> list[dict]:
    download_dir.mkdir(parents=True, exist_ok=True)
    sources = []
    for month in month_range():
        filename = f"BTCUSDT-5m-{month}.zip"
        destination = download_dir / filename
        url = (
            "https://data.binance.vision/data/futures/um/monthly/klines/"
            f"BTCUSDT/5m/{filename}"
        )
        if not destination.exists() or not zipfile.is_zipfile(destination):
            partial = destination.with_suffix(".zip.part")
            last_error = None
            for attempt in range(1, 5):
                try:
                    print(f"download {filename} attempt={attempt}", flush=True)
                    request = urllib.request.Request(url, headers={"User-Agent": "Andros-Replay/1.0"})
                    with urllib.request.urlopen(request, timeout=90) as response:
                        partial.write_bytes(response.read())
                    if not zipfile.is_zipfile(partial):
                        raise RuntimeError(f"invalid ZIP downloaded for {filename}")
                    partial.replace(destination)
                    break
                except Exception as error:  # noqa: BLE001 - retry boundary
                    last_error = error
                    if partial.exists():
                        partial.unlink()
                    time.sleep(attempt * 2)
            else:
                raise RuntimeError(f"failed to download {filename}: {last_error}")
        sources.append({
            "file": filename,
            "url": url,
            "bytes": destination.stat().st_size,
            "sha256": sha256(destination),
        })
    return sources


def read_all_candles(download_dir: pathlib.Path) -> list[dict]:
    by_open_time = {}
    for archive in sorted(download_dir.glob("BTCUSDT-5m-*.zip")):
        print(f"parse {archive.name}", flush=True)
        with zipfile.ZipFile(archive) as zipped:
            member = zipped.namelist()[0]
            with zipped.open(member) as raw:
                rows = csv.reader(line.decode("utf-8") for line in raw)
                for row in rows:
                    if not row or not row[0].isdigit():
                        continue
                    open_time = int(row[0])
                    if open_time > 10**15:
                        open_time //= 1000
                    close_time = int(row[6])
                    if close_time > 10**15:
                        close_time //= 1000
                    by_open_time[open_time] = {
                        "openTime": open_time,
                        "time": open_time,
                        "timestamp": open_time,
                        "open": float(row[1]),
                        "high": float(row[2]),
                        "low": float(row[3]),
                        "close": float(row[4]),
                        "volume": float(row[5]),
                        "closeTime": close_time,
                        "quoteVolume": float(row[7]),
                        "trades": int(row[8]) if row[8].isdigit() else 0,
                        "takerBuyBaseVolume": float(row[9]),
                        "takerBuyQuoteVolume": float(row[10]),
                    }
    candles = sorted(by_open_time.values(), key=lambda candle: candle["openTime"])
    if not candles:
        raise RuntimeError("no candles parsed from Binance Vision archives")
    return candles


def aggregate(source: list[dict], timeframe_ms: int) -> list[dict]:
    output = []
    current = None
    for candle in source:
        bucket = (candle["openTime"] // timeframe_ms) * timeframe_ms
        if current is None or current["openTime"] != bucket:
            if current is not None:
                output.append(current)
            current = {
                "openTime": bucket,
                "time": bucket,
                "timestamp": bucket,
                "open": candle["open"],
                "high": candle["high"],
                "low": candle["low"],
                "close": candle["close"],
                "volume": candle["volume"],
                "closeTime": bucket + timeframe_ms - 1,
                "quoteVolume": candle["quoteVolume"],
                "trades": candle["trades"],
                "takerBuyBaseVolume": candle["takerBuyBaseVolume"],
                "takerBuyQuoteVolume": candle["takerBuyQuoteVolume"],
            }
        else:
            current["high"] = max(current["high"], candle["high"])
            current["low"] = min(current["low"], candle["low"])
            current["close"] = candle["close"]
            for field in (
                "volume",
                "quoteVolume",
                "trades",
                "takerBuyBaseVolume",
                "takerBuyQuoteVolume",
            ):
                current[field] += candle[field]
    if current is not None:
        output.append(current)
    return output


def write_quarter(root: pathlib.Path, part: str, all_candles: list[dict], sources: list[dict], warmup_days: int):
    end_iso, days = QUARTERS[part]
    end_ms = int(dt.datetime.fromisoformat(end_iso).timestamp() * 1000)
    end_decision = (end_ms // TF_MS["1h"]) * TF_MS["1h"]
    test_start = end_decision - days * DAY_MS
    fetch_start = test_start - warmup_days * DAY_MS
    fetch_end = end_decision - TF_MS["5m"]
    candles = [
        candle for candle in all_candles
        if fetch_start <= candle["openTime"] <= fetch_end
    ]
    if len(candles) < 70_000:
        raise RuntimeError(f"historical cache incomplete for {part}: {len(candles)} candles")

    output_dir = root / "audit_results" / "live_replay_btc_2025" / part
    cache_dir = output_dir / "cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    by_timeframe = {"5m": candles}
    for timeframe in ("15m", "1h", "4h", "1d"):
        by_timeframe[timeframe] = aggregate(candles, TF_MS[timeframe])

    files = []
    for timeframe, values in by_timeframe.items():
        filename = f"futures_BTCUSDT_{timeframe}_{fetch_start}_{fetch_end}.json"
        destination = cache_dir / filename
        destination.write_text(json.dumps(values, separators=(",", ":")), encoding="utf-8")
        files.append({
            "timeframe": timeframe,
            "candles": len(values),
            "file": filename,
            "sha256": sha256(destination),
        })
        print(part, timeframe, len(values), filename, flush=True)

    manifest = {
        "status": "COMPLETE",
        "source": "BINANCE_VISION_FUTURES_UM_MONTHLY_KLINES",
        "symbol": "BTCUSDT",
        "part": part,
        "days": days,
        "warmupDays": warmup_days,
        "testStart": test_start,
        "endDecisionTime": end_decision,
        "fetchStart": fetch_start,
        "fetchEnd": fetch_end,
        "files": files,
        "sourceArchives": sources,
    }
    (output_dir / "cache_manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8"
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default=".")
    parser.add_argument("--part", choices=["all", *QUARTERS], default="all")
    parser.add_argument("--warmup-days", type=int, default=245)
    args = parser.parse_args()
    root = pathlib.Path(args.root).resolve()
    download_dir = root / "audit_results" / "live_replay_btc_2025" / "_downloads"
    sources = download_archives(download_dir)
    candles = read_all_candles(download_dir)
    parts = list(QUARTERS) if args.part == "all" else [args.part]
    for part in parts:
        write_quarter(root, part, candles, sources, args.warmup_days)


if __name__ == "__main__":
    main()
