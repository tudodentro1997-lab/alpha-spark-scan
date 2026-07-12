from .config import *


def month_range(start: pd.Timestamp, end: pd.Timestamp):
    cur = pd.Timestamp(year=start.year, month=start.month, day=1, tz='UTC')
    stop = pd.Timestamp(year=end.year, month=end.month, day=1, tz='UTC')
    while cur < stop:
        yield cur
        cur = cur + pd.offsets.MonthBegin(1)


def download_binance_5m(symbol: str, cache_dir: Path) -> pd.DataFrame:
    cache_dir.mkdir(parents=True, exist_ok=True)
    frames = []
    session = requests.Session()
    columns = ['open_time','open','high','low','close','volume','close_time','quote_volume','trades','taker_buy_base','taker_buy_quote','ignore']
    for month in month_range(START, END):
        ym = month.strftime('%Y-%m')
        local = cache_dir / f'{symbol}-5m-{ym}.zip'
        if not local.exists():
            url = f'https://data.binance.vision/data/spot/monthly/klines/{symbol}/5m/{symbol}-5m-{ym}.zip'
            ok = False
            for attempt in range(4):
                try:
                    r = session.get(url, timeout=90)
                    if r.status_code == 200 and len(r.content) > 100:
                        local.write_bytes(r.content)
                        ok = True
                        break
                    if r.status_code == 404:
                        break
                except Exception:
                    time.sleep(2 * (attempt + 1))
            if not ok:
                print(f'skip {symbol} {ym}', flush=True)
                continue
        try:
            with zipfile.ZipFile(local) as z:
                names = [n for n in z.namelist() if n.endswith('.csv')]
                if not names:
                    continue
                with z.open(names[0]) as f:
                    df = pd.read_csv(f, header=None, names=columns)
        except Exception as e:
            print(f'bad zip {local}: {e}', flush=True)
            continue
        frames.append(df)
    if not frames:
        raise RuntimeError(f'No Binance data for {symbol}')
    df = pd.concat(frames, ignore_index=True)
    ts = pd.to_numeric(df['open_time'], errors='coerce')
    ts = np.where(ts > 10**15, ts / 1000.0, ts)
    df['timestamp'] = pd.to_datetime(ts, unit='ms', utc=True) + pd.Timedelta(minutes=5)
    for c in ['open','high','low','close','volume']:
        df[c] = pd.to_numeric(df[c], errors='coerce')
    df = df[['timestamp','open','high','low','close','volume']]
    df = df[(df.timestamp >= START) & (df.timestamp < END)]
    return clean_bars(df)


def load_xau_csv(path: Path) -> pd.DataFrame:
    candidates = [path] if path.is_file() else sorted(path.rglob('*.csv'))
    if not candidates:
        raise FileNotFoundError(f'No XAU CSV under {path}')
    source = max(candidates, key=lambda p: p.stat().st_size)
    print(f'XAU source: {source} ({source.stat().st_size} bytes)', flush=True)
    df = pd.read_csv(source)
    lower = {c.lower(): c for c in df.columns}
    required = ['timestamp','open','high','low','close']
    if not all(k in lower for k in required):
        df = pd.read_csv(source, header=None)
        if df.shape[1] < 5:
            raise ValueError(f'Unexpected XAU columns: {df.head()}')
        names = ['timestamp','open','high','low','close','volume'][:df.shape[1]]
        df.columns = names
    else:
        df = df.rename(columns={original: normalized for normalized, original in lower.items()})
    if 'volume' not in df.columns:
        df['volume'] = 1.0
    raw_ts = df['timestamp']
    if pd.api.types.is_numeric_dtype(raw_ts):
        values = pd.to_numeric(raw_ts, errors='coerce')
        unit = 'ms' if values.dropna().median() > 10**11 else 's'
        df['timestamp'] = pd.to_datetime(values, unit=unit, utc=True)
    else:
        df['timestamp'] = pd.to_datetime(raw_ts, utc=True, errors='coerce')
    df['timestamp'] = df['timestamp'] + pd.Timedelta(minutes=5)
    for c in ['open','high','low','close','volume']:
        df[c] = pd.to_numeric(df[c], errors='coerce')
    df = df[['timestamp','open','high','low','close','volume']]
    df = df[(df.timestamp >= START) & (df.timestamp < END)]
    return clean_bars(df)


def clean_bars(df: pd.DataFrame) -> pd.DataFrame:
    df = df.replace([np.inf,-np.inf], np.nan).dropna(subset=['timestamp','open','high','low','close'])
    df = df[(df.open > 0) & (df.high > 0) & (df.low > 0) & (df.close > 0)]
    df['volume'] = df['volume'].fillna(0).clip(lower=0)
    return df.sort_values('timestamp').drop_duplicates('timestamp').reset_index(drop=True)


