#!/usr/bin/env python3
import argparse
import csv
import io
import json
import math
import os
import time
import urllib.error
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

DAY_MS = 24 * 60 * 60 * 1000
TF_MS = {
    '5m': 5 * 60 * 1000,
    '15m': 15 * 60 * 1000,
    '1h': 60 * 60 * 1000,
    '4h': 4 * 60 * 60 * 1000,
    '1d': DAY_MS,
}

SYMBOLS = [
    'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'PEPEUSDT', 'AVAXUSDT',
    'SHIBUSDT', 'BNBUSDT', 'XRPUSDT', 'LINKUSDT', 'DOGEUSDT'
]

ALIAS_EMPTY = ['1000PEPEUSDT', '1000SHIBUSDT']
BASE_URL = 'https://data.binance.vision/data/spot/monthly/klines'


def normalize_ts(value):
    number = int(float(value))
    return number // 1000 if number > 100_000_000_000_000 else number


def month_range(start_ms, end_ms):
    start = datetime.fromtimestamp(start_ms / 1000, tz=timezone.utc)
    end = datetime.fromtimestamp(end_ms / 1000, tz=timezone.utc)
    year, month = start.year, start.month
    result = []
    while (year, month) <= (end.year, end.month):
        result.append(f'{year:04d}-{month:02d}')
        month += 1
        if month == 13:
            year += 1
            month = 1
    return result


def download_zip(symbol, month, retries=4):
    url = f'{BASE_URL}/{symbol}/5m/{symbol}-5m-{month}.zip'
    request = urllib.request.Request(url, headers={'User-Agent': 'AndrosBacktestAudit/1.0'})
    last_error = None
    for attempt in range(1, retries + 1):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return month, response.read()
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError) as error:
            last_error = error
            if attempt < retries:
                time.sleep(attempt * 1.5)
    raise RuntimeError(f'Falha ao baixar {symbol} {month}: {last_error}')


def parse_zip(payload, start_ms, end_ms):
    candles = []
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        names = [name for name in archive.namelist() if name.lower().endswith('.csv')]
        if not names:
            return candles
        with archive.open(names[0]) as raw:
            text = io.TextIOWrapper(raw, encoding='utf-8')
            for row in csv.reader(text):
                if len(row) < 11:
                    continue
                try:
                    open_time = normalize_ts(row[0])
                    close_time = normalize_ts(row[6])
                    if open_time < start_ms or open_time > end_ms:
                        continue
                    candles.append({
                        'openTime': open_time,
                        'time': open_time,
                        'timestamp': open_time,
                        'open': float(row[1]),
                        'high': float(row[2]),
                        'low': float(row[3]),
                        'close': float(row[4]),
                        'volume': float(row[5]),
                        'closeTime': close_time,
                        'quoteVolume': float(row[7]),
                        'trades': int(float(row[8])),
                        'takerBuyBaseVolume': float(row[9]),
                        'takerBuyQuoteVolume': float(row[10]),
                    })
                except (ValueError, TypeError):
                    continue
    return candles


def aggregate(candles, timeframe):
    if timeframe == '5m':
        return candles
    tf_ms = TF_MS[timeframe]
    buckets = {}
    for candle in candles:
        bucket = (candle['openTime'] // tf_ms) * tf_ms
        current = buckets.get(bucket)
        if current is None:
            buckets[bucket] = {
                'openTime': bucket,
                'time': bucket,
                'timestamp': bucket,
                'open': candle['open'],
                'high': candle['high'],
                'low': candle['low'],
                'close': candle['close'],
                'volume': candle['volume'],
                'closeTime': bucket + tf_ms - 1,
                'quoteVolume': candle['quoteVolume'],
                'trades': candle['trades'],
                'takerBuyBaseVolume': candle['takerBuyBaseVolume'],
                'takerBuyQuoteVolume': candle['takerBuyQuoteVolume'],
            }
        else:
            current['high'] = max(current['high'], candle['high'])
            current['low'] = min(current['low'], candle['low'])
            current['close'] = candle['close']
            current['volume'] += candle['volume']
            current['quoteVolume'] += candle['quoteVolume']
            current['trades'] += candle['trades']
            current['takerBuyBaseVolume'] += candle['takerBuyBaseVolume']
            current['takerBuyQuoteVolume'] += candle['takerBuyQuoteVolume']
    return [buckets[key] for key in sorted(buckets)]


def cache_path(cache_dir, symbol, timeframe, start_ms, end_ms):
    return cache_dir / f'spot_{symbol}_{timeframe}_{start_ms}_{end_ms}.json'


def prepare_symbol(symbol, months, start_ms, end_ms, cache_dir):
    payloads = {}
    with ThreadPoolExecutor(max_workers=min(4, len(months))) as pool:
        futures = {pool.submit(download_zip, symbol, month): month for month in months}
        for future in as_completed(futures):
            month, payload = future.result()
            payloads[month] = payload

    candles = []
    for month in months:
        candles.extend(parse_zip(payloads[month], start_ms, end_ms))
    candles = sorted({c['openTime']: c for c in candles}.values(), key=lambda c: c['openTime'])
    if len(candles) < 1000:
        raise RuntimeError(f'Historico insuficiente para {symbol}: {len(candles)} candles 5m')

    for timeframe in TF_MS:
        series = aggregate(candles, timeframe)
        target = cache_path(cache_dir, symbol, timeframe, start_ms, end_ms)
        target.write_text(json.dumps(series, separators=(',', ':')), encoding='utf-8')
    return symbol, len(candles)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--days', type=int, default=180)
    parser.add_argument('--warmup-days', type=int, default=30)
    parser.add_argument('--end-time', type=int, required=True)
    parser.add_argument('--output-dir', default='audit_results/live_replay_binance_30d/cache')
    args = parser.parse_args()

    end_decision = args.end_time
    test_start = end_decision - args.days * DAY_MS
    fetch_start = test_start - args.warmup_days * DAY_MS
    fetch_end = end_decision - TF_MS['5m']
    months = month_range(fetch_start, fetch_end)
    cache_dir = Path(args.output_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)

    print(f'[VISION CACHE] Janela: {datetime.fromtimestamp(fetch_start/1000, tz=timezone.utc).isoformat()} -> {datetime.fromtimestamp(fetch_end/1000, tz=timezone.utc).isoformat()}')
    print(f'[VISION CACHE] Meses: {", ".join(months)}')

    results = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = {
            pool.submit(prepare_symbol, symbol, months, fetch_start, fetch_end, cache_dir): symbol
            for symbol in SYMBOLS
        }
        for future in as_completed(futures):
            symbol, count = future.result()
            results.append((symbol, count))
            print(f'[VISION CACHE] {symbol}: {count} candles 5m preparados')

    for alias in ALIAS_EMPTY:
        for timeframe in TF_MS:
            cache_path(cache_dir, alias, timeframe, fetch_start, fetch_end).write_text('[]', encoding='utf-8')

    manifest = {
        'source': 'Binance Public Data / data.binance.vision',
        'market': 'spot',
        'fetchStart': fetch_start,
        'fetchEnd': fetch_end,
        'months': months,
        'symbols': sorted(results),
        'timeframes': list(TF_MS),
    }
    (cache_dir / 'vision_manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    print('[VISION CACHE] Cache concluido com sucesso.')


if __name__ == '__main__':
    main()
