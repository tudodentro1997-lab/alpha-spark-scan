import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Newspaper, Search } from 'lucide-react';
import type { MarketOverview } from '@/lib/exchange-hub-api';
import type { MarketNavigationAsset } from '@/lib/market-navigation';
import { buildHeatmapCells, isHeatmapStale } from '@/lib/crypto-heatmap';
import { fetchHomeCandles } from '@/lib/home-market-data';

interface Props {
  overview: MarketOverview | null;
  pairs: string[];
  onAnalyze: (asset: MarketNavigationAsset) => void;
  onLive: (asset: MarketNavigationAsset) => void;
  onNews: (asset: MarketNavigationAsset) => void;
  variant?: 'default' | 'home';
}

const categories: Record<string, string[]> = {
  'Top Ativos': [],
  'Layer 1': ['BTC', 'ETH', 'BNB', 'XRP', 'SOL', 'ADA', 'AVAX', 'DOT', 'TRX', 'TON', 'NEAR', 'ATOM', 'SUI'],
  DeFi: ['UNI', 'AAVE', 'MKR', 'CRV', 'COMP', 'SUSHI', 'LINK', 'LDO', 'INJ', 'RUNE'],
  IA: ['FET', 'RENDER', 'TAO', 'AI', 'ARKM', 'WLD', 'OCEAN'],
  Memes: ['DOGE', 'SHIB', 'PEPE', 'FLOKI', 'BONK', 'WIF', 'BOME', 'MEME'],
  Stablecoins: ['USDT', 'USDC', 'DAI', 'FDUSD', 'TUSD', 'USDE', 'USDP'],
};
const homeTopOrder = ['BTC', 'ETH', 'BNB', 'XRP', 'USDC', 'TRX', 'ZEC', 'LINK', 'ADA', 'LTC'];

