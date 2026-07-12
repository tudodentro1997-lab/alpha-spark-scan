from .config import *


def split_indices_utc(df):
    timestamps = pd.to_datetime(df['timestamp'], utc=True)
    train = np.where((timestamps < CUT_TRAIN).to_numpy())[0]
    validation = np.where(((timestamps >= CUT_TRAIN) & (timestamps < CUT_VALID)).to_numpy())[0]
    test = np.where((timestamps >= CUT_VALID).to_numpy())[0]
    if not len(train) or not len(validation) or not len(test):
        raise RuntimeError(
            f'Invalid chronological split: train={len(train)}, validation={len(validation)}, test={len(test)}; '
            f'range={timestamps.min()}..{timestamps.max()}'
        )
    return [train, validation, test]


def detect_events_contiguous(df: pd.DataFrame, direction: str, spec):
    target_pct, stop_pct, horizon, look, cooldown = spec
    high = df.high.to_numpy(float)
    low = df.low.to_numpy(float)
    close = df.close.to_numpy(float)
    timestamps = pd.to_datetime(df.timestamp, utc=True).astype('int64').to_numpy()
    five_minutes_ns = 5 * 60 * 1_000_000_000
    tolerance_ns = 60 * 1_000_000_000
    total = len(df)
    events = []
    next_allowed = 0

    for index in range(max(look, 220), total - horizon):
        if index < next_allowed:
            continue

        look_start = index - look + 1
        expected_look_span = (look - 1) * five_minutes_ns
        if timestamps[index] - timestamps[look_start] > expected_look_span + tolerance_ns:
            continue

        if direction == 'up':
            if low[index] > np.nanmin(low[look_start:index + 1]) + 1e-12:
                continue
            target = close[index] * (1 + target_pct / 100)
            stop = close[index] * (1 - stop_pct / 100)
        else:
            if high[index] < np.nanmax(high[look_start:index + 1]) - 1e-12:
                continue
            target = close[index] * (1 - target_pct / 100)
            stop = close[index] * (1 + stop_pct / 100)

        hit = None
        invalid = False
        max_favorable = -1e9
        max_adverse = 1e9

        for offset in range(1, horizon + 1):
            expected_span = offset * five_minutes_ns
            if timestamps[index + offset] - timestamps[index] > expected_span + tolerance_ns:
                invalid = True
                break

            if direction == 'up':
                target_hit = high[index + offset] >= target
                stop_hit = low[index + offset] <= stop
                max_favorable = max(max_favorable, (high[index + offset] / close[index] - 1) * 100)
                max_adverse = min(max_adverse, (low[index + offset] / close[index] - 1) * 100)
            else:
                target_hit = low[index + offset] <= target
                stop_hit = high[index + offset] >= stop
                max_favorable = max(max_favorable, (1 - low[index + offset] / close[index]) * 100)
                max_adverse = min(max_adverse, (1 - high[index + offset] / close[index]) * 100)

            if target_hit and stop_hit:
                invalid = True
                break
            if stop_hit:
                invalid = True
                break
            if target_hit:
                hit = offset
                break

        if hit is None or invalid:
            continue

        events.append({
            'event_index': index,
            'event_time': df.timestamp.iloc[index],
            'hit_index': index + hit,
            'hit_time': df.timestamp.iloc[index + hit],
            'hit_bars': hit,
            'move_pct': max_favorable,
            'adverse_pct': max_adverse,
            'target_pct': target_pct,
            'stop_pct': stop_pct,
        })
        next_allowed = index + max(cooldown, hit)

    return pd.DataFrame(events)


def apply_runtime_patches():
    from . import mining
    mining.split_indices = split_indices_utc
    mining.detect_events = detect_events_contiguous
