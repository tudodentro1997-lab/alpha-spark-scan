import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Coins, RefreshCw, Wallet, ChevronDown, ChevronUp } from "lucide-react";
import { formatUSD, listPersonalHoldAssets, PersonalHoldAsset } from "@/lib/fundamental-api";
import { cn } from "@/lib/utils";
import { getUserFacingErrorMessage } from "@/lib/public-messages";

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

function formatPct(value?: number | null) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "Indisponível";
  return `${number >= 0 ? "+" : ""}${number.toFixed(2)}%`;
}

function formatDateTime(value?: string | null) {
  if (!value) return "sem leitura";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "sem leitura";
  return date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function HoldPortfolioPanel({ onAnalyze }: { onAnalyze?: (symbol: string) => void }) {
  const [assets, setAssets] = useState<PersonalHoldAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const loadPortfolio = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await listPersonalHoldAssets();
      setAssets(data);
    } catch (err) {
      setError(getUserFacingErrorMessage(err, "Não foi possível carregar sua carteira agora. Tente novamente."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadPortfolio();
    const timer = window.setInterval(() => loadPortfolio(true), SIX_HOURS_MS);
    return () => window.clearInterval(timer);
  }, []);

  const summary = useMemo(() => {
    const tracked = assets.filter((asset) => Number.isFinite(Number(asset.lastObservedChangePct)));
    const investedUsd = tracked.reduce((sum, asset) => {
      const entry = Number(asset.priceWhenAdded || 0);
      const quantity = Number(asset.quantity || 1);
      return sum + (entry > 0 && quantity > 0 ? entry * quantity : 0);
    }, 0);
    const profitUsd = tracked.reduce((sum, asset) => sum + Number(asset.lastObservedChangeUsd || 0), 0);
    const avgPct = investedUsd > 0 ? (profitUsd / investedUsd) * 100 : null;
    return { tracked: tracked.length, avgPct, profitUsd, investedUsd };
  }, [assets]);

  const positive = Number(summary.avgPct) >= 0;

  return (
    <section className="rounded-2xl border border-white/[0.075] bg-[#050609]/92 p-4 shadow-andros-sm">
      <button type="button" onClick={() => setOpen((value) => !value)} className="w-full text-left min-h-[44px]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-black/45">
              <Wallet size={17} className="text-white/72" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-white/42">Carteira</p>
              <p className="mt-0.5 truncate text-sm font-black text-white">{loading ? "Carregando..." : `${assets.length} ativos`}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={cn(
              "rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-widest",
              positive ? "border-success/25 bg-success/10 text-success" : "border-destructive/25 bg-destructive/10 text-destructive"
            )}>
              {formatPct(summary.avgPct)}
            </span>
            {open ? <ChevronUp size={16} className="text-white/40" /> : <ChevronDown size={16} className="text-white/40" />}
          </div>
        </div>
      </button>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-white/10 bg-black/30 p-3">
          <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Lucro</p>
          <p className={cn("mt-1 text-lg font-black", Number(summary.profitUsd) >= 0 ? "text-success" : "text-destructive")}>{formatUSD(summary.profitUsd)}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/30 p-3">
          <p className="text-[9px] font-black uppercase tracking-widest text-white/35">% lucro</p>
          <p className={cn("mt-1 text-lg font-black", positive ? "text-success" : "text-destructive")}>{formatPct(summary.avgPct)}</p>
        </div>
      </div>

      {error && <div className="mt-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive">{error}</div>}

      {open && !loading && (
        <div className="mt-4 space-y-2">
          <button type="button" onClick={() => loadPortfolio(true)} disabled={refreshing} className="inline-flex h-11 items-center gap-2 rounded-xl border border-white bg-white px-4 text-xs font-black uppercase tracking-widest text-black transition hover:bg-white/92 disabled:opacity-60 active:scale-95 duration-75">
            <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} />
            Atualizar
          </button>

          {assets.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-black/25 p-3">
              <div className="flex items-start gap-2">
                <Coins size={16} className="mt-0.5 text-white/45" />
                <p className="m-0 text-xs leading-5 text-white/45">Sua carteira ainda esta vazia. Adicione um ativo em Analise Hold.</p>
              </div>
            </div>
          ) : assets.map((asset) => {
            const change = Number(asset.lastObservedChangePct);
            const isProfit = asset.lastObservedStatus === "PROFIT" || change > 0;
            const isLoss = asset.lastObservedStatus === "LOSS" || change < 0;
            return (
              <article key={asset.coinGeckoId} className="rounded-xl border border-white/10 bg-black/28 p-3">
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => onAnalyze?.(asset.coinGeckoId || asset.symbol)} className="flex min-w-0 items-center gap-2 text-left">
                    {asset.logoUrl ? (
                      <img src={asset.logoUrl} alt={asset.symbol} className="h-8 w-8 rounded-full border border-white/10 bg-white/5 object-cover" />
                    ) : (
                      <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.055] text-[10px] font-black text-white">{asset.symbol?.slice(0, 3)}</div>
                    )}
                    <div className="min-w-0">
                      <p className="m-0 truncate text-xs font-black text-white">{asset.symbol}</p>
                      <p className="m-0 mt-0.5 truncate text-[9px] text-white/38">Qtd: {asset.quantity ?? 1}</p>
                    </div>
                  </button>
                  <span className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-widest",
                    isProfit ? "border-success/25 bg-success/10 text-success" : isLoss ? "border-destructive/25 bg-destructive/10 text-destructive" : "border-white/10 bg-white/[0.055] text-white/48"
                  )}>
                    {isProfit ? <ArrowUpRight size={11} /> : isLoss ? <ArrowDownRight size={11} /> : null}
                    {formatPct(asset.lastObservedChangePct)}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Metric label="Entrada" value={formatUSD(asset.priceWhenAdded)} />
                  <Metric label="Atual" value={formatUSD(asset.lastObservedPrice ?? null)} />
                  <Metric label="Lucro" value={formatUSD(asset.lastObservedChangeUsd ?? null)} tone={isProfit ? "success" : isLoss ? "danger" : "neutral"} />
                  <Metric label="Leitura" value={formatDateTime(asset.lastObservedAt)} />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Metric({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "success" | "danger" | "neutral" }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/25 p-2">
      <p className="m-0 text-[8px] font-black uppercase tracking-widest text-white/32">{label}</p>
      <p className={cn("m-0 mt-1 text-[11px] font-black", tone === "success" ? "text-success" : tone === "danger" ? "text-destructive" : "text-white")}>{value}</p>
    </div>
  );
}