function MiniSparkline({ values, positive }: { values?: number[]; positive: boolean }) {
  if (!values || values.length < 2) return <span className="andros-sparkline-empty" aria-label="Histórico indisponível" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${27 - ((value - min) / range) * 24}`).join(' ');
  return <svg className="andros-sparkline" viewBox="0 0 100 30" preserveAspectRatio="none" aria-label="Variação histórica real">
    <polyline points={points} fill="none" stroke={positive ? '#20c997' : '#f05b70'} strokeWidth="2" vectorEffect="non-scaling-stroke" />
  </svg>;
}

export function CryptoHeatmap({ overview, pairs, onAnalyze, onLive, onNews, variant = 'default' }: Props) {
  const [selected, setSelected] = useState<MarketNavigationAsset | null>(null);
  const [category, setCategory] = useState('Top Ativos');
  const [sparklines, setSparklines] = useState<Record<string, number[]>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 60_000);
    const refresh = () => { if (!document.hidden) setNow(Date.now()); };
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  const cells = useMemo(() => buildHeatmapCells(overview, pairs, variant === 'home' ? 60 : 12), [overview, pairs, variant]);
  const visibleCells = useMemo(() => {
    if (category === 'Top Ativos' && variant === 'home') {
      const byBase = new Map(cells.map(cell => [cell.asset.base.toUpperCase(), cell]));
      const preferred = homeTopOrder.flatMap(base => byBase.has(base) ? [byBase.get(base)!] : []);
      const preferredPairs = new Set(preferred.map(cell => cell.asset.pair));
      return [...preferred, ...cells.filter(cell => !preferredPairs.has(cell.asset.pair))].slice(0, 10);
    }
    if (category === 'Top Ativos') return cells;
    const allowed = new Set(categories[category] || []);
    return cells.filter(({ asset }) => allowed.has(asset.base.toUpperCase())).slice(0, variant === 'home' ? 10 : 60);
  }, [cells, category, variant]);
  const sparklineKey = visibleCells.map(({ asset }) => asset.pair).join('|');
  useEffect(() => {
    if (variant !== 'home' || !visibleCells.length) return;
    let active = true;
    const load = async () => {
      const next: Record<string, number[]> = {};
      for (let offset = 0; offset < visibleCells.length; offset += 3) {
        const batch = visibleCells.slice(offset, offset + 3);
        const results = await Promise.all(batch.map(async ({ asset }) => {
          const candles = await fetchHomeCandles(asset.pair, '15m', 32, 'spot');
          return [asset.pair, candles.map(candle => candle.close)] as const;
        }));
        for (const [pair, values] of results) if (values.length > 1) next[pair] = values;
        if (!active) return;
      }
      setSparklines(next);
    };
    void load();
    return () => { active = false; };
  // The key changes only when the visible asset set changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, sparklineKey]);
  const timestamp = overview?.moversReceivedAt ? Date.parse(overview.moversReceivedAt) : NaN;
  const stale = isHeatmapStale(overview?.moversReceivedAt, now);
  const maxVolume = Math.max(1, ...visibleCells.map(c => c.volume));
  const selectedCell = selected ? cells.find(cell => cell.asset.pair === selected.pair) : undefined;
  return <section aria-label="Mapa de calor cripto" className={variant === 'home' ? 'andros-home-heatmap' : 'space-y-3 border-t border-white/10 pt-4'}>
    <div className="andros-heatmap-heading"><div className="andros-home-section-title"><span className="andros-section-icon">▦</span><div><h2>Mapa de calor cripto</h2><p>Binance Spot · Variação 24h{stale ? ' · dados desatualizados' : ''}</p></div></div>
      {variant === 'default' && <span className="text-xs text-white/50">Área por faixas de volume USDT 24h</span>}
    </div>
    {variant === 'default' && <p className="text-xs text-white/50">Maiores variações disponíveis · {Number.isFinite(timestamp) ? `recebido ${new Date(timestamp).toLocaleString('pt-BR')}` : 'horário indisponível'}{stale ? ' · dados possivelmente desatualizados' : ''}</p>}
    <div className={variant === 'home' ? 'andros-heatmap-grid' : 'grid grid-cols-3 sm:grid-cols-6 gap-1 auto-rows-[70px]'}>
      {visibleCells.map(({asset,change,volume}, index) => <button key={asset.pair} type="button" onClick={() => setSelected(asset)} title={`${asset.pair}: ${change.toFixed(2)}%, volume ${volume.toLocaleString('pt-BR')} USDT`}
        className={variant === 'home' ? `andros-heatmap-tile ${index < 4 ? 'andros-heatmap-tile-primary' : ''}` : `min-w-0 rounded border border-white/10 p-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${volume / maxVolume > .35 ? 'col-span-2' : ''}`}
        style={{ backgroundColor: change > 0 ? `rgba(5,150,105,${0.18 + Math.min(Math.abs(change), 8) / 24})` : change < 0 ? `rgba(190,35,65,${0.18 + Math.min(Math.abs(change), 8) / 24})` : '#30363e' }}>
        <span className="andros-heatmap-asset">{asset.base}</span><span className={`andros-heatmap-change ${change > 0 ? 'is-positive' : change < 0 ? 'is-negative' : ''}`}>{change > 0 ? '+' : ''}{change.toFixed(2)}%</span>
        {variant === 'home' && <MiniSparkline values={sparklines[asset.pair]} positive={change >= 0} />}
      </button>)}
      {!visibleCells.length && <p className="andros-home-empty">{cells.length ? 'Nenhum ativo desta categoria está entre os movimentos recebidos.' : 'Mapa indisponível: pares e volumes confirmados ainda não chegaram.'}</p>}
    </div>
    {variant === 'home' && <div className="andros-heatmap-filters" aria-label="Filtrar mapa de calor">
      {Object.keys(categories).map(item => <button type="button" key={item} onClick={() => setCategory(item)} className={category === item ? 'is-selected' : ''} aria-pressed={category === item}>{item}</button>)}
    </div>}
    {variant === 'default' && <div className="flex gap-3 text-xs text-white/60" aria-label="Legenda"><span className="text-rose-400">■ Queda</span><span>■ Neutro</span><span className="text-emerald-400">■ Alta</span></div>}
    {selected && selectedCell && <div className="flex flex-wrap items-center gap-2 text-sm text-white"><strong>{selected.pair} · Spot</strong><span className="text-xs text-white/60">24h: {selectedCell.change.toFixed(2)}% · volume: {selectedCell.volume.toLocaleString('pt-BR')} USDT</span>
      <button type="button" className="flex items-center gap-1 rounded border border-white/15 px-2 py-1" onClick={() => onAnalyze(selected)}><Search size={14}/> Analisar</button>
      <button type="button" className="flex items-center gap-1 rounded border border-white/15 px-2 py-1" onClick={() => onLive(selected)}><BarChart3 size={14}/> Live Pro</button>
      <button type="button" className="flex items-center gap-1 rounded border border-white/15 px-2 py-1" onClick={() => onNews(selected)}><Newspaper size={14}/> Notícias</button>
    </div>}
  </section>;
}