def rma(series: pd.Series, period: int):
    return series.ewm(alpha=1/period, adjust=False, min_periods=period).mean()


def calc_rsi(close: pd.Series, period=14):
    diff = close.diff()
    gain = diff.clip(lower=0)
    loss = -diff.clip(upper=0)
    avg_gain, avg_loss = rma(gain,period), rma(loss,period)
    rs = avg_gain / avg_loss.replace(0,np.nan)
    out = 100 - 100/(1+rs)
    return out.where(avg_loss != 0, 100)


def calc_adx(frame: pd.DataFrame, period=14):
    high, low, close = frame.high, frame.low, frame.close
    up = high.diff(); down = -low.diff()
    plus_dm = pd.Series(np.where((up>down)&(up>0),up,0.0),index=frame.index)
    minus_dm = pd.Series(np.where((down>up)&(down>0),down,0.0),index=frame.index)
    true_range = pd.concat([high-low,(high-close.shift()).abs(),(low-close.shift()).abs()],axis=1).max(axis=1)
    atr = rma(true_range,period)
    plus_di = 100*rma(plus_dm,period)/atr.replace(0,np.nan)
    minus_di = 100*rma(minus_dm,period)/atr.replace(0,np.nan)
    dx = 100*(plus_di-minus_di).abs()/(plus_di+minus_di).replace(0,np.nan)
    return atr,plus_di,minus_di,rma(dx,period)


def add_features(df: pd.DataFrame) -> pd.DataFrame:
    x = df.copy()
    o,h,l,c,v = x.open,x.high,x.low,x.close,x.volume
    for n in [1,3,6,12,24]:
        x[f'return_{n}_pct'] = c.pct_change(n)*100
    x['candle_range_pct'] = (h-l)/c*100
    x['body_pct'] = (c-o)/o*100
    x['upper_wick_pct'] = (h-pd.concat([o,c],axis=1).max(axis=1))/c*100
    x['lower_wick_pct'] = (pd.concat([o,c],axis=1).min(axis=1)-l)/c*100
    x['close_location'] = (c-l)/(h-l).replace(0,np.nan)
    for period in [9,21,50,200]:
        ema = c.ewm(span=period,adjust=False,min_periods=period).mean()
        x[f'ema_{period}'] = ema
        x[f'dist_ema_{period}_pct'] = (c/ema-1)*100
        x[f'ema_{period}_slope_3_pct'] = ema.pct_change(3)/3*100
    x['ema_bull_alignment'] = ((x.ema_9>x.ema_21)&(x.ema_21>x.ema_50)&(x.ema_50>x.ema_200)).astype('int8')
    x['ema_bear_alignment'] = ((x.ema_9<x.ema_21)&(x.ema_21<x.ema_50)&(x.ema_50<x.ema_200)).astype('int8')
    x['ema_spread_9_21_pct'] = (x.ema_9/x.ema_21-1)*100
    x['ema_spread_21_50_pct'] = (x.ema_21/x.ema_50-1)*100
    x['ema_spread_50_200_pct'] = (x.ema_50/x.ema_200-1)*100
    x['rsi_14'] = calc_rsi(c)
    x['rsi_delta_1'] = x.rsi_14.diff()
    x['rsi_slope_3'] = x.rsi_14.diff(3)/3
    x['rsi_slope_6'] = x.rsi_14.diff(6)/6
    ema12 = c.ewm(span=12,adjust=False,min_periods=12).mean()
    ema26 = c.ewm(span=26,adjust=False,min_periods=26).mean()
    macd = ema12-ema26
    signal = macd.ewm(span=9,adjust=False,min_periods=9).mean()
    histogram = macd-signal
    x['macd_hist_norm'] = histogram/c*100
    x['macd_hist_delta_norm'] = histogram.diff()/c*100
    x['macd_hist_slope_3_norm'] = histogram.diff(3)/3/c*100
    atr,plus_di,minus_di,adx = calc_adx(x)
    x['atr_14'] = atr; x['atr_pct'] = atr/c*100
    x['plus_di'] = plus_di; x['minus_di'] = minus_di; x['di_spread'] = plus_di-minus_di
    x['adx_14'] = adx; x['adx_delta_3'] = adx.diff(3)/3
    middle = c.rolling(20,min_periods=20).mean(); std=c.rolling(20,min_periods=20).std(ddof=0)
    x['bb_width_pct'] = (4*std)/middle*100
    lower=middle-2*std; upper=middle+2*std
    x['bb_percent_b'] = (c-lower)/(upper-lower).replace(0,np.nan)
    x['bb_squeeze_rank_100'] = x.bb_width_pct.rolling(100,min_periods=50).rank(pct=True)
    low14=l.rolling(14,min_periods=14).min(); high14=h.rolling(14,min_periods=14).max()
    x['stoch_k']=(c-low14)/(high14-low14).replace(0,np.nan)*100
    x['stoch_d']=x.stoch_k.rolling(3,min_periods=3).mean()
    signed=np.where(c>c.shift(),v,np.where(c<c.shift(),-v,0))
    x['obv']=pd.Series(signed,index=x.index).fillna(0).cumsum()
    x['obv_slope_rel']=(x.obv.diff(10)/10)/v.rolling(10,min_periods=10).mean().replace(0,np.nan)
    volume_mean=v.rolling(20,min_periods=20).mean()
    x['volume_relative']=v/volume_mean.replace(0,np.nan)
    x['volume_zscore_50']=(v-v.rolling(50,min_periods=30).mean())/v.rolling(50,min_periods=30).std(ddof=0).replace(0,np.nan)
    typical_price=(h+l+c)/3
    for window in [24,48]:
        vwap=(typical_price*v).rolling(window,min_periods=window).sum()/v.rolling(window,min_periods=window).sum().replace(0,np.nan)
        x[f'dist_vwap_{window}_pct']=(c/vwap-1)*100
    for window in [20,50]:
        resistance=h.shift(1).rolling(window,min_periods=window).max(); support=l.shift(1).rolling(window,min_periods=window).min()
        x[f'dist_resistance_{window}_pct']=(resistance/c-1)*100
        x[f'dist_support_{window}_pct']=(c/support-1)*100
        x[f'range_position_{window}']=(c-support)/(resistance-support).replace(0,np.nan)
    higher_high=(h>h.shift(1).rolling(5,min_periods=5).max()).astype('int8')
    lower_low=(l<l.shift(1).rolling(5,min_periods=5).min()).astype('int8')
    x['structure_bias']=higher_high.rolling(20,min_periods=10).sum()-lower_low.rolling(20,min_periods=10).sum()
    x['trend_regime']=np.select([(adx>=25)&(x.ema_bull_alignment==1),(adx>=25)&(x.ema_bear_alignment==1),adx<18],[1,-1,0],default=2).astype('int8')
    x['volatility_regime'] = x.atr_pct.rolling(500,min_periods=100).rank(pct=True)
    x['hour_utc']=x.timestamp.dt.hour.astype('int8')
    x['day_of_week']=x.timestamp.dt.dayofweek.astype('int8')
    return x


