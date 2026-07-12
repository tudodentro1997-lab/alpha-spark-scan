from .config import *
from .data_features import *
from .mining import *


def run(asset:str,input_path:str|None,out_dir:Path,cache_dir:Path,btc_context:str|None):
    out_dir.mkdir(parents=True,exist_ok=True)
    if asset in ['BTCUSDT','ETHUSDT']:
        base=download_binance_5m(asset,cache_dir)
    else:
        if not input_path:
            raise ValueError('--input required for XAUUSD')
        base=load_xau_csv(Path(input_path))
    print(asset,'bars',len(base),base.timestamp.min(),base.timestamp.max(),flush=True)
    dataset=build_dataset(base,asset,btc_context)
    print(asset,'features',len(dataset),len(dataset.columns),flush=True)
    if asset=='BTCUSDT':
        save_btc_context(dataset,out_dir/'btc_context.csv')
    training_mask=(dataset.timestamp<CUT_TRAIN).to_numpy()
    conditions=gen_conditions(dataset,training_mask)
    condition_masks=masks_for(dataset,conditions)
    print(asset,'conditions',len(conditions),flush=True)
    event_summary=[]; best_rows=[]; year_rows=[]; events_map={}; all_candidates=[]
    for strength,specification in SPECS[asset].items():
        for direction in ['up','down']:
            events=detect_events(dataset,direction,specification)
            events_map[(direction,strength)]=events
            events.to_csv(out_dir/f'events_{asset}_{direction}_{strength}.csv',index=False)
            event_summary.append({'asset':asset,'direction':direction,'strength':strength,'events_total':len(events),
                                  'events_train':int((events.event_time<CUT_TRAIN).sum()),
                                  'events_validation':int(((events.event_time>=CUT_TRAIN)&(events.event_time<CUT_VALID)).sum()),
                                  'events_test':int((events.event_time>=CUT_VALID).sum()),
                                  'median_move_pct':float(events.move_pct.median()) if len(events) else np.nan,
                                  'median_hit_minutes':float(events.hit_bars.median()*5) if len(events) else np.nan})
            for lead_name,lead in LEADS.items():
                best,candidates,bases,labels=mine_case(dataset,events,lead,conditions,condition_masks)
                for candidate in candidates:
                    row={key:value for key,value in candidate.items() if key not in ['ids','features']}
                    row.update({'asset':asset,'direction':direction,'strength':strength,'lead':lead_name})
                    all_candidates.append(row)
                if not best:
                    continue
                ids=best.pop('_ids'); mask=np.ones(len(dataset),dtype=bool)
                for condition_index in ids:
                    mask &= condition_masks[condition_index]
                best.update({'asset':asset,'direction':direction,'strength':strength,'lead':lead_name})
                best_rows.append(best)
                year_rows += yearly_stability(dataset,mask,labels,asset,direction,strength,lead_name,best['rule'],bases[2])
    summary=pd.DataFrame(event_summary); best_df=pd.DataFrame(best_rows); years=pd.DataFrame(year_rows); candidates_df=pd.DataFrame(all_candidates)
    legacy=pd.DataFrame(legacy_tests(asset,dataset,events_map,conditions,condition_masks))
    summary.to_csv(out_dir/'event_summary.csv',index=False)
    best_df.to_csv(out_dir/'best_signatures.csv',index=False)
    years.to_csv(out_dir/'signature_stability_by_year.csv',index=False)
    candidates_df.to_csv(out_dir/'candidate_signatures.csv',index=False)
    legacy.to_csv(out_dir/'legacy_signature_retest.csv',index=False)
    quality={'asset':asset,'bars':len(dataset),'start':str(dataset.timestamp.min()),'end':str(dataset.timestamp.max()),'missing_5m_ratio':None,
             'train_cut':str(CUT_TRAIN),'validation_cut':str(CUT_VALID),
             'source':'Binance Vision spot' if asset!='XAUUSD' else 'Dukascopy bid candles'}
    if asset!='XAUUSD':
        expected=int((END-START)/pd.Timedelta(minutes=5)); quality['missing_5m_ratio']=1-len(dataset)/expected
    (out_dir/'metadata.json').write_text(json.dumps(quality,indent=2),encoding='utf-8')
    report=[f'# Pré-movimento ampliado — {asset}\n\n',
            f'Período: {START.date()} a {END.date()}. Descoberta até 2022, validação 2023–2024 e teste final 2025–junho/2026.\n\n',
            '## Quantidade de movimentos\n\n| Direção | Classe | Total | Descoberta | Validação | Teste final | Movimento mediano | Tempo mediano |\n|---|---|---:|---:|---:|---:|---:|---:|\n']
    for _,row in summary.iterrows():
        report.append(f"| {row.direction.upper()} | {row.strength} | {int(row.events_total)} | {int(row.events_train)} | {int(row.events_validation)} | {int(row.events_test)} | {row.median_move_pct:.2f}% | {row.median_hit_minutes:.0f} min |\n")
    report.append('\n## Assinaturas escolhidas sem olhar o teste final\n\n| Direção | Classe | Antecedência | Regra | Base teste | Precisão teste | IC 95% | Lift | Sinais | Acertos | Cobertura |\n|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|\n')
    if not best_df.empty:
        for _,row in best_df.iterrows():
            report.append(f"| {row.direction.upper()} | {row.strength} | {row.lead} | `{row.rule}` | {row.base_test:.2%} | {row.test_precision:.2%} | {row.test_ci_low:.2%}–{row.test_ci_high:.2%} | {row.test_lift:.2f}x | {int(row.test_n)} | {int(row.test_hits)} | {row.event_coverage_test:.2%} |\n")
    report += ['\n## Leitura correta\n',
               '- A assinatura foi selecionada usando somente descoberta e validação; os números de teste vieram depois.\n',
               '- Precisão é a proporção de alertas que antecederam o movimento. Cobertura é quantos movimentos foram vistos pela assinatura.\n',
               '- Lift compara a precisão com a chance normal do movimento começar naquela janela.\n',
               '- O intervalo de confiança mostra a incerteza estatística; porcentagem alta com poucos sinais não será tratada como prova.\n',
               '\n## Limitações\n',
               '- Candles não mostram a sequência intrabar quando alvo e stop ocorrem na mesma vela; esses casos foram excluídos.\n',
               '- XAU usa candles bid e volume da Dukascopy; cripto usa Spot Binance.\n',
               '- Isto descobre assinaturas, não constitui recomendação de trade.\n']
    (out_dir/'REPORT.md').write_text(''.join(report),encoding='utf-8')
    print('DONE',asset,flush=True)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--asset',required=True,choices=['BTCUSDT','ETHUSDT','XAUUSD'])
    parser.add_argument('--input')
    parser.add_argument('--output',required=True)
    parser.add_argument('--cache',default='./market-cache')
    parser.add_argument('--btc-context')
    arguments=parser.parse_args()
    run(arguments.asset,arguments.input,Path(arguments.output),Path(arguments.cache),arguments.btc_context)


if __name__=='__main__':
    main()
