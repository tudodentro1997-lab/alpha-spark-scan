from .config import *


def detect_events(df: pd.DataFrame, direction: str, spec):
    target_pct,stop_pct,horizon,look,cool=spec
    high=df.high.to_numpy(float); low=df.low.to_numpy(float); close=df.close.to_numpy(float); total=len(df)
    events=[]; next_allowed=0
    for index in range(max(look,220),total-horizon):
        if index<next_allowed:
            continue
        if direction=='up':
            if low[index]>np.nanmin(low[index-look+1:index+1])+1e-12:
                continue
            target=close[index]*(1+target_pct/100); stop=close[index]*(1-stop_pct/100)
        else:
            if high[index]<np.nanmax(high[index-look+1:index+1])-1e-12:
                continue
            target=close[index]*(1-target_pct/100); stop=close[index]*(1+stop_pct/100)
        hit=None; invalid=False; max_favorable=-1e9; max_adverse=1e9
        for offset in range(1,horizon+1):
            if direction=='up':
                target_hit=high[index+offset]>=target; stop_hit=low[index+offset]<=stop
                max_favorable=max(max_favorable,(high[index+offset]/close[index]-1)*100)
                max_adverse=min(max_adverse,(low[index+offset]/close[index]-1)*100)
            else:
                target_hit=low[index+offset]<=target; stop_hit=high[index+offset]>=stop
                max_favorable=max(max_favorable,(1-low[index+offset]/close[index])*100)
                max_adverse=min(max_adverse,(1-high[index+offset]/close[index])*100)
            if target_hit and stop_hit:
                invalid=True; break
            if stop_hit:
                invalid=True; break
            if target_hit:
                hit=offset; break
        if hit is None or invalid:
            continue
        events.append({'event_index':index,'event_time':df.timestamp.iloc[index],'hit_index':index+hit,'hit_time':df.timestamp.iloc[index+hit],
                       'hit_bars':hit,'move_pct':max_favorable,'adverse_pct':max_adverse,'target_pct':target_pct,'stop_pct':stop_pct})
        next_allowed=index+max(cool,hit)
    return pd.DataFrame(events)


def build_label(total:int,events:pd.DataFrame,lead:int):
    labels=np.zeros(total,dtype=np.int8)
    for event_index in events.event_index.astype(int):
        labels[max(0,event_index-lead):event_index]=1
    return labels


def gen_conditions(df: pd.DataFrame, train_mask: np.ndarray):
    features=[column for column in BASE_FEATURES if column in df.columns]
    for timeframe in ['15m','1h','4h','1d']:
        features += [f'{timeframe}_{column}' for column in CTX_BASE if f'{timeframe}_{column}' in df.columns]
    features += [column for column in df.columns if column.startswith('btc_')]
    conditions=[]
    for feature in features:
        series=pd.to_numeric(df.loc[train_mask,feature],errors='coerce').replace([np.inf,-np.inf],np.nan).dropna()
        if len(series)<5000:
            continue
        if series.nunique()<=5:
            for value in sorted(series.unique()):
                conditions.append((f'{feature} == {value:g}',feature,'eq',float(value)))
        else:
            for value in series.quantile([.1,.2,.33,.67,.8,.9]).drop_duplicates().values:
                conditions.append((f'{feature} <= {value:.6g}',feature,'le',float(value)))
                conditions.append((f'{feature} >= {value:.6g}',feature,'ge',float(value)))
    for feature,values in MANUAL_THRESHOLDS.items():
        if feature not in df.columns:
            continue
        for value in values:
            conditions.append((f'{feature} <= {value:g}',feature,'le',float(value)))
            conditions.append((f'{feature} >= {value:g}',feature,'ge',float(value)))
    seen=set(); output=[]
    for condition in conditions:
        key=(condition[1],condition[2],round(condition[3],9))
        if key not in seen:
            seen.add(key); output.append(condition)
    return output


def masks_for(df:pd.DataFrame,conditions):
    masks=[]
    for _,feature,operator,value in conditions:
        series=pd.to_numeric(df[feature],errors='coerce').to_numpy(float)
        if operator=='le':
            mask=series<=value
        elif operator=='ge':
            mask=series>=value
        else:
            mask=series==value
        masks.append(mask & np.isfinite(series))
    return np.asarray(masks,dtype=bool)


def split_indices(df):
    timestamps=df.timestamp.astype('int64').to_numpy()
    return [np.where(timestamps<CUT_TRAIN.value)[0],np.where((timestamps>=CUT_TRAIN.value)&(timestamps<CUT_VALID.value))[0],np.where(timestamps>=CUT_VALID.value)[0]]