def resample_features(base: pd.DataFrame, frequency: str, prefix: str) -> pd.DataFrame:
    resampled = (base.set_index('timestamp')
         .resample(frequency,label='right',closed='right',origin='epoch')
         .agg({'open':'first','high':'max','low':'min','close':'last','volume':'sum'})
         .dropna(subset=['open','high','low','close']).reset_index())
    features = add_features(resampled)
    keep=['timestamp']+[column for column in CTX_BASE if column in features.columns]
    return features[keep].rename(columns={column:f'{prefix}_{column}' for column in keep if column!='timestamp'})


def build_dataset(base: pd.DataFrame, asset: str, btc_context_path: str|None=None) -> pd.DataFrame:
    dataset=add_features(base)
    for frequency,prefix in [('15min','15m'),('1h','1h'),('4h','4h'),('1D','1d')]:
        context=resample_features(base,frequency,prefix)
        dataset=pd.merge_asof(dataset.sort_values('timestamp'),context.sort_values('timestamp'),on='timestamp',direction='backward')
    if asset=='ETHUSDT' and btc_context_path:
        btc=pd.read_csv(btc_context_path,parse_dates=['timestamp'])
        btc['timestamp']=pd.to_datetime(btc.timestamp,utc=True)
        dataset=pd.merge_asof(dataset.sort_values('timestamp'),btc.sort_values('timestamp'),on='timestamp',direction='backward')
    dataset=dataset[(dataset.timestamp>=START)&(dataset.timestamp<END)].reset_index(drop=True)
    for column in dataset.columns:
        if column != 'timestamp' and dataset[column].dtype=='float64':
            dataset[column]=dataset[column].astype('float32')
    return dataset


def save_btc_context(df: pd.DataFrame, path: Path):
    columns=['timestamp']
    for column in BASE_FEATURES:
        if column in df.columns and column in ['return_1_pct','return_3_pct','return_6_pct','return_12_pct','rsi_14','rsi_slope_3','macd_hist_delta_norm','adx_14','dist_ema_9_pct','dist_ema_21_pct','dist_ema_200_pct','bb_percent_b','stoch_k','range_position_20','range_position_50','trend_regime','volume_relative']:
            columns.append(column)
    for column in list(df.columns):
        if column.startswith('1h_') and column.split('1h_',1)[1] in ['rsi_14','adx_14','dist_ema_21_pct','dist_ema_200_pct','bb_percent_b','stoch_k','range_position_50','trend_regime']:
            columns.append(column)
    output=df[columns].copy().rename(columns={column:f'btc_{column}' for column in columns if column!='timestamp'})
    output.to_csv(path,index=False)
