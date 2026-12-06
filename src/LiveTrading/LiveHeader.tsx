import React from 'react';
import { ArrowLeft, Bitcoin, Clock3, Info, Newspaper, Star } from 'lucide-react';
import { getDisplayName } from '../lib/binance-api';
import { formatAssetPrice } from '../lib/price-format';
import { cn } from '../lib/utils';

type LiveMarket = 'spot' | 'futures';
type PriceFreshness = 'live' | 'delayed' | 'connecting' | 'offline';

interface LiveHeaderProps {
  symbol: string;
  price: number | null;
  change24h: number | null;
  absoluteChange24h: number | null;
  high24h: number | null;
  low24h: number | null;
  volume24h: number | null;
  volumeAsset: string;
  volatility: string;
  referenceTime: number | null;
  priceUpdatedAt: number | null;
  freshness: PriceFreshness;
  market: LiveMarket;
  timeframe: string;
  favorite: boolean;
  hasNews: boolean;
  onBack: () => void;
  onSymbolChange: (symbol: string) => void;
  onTimeframeChange: (timeframe: string) => void;
  onMarketChange: (market: LiveMarket) => void;
  onFavoriteToggle: () => void;
  onOpenInfo: () => void;
  onOpenNews: () => void;
}

const TIMEFRAMES = ['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'];

function formatStat(value: number | null, options?: { currency?: boolean; digits?: number }) {
  if (value === null || !Number.isFinite(value)) return '—';
  if (options?.currency) return formatAssetPrice(value, { currency: true, empty: '—' });
  return value.toLocaleString('en-US', { maximumFractionDigits: options?.digits ?? 2 });
}

function formatVolume(value: number | null, asset: string) {
  if (value === null || !Number.isFinite(value)) return '—';
  const amount = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(value);
  return asset ? `${amount} ${asset}` : amount;
}

