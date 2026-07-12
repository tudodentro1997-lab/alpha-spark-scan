from __future__ import annotations

import argparse
import io
import itertools
import json
import math
import os
import re
import sys
import time
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import requests

START = pd.Timestamp('2019-01-01T00:00:00Z')
END = pd.Timestamp('2026-07-01T00:00:00Z')
CUT_TRAIN = pd.Timestamp('2023-01-01T00:00:00Z')
CUT_VALID = pd.Timestamp('2025-01-01T00:00:00Z')
LEADS = {'10m': 2, '15m': 3, '30m': 6, '60m': 12}

SPECS = {
    'BTCUSDT': {
        'moderate': (0.8, 0.4, 24, 12, 12),
        'strong': (1.5, 0.75, 48, 12, 24),
        'major': (2.5, 1.25, 96, 24, 48),
    },
    'ETHUSDT': {
        'moderate': (1.0, 0.5, 24, 12, 12),
        'strong': (2.0, 1.0, 48, 12, 24),
        'major': (3.0, 1.5, 96, 24, 48),
    },
    'XAUUSD': {
        'moderate': (0.35, 0.20, 24, 12, 12),
        'strong': (0.75, 0.40, 48, 12, 24),
        'major': (1.25, 0.65, 96, 24, 48),
    },
}

BASE_FEATURES = [
    'return_1_pct','return_3_pct','return_6_pct','return_12_pct',
    'candle_range_pct','body_pct','upper_wick_pct','lower_wick_pct','close_location',
    'rsi_14','rsi_delta_1','rsi_slope_3','rsi_slope_6',
    'macd_hist_norm','macd_hist_delta_norm','macd_hist_slope_3_norm',
    'atr_pct','plus_di','minus_di','di_spread','adx_14','adx_delta_3',
    'dist_ema_9_pct','dist_ema_21_pct','dist_ema_50_pct','dist_ema_200_pct',
    'ema_9_slope_3_pct','ema_21_slope_3_pct','ema_50_slope_3_pct','ema_200_slope_3_pct',
    'ema_bull_alignment','ema_bear_alignment','ema_spread_9_21_pct','ema_spread_21_50_pct','ema_spread_50_200_pct',
    'bb_width_pct','bb_percent_b','bb_squeeze_rank_100','stoch_k','stoch_d',
    'obv_slope_rel','volume_relative','volume_zscore_50',
    'dist_vwap_24_pct','dist_vwap_48_pct','range_position_20','range_position_50',
    'structure_bias','dist_support_20_pct','dist_resistance_20_pct',
    'trend_regime','volatility_regime','hour_utc','day_of_week'
]
CTX_BASE = [
    'rsi_14','rsi_delta_1','rsi_slope_3','macd_hist_norm','macd_hist_delta_norm','macd_hist_slope_3_norm',
    'adx_14','adx_delta_3','plus_di','minus_di','di_spread','atr_pct',
    'dist_ema_9_pct','dist_ema_21_pct','dist_ema_50_pct','dist_ema_200_pct',
    'ema_9_slope_3_pct','ema_21_slope_3_pct','ema_50_slope_3_pct','ema_bull_alignment','ema_bear_alignment',
    'bb_width_pct','bb_percent_b','bb_squeeze_rank_100','stoch_k','stoch_d',
    'volume_relative','volume_zscore_50','dist_vwap_24_pct','dist_vwap_48_pct',
    'range_position_20','range_position_50','structure_bias','trend_regime','volatility_regime',
    'dist_support_20_pct','dist_resistance_20_pct'
]

MANUAL_THRESHOLDS = {
    'rsi_14':[25,30,35,40,45,50,55,60,65,70,75],
    'adx_14':[15,18,20,25,30,35,40,45],
    'bb_percent_b':[0,.1,.2,.3,.5,.7,.8,.9,1],
    'bb_squeeze_rank_100':[.1,.2,.3,.5,.7,.8,.9],
    'stoch_k':[10,20,30,40,50,60,70,80,90],
    'range_position_20':[.1,.2,.3,.5,.7,.8,.9],
    'range_position_50':[.1,.2,.3,.5,.7,.8,.9],
    'volume_relative':[.5,.7,1,1.2,1.5,2,3],
    'dist_ema_9_pct':[-2,-1,-.5,-.2,0,.2,.5,1,2],
    'dist_ema_21_pct':[-3,-2,-1,-.5,-.2,0,.2,.5,1,2,3],
    'dist_ema_200_pct':[-10,-5,-3,-2,-1,0,1,2,3,5,10],
}
for tf in ['15m','1h','4h','1d']:
    MANUAL_THRESHOLDS[f'{tf}_rsi_14'] = [30,35,40,45,50,55,60,65,70]
    MANUAL_THRESHOLDS[f'{tf}_adx_14'] = [15,18,20,25,30,35,40,45]
    MANUAL_THRESHOLDS[f'{tf}_bb_percent_b'] = [.1,.2,.3,.5,.7,.8,.9]
    MANUAL_THRESHOLDS[f'{tf}_range_position_50'] = [.1,.2,.3,.5,.7,.8,.9]
    MANUAL_THRESHOLDS[f'{tf}_dist_ema_21_pct'] = [-5,-3,-2,-1,0,1,2,3,5]
    MANUAL_THRESHOLDS[f'{tf}_dist_ema_200_pct'] = [-15,-10,-5,-3,0,3,5,10,15]
