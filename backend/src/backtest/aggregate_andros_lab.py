#!/usr/bin/env python3
import collections
import json
import math
import pathlib
import sys

source_root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'collected')
output_root = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else 'aggregate')
output_root.mkdir(parents=True, exist_ok=True)


def number(value, fallback=0.0):
    try:
        parsed = float(value)
        return parsed if math.isfinite(parsed) else fallback
    except Exception:
        return fallback


def combine(rows):
    trades = sum(int(number(row['summary'].get('trades'))) for row in rows)
    wins = sum(int(number(row['summary'].get('wins'))) for row in rows)
    losses = sum(int(number(row['summary'].get('losses'))) for row in rows)
    gross_profit = sum(number(row['summary'].get('avgWin')) * int(number(row['summary'].get('wins'))) for row in rows)
    gross_loss = sum(number(row['summary'].get('avgLoss')) * int(number(row['summary'].get('losses'))) for row in rows)
    net_pnl = sum(number(row['summary'].get('netPnl')) for row in rows)
    windows = len(rows)
    positive = sum(1 for row in rows if number(row['summary'].get('netPnl')) > 0)
    return {
        'windows': windows,
        'trades': trades,
        'wins': wins,
        'losses': losses,
        'winRate': (wins / trades * 100) if trades else 0,
        'profitFactor': (gross_profit / gross_loss) if gross_loss > 0 else (999 if gross_profit > 0 else 0),
        'netPnl': net_pnl,
        'expectancy': (net_pnl / trades) if trades else 0,
        'avgReturnPct': sum(number(row['summary'].get('returnPct')) for row in rows) / windows if windows else 0,
        'maxDrawdownPct': max([number(row['summary'].get('maxDrawdownPct')) for row in rows] or [0]),
        'positiveWindows': positive,
        'positiveWindowPct': (positive / windows * 100) if windows else 0,
        'lookaheadFailures': sum(int(number(row.get('lookaheadFailures'))) for row in rows),
    }


files = sorted(source_root.rglob('lab_summary_*.json'))
records = []
parse_errors = []
for file in files:
    try:
        data = json.loads(file.read_text(encoding='utf-8'))
    except Exception as error:
        parse_errors.append({'file': str(file), 'error': str(error)})
        continue
    for mode in data.get('modes', []):
        records.append({
            'file': str(file),
            'phase': data.get('phase'),
            'split': data.get('split'),
            'symbol': data.get('display') or data.get('symbol'),
            'lookaheadFailures': data.get('lookaheadFailures', 0),
            'mode': mode.get('key'),
            'label': mode.get('label'),
            'summary': mode.get('summary') or {},
            'bySetup': mode.get('bySetup') or [],
            'bySide': mode.get('bySide') or [],
            'rejectedSummary': mode.get('rejectedSummary') or {},
            'movementCapture': mode.get('movementCapture') or {},
            'auditTrailSummary': mode.get('auditTrailSummary') or {},
        })

grouped = collections.defaultdict(list)
for record in records:
    grouped[(record['phase'], record['mode'], record['label'])].append(record)

rankings = []
for (phase, mode, label), rows in grouped.items():
    all_stats = combine(rows)
    calibration = combine([row for row in rows if row['split'] == 'calibration'])
    validation = combine([row for row in rows if row['split'] == 'validation'])
    eligible = (
        phase == 'candidate'
        and validation['windows'] >= 3
        and validation['trades'] >= 20
        and validation['profitFactor'] > 1.0
        and validation['expectancy'] > 0
        and validation['positiveWindowPct'] >= 50
        and validation['maxDrawdownPct'] < 15
        and validation['lookaheadFailures'] == 0
        and all_stats['profitFactor'] > 1.0
    )
    robust_score = (
        min(validation['profitFactor'], 3) * 3
        + min(all_stats['profitFactor'], 3) * 1.5
        + validation['positiveWindowPct'] / 25
        + max(-2, min(2, validation['expectancy'] * 100))
        - validation['maxDrawdownPct'] * 0.08
        + min(validation['trades'], 100) / 100
    ) if phase == 'candidate' else -999
    rankings.append({
        'phase': phase,
        'mode': mode,
        'label': label,
        'all': all_stats,
        'calibration': calibration,
        'validation': validation,
        'eligible': eligible,
        'robustScore': robust_score,
        'windows': sorted({f"{row['symbol']}:{row['split']}" for row in rows}),
    })

candidate_rankings = sorted(
    [row for row in rankings if row['phase'] == 'candidate'],
    key=lambda row: (row['eligible'], row['robustScore']),
    reverse=True,
)
eligible_candidates = [row for row in candidate_rankings if row['eligible']]
best = eligible_candidates[0] if eligible_candidates else (candidate_rankings[0] if candidate_rankings else None)
verdict = 'CANDIDATO_ROBUSTO_ENCONTRADO' if eligible_candidates else 'NO_IDEAL_SETUP_FOUND'