def metric(mask,labels,indices):
    selected=mask[indices]; signals=int(selected.sum()); hits=int(labels[indices][selected].sum()) if signals else 0
    return signals,(hits/signals if signals else np.nan),hits


def event_coverage(mask,events,lead,test_start_index):
    test_events=events[events.event_index>=test_start_index]
    if len(test_events)==0:
        return np.nan,0
    covered=sum(bool(mask[max(0,index-lead):index].any()) for index in test_events.event_index.astype(int))
    return covered/len(test_events),len(test_events)


def wilson(hits,total,z=1.96):
    if total<=0:
        return (np.nan,np.nan)
    probability=hits/total; denominator=1+z*z/total
    centre=(probability+z*z/(2*total))/denominator
    half=z*math.sqrt(probability*(1-probability)/total+z*z/(4*total*total))/denominator
    return max(0,centre-half),min(1,centre+half)


def mine_case(df,events,lead,conditions,condition_masks):
    labels=build_label(len(df),events,lead); train,validation,test=split_indices(df)
    bases=[float(labels[indices].mean()) for indices in [train,validation,test]]
    singles=[]
    min_train=max(500,int(len(train)*0.001)); min_validation=max(200,int(len(validation)*0.001))
    for condition_index,condition in enumerate(conditions):
        (train_n,train_precision,train_hits),(validation_n,validation_precision,validation_hits),(test_n,test_precision,test_hits)=[metric(condition_masks[condition_index],labels,indices) for indices in [train,validation,test]]
        if train_n<min_train or validation_n<min_validation or train_hits<30 or validation_hits<15:
            continue
        train_lift=train_precision/bases[0] if bases[0] else 0; validation_lift=validation_precision/bases[1] if bases[1] else 0
        if train_lift<1.08 or validation_lift<1.08:
            continue
        singles.append({'ids':(condition_index,),'features':(condition[1],),'rule':condition[0],
                        'selection_score':min(train_lift,validation_lift)*math.sqrt(validation_hits),
                        'train_n':train_n,'val_n':validation_n,'test_n':test_n,
                        'train_precision':train_precision,'val_precision':validation_precision,'test_precision':test_precision,
                        'train_lift':train_lift,'val_lift':validation_lift,'test_lift':test_precision/bases[2] if bases[2] else np.nan,
                        'train_hits':train_hits,'val_hits':validation_hits,'test_hits':test_hits})
    singles.sort(key=lambda row:(row['selection_score'],row['val_hits']),reverse=True)
    top=[]; used={}
    for row in singles:
        feature=row['features'][0]
        if used.get(feature,0)>=2:
            continue
        top.append(row); used[feature]=used.get(feature,0)+1
        if len(top)>=24:
            break
    pairs=[]
    for first,second in itertools.combinations(top[:20],2):
        if first['features'][0]==second['features'][0]:
            continue
        ids=(first['ids'][0],second['ids'][0]); mask=condition_masks[ids[0]]&condition_masks[ids[1]]
        (train_n,train_precision,train_hits),(validation_n,validation_precision,validation_hits),(test_n,test_precision,test_hits)=[metric(mask,labels,indices) for indices in [train,validation,test]]
        if train_n<300 or validation_n<120 or train_hits<24 or validation_hits<12:
            continue
        train_lift=train_precision/bases[0]; validation_lift=validation_precision/bases[1]
        if train_lift<1.15 or validation_lift<1.15:
            continue
        pairs.append({'ids':ids,'features':(first['features'][0],second['features'][0]),'rule':first['rule']+' AND '+second['rule'],
                      'selection_score':min(train_lift,validation_lift)*math.sqrt(validation_hits),
                      'train_n':train_n,'val_n':validation_n,'test_n':test_n,
                      'train_precision':train_precision,'val_precision':validation_precision,'test_precision':test_precision,
                      'train_lift':train_lift,'val_lift':validation_lift,'test_lift':test_precision/bases[2] if bases[2] else np.nan,
                      'train_hits':train_hits,'val_hits':validation_hits,'test_hits':test_hits})
    pairs.sort(key=lambda row:(row['selection_score'],row['val_hits']),reverse=True)
    triples=[]
    for pair in pairs[:12]:
        for single in top[:14]:
            if single['features'][0] in pair['features']:
                continue
            ids=pair['ids']+(single['ids'][0],); mask=condition_masks[ids[0]]&condition_masks[ids[1]]&condition_masks[ids[2]]
            (train_n,train_precision,train_hits),(validation_n,validation_precision,validation_hits),(test_n,test_precision,test_hits)=[metric(mask,labels,indices) for indices in [train,validation,test]]
            if train_n<200 or validation_n<80 or train_hits<20 or validation_hits<10:
                continue
            train_lift=train_precision/bases[0]; validation_lift=validation_precision/bases[1]
            if train_lift<1.25 or validation_lift<1.25:
                continue
            triples.append({'ids':ids,'features':pair['features']+(single['features'][0],),'rule':pair['rule']+' AND '+single['rule'],
                            'selection_score':min(train_lift,validation_lift)*math.sqrt(validation_hits),
                            'train_n':train_n,'val_n':validation_n,'test_n':test_n,
                            'train_precision':train_precision,'val_precision':validation_precision,'test_precision':test_precision,
                            'train_lift':train_lift,'val_lift':validation_lift,'test_lift':test_precision/bases[2] if bases[2] else np.nan,
                            'train_hits':train_hits,'val_hits':validation_hits,'test_hits':test_hits})
    triples.sort(key=lambda row:(row['selection_score'],row['val_hits']),reverse=True)
    candidates=top[:6]+pairs[:8]+triples[:8]
    if not candidates:
        return None,[],bases,labels
    best=max(candidates,key=lambda row:(min(row['train_lift'],row['val_lift'])*math.sqrt(row['val_hits']),row['val_precision']))
    mask=np.ones(len(df),dtype=bool)
    for condition_index in best['ids']:
        mask &= condition_masks[condition_index]
    coverage,test_events=event_coverage(mask,events,lead,test[0])
    confidence_low,confidence_high=wilson(best['test_hits'],best['test_n'])
    result={key:value for key,value in best.items() if key not in ['ids','features']}
    result.update({'base_train':bases[0],'base_val':bases[1],'base_test':bases[2],
                   'event_coverage_test':coverage,'test_events':test_events,
                   'test_ci_low':confidence_low,'test_ci_high':confidence_high,'_ids':best['ids']})
    return result,candidates,bases,labels


