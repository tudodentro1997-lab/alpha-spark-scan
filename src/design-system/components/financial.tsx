import { AndrosBadge } from './AndrosBadge';

export function MarketPrice({ formatted }: { formatted: string | null | undefined }) {
  return <span className="ads-financial-value">{formatted || 'Indisponível'}</span>;
}

export function TechnicalScore({ value }: { value: number | null | undefined }) {
  const valid = typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
  return <span aria-label={valid ? `Índice técnico ${value} de 100` : 'Índice técnico indisponível'} className="ads-financial-value">{valid ? `${value}/100` : '—'}</span>;
}

export function RiskBadge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'warning' | 'negative' }) {
  return <AndrosBadge className={`ads-risk ads-risk--${tone}`}>{label}</AndrosBadge>;
}

export function MarketStatus({ status }: { status: 'live' | 'delayed' | 'offline' | 'unknown' }) {
  const labels = { live: 'Ao vivo', delayed: 'Atrasado', offline: 'Desconectado', unknown: 'Não confirmado' };
  return <AndrosBadge className={`ads-market-status ads-market-status--${status}`}>{labels[status]}</AndrosBadge>;
}

type Levels = { entry?: string | null; stop?: string | null; target1?: string | null; target2?: string | null; validated: boolean };
export function TradeLevels({ entry, stop, target1, target2, validated }: Levels) {
  const values = [['Entrada', validated ? entry : null], ['Stop', stop], ['Alvo 1', target1], ['Alvo 2', target2]];
  return <dl className="ads-trade-levels">{values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Não definido'}</dd></div>)}</dl>;
}