setup_groups = collections.defaultdict(list)
for record in records:
    if record['phase'] != 'candidate':
        continue
    for setup in record['bySetup']:
        trades = int(number(setup.get('trades')))
        setup_groups[(record['mode'], setup.get('key', 'UNKNOWN'))].append({
            'split': record['split'],
            'symbol': record['symbol'],
            'trades': trades,
            'wins': int(round(trades * number(setup.get('winRate')) / 100)),
            'pnl': number(setup.get('pnl')),
            'profitFactor': number(setup.get('profitFactor')),
        })

setup_rows = []
for (mode, setup), rows in setup_groups.items():
    trades = sum(row['trades'] for row in rows)
    wins = sum(row['wins'] for row in rows)
    validation_rows = [row for row in rows if row['split'] == 'validation']
    validation_trades = sum(row['trades'] for row in validation_rows)
    validation_pnl = sum(row['pnl'] for row in validation_rows)
    positive_windows = sum(1 for row in validation_rows if row['pnl'] > 0)
    setup_rows.append({
        'mode': mode,
        'setup': setup,
        'trades': trades,
        'winRate': wins / trades * 100 if trades else 0,
        'pnl': sum(row['pnl'] for row in rows),
        'validationTrades': validation_trades,
        'validationPnl': validation_pnl,
        'validationPositiveWindows': positive_windows,
        'validationWindows': len(validation_rows),
        'symbols': sorted({row['symbol'] for row in rows}),
    })
setup_rows.sort(key=lambda row: (row['validationPnl'], row['validationTrades']), reverse=True)

side_groups = collections.defaultdict(list)
for record in records:
    if record['phase'] != 'candidate':
        continue
    for side in record['bySide']:
        side_groups[(record['mode'], side.get('side', 'UNKNOWN'))].append({
            'split': record['split'],
            'symbol': record['symbol'],
            **side,
        })

side_rows = []
for (mode, side), rows in side_groups.items():
    validation = [row for row in rows if row['split'] == 'validation']
    trades = sum(int(number(row.get('trades'))) for row in rows)
    wins = sum(int(number(row.get('wins'))) for row in rows)
    side_rows.append({
        'mode': mode,
        'side': side,
        'trades': trades,
        'winRate': wins / trades * 100 if trades else 0,
        'netPnl': sum(number(row.get('netPnl')) for row in rows),
        'validationTrades': sum(int(number(row.get('trades'))) for row in validation),
        'validationNetPnl': sum(number(row.get('netPnl')) for row in validation),
        'validationPositiveWindows': sum(1 for row in validation if number(row.get('netPnl')) > 0),
        'validationWindows': len(validation),
    })
side_rows.sort(key=lambda row: (row['validationNetPnl'], row['validationTrades']), reverse=True)

rejection_counts = collections.Counter()
for record in records:
    if record['phase'] != 'candidate':
        continue
    for item in record['rejectedSummary'].get('topReasons', []):
        rejection_counts[item.get('reason', 'UNKNOWN')] += int(number(item.get('count')))

execution_status_files = sorted(source_root.rglob('execution_statuses.json'))
execution_statuses = {}
for file in execution_status_files:
    try:
        execution_statuses[str(file)] = json.loads(file.read_text(encoding='utf-8'))
    except Exception as error:
        execution_statuses[str(file)] = {'parseError': str(error)}

payload = {
    'schemaVersion': 'andros-iterative-engine-lab-aggregate-v1',
    'verdict': verdict,
    'filesFound': len(files),
    'records': len(records),
    'parseErrors': parse_errors,
    'executionStatuses': execution_statuses,
    'bestCandidate': best,
    'rankings': rankings,
    'candidateRankings': candidate_rankings,
    'setupRanking': setup_rows,
    'sideRanking': side_rows,
    'topRejections': rejection_counts.most_common(20),
    'integrityCorrectionsTested': [
        'RSI flat neutralizado em 50',
        'ADX Wilder corrigido sem pular a primeira atualizacao apos o seed',
        'derivativos sinteticos desativados no replay candidato',
        '1D deixou de ser reutilizado como falso 1W',
        'estado anterior do Execution Watcher preservado entre ciclos',
        'Nexus Agents Shadow isolados no candidato final',
    ],
    'selectionRules': {
        'minimumValidationWindows': 3,
        'minimumValidationTrades': 20,
        'minimumValidationProfitFactor': 1.0,
        'minimumValidationExpectancy': 0,
        'minimumPositiveValidationWindowsPct': 50,
        'maximumValidationDrawdownPct': 15,
        'lookaheadFailures': 0,
        'allSampleProfitFactorAbove': 1.0,
    },
}

json_path = output_root / 'andros_iterative_engine_lab.json'
json_path.write_text(json.dumps(payload, indent=2), encoding='utf-8')

lines = []
lines.append('# Andros — laboratório iterativo do motor de análise')
lines.append('')
lines.append(f'**Veredito:** `{verdict}`')
lines.append('')
lines.append(f'Arquivos de resultado encontrados: {len(files)}. Registros de modo/janela: {len(records)}.')
if parse_errors:
    lines.append(f'Arquivos com erro de leitura: {len(parse_errors)}.')
