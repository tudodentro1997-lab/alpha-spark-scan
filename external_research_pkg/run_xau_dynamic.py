from __future__ import annotations

import argparse
from pathlib import Path

import pandas as pd

from . import config, compat, data_features, mining
from . import run as run_module


def discover_timestamp_range(path: Path):
    frame = pd.read_csv(path, usecols=None)
    if frame.empty:
        raise RuntimeError(f'Empty XAU file: {path}')

    normalized = {str(column).strip().lower(): column for column in frame.columns}
    timestamp_column = next(
        (normalized[name] for name in ['timestamp', 'datetime', 'date', 'time', 'gmt time'] if name in normalized),
        frame.columns[0],
    )
    raw = frame[timestamp_column]
    if pd.api.types.is_numeric_dtype(raw):
        values = pd.to_numeric(raw, errors='coerce')
        median = values.dropna().median()
        if median > 10**14:
            unit = 'us'
        elif median > 10**11:
            unit = 'ms'
        else:
            unit = 's'
        timestamps = pd.to_datetime(values, unit=unit, utc=True, errors='coerce')
    else:
        timestamps = pd.to_datetime(raw, utc=True, errors='coerce', dayfirst=False)
        if timestamps.notna().mean() < 0.8:
            timestamps = pd.to_datetime(raw, utc=True, errors='coerce', dayfirst=True)

    timestamps = timestamps.dropna().sort_values()
    if len(timestamps) < 100_000:
        raise RuntimeError(f'XAU dataset too small after timestamp parsing: {len(timestamps)} rows')
    start, end = timestamps.iloc[0], timestamps.iloc[-1]
    if end - start < pd.Timedelta(days=365 * 3):
        raise RuntimeError(f'XAU dataset covers less than three years: {start}..{end}')
    return start, end, len(timestamps), str(timestamp_column)


def patch_chronology(start: pd.Timestamp, end: pd.Timestamp):
    effective_start = start.floor('D')
    effective_end = (end + pd.Timedelta(minutes=5)).ceil('D')
    span = end - start
    train_cut = (start + span * 0.60).floor('D')
    validation_cut = (start + span * 0.80).floor('D')

    for module in [config, compat, data_features, mining, run_module]:
        module.START = effective_start
        module.END = effective_end
        module.CUT_TRAIN = train_cut
        module.CUT_VALID = validation_cut
    compat.apply_runtime_patches()
    return effective_start, effective_end, train_cut, validation_cut


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--cache', default='./market-cache')
    arguments = parser.parse_args()

    source = Path(arguments.input)
    start, end, rows, timestamp_column = discover_timestamp_range(source)
    effective_start, effective_end, train_cut, validation_cut = patch_chronology(start, end)
    print({
        'source': str(source),
        'timestamp_column': timestamp_column,
        'rows': rows,
        'start': str(start),
        'end': str(end),
        'effective_start': str(effective_start),
        'effective_end': str(effective_end),
        'train_end': str(train_cut),
        'validation_end': str(validation_cut),
        'test_start': str(validation_cut),
    }, flush=True)

    run_module.run(
        'XAUUSD',
        str(source),
        Path(arguments.output),
        Path(arguments.cache),
        None,
    )


if __name__ == '__main__':
    main()
