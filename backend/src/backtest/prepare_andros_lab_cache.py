#!/usr/bin/env python3
import csv
import datetime as dt
import json
import os
import pathlib
import time
import urllib.request
import zipfile

DAY_MS = 86_400_000
TF_MS = {
    '5m': 300_000,
    '15m': 900_000,
    '1h': 3_600_000,
    '4h': 14_400_000,
    '1d': 86_400_000,
}

symbol = os.environ['LAB_SYMBOL']
end_dt = dt.datetime.fromisoformat(os.environ['LAB_END_TIME'].replace('Z', '+00:00'))
end_ms = int(end_dt.timestamp() * 1000)
days = int(os.environ['LAB_DAYS'])
warmup_days = int(os.environ.get('LAB_WARMUP_DAYS', '245'))
output_root = pathlib.Path(os.environ['LAB_OUTPUT_DIR'])

end_decision = (end_ms // TF_MS['1h']) * TF_MS['1h']
test_start = end_decision - days * DAY_MS
fetch_start = test_start - warmup_days * DAY_MS
fetch_end = end_decision - TF_MS['5m']

first_month = dt.datetime.fromtimestamp(fetch_start / 1000, tz=dt.timezone.utc).replace(day=1)
last_month = dt.datetime.fromtimestamp(fetch_end / 1000, tz=dt.timezone.utc).replace(day=1)
months = []
cursor = first_month
while cursor <= last_month:
    months.append(cursor.strftime('%Y-%m'))
    if cursor.month == 12:
        cursor = cursor.replace(year=cursor.year + 1, month=1)
    else:
        cursor = cursor.replace(month=cursor.month + 1)

download_dir = pathlib.Path('/tmp/andros_lab') / symbol
download_dir.mkdir(parents=True, exist_ok=True)

for month in months:
    filename = f'{symbol}-5m-{month}.zip'
    target = download_dir / filename
    if target.exists() and target.stat().st_size > 0:
        continue
    url = f'https://data.binance.vision/data/futures/um/monthly/klines/{symbol}/5m/{filename}'
    last_error = None
    for attempt in range(1, 6):
        try:
            print(f'Downloading {url} attempt={attempt}')
            with urllib.request.urlopen(url, timeout=60) as response, target.open('wb') as handle:
                handle.write(response.read())
            last_error = None
            break
        except Exception as error:
            last_error = error
            time.sleep(attempt * 2)
    if last_error:
        raise RuntimeError(f'Falha ao baixar {url}: {last_error}')

candles = {}
for archive in sorted(download_dir.glob('*.zip')):
    with zipfile.ZipFile(archive) as zf:
        names = [name for name in zf.namelist() if name.endswith('.csv')]
        if not names:
            continue
        with zf.open(names[0]) as raw:
            rows = csv.reader(line.decode('utf-8') for line in raw)
            for row in rows:
                if not row or not str(row[0]).isdigit():
                    continue
                open_time = int(row[0])
                if open_time > 10**15:
                    open_time //= 1000
                if open_time < fetch_start or open_time > fetch_end:
                    continue
                close_time = int(row[6])
                if close_time > 10**15:
                    close_time //= 1000
                candles[open_time] = {
                    'openTime': open_time,
                    'time': open_time,
                    'timestamp': open_time,
                    'open': float(row[1]),
                    'high': float(row[2]),
                    'low': float(row[3]),
                    'close': float(row[4]),
                    'volume': float(row[5]),
                    'closeTime': close_time,
                    'quoteVolume': float(row[7]) if len(row) > 7 else float(row[5]) * float(row[4]),
                    'trades': int(row[8]) if len(row) > 8 and str(row[8]).isdigit() else 0,
                    'takerBuyBaseVolume': float(row[9]) if len(row) > 9 else 0,
                    'takerBuyQuoteVolume': float(row[10]) if len(row) > 10 else 0,
                }

base = [candles[key] for key in sorted(candles)]
if len(base) < 80_000:
    raise RuntimeError(f'Historico 5m incompleto para {symbol}: {len(base)} candles')

def aggregate(source, timeframe_ms):
    output = []
    current = None
    for candle in source:
        bucket = (candle['openTime'] // timeframe_ms) * timeframe_ms
        if current is None or current['openTime'] != bucket:
            if current is not None:
                output.append(current)
            current = {
                'openTime': bucket,
                'time': bucket,
                'timestamp': bucket,
                'open': candle['open'],
                'high': candle['high'],
                'low': candle['low'],
                'close': candle['close'],
                'volume': candle['volume'],
                'closeTime': bucket + timeframe_ms - 1,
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
    if current is not None:
        output.append(current)
    return output

by_tf = {'5m': base}
for timeframe in ['15m', '1h', '4h', '1d']:
    by_tf[timeframe] = aggregate(base, TF_MS[timeframe])

for phase in ['baseline', 'fixed_shadow_on', 'candidate']:
    cache_dir = output_root / phase / 'cache'
    cache_dir.mkdir(parents=True, exist_ok=True)
    for timeframe, values in by_tf.items():
        filename = f'futures_{symbol}_{timeframe}_{fetch_start}_{fetch_end}.json'
        (cache_dir / filename).write_text(json.dumps(values, separators=(',', ':')), encoding='utf-8')

metadata = {
    'symbol': symbol,
    'fetchStart': fetch_start,
    'fetchEnd': fetch_end,
    'testStart': test_start,
    'endDecision': end_decision,
    'counts': {timeframe: len(values) for timeframe, values in by_tf.items()},
    'months': months,
}
output_root.mkdir(parents=True, exist_ok=True)
(output_root / 'cache_metadata.json').write_text(json.dumps(metadata, indent=2), encoding='utf-8')
print(json.dumps(metadata, indent=2))