def yearly_stability(df,mask,labels,asset,direction,strength,lead,rule,base_all):
    rows=[]
    for year in sorted(df.timestamp.dt.year.unique()):
        indices=np.where(df.timestamp.dt.year.to_numpy()==year)[0]
        signals,precision,hits=metric(mask,labels,indices); base=float(labels[indices].mean()) if len(indices) else np.nan
        if signals==0:
            continue
        confidence_low,confidence_high=wilson(hits,signals)
        rows.append({'asset':asset,'direction':direction,'strength':strength,'lead':lead,'rule':rule,'year':int(year),
                     'signals':signals,'hits':hits,'precision':precision,'base_rate':base,
                     'lift':precision/base if base else np.nan,'ci_low':confidence_low,'ci_high':confidence_high})
    return rows


def legacy_tests(asset,df,events_map,conditions,condition_masks):
    definitions=[]
    if asset=='BTCUSDT':
        definitions.append(('BTC major UP old 10m','up','major','10m',[('range_position_20','le',0.3309),('return_3_pct','le',-0.072232),('stoch_k','le',20.224)]))
    if asset=='ETHUSDT':
        definitions.append(('ETH major UP old 30m','up','major','30m',[('range_position_50','le',0.1),('4h_structure_bias','le',-2),('15m_bb_percent_b','le',0.1)]))
        definitions.append(('ETH major DOWN old 10m','down','major','10m',[('range_position_20','ge',0.7825),('dist_ema_21_pct','ge',0),('stoch_k','ge',77.942)]))
    rows=[]; train,validation,test=split_indices(df)
    for name,direction,strength,lead_name,parts in definitions:
        if not all(feature in df.columns for feature,_,_ in parts):
            continue
        mask=np.ones(len(df),dtype=bool)
        for feature,operator,value in parts:
            series=pd.to_numeric(df[feature],errors='coerce').to_numpy(float)
            mask &= (series<=value if operator=='le' else series>=value) & np.isfinite(series)
        events=events_map[(direction,strength)]; lead=LEADS[lead_name]; labels=build_label(len(df),events,lead)
        for split,indices in [('train',train),('validation',validation),('test',test)]:
            signals,precision,hits=metric(mask,labels,indices); base=float(labels[indices].mean())
            coverage,event_count=event_coverage(mask,events,lead,indices[0]) if split=='test' else (np.nan,0)
            rows.append({'asset':asset,'name':name,'direction':direction,'strength':strength,'lead':lead_name,'split':split,
                         'signals':signals,'hits':hits,'precision':precision,'base_rate':base,
                         'lift':precision/base if base else np.nan,'event_coverage':coverage,'events':event_count})
    return rows