export const LiveHeader: React.FC<LiveHeaderProps> = ({
  symbol,
  price,
  change24h,
  absoluteChange24h,
  high24h,
  low24h,
  volume24h,
  volumeAsset,
  volatility,
  referenceTime,
  priceUpdatedAt,
  freshness,
  market,
  timeframe,
  favorite,
  hasNews,
  onBack,
  onSymbolChange,
  onTimeframeChange,
  onMarketChange,
  onFavoriteToggle,
  onOpenInfo,
  onOpenNews,
}) => {
  const quote = ['USDT', 'USDC', 'BUSD', 'DAI'].find((suffix) => symbol.endsWith(suffix)) || '';
  const base = quote ? symbol.slice(0, -quote.length) : symbol;
  const assetName = getDisplayName(`${base}USDT`) || base || symbol;
  const quoteName = quote === 'USDT' ? 'Tether USDT' : quote || 'Mercado';
  const isPositive = (change24h ?? 0) >= 0;
  const freshnessLabel = {
    live: 'Tempo real',
    delayed: 'Atualização atrasada',
    connecting: 'Conectando',
    offline: 'Desconectado',
  }[freshness];
  const freshnessColor = freshness === 'live'
    ? 'bg-[#20D5A1]'
    : freshness === 'delayed' || freshness === 'connecting'
      ? 'bg-[#EAC15A]'
      : 'bg-[#F04B68]';
  const freshnessTextColor = freshness === 'live'
    ? 'text-[#20D5A1]'
    : freshness === 'delayed' || freshness === 'connecting'
      ? 'text-[#EAC15A]'
      : 'text-[#F04B68]';
  const priceTime = priceUpdatedAt
    ? new Date(priceUpdatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : '--:--';
  const snapshotTime = referenceTime
    ? new Date(referenceTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : '--:--';

  return (
    <div className="space-y-2">
      <header data-live-header="" className="rounded-[18px] border border-[#24313D] bg-[#080D13] px-2 py-1 sm:px-4 sm:py-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Voltar"
            title="Voltar"
            className="flex h-8 w-6 shrink-0 items-center justify-center rounded-lg text-white/75 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAC15A]/70 md:h-9 md:w-8"
          >
            <ArrowLeft size={19} />
          </button>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#F7931A] text-[#111] md:h-10 md:w-10">
            {base === 'BTC' ? <Bitcoin size={20} strokeWidth={2.1} className="md:h-[25px] md:w-[25px]" /> : <span className="text-xs font-black">{base.slice(0, 3) || '—'}</span>}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <input
                aria-label="Ativo"
                value={symbol}
                onChange={(event) => onSymbolChange(event.target.value.toUpperCase().replace(/\s/g, ''))}
                className="min-w-0 w-[112px] max-w-full truncate border-0 bg-transparent p-0 font-heading text-[17px] font-black text-white outline-none focus-visible:text-[#EAC15A] sm:w-[140px]"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={onFavoriteToggle}
                aria-label={favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                aria-pressed={favorite}
                title={favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition hover:bg-white/[0.06]', favorite ? 'text-[#EAC15A]' : 'text-white/45 hover:text-[#EAC15A]')}
              >
                <Star size={15} fill={favorite ? 'currentColor' : 'none'} />
              </button>
            </div>
            <p className="truncate text-[10px] leading-4 text-[#96A5B7]">{assetName} / {quoteName}</p>
          </div>

          <div className="hidden shrink-0 items-center gap-1.5 md:flex">
            <select
              aria-label="Timeframe de análise"
              value={timeframe}
              onChange={(event) => onTimeframeChange(event.target.value)}
              className="h-9 w-[76px] rounded-xl border border-[#24313D] bg-[#0A121B] px-2 text-center text-xs font-bold text-white outline-none focus:border-[#EAC15A]/60"
            >
              {TIMEFRAMES.map((item) => <option key={item} value={item}>{item.toUpperCase()}</option>)}
            </select>
            <button type="button" onClick={onOpenNews} disabled={!hasNews} aria-label="Notícias do ativo" title="Notícias do ativo" className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#24313D] bg-[#0A121B] text-white/65 hover:text-white disabled:cursor-not-allowed disabled:opacity-35">
              <Newspaper size={15} />
            </button>
            <button type="button" onClick={onOpenInfo} aria-label="Informações do ativo" title="Informações do ativo" className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#24313D] bg-[#0A121B] text-white/65 hover:text-white">
              <Info size={15} />
            </button>
            <select
              aria-label="Mercado"
              value={market}
              onChange={(event) => onMarketChange(event.target.value as LiveMarket)}
              className="h-9 rounded-xl border border-[#24313D] bg-[#101923] px-3 text-[10px] font-black uppercase tracking-[0.1em] text-white outline-none focus:border-[#EAC15A]/60"
            >
              <option value="futures">Futuros</option>
              <option value="spot">Spot</option>
            </select>
          </div>
        </div>

        <div className="mt-0 grid grid-cols-[1fr_auto_auto_auto] gap-1 border-t border-white/[0.07] pt-1 md:hidden">
          <select aria-label="Timeframe de análise" value={timeframe} onChange={(event) => onTimeframeChange(event.target.value)} className="h-8 min-w-0 rounded-lg border border-[#24313D] bg-[#0A121B] px-2 text-[10px] font-bold text-white outline-none focus:border-[#EAC15A]/60">
            {TIMEFRAMES.map((item) => <option key={item} value={item}>{item.toUpperCase()}</option>)}
          </select>
          <button type="button" onClick={onOpenNews} disabled={!hasNews} aria-label="Notícias do ativo" title="Notícias do ativo" className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#24313D] bg-[#0A121B] text-white/65 disabled:cursor-not-allowed disabled:opacity-35">
            <Newspaper size={15} />
          </button>
          <button type="button" onClick={onOpenInfo} aria-label="Informações do ativo" title="Informações do ativo" className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#24313D] bg-[#0A121B] text-white/65">
            <Info size={15} />
          </button>
          <select aria-label="Mercado" value={market} onChange={(event) => onMarketChange(event.target.value as LiveMarket)} className="h-8 w-[96px] max-w-[110px] rounded-lg border border-[#24313D] bg-[#101923] px-2 text-[9px] font-black uppercase text-white outline-none focus:border-[#EAC15A]/60">
            <option value="futures">Futuros</option>
            <option value="spot">Spot</option>
          </select>
        </div>
      </header>

      <section aria-label="Preço e mercado" className="rounded-[18px] border border-[#24313D] bg-[#080D13] px-3.5 py-1.5 sm:px-4 sm:py-3">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <h1 className="font-mono text-[25px] font-bold leading-none tracking-tight text-[#F7F8FA] sm:text-[29px]" data-testid="live-price">
                {formatStat(price, { currency: true })}
              </h1>
              <span className={cn('font-mono text-[11px] font-bold', change24h === null ? 'text-[#96A5B7]' : isPositive ? 'text-[#20D5A1]' : 'text-[#F04B68]')}>
                {absoluteChange24h === null || change24h === null
                  ? '—'
                  : `${absoluteChange24h >= 0 ? '+' : '-'}${formatStat(Math.abs(absoluteChange24h), { currency: true })} (${change24h >= 0 ? '+' : ''}${change24h.toFixed(2)}%)`}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className={cn('inline-flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-black/20 px-2 py-1 text-[9px] font-medium', freshnessTextColor)}>
              <span className={cn('h-1.5 w-1.5 rounded-full', freshnessColor, freshness === 'live' && 'animate-pulse')} />
              {freshnessLabel}
            </span>
            <span className="inline-flex items-center gap-1 text-[9px] tabular-nums text-[#96A5B7]">
              <Clock3 size={10} /> {priceTime}
            </span>
          </div>
        </div>

        <div role="group" aria-label={referenceTime ? `Métricas de 24h calculadas com candles de 1h; referência ${snapshotTime}` : 'Métricas 24h indisponíveis para este ativo'} className="mt-2 grid grid-cols-4 divide-x divide-white/[0.07] border-t border-white/[0.07] pt-2 sm:mt-3 sm:pt-2.5">
          <MarketMetric label="Máxima 24h" value={formatStat(high24h, { currency: true })} />
          <MarketMetric label="Mínima 24h" value={formatStat(low24h, { currency: true })} />
          <MarketMetric label="Volume 24h" value={formatVolume(volume24h, volumeAsset)} />
          <MarketMetric label="Volatilidade" value={volatility} />
        </div>
      </section>
    </div>
  );
};

function MarketMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 px-1.5 first:pl-0 last:pr-0 sm:px-2">
      <p className="truncate text-[8px] leading-3 text-[#96A5B7] sm:text-[9px]">{label}</p>
      <p className="mt-1 truncate text-[10px] font-semibold leading-3 text-[#F7F8FA] sm:text-[11px]">{value}</p>
    </div>
  );
}