lines.append('')
lines.append('## Correções de integridade simuladas')
lines.append('')
for item in payload['integrityCorrectionsTested']:
    lines.append(f'- {item}')
lines.append('')
lines.append('## Ranking dos candidatos')
lines.append('')
lines.append('| Modo | Elegível | Trades validação | WR validação | PF validação | Expectativa | Janelas positivas | DD máximo | PF total |')
lines.append('|---|---:|---:|---:|---:|---:|---:|---:|---:|')
for row in candidate_rankings:
    validation = row['validation']
    total = row['all']
    lines.append(
        f"| {row['label']} | {'SIM' if row['eligible'] else 'NÃO'} | {validation['trades']} | "
        f"{validation['winRate']:.2f}% | {validation['profitFactor']:.2f} | {validation['expectancy']:.4f} | "
        f"{validation['positiveWindows']}/{validation['windows']} | {validation['maxDrawdownPct']:.2f}% | {total['profitFactor']:.2f} |"
    )
if not candidate_rankings:
    lines.append('| Nenhum resultado candidato produzido | NÃO | 0 | 0% | 0 | 0 | 0/0 | 0% | 0 |')
lines.append('')

if best:
    lines.append('## Melhor candidato observado')
    lines.append('')
    lines.append(f"- Modo: **{best['label']}**")
    lines.append(f"- Elegível pelos critérios mínimos: **{'sim' if best['eligible'] else 'não'}**")
    lines.append(
        f"- Validação: {best['validation']['trades']} trades, WR {best['validation']['winRate']:.2f}%, "
        f"PF {best['validation']['profitFactor']:.2f}, expectativa {best['validation']['expectancy']:.4f}, "
        f"DD {best['validation']['maxDrawdownPct']:.2f}%."
    )
    lines.append(
        f"- Total: PF {best['all']['profitFactor']:.2f}, PnL agregado {best['all']['netPnl']:.4f}, "
        f"janelas positivas {best['all']['positiveWindows']}/{best['all']['windows']}."
    )
    if not best['eligible']:
        lines.append('- Este é apenas o menos fraco da amostra. Não deve ser chamado de setup ideal nem levado à produção.')
    lines.append('')

lines.append('## Setups no período de validação')
lines.append('')
lines.append('| Modo | Setup | Trades validação | PnL validação | Janelas positivas | Trades totais | WR total |')
lines.append('|---|---|---:|---:|---:|---:|---:|')
for row in setup_rows[:25]:
    lines.append(
        f"| {row['mode']} | {row['setup']} | {row['validationTrades']} | {row['validationPnl']:.4f} | "
        f"{row['validationPositiveWindows']}/{row['validationWindows']} | {row['trades']} | {row['winRate']:.2f}% |"
    )
if not setup_rows:
    lines.append('| - | Nenhum trade | 0 | 0 | 0/0 | 0 | 0% |')
lines.append('')

lines.append('## Resultado por direção')
lines.append('')
lines.append('| Modo | Direção | Trades validação | PnL validação | Janelas positivas | Trades totais | WR total |')
lines.append('|---|---|---:|---:|---:|---:|---:|')
for row in side_rows:
    lines.append(
        f"| {row['mode']} | {row['side']} | {row['validationTrades']} | {row['validationNetPnl']:.4f} | "
        f"{row['validationPositiveWindows']}/{row['validationWindows']} | {row['trades']} | {row['winRate']:.2f}% |"
    )
if not side_rows:
    lines.append('| - | - | 0 | 0 | 0/0 | 0 | 0% |')
lines.append('')

lines.append('## Principais bloqueios')
lines.append('')
for reason, count in rejection_counts.most_common(15):
    lines.append(f'- {reason}: {count}')
if not rejection_counts:
    lines.append('- Sem dados de rejeição.')
lines.append('')

lines.append('## Interpretação obrigatória')
lines.append('')
if verdict == 'CANDIDATO_ROBUSTO_ENCONTRADO':
    lines.append('Existe um candidato que passou aos critérios mínimos desta pesquisa. Ele ainda precisa de um período final intocado e dados reais de OI, funding e fluxo antes de qualquer alteração de produção.')
else:
    lines.append('Nenhum modo passou aos critérios mínimos de robustez fora da amostra. A pesquisa não encontrou um setup ideal. Alterar a produção para forçar maioria de acertos seria overfitting.')
lines.append('')
lines.append('O objetivo não é maximizar win rate isolado. Um modo só é aceitável quando mantém expectativa positiva, Profit Factor acima de 1, drawdown controlado, resultados distribuídos entre ativos e zero lookahead.')
lines.append('')

md_path = output_root / 'andros_iterative_engine_lab.md'
md_path.write_text('\n'.join(lines) + '\n', encoding='utf-8')
print('\n'.join(lines))
