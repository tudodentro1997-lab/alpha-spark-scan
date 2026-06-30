import { useEffect, useRef, useState } from "react";
import { analyzeFundamentals, analyzeFundamentalEntry, scanFundamentalHoldOpportunities, formatUSD, formatNumber, FundamentalEntryAnalysis, FundamentalResult, FundamentalScanItem, FundamentalScanResult, listPersonalHoldAssets, PersonalHoldAsset, removePersonalHoldAsset, savePersonalHoldAsset } from "@/lib/fundamental-api";
import {
  Search, TrendingUp, TrendingDown, Shield, Users, Coins,
  BarChart3, Globe, FileText, Lock, Activity, ExternalLink,
  RefreshCw, Zap, AlertTriangle, CheckCircle2, XCircle,
  ArrowUpRight, ArrowDownRight, Minus, Code2, GitCommit,
  Building2, Clock, Target, DollarSign, Flame, HelpCircle, ArrowLeft
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { FeatureCostBadge } from "@/components/FeatureCostBadge";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

// ─── Design tokens ────────────────────────────────────────────────────────────
const BG    = "#0d1117";
const CARD  = "#161b22";
const BORDER = "#21262d";
const TEXT  = "#c9d1d9";
const MUTED = "#6e7681";
const BLUE  = "#4a90e2";

const nivelColor = (n: string) =>
  n === "BAIXO" || n === "LOW" || n === "BAJO" ? "#26a69a" : 
  n === "MÉDIO" || n === "MEDIUM" || n === "MEDIO" ? "#f7c948" : 
  n === "ALTO" || n === "HIGH" ? "#ff9800" : 
  "#ef5350";

const sentimentColor = (l: string) =>
  l === "Bullish" || l === "Ganância" || l === "Greed" ? "#26a69a" : 
  l === "Bearish" || l === "Medo" || l === "Fear" ? "#ef5350" : "#f7c948";

const perfColor = (cls: string) =>
  cls.includes("Outperform") ? "#26a69a" : cls.includes("Underperform") ? "#ef5350" : "#f7c948";

type HoldAssetInput = {
  coinGeckoId: string;
  symbol: string;
  token: string;
  logoUrl?: string;
  website?: string;
  price?: number | null;
  quantity?: number | null;
  score?: number | null;
  riskScore?: number | null;
  recommendation?: string;
  holdTiming?: { status: string; label: string };
  source: PersonalHoldAsset["source"];
};

// ─── Shared micro-components ──────────────────────────────────────────────────

function Badge({ text, color, size = "sm" }: { text: string; color: string; size?: "xs" | "sm" }) {
  const fs = size === "xs" ? "9px" : "10px";
  return (
    <span style={{ display: "inline-block", background: `${color}20`, color, border: `1px solid ${color}40`, borderRadius: "4px", padding: "2px 8px", fontSize: fs, fontWeight: 700, letterSpacing: "0.5px" }}>
      {text}
    </span>
  );
}

function ScoreBar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div style={{ marginBottom: "9px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "3px" }}>
        <span style={{ fontSize: "11px", color: MUTED }}>{label}</span>
        <span style={{ fontSize: "11px", fontWeight: 700, color }}>{value}/{max}</span>
      </div>
      <div style={{ height: "5px", borderRadius: "3px", background: BORDER, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${(value / max) * 100}%`, background: `linear-gradient(90deg, ${color}80, ${color})`, borderRadius: "3px", transition: "width 0.7s ease" }} />
      </div>
    </div>
  );
}

function InfoRow({ label, value, highlight, t, tooltip }: { label: string; value: string | null; highlight?: string; t: any; tooltip?: string }) {
  const display = value ?? t("unavailable");
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: `1px solid ${BORDER}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0, marginRight: "8px" }}>
        <span style={{ fontSize: "11px", color: MUTED }}>{label}</span>
        {tooltip && (
          <Tooltip>
            <TooltipTrigger asChild>
              <HelpCircle size={12} style={{ color: MUTED, cursor: "help" }} />
            </TooltipTrigger>
            <TooltipContent side="right" className="max-w-[200px] bg-card border-border/50 text-xs">
              <p>{tooltip}</p>
            </TooltipContent>
          </Tooltip>
        )}
      </div>
      <span style={{ fontSize: "11px", color: highlight ?? (display === t("unavailable") ? "#444c56" : TEXT), fontWeight: highlight ? 700 : 400, textAlign: "right", maxWidth: "65%", wordBreak: "break-all" }}>
        {display}
      </span>
    </div>
  );
}

function InsightBox({ text, color = MUTED, icon }: { text: string; color?: string; icon?: React.ReactNode }) {
  return (
    <div style={{ background: `${color}10`, border: `1px solid ${color}25`, borderRadius: "8px", padding: "10px 12px", marginTop: "10px", display: "flex", gap: "8px", alignItems: "flex-start" }}>
      {icon && <div style={{ color, flexShrink: 0, marginTop: "1px" }}>{icon}</div>}
      <p style={{ margin: 0, fontSize: "11px", color, lineHeight: 1.6 }}>{text}</p>
    </div>
  );
}

function Section({ title, icon, children, accent }: { title: string; icon: React.ReactNode; children: React.ReactNode; accent?: string }) {
  return (
    <div style={{ background: CARD, borderRadius: "10px", border: `1px solid ${accent ? `${accent}40` : BORDER}`, marginBottom: "12px", overflow: "hidden" }}>
      <div style={{ padding: "11px 14px", borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", gap: "8px", background: accent ? `${accent}08` : "transparent" }}>
        {icon}
        <span style={{ fontSize: "11px", fontWeight: 700, color: accent ?? TEXT, textTransform: "uppercase", letterSpacing: "0.5px" }}>{title}</span>
      </div>
      <div style={{ padding: "12px 14px" }}>{children}</div>
    </div>
  );
}

function SourceTrustPanel({ result }: { result: FundamentalResult }) {
  const sourceLedger = result.sourceLedger || {};
  const entries = Object.entries(sourceLedger);
  const quality = result.dataQuality;
  const qualityColor = quality?.level === "high" ? "#26a69a" : quality?.level === "medium" ? "#f7c948" : "#ef5350";
  const missing = result.missingData || [];
  const labelMap: Record<string, string> = {
    identity: "Identidade",
    marketData: "Mercado",
    dexLiquidity: "Liquidez DEX",
    derivatives: "Derivativos",
    contractSecurity: "Contrato",
    protocolMetrics: "Protocolo",
    team: "Equipe",
    vesting: "Vesting",
    development: "Desenvolvimento",
    holders: "Holders",
    conclusion: "Conclusao",
  };

  return (
    <div className="mb-6 rounded-xl border p-4" style={{ background: `${qualityColor}08`, borderColor: `${qualityColor}35` }}>
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-[220px]">
          <p className="m-0 text-[10px] font-black uppercase tracking-[0.22em]" style={{ color: qualityColor }}>Fontes e limitacoes</p>
          <p className="m-0 mt-1 text-xs leading-relaxed text-muted-foreground">
            Qualidade dos dados: <span className="font-bold" style={{ color: qualityColor }}>{quality?.label || "N/A"}</span>. {quality?.summary || "Sem resumo de qualidade retornado."}
          </p>
          <p className="m-0 mt-2 text-[10px] leading-relaxed text-muted-foreground/80">
            Uso informativo. Nao e recomendacao financeira. Dados ausentes reduzem automaticamente a confianca e o score de hold.
          </p>
        </div>
        <div className="grid flex-1 grid-cols-1 xs:grid-cols-2 gap-2 md:grid-cols-3">
          {entries.slice(0, 9).map(([key, value]) => (
            <div key={key} className="rounded-lg border border-white/10 bg-black/15 px-3 py-2">
              <p className="m-0 text-[9px] font-black uppercase text-white/35">{labelMap[key] || key}</p>
              <p className="m-0 mt-1 truncate text-[11px] font-bold text-white/75">{value.source}</p>
              <p className="m-0 mt-0.5 text-[9px] uppercase text-white/35">{value.confidence}</p>
            </div>
          ))}
        </div>
      </div>
      {missing.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/8 p-3">
          <p className="m-0 text-[10px] font-black uppercase tracking-widest text-amber-300">Dados faltantes principais</p>
          <p className="m-0 mt-1 text-[11px] leading-relaxed text-white/50">
            {missing.slice(0, 7).join(", ")}{missing.length > 7 ? "..." : ""}
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

function OfficialEvidencePanel({ result }: { result: FundamentalResult }) {
  const resources = result.officialResources;
  const resourceLinks = [
    ['Site oficial', resources?.website], ['Whitepaper', resources?.whitepaper],
    ['GitHub oficial', resources?.github], ['Explorer', resources?.explorer], ['Anúncios', resources?.announcement],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const audits = result.auditEvidence?.thirdParty;
  const listings = result.listingVenues || [];
  return (
    <div className="mb-6 grid grid-cols-1 gap-3 lg:grid-cols-3">
      <div className="rounded-xl border border-blue-400/20 bg-blue-400/5 p-4">
        <p className="m-0 text-[10px] font-black uppercase tracking-widest text-blue-300">Fontes oficiais</p>
        <div className="mt-3 flex flex-wrap gap-2">{resourceLinks.length ? resourceLinks.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border border-blue-300/20 bg-blue-300/10 px-2.5 py-1.5 text-[10px] font-bold text-blue-100 no-underline hover:bg-blue-300/20"><ExternalLink size={11} /> {label}</a>) : <p className="m-0 text-[11px] text-white/40">Nenhum link oficial confirmado.</p>}</div>
      </div>
      <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4">
        <p className="m-0 text-[10px] font-black uppercase tracking-widest text-emerald-300">Auditorias e contrato</p>
        <p className="m-0 mt-2 text-[11px] text-white/55">Auditorias independentes declaradas: <span className="font-black text-white">{audits?.declaredCount ?? 0}</span></p>
        <div className="mt-2 flex flex-wrap gap-2">{audits?.links?.length ? audits.links.map((url, index) => <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border border-emerald-300/20 bg-emerald-300/10 px-2 py-1 text-[9px] font-bold text-emerald-100 no-underline"><FileText size={10} /> Relatório {index + 1}</a>) : <p className="m-0 text-[10px] leading-relaxed text-amber-200/70">Nenhum relatório independente com link foi confirmado. GoPlus não substitui auditoria formal.</p>}</div>
      </div>
      <div className="rounded-xl border border-purple-400/20 bg-purple-400/5 p-4">
        <p className="m-0 text-[10px] font-black uppercase tracking-widest text-purple-300">Onde está listada</p>
        <div className="mt-3 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">{listings.length ? listings.map((listing) => listing.tradeUrl ? <a key={listing.name} href={listing.tradeUrl} target="_blank" rel="noopener noreferrer" className="rounded-md border border-purple-300/20 bg-purple-300/10 px-2 py-1 text-[9px] font-bold text-purple-100 no-underline">{listing.name}{listing.quote ? ` / ${listing.quote}` : ''}</a> : <span key={listing.name} className="rounded-md border border-white/10 bg-black/15 px-2 py-1 text-[9px] text-white/55">{listing.name}</span>) : <p className="m-0 text-[11px] text-white/40">Listagens não confirmadas.</p>}</div>
      </div>
    </div>
  );
}

function FundamentalEntryResultPanel({ analysis, error }: { analysis: FundamentalEntryAnalysis | null; error: string | null }) {
  if (error) return <div className="mb-6 rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-xs text-destructive">{error}</div>;
  if (!analysis) return null;
  const color = analysis.direction === 'LONG' ? '#26a69a' : analysis.direction === 'SHORT' ? '#ef5350' : '#f7c948';
  const labels = { daily: 'Diário', weekly: 'Semanal', monthly: 'Mensal' } as const;
  return (
    <div className="mb-6 rounded-xl border p-5" style={{ borderColor: `${color}45`, background: `${color}08` }}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="m-0 text-[10px] font-black uppercase tracking-widest" style={{ color }}>Análise gráfica para entrada</p><h3 className="m-0 mt-1 text-lg font-black text-white">{analysis.direction === 'NO_TRADE' ? 'Sem entrada confirmada' : `${analysis.direction} em contexto de hold`}</h3><p className="m-0 mt-1 text-[11px] text-white/45">Candles fechados 1D, 1W e 1M · confiança {analysis.confidence}/100</p></div><Badge text={analysis.status.replaceAll('_', ' ')} color={color} /></div>
      <div className="mt-4 grid grid-cols-3 gap-2">{(Object.keys(labels) as Array<keyof typeof labels>).map((key) => { const timeframe = analysis.timeframes[key]; const tfColor = timeframe.direction === 'LONG' ? '#26a69a' : timeframe.direction === 'SHORT' ? '#ef5350' : '#f7c948'; return <div key={key} className="rounded-lg border border-white/10 bg-black/20 p-3 text-center"><p className="m-0 text-[9px] uppercase text-white/35">{labels[key]}</p><p className="m-0 mt-1 text-xs font-black" style={{ color: tfColor }}>{timeframe.direction}</p></div>; })}</div>
      {analysis.plan ? <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        <div className="rounded-lg border border-white/10 bg-black/20 p-3"><p className="m-0 text-[9px] uppercase text-white/35">Zona de entrada</p><p className="m-0 mt-1 text-xs font-black text-white">{formatUSD(analysis.plan.entryZone.low)} – {formatUSD(analysis.plan.entryZone.high)}</p></div>
        <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3"><p className="m-0 text-[9px] uppercase text-white/35">Stop técnico</p><p className="m-0 mt-1 text-xs font-black text-destructive">{formatUSD(analysis.plan.stopLoss)}</p></div>
        <div className="rounded-lg border border-success/20 bg-success/5 p-3"><p className="m-0 text-[9px] uppercase text-white/35">Alvo 1</p><p className="m-0 mt-1 text-xs font-black text-success">{formatUSD(analysis.plan.takeProfits[0])}</p></div>
        <div className="rounded-lg border border-success/20 bg-success/5 p-3"><p className="m-0 text-[9px] uppercase text-white/35">Alvo 2</p><p className="m-0 mt-1 text-xs font-black text-success">{formatUSD(analysis.plan.takeProfits[1])}</p></div>
        <div className="col-span-2 rounded-lg border border-white/10 bg-black/15 p-3 md:col-span-4"><p className="m-0 text-[10px] font-bold text-white/70">Confirmação necessária</p><p className="m-0 mt-1 text-[10px] leading-relaxed text-white/45">{analysis.plan.confirmation}</p><p className="m-0 mt-2 text-[10px] leading-relaxed text-amber-200/70">{analysis.plan.invalidation}</p></div>
      </div> : <p className="m-0 mt-4 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-[11px] text-amber-200/75">Timeframes sem alinhamento ou stop técnico largo demais. Aguardar nova estrutura.</p>}
      {analysis.warning && <p className="m-0 mt-3 text-[10px] font-bold text-destructive">{analysis.warning}</p>}<p className="m-0 mt-3 text-[9px] text-white/30">{analysis.disclaimer}</p>
    </div>
  );
}

export function FundamentalAnalysis() {
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isHoldScanning, setIsHoldScanning] = useState(false);
  const [result, setResult] = useState<FundamentalResult | null>(null);
  const [holdScan, setHoldScan] = useState<FundamentalScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanAuditError, setScanAuditError] = useState<string | null>(null);
  const [activeAuditTarget, setActiveAuditTarget] = useState<string | null>(null);
  const [isAuditFromScan, setIsAuditFromScan] = useState(false);
  const [canReturnToScan, setCanReturnToScan] = useState(false);
  const [personalHoldAssets, setPersonalHoldAssets] = useState<PersonalHoldAsset[]>([]);
  const [isHoldListLoading, setIsHoldListLoading] = useState(true);
  const [holdMutationTarget, setHoldMutationTarget] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [entryAnalysis, setEntryAnalysis] = useState<FundamentalEntryAnalysis | null>(null);
  const [isEntryAnalyzing, setIsEntryAnalyzing] = useState(false);
  const [entryAnalysisError, setEntryAnalysisError] = useState<string | null>(null);
  const scanScrollPositionRef = useRef(0);
  const { t, locale } = useI18n();
  const { refreshProfile } = useAuth();

  useEffect(() => {
    let active = true;
    listPersonalHoldAssets()
      .then((assets) => {
        if (active) setPersonalHoldAssets(assets);
      })
      .catch((err) => {
        if (active) toast.error(err instanceof Error ? err.message : "Falha ao carregar sua carteira.");
      })
      .finally(() => {
        if (active) setIsHoldListLoading(false);
      });
    return () => { active = false; };
  }, []);

  const savedHoldIds = new Set(personalHoldAssets.map((asset) => asset.coinGeckoId));

  const togglePersonalHold = async (asset: HoldAssetInput) => {
    if (!asset.coinGeckoId || holdMutationTarget) return;
    setHoldMutationTarget(asset.coinGeckoId);
    try {
      if (savedHoldIds.has(asset.coinGeckoId)) {
        await removePersonalHoldAsset(asset.coinGeckoId);
        setPersonalHoldAssets((current) => current.filter((item) => item.coinGeckoId !== asset.coinGeckoId));
        toast.success(`${asset.symbol} removida da sua carteira.`);
      } else {
        const rawQuantity = window.prompt(`Quantidade de ${asset.symbol} que você tem na carteira:`, "1");
        if (rawQuantity === null) return;
        const quantity = Number(String(rawQuantity).replace(",", "."));
        if (!Number.isFinite(quantity) || quantity <= 0) {
          toast.error("Quantidade inválida. Informe um número maior que zero.");
          return;
        }
        const saved = await savePersonalHoldAsset({ ...asset, quantity });
        setPersonalHoldAssets((current) => [saved, ...current.filter((item) => item.coinGeckoId !== saved.coinGeckoId)]);
        toast.success(`${asset.symbol} adicionada à sua carteira.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao atualizar sua carteira.");
    } finally {
      setHoldMutationTarget(null);
    }
  };

  const runAnalysis = async (symbol: string, preserveScan = false) => {
    const target = String(symbol || "").trim();
    if (!target) return;
    setQuery(preserveScan ? target : target.toUpperCase());
    setIsLoading(true);
    setError(null);
    setScanAuditError(null);
    setActiveAuditTarget(preserveScan ? target : null);
    setIsAuditFromScan(preserveScan);
    if (!preserveScan) {
      setCanReturnToScan(false);
      setResult(null);
    }
    const steps = [
      t("searching_coingecko"),
      t("consulting_binance"),
      t("checking_dex"),
      t("calculating_perf"),
      t("running_motor"),
    ];
    let si = 0;
    setProgress(`${steps[0]} (progresso estimado)`);
    const timer = setInterval(() => { si = Math.min(si + 1, steps.length - 1); setProgress(`${steps[si]} (progresso estimado)`); }, 1800);
    try {
      const data = await analyzeFundamentals(target);
      void refreshProfile();
      setResult(data);
      setEntryAnalysis(null);
      setEntryAnalysisError(null);
      setCanReturnToScan(preserveScan && Boolean(holdScan));
    } catch (err) {
      const message = err instanceof Error ? err.message : t("not_found");
      if (preserveScan) {
        setScanAuditError(`Nao foi possivel concluir a auditoria de ${target.toUpperCase()}: ${message}`);
      } else {
        setError(message);
      }
    } finally {
      clearInterval(timer);
      setIsLoading(false);
      setProgress("");
      setActiveAuditTarget(null);
      setIsAuditFromScan(false);
    }
  };

  const handleHoldScan = async () => {
    setIsHoldScanning(true);
    setError(null);
    setScanAuditError(null);
    try {
      const data = await scanFundamentalHoldOpportunities(12);
      void refreshProfile();
      setHoldScan(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na varredura fundamentalista.");
    } finally {
      setIsHoldScanning(false);
    }
  };

  const handleSearch = async () => runAnalysis(query);
  const handleEntryAnalysis = async () => {
    if (!result?.simbolo || isEntryAnalyzing) return;
    setIsEntryAnalyzing(true);
    setEntryAnalysisError(null);
    try {
      const analysis = await analyzeFundamentalEntry(result.simbolo);
      setEntryAnalysis(analysis);
      void refreshProfile();
    } catch (err) {
      setEntryAnalysisError(err instanceof Error ? err.message : 'Falha na análise gráfica de entrada.');
    } finally {
      setIsEntryAnalyzing(false);
    }
  };
  const handleScanAudit = async (symbol: string) => {
    scanScrollPositionRef.current = typeof window !== 'undefined' ? window.scrollY : 0;
    await runAnalysis(symbol, true);
  };
  const handleBackToScan = () => {
    setResult(null);
    setError(null);
    setScanAuditError(null);
    setCanReturnToScan(false);
    setQuery("");
    requestAnimationFrame(() => {
      window.scrollTo({ top: scanScrollPositionRef.current, behavior: 'smooth' });
    });
  };

  if (!result && isLoading && !isAuditFromScan) return <LoadingView progress={progress} />;
  if (!result && !error) return <EmptyState query={query} setQuery={setQuery} onSearch={handleSearch} isLoading={isLoading} onHoldScan={handleHoldScan} isHoldScanning={isHoldScanning} holdScan={holdScan} onSelectSymbol={handleScanAudit} activeAuditTarget={activeAuditTarget} auditProgress={progress} auditError={scanAuditError} personalHoldAssets={personalHoldAssets} isHoldListLoading={isHoldListLoading} savedHoldIds={savedHoldIds} holdMutationTarget={holdMutationTarget} onToggleHold={togglePersonalHold} />;
  if (error) return (
    <div>
      <SearchBar query={query} setQuery={setQuery} onSearch={handleSearch} isLoading={isLoading} />

      <PersonalHoldListPanel assets={personalHoldAssets} isLoading={isHoldListLoading} onSelectSymbol={handleScanAudit} onRemove={(asset) => togglePersonalHold({ coinGeckoId: asset.coinGeckoId, symbol: asset.symbol, token: asset.token, source: asset.source })} mutationTarget={holdMutationTarget} />
      <HoldScanPanel onScan={handleHoldScan} isScanning={isHoldScanning} scan={holdScan} onSelectSymbol={handleScanAudit} activeAuditTarget={activeAuditTarget} auditProgress={progress} auditError={scanAuditError} savedHoldIds={savedHoldIds} holdMutationTarget={holdMutationTarget} onToggleHold={togglePersonalHold} />

      {result?.dataQuality && (
        <div className="mb-5 rounded-xl border p-4" style={{ background: result.dataQuality.level === 'low' ? '#ef535010' : '#f7c94810', borderColor: result.dataQuality.level === 'low' ? '#ef535040' : '#f7c94840' }}>
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} style={{ color: result.dataQuality.level === 'low' ? '#ef5350' : '#f7c948', flexShrink: 0, marginTop: 2 }} />
            <div>
              <p className="m-0 text-[11px] font-black uppercase tracking-widest" style={{ color: result.dataQuality.level === 'low' ? '#ef5350' : '#f7c948' }}>
                Qualidade dos dados: {result.dataQuality.label}
              </p>
              <p className="m-0 mt-1 text-xs leading-relaxed text-muted-foreground">{result.dataQuality.summary}</p>
              {result?.missingData?.length > 0 && (
                <p className="m-0 mt-2 text-[10px] text-muted-foreground">
                  Dados faltantes: {result.missingData.slice(0, 5).join(', ')}{result.missingData.length > 5 ? '...' : ''}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      <div style={{ padding: "16px", background: "#ef535010", border: "1px solid #ef535040", borderRadius: "10px", display: "flex", gap: "10px", alignItems: "flex-start" }}>
        <XCircle size={18} color="#ef5350" style={{ flexShrink: 0 }} />
        <div>
          <p style={{ margin: "0 0 4px", fontSize: "13px", fontWeight: 700, color: "#ef5350" }}>{t("not_found")}</p>
          <p style={{ margin: 0, fontSize: "12px", color: MUTED }}>{error}</p>
        </div>
      </div>
    </div>
  );

  // Aqui o result existe e está carregado!
  const fundamentalScoreValue = result.score?.fundamentalScore ?? result.score?.total ?? 0;
  const riskScoreValue = result.score?.riskScore ?? 0;
  const dataConfidenceValue = result.score?.dataConfidenceScore ?? 0;
  const fundamentalV2 = result.fundamentalV2;
  const v2ScoreColor = (value: number) => value >= 70 ? '#26a69a' : value >= 50 ? '#f7c948' : '#ef5350';
  const formatMultiple = (value: number | null | undefined) => Number.isFinite(value) ? `${Number(value).toFixed(2)}x` : 'Sem dados';
  const v2BlockerLabel = (blocker: string) => ({
    CONTRACT_HIGH_RISK: 'risco crítico no contrato',
    V2_TOKENOMICS_CRITICAL: 'tokenomics crítica',
    V2_LIQUIDITY_CRITICAL: 'liquidez insuficiente',
    V2_INSUFFICIENT_DATA: 'dados insuficientes',
    HOLDERS_CONCENTRATED: 'concentração elevada de holders',
    UNLOCK_SCHEDULE_UNKNOWN: 'cronograma de unlock desconhecido',
  }[blocker] || blocker);

  const veredito = result.conclusion?.tipoAtivo || "Dados Insuficientes";
  
  const getVereditoColor = (v: string) => {
    const vLower = String(v).toLowerCase();
    if (vLower.includes("sólido") || vLower.includes("solido")) return "#26a69a"; // Verde
    if (vLower.includes("promissor")) return "#ff9800"; // Laranja / Amarelo
    if (vLower.includes("insuficiente")) return "#f7c948"; // Amarelo
    if (vLower.includes("evitar")) return "#ef5350"; // Vermelho
    if (vLower.includes("scam")) return "#d32f2f"; // Vermelho escuro
    return "#6e7681"; // Cinza
  };
  const vereditoColor = getVereditoColor(veredito);
  
  const sentCol = sentimentColor(result.marketSentiment?.label || "Neutro");
  const nivelCol = nivelColor(result.score?.nivel || "MEDIO");
  const holdTimingColor = result.holdTiming?.status === 'ACCUMULATION_WATCH' ? '#26a69a'
    : result.holdTiming?.status === 'WAIT_PULLBACK' ? '#f7c948'
      : result.holdTiming?.status === 'WAIT_STABILIZATION' || result.holdTiming?.status === 'NOT_APPLICABLE' ? '#ef5350'
        : '#4a90e2';

  // ATH calculations
  const athValue = result.ath;
  const priceValue = result.preco;
  let distanceToAthPct = result.athChangePct ?? null;
  let returnMultiplier: number | null = null;
  let returnPercentage: number | null = null;

  if (athValue && priceValue && priceValue > 0) {
    if (distanceToAthPct === null) {
      distanceToAthPct = ((priceValue - athValue) / athValue) * 100;
    }
    returnMultiplier = athValue / priceValue;
    returnPercentage = (returnMultiplier - 1) * 100;
  }

  return (
    <div style={{ fontFamily: "'Inter', sans-serif", color: TEXT, maxWidth: "1000px", margin: "0 auto", paddingBottom: "80px" }}>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } } 
        input::placeholder { color: #444c56; }
        .section-header { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; }
      `}</style>

      <div className="mb-4 flex flex-wrap gap-2">
        {canReturnToScan && holdScan && (
          <button
            type="button"
            onClick={handleBackToScan}
            className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-4 py-2.5 text-[11px] font-black uppercase tracking-wider text-cyan-100 transition hover:bg-cyan-300/20"
          >
            <ArrowLeft size={15} /> Voltar para moedas encontradas
          </button>
        )}
        {result.canonicalIdentity?.coinGeckoId && (
          <button
            type="button"
            disabled={Boolean(holdMutationTarget)}
            onClick={() => togglePersonalHold({
              coinGeckoId: result.canonicalIdentity!.coinGeckoId!,
              symbol: result.simbolo,
              token: result.token,
              logoUrl: result.logoUrl,
              website: result.website,
              price: result.preco,
              score: result.score?.total,
              riskScore: result.score?.riskScore,
              recommendation: result.holdAssessment?.recommendation,
              holdTiming: result.holdTiming ? { status: result.holdTiming.status, label: result.holdTiming.label } : undefined,
              source: 'fundamental_analysis'
            })}
            className="inline-flex items-center gap-2 rounded-xl border border-purple-300/25 bg-purple-300/10 px-4 py-2.5 text-[11px] font-black uppercase tracking-wider text-purple-100 transition hover:bg-purple-300/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Coins size={15} />
            {savedHoldIds.has(result.canonicalIdentity.coinGeckoId) ? 'Remover da Carteira' : 'Adicionar à Carteira'}
          </button>
        )}
        <button
          type="button"
          disabled={isEntryAnalyzing}
          onClick={handleEntryAnalysis}
          className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-4 py-2.5 text-[11px] font-black uppercase tracking-wider text-cyan-100 transition hover:bg-cyan-300/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isEntryAnalyzing ? <><RefreshCw size={15} className="animate-spin" /> Analisando 1D/1W/1M...</> : <><BarChart3 size={15} /> Analisar gráfico para entrada <FeatureCostBadge feature="manualAnalysis" /></>}
        </button>
      </div>

      <SearchBar query={query} setQuery={setQuery} onSearch={handleSearch} isLoading={isLoading} />

      {/* ── Token Header ────────────────────────────────────────────────────── */}
      <div className="bg-card/40 backdrop-blur-md rounded-xl border border-border/50 p-6 mb-6 flex gap-6 items-start flex-wrap shadow-lg">
        <CoinAvatar symbol={result.simbolo} logoUrl={result.logoUrl} size="lg" />
        <div className="flex-1 min-w-[200px]">
          <div className="flex items-center gap-3 flex-wrap mb-2">
            <h3 className="m-0 text-2xl font-black text-foreground drop-shadow-sm">{result.token}</h3>
            <span className="text-xs text-muted-foreground bg-secondary/80 px-2 py-1 rounded-md font-bold uppercase">{result.simbolo}</span>
            {result.setor.slice(0, 3).map((s) => <Badge key={s} text={s} color={BLUE} />)}
            <Badge 
              text={result.conclusion.tipoAtivo || "Dados Insuficientes"} 
              color={vereditoColor} 
            />
            {result.marketSentiment && (
              <Badge text={result.marketSentiment.label} color={sentCol} />
            )}
          </div>

          {result.preco !== null && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mt-4 p-4 rounded-xl bg-black/20 border border-border/40">
              {/* Preço Atual */}
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Preço Atual</span>
                <div className="flex items-center gap-2">
                  <span className="text-xl font-extrabold text-foreground tracking-tight">
                    {formatUSD(result.preco, result.preco < 1 ? 6 : 2)}
                  </span>
                  {result.change24h !== null && (
                    <span className={`text-xs font-bold flex items-center gap-0.5 ${result.change24h >= 0 ? "text-success" : "text-destructive"}`}>
                      {result.change24h >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                      {result.change24h >= 0 ? "+" : ""}{result.change24h.toFixed(2)}%
                    </span>
                  )}
                </div>
              </div>

              {/* Máxima Histórica (ATH) */}
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Máxima Histórica (ATH)</span>
                <div>
                  <span className="text-base font-extrabold text-foreground tracking-tight block">
                    {result.ath !== null && result.ath !== undefined ? formatUSD(result.ath, result.ath < 1 ? 6 : 2) : "Sem dados"}
                  </span>
                  {result.athDate && (
                    <span className="text-[10px] text-muted-foreground block">
                      {new Date(result.athDate).toLocaleDateString("pt-BR")}
                    </span>
                  )}
                </div>
              </div>

              {/* Distância da ATH */}
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Distância do Topo</span>
                <div>
                  <span className="text-base font-extrabold text-destructive tracking-tight block">
                    {distanceToAthPct !== null ? `${distanceToAthPct.toFixed(2)}%` : "Sem dados"}
                  </span>
                  <span className="text-[10px] text-muted-foreground block">Em relação ao ATH</span>
                </div>
              </div>

              {/* Potencial de Upside */}
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Potencial até ATH</span>
                <div>
                  <span className="text-base font-extrabold text-success tracking-tight block">
                    {returnPercentage !== null && returnMultiplier !== null 
                      ? `+${returnPercentage.toFixed(0)}% (${returnMultiplier.toFixed(1)}x)` 
                      : "Sem dados"}
                  </span>
                  <span className="text-[10px] text-muted-foreground block">Retorno ao topo</span>
                </div>
              </div>
            </div>
          )}

          <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl m-0 mt-4">
            {result.descricao.slice(0, 240)}{result.descricao.length > 240 ? "..." : ""}
          </p>
          {/* Social Links */}
          {result.socialLinks && (
            <div className="flex gap-2 mt-4 flex-wrap">
              {result.socialLinks.website && result.socialLinks.website !== 'desconhecido' && (
                <a href={result.socialLinks.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-md bg-blue-500/10 border border-blue-500/25 text-blue-400 hover:bg-blue-500/20 transition-colors no-underline">
                  <Globe size={11} /> Site
                </a>
              )}
              {result.socialLinks.twitter && (
                <a href={result.socialLinks.twitter} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-md bg-sky-500/10 border border-sky-500/25 text-sky-400 hover:bg-sky-500/20 transition-colors no-underline">
                  <ExternalLink size={11} /> X / Twitter
                </a>
              )}
              {result.socialLinks.telegram && (
                <a href={result.socialLinks.telegram} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-md bg-cyan-500/10 border border-cyan-500/25 text-cyan-400 hover:bg-cyan-500/20 transition-colors no-underline">
                  <ExternalLink size={11} /> Telegram
                </a>
              )}
              {result.socialLinks.reddit && (
                <a href={result.socialLinks.reddit} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-md bg-orange-500/10 border border-orange-500/25 text-orange-400 hover:bg-orange-500/20 transition-colors no-underline">
                  <ExternalLink size={11} /> Reddit
                </a>
              )}
              {result.socialLinks.github && (
                <a href={result.socialLinks.github} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-md bg-purple-500/10 border border-purple-500/25 text-purple-400 hover:bg-purple-500/20 transition-colors no-underline">
                  <Code2 size={11} /> GitHub
                </a>
              )}
              {result.socialLinks.discord && (
                <a href={result.socialLinks.discord} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-md bg-indigo-500/10 border border-indigo-500/25 text-indigo-400 hover:bg-indigo-500/20 transition-colors no-underline">
                  <ExternalLink size={11} /> Discord
                </a>
              )}
              {result.explorerUrl && (
                <a href={result.explorerUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/20 transition-colors no-underline">
                  <ExternalLink size={11} /> Explorer
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      <OfficialEvidencePanel result={result} />
      <FundamentalEntryResultPanel analysis={entryAnalysis} error={entryAnalysisError} />

      {/* ── Resumo Executivo & Veredito Final (Destaque Premium) ────────────────── */}
      <div className="rounded-xl border p-6 mb-6 shadow-xl relative overflow-hidden" style={{
        background: `linear-gradient(180deg, ${vereditoColor}08, rgba(22, 27, 34, 0.4))`,
        borderColor: `${vereditoColor}35`,
      }}>
        <div className="absolute top-0 left-0 w-full h-[3px]" style={{ background: `linear-gradient(90deg, transparent, ${vereditoColor}, transparent)` }} />
        
        <div className="flex justify-between items-start flex-wrap gap-4 mb-4">
          <div className="flex-1 min-w-[280px]">
            <p className="m-0 mb-1 text-[10px] font-black uppercase tracking-widest" style={{ color: vereditoColor }}>
              {t("final_verdict") || "Veredito Final"}
            </p>
            <h2 className="m-0 text-xl font-extrabold text-foreground">{veredito}</h2>
            <p className="m-0 mt-3 text-xs leading-relaxed text-muted-foreground">
              {result.conclusion.resumo}
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Badge text={`${t("confidence_label")}: ${result.conclusion.confiancaAnalise}`} color={result.conclusion.confiancaAnalise === "Alta" ? "#26a69a" : "#f7c948"} />
          </div>
        </div>

        {/* Três Pontuações Principais */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
          {/* Fundamental Score */}
          <div className="p-4 rounded-xl border border-border/60 bg-black/25 flex flex-col justify-between">
            <div>
              <p className="m-0 text-[10px] font-black uppercase tracking-wider text-blue-400">Fundamental Score</p>
              <h3 className="m-0 mt-1 text-2xl font-black text-white">{fundamentalScoreValue}/100</h3>
            </div>
            <p className="m-0 mt-3 text-[11px] text-muted-foreground leading-normal">
              {result.score.explanations?.fundamental?.text || "Mede a solidez intrínseca e utilidade do projeto."}
            </p>
          </div>

          {/* Risk Score */}
          <div className="p-4 rounded-xl border border-border/60 bg-black/25 flex flex-col justify-between">
            <div>
              <p className="m-0 text-[10px] font-black uppercase tracking-wider" style={{ color: nivelCol }}>Risk Score</p>
              <h3 className="m-0 mt-1 text-2xl font-black text-white">{riskScoreValue}/100</h3>
            </div>
            <p className="m-0 mt-3 text-[11px] text-muted-foreground leading-normal">
              {result.score.explanations?.risk?.text || "Mede o risco de dumping, de contrato ou de baixa liquidez."}
            </p>
          </div>

          {/* Data Confidence Score */}
          <div className="p-4 rounded-xl border border-border/60 bg-black/25 flex flex-col justify-between">
            <div>
              <p className="m-0 text-[10px] font-black uppercase tracking-wider text-emerald-400">Data Confidence</p>
              <h3 className="m-0 mt-1 text-2xl font-black text-white">{dataConfidenceValue}/100</h3>
            </div>
            <p className="m-0 mt-3 text-[11px] text-muted-foreground leading-normal">
              {result.score.explanations?.confidence?.text || "Mede a cobertura de dados reais obtidos nas APIs."}
            </p>
          </div>
        </div>
        <p className="m-0 mt-3 text-[10px] leading-relaxed text-white/35">
          Scores heurísticos ainda não validados como previsão de retorno. Use-os para comparar evidências, risco e cobertura de dados.
        </p>
      </div>

      {/* ── TESE DE INVESTIMENTO E DETALHES FUNDAMENTAIS ────────────────── */}
      {(result.conclusion.utilidadeAtivo || result.conclusion.porQueComprarAgora || result.conclusion.potencialUpside || result.conclusion.projecaoCenario) && (
        <div className="bg-card/40 backdrop-blur-md rounded-xl border border-border/50 p-6 mb-6 shadow-xl space-y-6">
          <div>
            <p className="m-0 mb-3 text-[11px] font-black uppercase tracking-[0.2em] text-[#00D1FF] flex items-center gap-1.5">
              <Shield size={14} /> Tese de Investimento & Projeções
            </p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Utilidade e Descrição */}
            {result.conclusion.utilidadeAtivo && (
              <div className="space-y-2">
                <h4 className="m-0 text-sm font-extrabold text-foreground flex items-center gap-1.5">
                  <Coins size={15} className="text-blue-400" /> Sobre o Ativo & Utilidade
                </h4>
                <p className="m-0 text-xs leading-relaxed text-muted-foreground bg-black/20 p-4 rounded-lg border border-border/40">
                  {result.conclusion.utilidadeAtivo}
                </p>
              </div>
            )}

            {/* Projeção de Cenário */}
            {result.conclusion.projecaoCenario && (
              <div className="space-y-2">
                <h4 className="m-0 text-sm font-extrabold text-foreground flex items-center gap-1.5">
                  <BarChart3 size={15} className="text-purple-400" /> Projeção de Cenário & Roadmap
                </h4>
                <p className="m-0 text-xs leading-relaxed text-muted-foreground bg-black/20 p-4 rounded-lg border border-border/40">
                  {result.conclusion.projecaoCenario}
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            {/* Por que comprar agora? */}
            {result.conclusion.porQueComprarAgora && (
              <div className="space-y-2">
                <h4 className="m-0 text-sm font-extrabold text-foreground flex items-center gap-1.5">
                  <Zap size={15} className="text-amber-400" /> Gatilho de Compra: Por que comprar agora?
                </h4>
                <div className="m-0 text-xs leading-relaxed text-amber-200/90 bg-amber-500/10 p-4 rounded-lg border border-amber-500/20 flex gap-3 items-start">
                  <Flame size={16} className="text-amber-400 shrink-0 mt-0.5" />
                  <span>{result.conclusion.porQueComprarAgora}</span>
                </div>
              </div>
            )}

            {/* Potencial de Valorização */}
            {result.conclusion.potencialUpside && (
              <div className="space-y-2">
                <h4 className="m-0 text-sm font-extrabold text-foreground flex items-center gap-1.5">
                  <TrendingUp size={15} className="text-success" /> Potencial de Valorização Projetado
                </h4>
                <div className="m-0 text-xs leading-relaxed text-emerald-200/90 bg-success/10 p-4 rounded-lg border border-success/20 flex gap-3 items-start">
                  <Target size={16} className="text-success shrink-0 mt-0.5" />
                  <span>{result.conclusion.potencialUpside}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {fundamentalV2 && (
        <div className="mb-6 rounded-xl border border-cyan-300/20 bg-cyan-300/[0.035] p-5 shadow-xl">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="m-0 text-[10px] font-black uppercase tracking-[0.22em] text-cyan-200">Motor Fundamental V2</p>
              <h3 className="m-0 mt-1 text-lg font-black text-white">{fundamentalV2.verdict.label}</h3>
              <p className="m-0 mt-1 max-w-3xl text-[11px] leading-relaxed text-white/50">{fundamentalV2.verdict.summary}</p>
            </div>
            <div className="rounded-xl border border-cyan-300/20 bg-black/20 px-4 py-3 text-center">
              <p className="m-0 text-[9px] font-black uppercase tracking-widest text-white/35">Score composto</p>
              <p className="m-0 mt-1 text-2xl font-black" style={{ color: v2ScoreColor(fundamentalV2.overallScore) }}>{fundamentalV2.overallScore}/100</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
            {Object.values(fundamentalV2.blocks).map((block) => (
              <div key={block.label} className="rounded-lg border border-white/10 bg-black/20 p-3">
                <p className="m-0 text-[9px] font-black uppercase tracking-wider text-white/40">{block.label}</p>
                <p className="m-0 mt-1 text-xl font-black" style={{ color: v2ScoreColor(block.score) }}>{block.score}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
            <div className="rounded-lg border border-white/10 bg-black/15 p-3">
              <p className="m-0 text-[9px] uppercase text-white/35">Volume acumulado 7d</p>
              <p className="m-0 mt-1 text-xs font-bold text-white">{formatUSD(fundamentalV2.metrics.volumeTotal7d)}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/15 p-3">
              <p className="m-0 text-[9px] uppercase text-white/35">Volume acumulado 30d</p>
              <p className="m-0 mt-1 text-xs font-bold text-white">{formatUSD(fundamentalV2.metrics.volumeTotal30d)}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/15 p-3">
              <p className="m-0 text-[9px] uppercase text-white/35">MCap / TVL</p>
              <p className="m-0 mt-1 text-xs font-bold text-white">{formatMultiple(fundamentalV2.metrics.mcapToTvl)}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/15 p-3">
              <p className="m-0 text-[9px] uppercase text-white/35">FDV / Receita anualizada</p>
              <p className="m-0 mt-1 text-xs font-bold text-white">{formatMultiple(fundamentalV2.metrics.fdvToRevenue)}</p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2 text-[9px] text-white/35">
            <span className="rounded-md border border-white/10 px-2 py-1">Histórico de mercado: {fundamentalV2.metrics.coverageDays ?? 0} dias</span>
            <span className="rounded-md border border-white/10 px-2 py-1">Snapshots próprios: {fundamentalV2.historicalSnapshots}</span>
            <span className="rounded-md border border-white/10 px-2 py-1">Pares setoriais: {fundamentalV2.metrics.sectorPeerSampleSize ?? 0}</span>
            <span className="rounded-md border border-white/10 px-2 py-1">Status: validação shadow</span>
          </div>

          {fundamentalV2.blockers.length > 0 && (
            <p className="m-0 mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 p-2.5 text-[10px] leading-relaxed text-amber-200/80">
              Travas e limitações: {fundamentalV2.blockers.map(v2BlockerLabel).join(', ')}
            </p>
          )}
          <p className="m-0 mt-3 text-[9px] leading-relaxed text-white/30">{fundamentalV2.disclaimer}</p>
        </div>
      )}

      {/* ── Pontos Positivos & Negativos ─────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        {/* Pontos Positivos */}
        <div className="rounded-xl border border-success/20 bg-success/5 p-5">
          <p className="m-0 mb-3 text-[10px] font-black uppercase tracking-wider text-success flex items-center gap-1.5">
            <CheckCircle2 size={13} /> {t("positive_points") || "Pontos Positivos"}
          </p>
          <div className="space-y-2">
            {result.score.explanations?.fundamental?.pros?.length > 0 ? (
              result.score.explanations.fundamental.pros.map((p, i) => (
                <div key={i} className="flex gap-2 items-start text-xs text-muted-foreground leading-normal font-medium">
                  <CheckCircle2 size={12} className="text-success shrink-0 mt-0.5" />
                  <span>{p}</span>
                </div>
              ))
            ) : (
              <p className="m-0 text-xs text-muted-foreground italic">Sem pontos positivos específicos registrados.</p>
            )}
            {result.score.explanations?.risk?.pros?.map((p, i) => (
              <div key={`risk-pro-${i}`} className="flex gap-2 items-start text-xs text-muted-foreground leading-normal font-medium">
                <CheckCircle2 size={12} className="text-success shrink-0 mt-0.5" />
                <span>{p}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Pontos Negativos */}
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-5">
          <p className="m-0 mb-3 text-[10px] font-black uppercase tracking-wider text-destructive flex items-center gap-1.5">
            <AlertTriangle size={13} /> {t("negative_points") || "Pontos Negativos"}
          </p>
          <div className="space-y-2">
            {result.score.explanations?.risk?.cons?.length > 0 || result.score.explanations?.fundamental?.cons?.length > 0 ? (
              <>
                {result.score.explanations?.risk?.cons?.map((c, i) => (
                  <div key={i} className="flex gap-2 items-start text-xs text-muted-foreground leading-normal font-medium">
                    <XCircle size={12} className="text-destructive shrink-0 mt-0.5" />
                    <span>{c}</span>
                  </div>
                ))}
                {result.score.explanations?.fundamental?.cons?.map((c, i) => (
                  <div key={`fund-con-${i}`} className="flex gap-2 items-start text-xs text-muted-foreground leading-normal font-medium">
                    <XCircle size={12} className="text-destructive shrink-0 mt-0.5" />
                    <span>{c}</span>
                  </div>
                ))}
              </>
            ) : (
              <p className="m-0 text-xs text-muted-foreground italic">Nenhum fator crítico de risco pendente.</p>
            )}
          </div>
        </div>
      </div>

      {/* ── Grid Layout de Dados Técnicos Detalhados ─────────────────────────────── */}
      <TooltipProvider>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        
        {/* Bloco 1: Fundamentos do Projeto */}
        <Section title={t("project_fundamentals") || "Fundamentos do Projeto"} icon={<Target size={13} color={BLUE} />}>
          <InfoRow label="Nome do Ativo" value={result.token} t={t} />
          <InfoRow label="Blockchain Primária" value={result.blockchain} t={t} />
          <InfoRow label="Data de Lançamento" value={result.dataLancamento} t={t} />
          <InfoRow label="Idade do Projeto" value={result.projectAge.ageMonths !== null ? `${result.projectAge.ageMonths} meses (${result.projectAge.categoria})` : null} t={t} />
          <InfoRow label="Website informado pelo CoinGecko" value={result.website !== "desconhecido" ? "Disponivel" : null} t={t} />
          
          <div className="mt-4 border-t border-border/50 pt-3">
            <span className="text-[10px] font-black uppercase text-muted-foreground tracking-wider block mb-2">Equipe e Transparência</span>
            <div className="flex gap-2 mb-2 flex-wrap">
              <Badge 
                text={result.team.status === "publica" ? "Equipe Pública" : result.team.status === "anonima" ? "Equipe Anônima" : "Status Desconhecido"} 
                color={result.team.status === "publica" ? "#26a69a" : result.team.status === "anonima" ? "#ef5350" : "#f7c948"} 
              />
              <Badge 
                text={`Transparência: ${result.team.transparencia}`} 
                color={result.team.transparencia === "Alta" ? "#26a69a" : result.team.transparencia === "Média" ? "#f7c948" : "#ef5350"} 
              />
            </div>
            {result.team.members && result.team.members.length > 0 && result.team.members[0] !== "N/A" ? (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {result.team.members.map((member, i) => (
                  <span key={i} className="text-[10px] bg-background border border-border/60 rounded-md px-2 py-0.5 text-foreground font-semibold">
                    {member}
                  </span>
                ))}
              </div>
            ) : (
              <p className="m-0 mt-1 text-[11px] text-muted-foreground">Membros fundadores não listados ou anônimos.</p>
            )}
          </div>
        </Section>

        {/* Bloco 2: Mercado e Liquidez */}
        <Section title={t("market_liquidity") || "Mercado & Liquidez"} icon={<BarChart3 size={13} color="#26a69a" />}>
          <InfoRow label="Volume 24h Global (CEX+DEX)" value={formatUSD(result.liquidity.volume24h)} t={t} />
          {result.liquidity.volumeMcapRatio != null && (
            <InfoRow label="Vol/MCap Ratio" value={`${result.liquidity.volumeMcapRatio}x`} highlight={result.liquidity.volumeFalsoDetectado ? "#ef5350" : undefined} t={t} tooltip="Ratio acima de 1.5x indica turnover atipico e exige verificacao adicional." />
          )}
          {result.liquidity.volumeFalsoDetectado && (
            <div className="flex items-center gap-1.5 p-2 bg-destructive/10 rounded-lg mt-1 mb-2 border border-destructive/25 text-[10px] text-destructive font-bold">
              <AlertTriangle size={12} className="shrink-0" />
              <span>Aviso: Volume/MarketCap muito elevado; confirme a origem e a qualidade do volume.</span>
            </div>
          )}

          {/* DEX Nativa vs Wrapped */}
          <div className="mt-4 border-t border-border/50 pt-3">
            <span className="text-[10px] font-black uppercase text-muted-foreground tracking-wider block mb-2">DEX Nativa da Blockchain Primária</span>
            {result.liquidity.nativeDexPairs && result.liquidity.nativeDexPairs.length > 0 ? (
              <div className="space-y-1.5">
                {result.liquidity.nativeDexPairs.slice(0, 3).map((pair, i) => (
                  <div key={i} className="p-2 bg-background/50 rounded-lg text-[11px] border border-border/60 flex justify-between items-center">
                    <div>
                      <span className="font-bold text-primary">{pair.dex.toUpperCase()}</span>
                      <span className="text-muted-foreground text-[10px] ml-2">{pair.baseToken}/USDT ({pair.chainId})</span>
                    </div>
                    <div className="text-right">
                      <p className="m-0 font-bold text-success">${pair.priceUsd ? pair.priceUsd.toFixed(pair.priceUsd < 1 ? 6 : 4) : 'N/A'}</p>
                      <p className="m-0 text-[9px] text-muted-foreground">Liq: {formatUSD(pair.liquidityUsd)}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="m-0 text-[11px] text-muted-foreground italic">Nenhum par líquido na rede primária encontrado nas DEXs.</p>
            )}

            {result.liquidity.wrappedDexPairs && result.liquidity.wrappedDexPairs.length > 0 && (
              <div className="mt-3">
                <span className="text-[10px] font-black uppercase text-muted-foreground tracking-wider block mb-2">Wrapped Tokens em Outras Redes</span>
                <div className="space-y-1.5">
                  {result.liquidity.wrappedDexPairs.slice(0, 2).map((pair, i) => (
                    <div key={i} className="p-2 bg-background/30 rounded-lg text-[11px] border border-border/60 flex justify-between items-center">
                      <div>
                        <span className="font-semibold text-amber-500/80">{pair.label}</span>
                        <span className="text-muted-foreground text-[10px] block">{pair.dex.toUpperCase()}</span>
                      </div>
                      <div className="text-right">
                        <p className="m-0 font-semibold text-white/70">${pair.priceUsd ? pair.priceUsd.toFixed(pair.priceUsd < 1 ? 6 : 4) : 'N/A'}</p>
                        <p className="m-0 text-[9px] text-muted-foreground">Liq: {formatUSD(pair.liquidityUsd)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Section>

        {/* Bloco 3: Tokenomics */}
        <Section title={t("tokenomics_section") || "Tokenomics"} icon={<Coins size={13} color="#f7c948" />}>
          <InfoRow label="Market Cap" value={formatUSD(result.tokenomics.marketCap)} t={t} />
          <InfoRow label="FDV (Diluição)" value={formatUSD(result.tokenomics.fdv)} t={t} tooltip="FDV representa o valor do projeto se todas as moedas fossem emitidas. Se FDV for muito maior que Market Cap, há risco de diluição severa." />
          <InfoRow label="Circulating Supply" value={formatNumber(result.tokenomics.circulatingSupply)} t={t} />
          <InfoRow label="Total Supply" value={formatNumber(result.tokenomics.totalSupply)} t={t} />
          <InfoRow label="Max Supply" value={formatNumber(result.tokenomics.maxSupply)} t={t} />
          
          {result.tokenomics.percentCirculating !== null && (
            <div className="mt-3">
              <div className="flex justify-between items-center mb-1">
                <span className="text-[11px] text-muted-foreground">% Circulante</span>
                <span className="text-[11px] font-bold text-success">{result.tokenomics.percentCirculating.toFixed(1)}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-border overflow-hidden">
                <div className="h-full bg-success rounded-full" style={{ width: `${Math.min(result.tokenomics.percentCirculating, 100)}%` }} />
              </div>
            </div>
          )}

          {/* Vesting schedule / unlock */}
          {result.unlockData?.found ? (
            <div className="mt-4 p-3 bg-amber-500/5 border border-amber-500/20 rounded-lg">
              <div className="flex justify-between items-center mb-1">
                <span className="text-[10px] font-black uppercase text-amber-400">DropsTab Vesting</span>
                <Badge text={`Risco: ${result.unlockData.risk}`} color={result.unlockData.risk === "Baixo" ? "#26a69a" : "#ff9800"} size="xs" />
              </div>
              <p className="m-0 mt-1 text-[11px] text-muted-foreground">{result.vesting.descricao}</p>
              <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-amber-500/10 text-[10px]">
                <div><span className="text-muted-foreground">Próximo Unlock:</span> <span className="font-semibold text-white">{result.unlockData.nextUnlockDate || "Desconhecido"}</span></div>
                <div><span className="text-muted-foreground">Pressão Est.:</span> <span className="font-semibold text-white">{result.unlockData.nextUnlockMarketCapPercent ? `${result.unlockData.nextUnlockMarketCapPercent.toFixed(2)}% do mcap` : "N/A"}</span></div>
              </div>
            </div>
          ) : (
            <div className="mt-3 p-2.5 bg-secondary/10 border border-border rounded-lg text-[11px] text-muted-foreground leading-normal flex gap-1.5 items-start">
              <Lock size={12} className="shrink-0 mt-0.5" />
              <span>Cronograma detalhado de vesting indisponível na fonte. Risco estimado por supply circulante: <strong>{result.vesting.risco}</strong>.</span>
            </div>
          )}
        </Section>

        {/* Bloco 4: Segurança & Contrato */}
        <Section title={t("security_contract") || "Segurança & Contrato"} icon={<Shield size={13} color="#ef5350" />}>
          <InfoRow label="Blockchain" value={result.blockchain} t={t} />
          <InfoRow label="Contrato" value={result.contrato !== "desconhecido" ? result.contrato.slice(0, 18) + "..." : "Nativo da Blockchain"} t={t} />

          {result.securityAudit ? (
            <div className="mt-3">
              {result.securityAudit.isScam ? (
                <div className="p-3 bg-destructive/10 border border-destructive/30 rounded-lg mb-3">
                  <p className="m-0 text-[11px] font-bold text-destructive flex items-center gap-1.5"><XCircle size={14}/> ALERTA DE RISCO CRÍTICO</p>
                  <p className="m-0 mt-1.5 text-[10px] text-destructive leading-relaxed font-semibold">
                    {result.securityAudit.isHoneypot && "⚠️ Honeypot: O contrato inteligente impede a venda do ativo. "}
                    {result.securityAudit.cannotSellAll && "⚠️ Impossível vender o saldo total da carteira. "}
                    {(result.securityAudit.buyTax >= 0.1 || result.securityAudit.sellTax >= 0.1) && `⚠️ Taxa abusiva detectada: comprar ${(result.securityAudit.buyTax*100).toFixed(0)}% / vender ${(result.securityAudit.sellTax*100).toFixed(0)}%. `}
                  </p>
                </div>
              ) : (
                <div className="p-2.5 bg-success/10 border border-success/30 rounded-lg mb-3 flex items-center gap-2">
                  <CheckCircle2 size={13} className="text-success shrink-0" />
                  <span className="text-[11px] font-bold text-success">Auditoria básica: a fonte consultada não detectou travas críticas de venda.</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="flex justify-between items-center border-b border-border/40 pb-1.5"><span className="text-muted-foreground">Taxa Compra:</span><span className={`font-bold ${result.securityAudit.buyTax > 0.05 ? "text-warning" : "text-success"}`}>{(result.securityAudit.buyTax * 100).toFixed(1)}%</span></div>
                <div className="flex justify-between items-center border-b border-border/40 pb-1.5"><span className="text-muted-foreground">Taxa Venda:</span><span className={`font-bold ${result.securityAudit.sellTax > 0.05 ? "text-warning" : "text-success"}`}>{(result.securityAudit.sellTax * 100).toFixed(1)}%</span></div>
                <div className="flex justify-between items-center border-b border-border/40 pb-1.5"><span className="text-muted-foreground">Função Mint:</span><span className={`font-bold ${result.securityAudit.hasMint ? "text-destructive" : "text-success"}`}>{result.securityAudit.hasMint ? "Ativa ⚠️" : "Inativa"}</span></div>
                <div className="flex justify-between items-center border-b border-border/40 pb-1.5"><span className="text-muted-foreground">Dono Oculto:</span><span className={`font-bold ${result.securityAudit.hiddenOwner ? "text-destructive" : "text-success"}`}>{result.securityAudit.hiddenOwner ? "Sim ⚠️" : "Não"}</span></div>
                <div className="flex justify-between items-center border-b border-border/40 pb-1.5"><span className="text-muted-foreground">Contrato Proxy:</span><span className={`font-bold ${result.securityAudit.isProxy ? "text-warning" : "text-success"}`}>{result.securityAudit.isProxy ? "Sim ⚠️" : "Não"}</span></div>
                <div className="flex justify-between items-center border-b border-border/40 pb-1.5"><span className="text-muted-foreground">Blacklist:</span><span className={`font-bold ${result.securityAudit.isBlacklisted ? "text-destructive" : "text-success"}`}>{result.securityAudit.isBlacklisted ? "Sim ⚠️" : "Não"}</span></div>
                <div className="flex justify-between items-center pb-0.5"><span className="text-muted-foreground">Código Aberto:</span><span className={`font-bold ${result.securityAudit.isOpenSource ? "text-success" : "text-warning"}`}>{result.securityAudit.isOpenSource ? "Sim" : "Não ⚠️"}</span></div>
                <div className="flex justify-between items-center pb-0.5"><span className="text-muted-foreground">Renunciado:</span><span className={`font-bold ${result.securityAudit.ownershipRenounced ? "text-success" : "text-warning"}`}>{result.securityAudit.ownershipRenounced ? "Sim" : "Não"}</span></div>
              </div>
            </div>
          ) : (
            <p className="m-0 text-[11.5px] text-muted-foreground leading-normal mt-2">
              Código ou dados de auditoria GoPlus indisponíveis. Comum em moedas L1 nativas ou ativos de redes não suportadas.
            </p>
          )}
        </Section>

        {/* Bloco 5: Comunidade */}
        <Section title={t("community_section") || "Comunidade"} icon={<Users size={13} color="#ab47bc" />}>
          <InfoRow label="Seguidores no Twitter/X" value={formatNumber(result.community.twitterFollowers)} t={t} />
          <InfoRow label="Membros no Telegram" value={formatNumber(result.community.telegramMembers)} t={t} />
          <InfoRow label="Reddit Subscribers" value={formatNumber(result.community.redditSubscribers)} t={t} />
          
          <div className="mt-4 border-t border-border/50 pt-3">
            <div className="flex justify-between items-center mb-1">
              <span className="text-[11px] text-muted-foreground">Engajamento Social</span>
              <span className="text-[11px] font-bold text-primary">{result.community.scoreEngajamento}/10</span>
            </div>
            <div className="h-1.5 rounded-full bg-border overflow-hidden">
              <div className="h-full bg-primary rounded-full" style={{ width: `${result.community.scoreEngajamento * 10}%` }} />
            </div>
          </div>
        </Section>

        {/* Bloco 6: Desenvolvimento */}
        <Section title={t("development_section") || "Desenvolvimento"} icon={<Code2 size={13} color="#7c3aed" />}>
          <InfoRow label="Commits (4 Semanas)" value={result.devActivity.commits4w !== null ? String(result.devActivity.commits4w) : null} t={t} />
          <InfoRow label="Contribuidores Ativos" value={result.devActivity.contributors !== null ? String(result.devActivity.contributors) : null} t={t} />
          <InfoRow label="GitHub Stars" value={result.devActivity.stars !== null ? formatNumber(result.devActivity.stars) : null} t={t} />
          
          <div className="mt-4 border-t border-border/50 pt-3">
            <span className="text-[10px] font-black uppercase text-muted-foreground block mb-1">Benchmark do Setor</span>
            {result.devActivity.commits4w !== null ? (
              <Badge 
                text={
                  result.devActivity.commits4w > 50 ? "Atividade Excelente (Desenvolvimento acelerado)" :
                  result.devActivity.commits4w > 20 ? "Atividade Saudável (Desenvolvimento regular)" :
                  result.devActivity.commits4w > 5 ? "Atividade Baixa (Apenas manutenção básica)" :
                  "Inativo (Nenhum commit recente)"
                }
                color={result.devActivity.commits4w > 20 ? "#26a69a" : result.devActivity.commits4w > 5 ? "#f7c948" : "#ef5350"}
              />
            ) : (
              <Badge text="Sem dados de commits ou repositório privado" color="#6e7681" />
            )}
            <p className="m-0 mt-2 text-[11px] text-muted-foreground leading-normal">{result.devActivity.insight}</p>
          </div>
        </Section>

        {/* Bloco 7: Derivativos */}
        <Section title={t("derivatives_section") || "Derivativos"} icon={<Activity size={13} color={BLUE} />}>
          {result.openInterest.value !== null ? (
            <>
              <InfoRow label="Open Interest Atual" value={formatUSD(result.openInterest.value)} t={t} />
              <InfoRow label="Variação OI 24h" value={result.openInterest.change24h !== null ? `${result.openInterest.change24h > 0 ? "+" : ""}${result.openInterest.change24h.toFixed(2)}%` : null} highlight={result.openInterest.change24h !== null ? (result.openInterest.change24h > 0 ? "#26a69a" : "#ef5350") : undefined} t={t} />
              <InfoRow label="Vies Direcional" value={result.openInterest.signal} highlight={result.openInterest.signal === "Long dominante" ? "#26a69a" : result.openInterest.signal === "Short dominante" ? "#ef5350" : undefined} t={t} />
            </>
          ) : (
            <p className="m-0 text-[11px] text-muted-foreground italic">Dados de contratos futuros indisponíveis nas exchanges públicas.</p>
          )}
          
          {result.fundingRate.rate !== null && (
            <div className="mt-3 border-t border-border/50 pt-3">
              <InfoRow label="Taxa de Financiamento (Funding)" value={`${(result.fundingRate.rate * 100).toFixed(4)}%`} t={t} />
              <InfoRow label="Equilíbrio de Mercado" value={result.fundingRate.status} t={t} />
            </div>
          )}
          <InsightBox text={result.openInterest.insight || "Sem insights adicionais."} color={BLUE} icon={<Activity size={12} />} />
        </Section>

        {/* Bloco 8: Dados Faltantes */}
        <Section title={t("missing_data_section") || "Dados Faltantes"} icon={<AlertTriangle size={13} color="#f7c948" />}>
          <div className="space-y-2">
            {result.score.explanations?.confidence?.missing && result.score.explanations.confidence.missing.length > 0 ? (
              result.score.explanations.confidence.missing.map((m, i) => (
                <div key={i} className="flex gap-2 items-start text-xs text-muted-foreground/85 leading-normal">
                  <AlertTriangle size={12} className="text-warning shrink-0 mt-0.5" />
                  <span>{m}</span>
                </div>
              ))
            ) : (
              <div className="flex gap-2 items-start text-xs text-success leading-normal p-2.5 bg-success/5 border border-success/15 rounded-lg">
                <CheckCircle2 size={13} className="shrink-0" />
                <span>Nenhuma lacuna foi reportada pelo contrato atual da API. Ainda confirme as fontes oficiais.</span>
              </div>
            )}
          </div>
          <p className="m-0 mt-3 text-[10px] text-muted-foreground">
            A falta de dados reduz diretamente a confiança (Data Confidence Score) da análise, prevenindo sinais enganosos.
          </p>
        </Section>

      </div>
      </TooltipProvider>

      {/* ── Bloco 9: Hold Assessment (Elegibilidade para estudo) ─────────────────── */}
      {result.holdAssessment && (
        <div className="rounded-xl border p-6 mt-6 shadow-xl relative overflow-hidden" style={{
          background: `linear-gradient(180deg, #1f6feb08, rgba(22, 27, 34, 0.4))`,
          borderColor: `#1f6feb35`,
        }}>
          <div className="absolute top-0 left-0 w-full h-[3px]" style={{ background: `linear-gradient(90deg, transparent, #1f6feb, #7c3aed, transparent)` }} />
          
          <div className="flex justify-between items-start flex-wrap gap-4 mb-5">
            <div className="flex-1 min-w-[280px]">
              <p className="m-0 mb-3 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 text-blue-400">
                <Target size={14} /> ELEGIBILIDADE PARA ESTUDO DE HOLD
              </p>
              <p className="m-0 text-lg font-extrabold" style={{
                color: result.holdAssessment.eligibility === 'AVOID' || result.holdAssessment.eligibility === 'NOT_ELIGIBLE' ? '#ef5350'
                  : result.holdAssessment.eligibility === 'RESEARCH_CANDIDATE' ? '#26a69a'
                  : result.holdAssessment.eligibility === 'HIGH_RISK_OBSERVE' || result.holdAssessment.eligibility === 'INSUFFICIENT_DATA' ? '#ff9800'
                  : '#f7c948'
              }}>
                {result.holdAssessment.recommendation}
              </p>
            </div>
            <div className="flex gap-3 shrink-0 flex-wrap">
              <div className="text-center rounded-lg p-3 min-w-[100px]" style={{ background: '#7c3aed10', border: '1px solid #7c3aed30' }}>
                <p className="m-0 mb-1 text-[9px] text-muted-foreground uppercase font-bold">Horizonte</p>
                <p className="m-0 text-[11px] font-bold text-purple-400">{result.holdAssessment.horizon}</p>
              </div>
              <div className="text-center rounded-lg p-3 min-w-[80px]" style={{
                background: result.holdAssessment.confidence === 'Alta' ? '#26a69a10' : '#f7c94810',
                border: `1px solid ${result.holdAssessment.confidence === 'Alta' ? '#26a69a30' : '#f7c94830'}`
              }}>
                <p className="m-0 mb-1 text-[9px] text-muted-foreground uppercase font-bold">Confiança</p>
                <p className="m-0 text-[11px] font-bold" style={{ color: result.holdAssessment.confidence === 'Alta' ? '#26a69a' : '#f7c948' }}>{result.holdAssessment.confidence}</p>
              </div>
            </div>
          </div>

          {result.holdTiming && (
            <div className="mb-5 rounded-xl border p-4" style={{ background: `${holdTimingColor}0d`, borderColor: `${holdTimingColor}35` }}>
              <div className="flex items-start gap-3">
                <Clock size={17} style={{ color: holdTimingColor, flexShrink: 0, marginTop: 2 }} />
                <div className="flex-1">
                  <p className="m-0 text-[10px] font-black uppercase tracking-widest" style={{ color: holdTimingColor }}>Momento de entrada para hold</p>
                  <p className="m-0 mt-1 text-sm font-extrabold text-white">{result.holdTiming.label}</p>
                  <p className="m-0 mt-1 text-[11px] leading-relaxed text-white/55">{result.holdTiming.message}</p>
                  <p className="m-0 mt-2 text-[11px] font-bold leading-relaxed" style={{ color: holdTimingColor }}>{result.holdTiming.action}</p>
                  <p className="m-0 mt-2 text-[9px] leading-relaxed text-white/30">{result.holdTiming.disclaimer}</p>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-border/40">
            {/* Motivos para hold */}
            {result.holdAssessment.reasons.length > 0 && (
              <div className="space-y-2">
                <p className="m-0 text-[10px] font-bold text-success uppercase tracking-wider flex items-center gap-1">
                  <CheckCircle2 size={12} /> Motivos Relevantes
                </p>
                <div className="space-y-1.5">
                  {result.holdAssessment.reasons.map((r, i) => (
                    <div key={i} className="flex gap-2 items-start p-2.5 bg-success/5 rounded-lg border border-success/15">
                      <CheckCircle2 size={11} className="text-success shrink-0 mt-0.5" />
                      <span className="text-[10px] text-muted-foreground leading-normal">{r}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Condições para melhorar */}
            {result.holdAssessment.conditionsToImprove.length > 0 && (
              <div className="space-y-2">
                <p className="m-0 text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1">
                  <Zap size={12} /> Condições para Evolução do Score
                </p>
                <div className="space-y-1.5">
                  {result.holdAssessment.conditionsToImprove.map((c, i) => (
                    <div key={i} className="flex gap-2 items-start p-2.5 bg-amber-500/5 rounded-lg border border-amber-500/15">
                      <ArrowUpRight size={11} className="text-amber-400 shrink-0 mt-0.5" />
                      <span className="text-[10px] text-muted-foreground leading-normal">{c}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <p className="m-0 mt-5 text-[9px] text-muted-foreground/50 border-t border-border/30 pt-2.5">
            ⚠️ O Hold-Guard utiliza heurísticas cruzadas para gerenciar riscos. Não substitui auditorias completas e recomenda-se fazer sua própria análise complementar (DYOR).
          </p>
        </div>
      )}

      {/* Social Ledger & generated info */}
      <div className="mt-4 p-3 bg-secondary/5 border border-border/50 rounded-xl flex flex-wrap justify-between items-center text-[10px] text-muted-foreground/75">
        <span>{t("generated_at_source", { date: new Date(result.timestamp).toLocaleString(locale === "pt" ? "pt-BR" : "en-US") })}</span>
        <span className="font-semibold uppercase text-muted-foreground/50">Nexus Hold Scanner v3.1</span>
      </div>
    </div>
  );
}

// ─── Sub-views ────────────────────────────────────────────────────────────────

function SearchBar({ query, setQuery, onSearch, isLoading }: { query: string; setQuery: (v: string) => void; onSearch: () => void; isLoading: boolean }) {
  const { t } = useI18n();
  return (
    <div style={{ display: "flex", gap: "10px", marginBottom: "20px", fontFamily: "'Inter', sans-serif" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} input::placeholder{color:#444c56}`}</style>
      <div style={{ flex: 1, position: "relative" }}>
        <Search size={16} color={MUTED} style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onSearch()}
          placeholder={t("placeholder_any_crypto")}
          style={{ width: "100%", boxSizing: "border-box", background: CARD, border: `1px solid ${BORDER}`, borderRadius: "10px", padding: "13px 16px 13px 42px", color: TEXT, fontSize: "14px", outline: "none" }}
        />
      </div>
      <button onClick={onSearch} disabled={isLoading || !query.trim()} style={{ padding: "13px 22px", borderRadius: "10px", background: isLoading ? BORDER : "linear-gradient(135deg, #1f6feb, #7c3aed)", border: "none", cursor: isLoading ? "not-allowed" : "pointer", color: "white", fontWeight: 700, fontSize: "14px", display: "flex", alignItems: "center", gap: "8px", whiteSpace: "nowrap" }}>
        {isLoading ? <><RefreshCw size={14} style={{ animation: "spin 0.8s linear infinite" }} /> {t("scanning")}</> : <><Search size={14} /> {t("analyze")} <FeatureCostBadge feature="fundamentalAnalysis" className="bg-black/20 text-white" /></>}
      </button>
    </div>
  );
}

function LoadingView({ progress }: { progress: string }) {
  return (
    <div style={{ textAlign: "center", padding: "80px 20px", fontFamily: "'Inter', sans-serif" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      <div style={{ width: "44px", height: "44px", border: "3px solid #1f6feb", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 20px" }} />
      <p style={{ color: MUTED, fontSize: "14px", margin: 0 }}>{progress}</p>
      <p style={{ color: "#444c56", fontSize: "11px", marginTop: "6px" }}>Consultando CoinGecko · Binance · DexScreener</p>
    </div>
  );
}

function CoinAvatar({ symbol, logoUrl, size = "sm" }: { symbol: string; logoUrl?: string; size?: "sm" | "lg" }) {
  const [failed, setFailed] = useState(false);
  const dimension = size === "lg" ? "h-16 w-16" : "h-9 w-9";
  const textSize = size === "lg" ? "text-lg" : "text-xs";
  if (logoUrl && !failed) {
    return <img src={logoUrl} alt={symbol} onError={() => setFailed(true)} className={`${dimension} rounded-full border border-white/10 bg-white/5 object-cover`} />;
  }
  return (
    <div className={`${dimension} ${textSize} flex shrink-0 items-center justify-center rounded-full border border-cyan-400/25 bg-gradient-to-br from-cyan-400/20 to-purple-500/20 font-black text-cyan-100`}>
      {String(symbol || "?").slice(0, 3).toUpperCase()}
    </div>
  );
}

function PersonalHoldListPanel({ assets, isLoading, onSelectSymbol, onRemove, mutationTarget }: { assets: PersonalHoldAsset[]; isLoading: boolean; onSelectSymbol?: (symbol: string) => void; onRemove?: (asset: PersonalHoldAsset) => void; mutationTarget?: string | null }) {
  return (
    <div className="mb-6 rounded-2xl border border-purple-400/20 bg-gradient-to-br from-purple-400/8 via-white/[0.02] to-cyan-500/8 p-4 md:p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-purple-400/30 bg-purple-400/10">
          <Coins size={18} className="text-purple-200" />
        </div>
        <div>
          <p className="m-0 text-[10px] font-black uppercase tracking-[0.25em] text-purple-200">Carteira</p>
          <p className="m-0 mt-1 text-xs leading-relaxed text-white/45">Ativos de hold salvos na sua conta. O Andros acompanha lucro/prejuízo usando o preço do momento em que você adicionou.</p>
        </div>
      </div>

      {isLoading ? (
        <p className="m-0 mt-4 text-[11px] text-white/45">Carregando sua carteira...</p>
      ) : assets.length === 0 ? (
        <p className="m-0 mt-4 rounded-xl border border-white/10 bg-black/10 p-3 text-[11px] text-white/45">
          Sua carteira ainda está vazia. Adicione projetos encontrados no radar ou depois de uma auditoria completa.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-2">
          {assets.map((asset) => (
            <div key={asset.coinGeckoId} className="rounded-xl border border-purple-300/15 bg-purple-300/[0.04] p-3">
              <div className="flex items-start justify-between gap-3">
                <button type="button" onClick={() => onSelectSymbol?.(asset.coinGeckoId)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <CoinAvatar symbol={asset.symbol} logoUrl={asset.logoUrl} />
                  <div className="min-w-0">
                    <p className="m-0 truncate text-sm font-black text-white">{asset.symbol} <span className="text-[10px] font-normal text-white/35">{asset.token}</span></p>
                    <p className="m-0 mt-1 truncate text-[10px] text-purple-100/65">{asset.timingWhenAdded?.label || asset.recommendationWhenAdded || 'Aguardando nova auditoria.'}</p>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={Boolean(mutationTarget)}
                  onClick={() => onRemove?.(asset)}
                  className="shrink-0 rounded-md border border-destructive/20 bg-destructive/10 px-2 py-1 text-[8px] font-black uppercase text-destructive hover:bg-destructive/20 disabled:opacity-50"
                >
                  {mutationTarget === asset.coinGeckoId ? 'Removendo...' : 'Remover'}
                </button>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                <span className="rounded-md border border-white/10 bg-black/10 px-2 py-1 text-[9px] text-white/45">Preço: {formatUSD(asset.priceWhenAdded)}</span>
                <span className="rounded-md border border-white/10 bg-black/10 px-2 py-1 text-[9px] text-white/45">Score: {asset.scoreWhenAdded ?? 'N/A'}</span>
                <span className="rounded-md border border-white/10 bg-black/10 px-2 py-1 text-[9px] text-white/45">Risco: {asset.riskScoreWhenAdded ?? 'N/A'}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function HoldListButton({ asset, saved, mutationTarget, onToggle, compact = false }: { asset: HoldAssetInput; saved: boolean; mutationTarget?: string | null; onToggle?: (asset: HoldAssetInput) => void; compact?: boolean }) {
  return (
    <button
      type="button"
      disabled={Boolean(mutationTarget)}
      onClick={(event) => {
        event.stopPropagation();
        onToggle?.(asset);
      }}
      className={`${compact ? 'px-2 py-1 text-[8px]' : 'px-2.5 py-1.5 text-[9px]'} shrink-0 rounded-md border border-purple-300/20 bg-purple-300/10 font-black uppercase text-purple-100 hover:bg-purple-300/20 disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {mutationTarget === asset.coinGeckoId ? 'Salvando...' : saved ? 'Remover Carteira' : 'Salvar Carteira'}
    </button>
  );
}

function HoldScanPanel({ onScan, isScanning, scan, onSelectSymbol, activeAuditTarget, auditProgress, auditError, savedHoldIds = new Set(), holdMutationTarget, onToggleHold }: { onScan: () => void; isScanning: boolean; scan: FundamentalScanResult | null; onSelectSymbol?: (symbol: string) => void; activeAuditTarget?: string | null; auditProgress?: string; auditError?: string | null; savedHoldIds?: Set<string>; holdMutationTarget?: string | null; onToggleHold?: (asset: HoldAssetInput) => void }) {
  const top = scan?.results || [];
  const discoveries = scan?.discoveries || [];
  const preScreened = scan?.preScreened || [];
  const research = scan?.researchWatchlist || [];
  const qualityColor = (level?: string) => level === 'high' ? '#26a69a' : level === 'medium' ? '#f7c948' : '#ef5350';
  const discoveryLaneLabel = (lane?: string) => lane === 'PROTOCOL_TRACTION'
    ? 'Produto em tracao'
    : lane === 'MICRO_CAP'
      ? 'Microcap liquida'
      : lane === 'EMERGING'
        ? 'Emergente'
        : 'Crescimento';
  const auditTargetFor = (item: { coinGeckoId?: string; symbol: string }) => item.coinGeckoId || item.symbol;
  const isAuditing = (target: string) => activeAuditTarget === target;
  const scanHoldInput = (item: FundamentalScanItem): HoldAssetInput => ({
    coinGeckoId: auditTargetFor(item),
    symbol: item.symbol,
    token: item.token,
    logoUrl: item.logoUrl,
    website: item.website,
    price: item.price,
    score: item.score,
    riskScore: item.riskScore,
    recommendation: item.recommendation,
    holdTiming: item.holdTiming ? { status: item.holdTiming.status, label: item.holdTiming.label } : undefined,
    source: 'fundamental_scan'
  });

  return (
    <div className="mb-6 rounded-2xl border border-cyan-400/20 bg-gradient-to-br from-cyan-400/8 via-white/[0.02] to-purple-500/8 p-4 md:p-5 shadow-[0_18px_60px_rgba(0,0,0,0.22)]">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-400/10">
            <Target size={18} className="text-cyan-300" />
          </div>
          <div>
            <p className="m-0 text-[10px] font-black uppercase tracking-[0.25em] text-cyan-300">Varredura Análise Hold</p>
            <h3 className="m-0 mt-1 text-lg font-black text-white">Descobrir projetos menores com fundamentos</h3>
            <p className="m-0 mt-1 max-w-2xl text-xs leading-relaxed text-white/50">
              Busca dinamicamente projetos fora dos gigantes, filtra liquidez e excesso de alta, e depois audita fundamentos e riscos. Nao promete que o ativo vai subir.
            </p>
          </div>
        </div>
        <button
          onClick={onScan}
          disabled={isScanning || Boolean(activeAuditTarget)}
          className="h-11 rounded-xl border border-cyan-400/30 bg-cyan-400/15 px-5 text-[11px] font-black uppercase tracking-widest text-cyan-100 transition hover:bg-cyan-400/25 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isScanning ? 'Buscando descobertas...' : activeAuditTarget ? 'Aguarde a auditoria atual' : <span className="flex items-center gap-2">Buscar projetos promissores <FeatureCostBadge feature="fundamentalHoldScan" /></span>}
        </button>
      </div>

      {scan?.warnings?.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/8 p-3">
          <p className="m-0 text-[10px] font-bold uppercase tracking-widest text-amber-300">Avisos da varredura</p>
          {scan.warnings.slice(0, 3).map((warning) => (
            <p key={warning} className="m-0 mt-1 text-[11px] leading-relaxed text-white/50">{warning}</p>
          ))}
        </div>
      )}

      {activeAuditTarget && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-blue-400/25 bg-blue-400/8 p-3">
          <RefreshCw size={15} className="mt-0.5 shrink-0 animate-spin text-blue-300" />
          <div>
            <p className="m-0 text-[10px] font-black uppercase tracking-widest text-blue-300">Auditando {activeAuditTarget.toUpperCase()}</p>
            <p className="m-0 mt-1 text-[11px] leading-relaxed text-white/50">{auditProgress || 'Consultando fontes e validando riscos...'}</p>
          </div>
        </div>
      )}

      {auditError && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-destructive/25 bg-destructive/8 p-3">
          <XCircle size={15} className="mt-0.5 shrink-0 text-destructive" />
          <div>
            <p className="m-0 text-[10px] font-black uppercase tracking-widest text-destructive">Auditoria nao concluida</p>
            <p className="m-0 mt-1 text-[11px] leading-relaxed text-white/50">{auditError}</p>
          </div>
        </div>
      )}

      {scan && (
        <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
          <div className="rounded-xl border border-success/20 bg-success/5 p-3">
            <p className="m-0 text-[9px] font-black uppercase tracking-widest text-success">Radar inicial</p>
            <p className="m-0 mt-1 text-xl font-black text-white">{preScreened.length}</p>
          </div>
          <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3">
            <p className="m-0 text-[9px] font-black uppercase tracking-widest text-amber-300">Auditoria profunda</p>
            <p className="m-0 mt-1 text-xl font-black text-white">{scan.successful ?? scan.scanned}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <p className="m-0 text-[9px] font-black uppercase tracking-widest text-white/40">Aprovados hold</p>
            <p className="m-0 mt-1 text-xl font-black text-white">{top.length}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <p className="m-0 text-[9px] font-black uppercase tracking-widest text-white/40">Cobertura</p>
            <p className="m-0 mt-1 text-xl font-black text-white">{scan.successful ?? scan.scanned}/{scan.scanned}</p>
          </div>
        </div>
      )}

      {preScreened.length > 0 && (
        <div className="mt-5">
          <div className="mb-3">
            <p className="m-0 text-[10px] font-black uppercase tracking-[0.25em] text-cyan-200">Radar inicial de projetos menores: {preScreened.length}</p>
            <p className="m-0 mt-1 text-[11px] text-white/45">
              Pre-selecionados por porte, liquidez, turnover, anti-FOMO e evidencia publica de produto. Ainda nao passaram por toda a auditoria fundamental.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {preScreened.map((item, index) => (
              <div key={`pre-${item.coinGeckoId}-${index}`} className="rounded-xl border border-cyan-300/15 bg-cyan-300/[0.03] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-white">{item.symbol}</span>
                      <span className="text-[9px] text-white/35">{item.token}</span>
                      <span className="rounded-md border border-cyan-300/20 bg-cyan-300/10 px-1.5 py-0.5 text-[8px] font-black uppercase text-cyan-100">
                        {discoveryLaneLabel(item.discoveryLane)}
                      </span>
                    </div>
                    <p className="m-0 mt-1 text-[9px] uppercase tracking-wider text-white/30">Rank de mercado #{item.marketCapRank}</p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectSymbol?.(item.coinGeckoId)}
                      disabled={Boolean(activeAuditTarget)}
                      className="rounded-md border border-cyan-300/20 bg-cyan-300/10 px-2 py-1 text-[8px] font-black uppercase text-cyan-100 hover:bg-cyan-300/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isAuditing(item.coinGeckoId) ? 'Auditando...' : 'Auditar'}
                    </button>
                    <HoldListButton compact saved={savedHoldIds.has(item.coinGeckoId)} mutationTarget={holdMutationTarget} onToggle={onToggleHold} asset={{ coinGeckoId: item.coinGeckoId, symbol: item.symbol, token: item.token, price: null, score: item.prefilterScore, riskScore: null, recommendation: item.note, source: 'fundamental_scan' }} />
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-1.5 text-[9px] text-white/45">
                  <span className="rounded-md border border-white/10 bg-black/10 px-2 py-1">MCap: {formatUSD(item.marketCap)}</span>
                  <span className="rounded-md border border-white/10 bg-black/10 px-2 py-1">TVL: {formatUSD(item.protocolTvl)}</span>
                  <span className="rounded-md border border-white/10 bg-black/10 px-2 py-1">Volume: {formatUSD(item.volume24h)}</span>
                  <span className="rounded-md border border-white/10 bg-black/10 px-2 py-1">30d: {item.change30d >= 0 ? '+' : ''}{item.change30d.toFixed(1)}%</span>
                </div>
                {item.selectionReasons?.length > 0 && (
                  <div className="mt-2 border-t border-cyan-300/10 pt-2">
                    <p className="m-0 text-[8px] font-black uppercase tracking-wider text-cyan-200/70">Por que entrou no radar</p>
                    {item.selectionReasons.slice(0, 2).map((reason) => (
                      <p key={reason} className="m-0 mt-1 text-[9px] leading-relaxed text-white/40">• {reason}</p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {discoveries.length > 0 && (
        <div className="mt-5">
          <div className="mb-3">
            <p className="m-0 text-[10px] font-black uppercase tracking-[0.25em] text-success">Descobertas promissoras para pesquisa: {discoveries.length}</p>
            <p className="m-0 mt-1 text-[11px] text-white/45">
              Projetos menores com evidencia fundamental e risco ainda aceitavel para aprofundar. Isto nao significa previsao de explosao ou recomendacao de compra.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {discoveries.map((item, index) => (
              <div key={`discovery-${item.symbol}-${index}`} className="rounded-xl border border-success/20 bg-success/[0.04] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <CoinAvatar symbol={item.symbol} logoUrl={item.logoUrl} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-black text-white">{item.symbol}</span>
                        <span className="text-[10px] text-white/35">{item.token}</span>
                        <span className="rounded-md border border-success/25 bg-success/10 px-2 py-0.5 text-[9px] font-black uppercase text-success">
                          {item.discovery?.expansionStage === 'MICRO_CAP' ? 'Microcap' : item.discovery?.expansionStage === 'EMERGING' ? 'Emergente' : 'Crescimento'}
                        </span>
                      </div>
                      <p className="m-0 mt-1 text-[10px] font-bold uppercase tracking-wider text-success/80">
                        Nota de descoberta heuristica: {item.discovery?.discoveryScore ?? 0}/100
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectSymbol?.(auditTargetFor(item))}
                      disabled={Boolean(activeAuditTarget)}
                      className="rounded-lg border border-success/25 bg-success/10 px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wider text-success hover:bg-success/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isAuditing(auditTargetFor(item)) ? 'Auditando...' : 'Auditar'}
                    </button>
                    <HoldListButton saved={savedHoldIds.has(auditTargetFor(item))} mutationTarget={holdMutationTarget} onToggle={onToggleHold} asset={scanHoldInput(item)} />
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-white/10 bg-black/15 px-2 py-1.5">
                    <p className="m-0 text-[8px] uppercase text-white/30">Market cap</p>
                    <p className="m-0 text-xs font-black text-white">{formatUSD(item.marketCap)}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/15 px-2 py-1.5">
                    <p className="m-0 text-[8px] uppercase text-white/30">Fundamento</p>
                    <p className="m-0 text-xs font-black text-white">{item.score}/100</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/15 px-2 py-1.5">
                    <p className="m-0 text-[8px] uppercase text-white/30">Risco</p>
                    <p className="m-0 text-xs font-black text-orange-300">{item.riskScore}/100</p>
                  </div>
                </div>
                <div className="mt-3 space-y-2">
                  {item.holdTiming && (
                    <p className="m-0 rounded-lg border border-cyan-300/10 bg-cyan-300/5 p-2 text-[11px] leading-relaxed text-white/55">
                      <span className="font-bold text-cyan-200">Momento de entrada: </span>{item.holdTiming.label}
                    </p>
                  )}
                  <p className="m-0 rounded-lg border border-success/10 bg-success/5 p-2 text-[11px] leading-relaxed text-white/55">
                    <span className="font-bold text-success">Tese observada: </span>{item.discovery?.thesis?.[0] || item.reasons?.[0] || 'Exige pesquisa adicional.'}
                  </p>
                  <p className="m-0 rounded-lg border border-destructive/10 bg-destructive/5 p-2 text-[11px] leading-relaxed text-white/55">
                    <span className="font-bold text-destructive">Principal risco: </span>{item.discovery?.risks?.[0] || item.risks?.[0] || 'Risco ainda precisa ser auditado.'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {scan && discoveries.length === 0 && (
        <div className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/8 p-4">
          <p className="m-0 text-xs font-bold text-amber-200">Nenhuma descoberta menor passou pelos filtros de fundamento e risco nesta rodada.</p>
          <p className="m-0 mt-1 text-[11px] text-white/45">
            O scanner encontrou {scan.successful ?? 0} projetos analisaveis, mas nao promoveu microcaps fracas, iliquidas, excessivamente esticadas ou com dados insuficientes.
          </p>
        </div>
      )}

      {top.length > 0 && (
        <div className="mt-5 grid grid-cols-1 gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-[0.25em] text-cyan-200">Também aprovados pelo filtro conservador: {top.length}</span>
            <span className="text-[10px] font-bold text-white/35">Escaneadas: {scan.scanned}</span>
          </div>
          {top.map((item, index) => (
            <div
              key={`${item.symbol}-${index}`}
              role={onSelectSymbol ? "button" : undefined}
              tabIndex={onSelectSymbol ? 0 : undefined}
              onClick={() => !activeAuditTarget && onSelectSymbol?.(auditTargetFor(item))}
              onKeyDown={(event) => {
                if ((event.key === "Enter" || event.key === " ") && onSelectSymbol && !activeAuditTarget) {
                  event.preventDefault();
                  onSelectSymbol(auditTargetFor(item));
                }
              }}
              className={`rounded-xl border border-white/10 bg-black/20 p-3 transition hover:border-cyan-300/35 hover:bg-cyan-300/[0.04] ${activeAuditTarget ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}
            >
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-xs font-black text-white/70">#{index + 1}</div>
                  <CoinAvatar symbol={item.symbol} logoUrl={item.logoUrl} />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-white">{item.symbol}</span>
                      <span className="text-[10px] text-white/35">{item.token}</span>
                      {item.discoveryTier === 'discovery' && (
                        <span className="rounded-md border border-cyan-300/25 bg-cyan-300/10 px-2 py-0.5 text-[9px] font-black uppercase text-cyan-200">Descoberta</span>
                      )}
                      {item.discoveryTier === 'core' && (
                        <span className="rounded-md border border-success/25 bg-success/10 px-2 py-0.5 text-[9px] font-black uppercase text-success">Core</span>
                      )}
                      {item.discoveryTier === 'established' && (
                        <span className="rounded-md border border-blue-300/25 bg-blue-300/10 px-2 py-0.5 text-[9px] font-black uppercase text-blue-200">Estabelecido</span>
                      )}
                      <span className="rounded-md border px-2 py-0.5 text-[9px] font-black uppercase" style={{ color: qualityColor(item.dataQuality?.level), borderColor: `${qualityColor(item.dataQuality?.level)}55`, background: `${qualityColor(item.dataQuality?.level)}12` }}>
                        Dados {item.dataQuality?.label || 'N/A'}
                      </span>
                    </div>
                    <p className="m-0 mt-1 text-[11px] text-white/45">{item.recommendation}</p>
                    {item.holdTiming && <p className="m-0 mt-1 text-[10px] font-bold text-cyan-200/75">Momento: {item.holdTiming.label}</p>}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2 text-right md:min-w-[320px]">
                  <div>
                    <p className="m-0 text-[9px] uppercase text-white/30">Score</p>
                    <p className="m-0 text-base font-black text-white">{item.score}</p>
                  </div>
                  <div>
                    <p className="m-0 text-[9px] uppercase text-white/30">Risco</p>
                    <p className="m-0 text-xs font-bold text-orange-300">{item.riskScore}/100</p>
                  </div>
                  <div>
                    <p className="m-0 text-[9px] uppercase text-white/30">Dados</p>
                    <p className="m-0 text-xs font-bold" style={{ color: qualityColor(item.dataQuality?.level) }}>{item.dataConfidenceScore}/100</p>
                  </div>
                  <div>
                    <p className="m-0 text-[9px] uppercase text-white/30">MCap</p>
                    <p className="m-0 text-xs font-bold text-white/70">{formatUSD(item.marketCap)}</p>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex justify-end">
                <HoldListButton saved={savedHoldIds.has(auditTargetFor(item))} mutationTarget={holdMutationTarget} onToggle={onToggleHold} asset={scanHoldInput(item)} />
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelectSymbol?.(auditTargetFor(item));
                  }}
                  disabled={Boolean(activeAuditTarget)}
                  className="ml-2 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-cyan-100 hover:bg-cyan-300/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isAuditing(auditTargetFor(item)) ? 'Abrindo análise...' : 'Abrir análise completa'}
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2 text-[10px] text-white/45">
                <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1">TVL: {formatUSD(item.protocolMetrics?.tvl ?? null)}</span>
                <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1">Rev 30d: {formatUSD(item.protocolMetrics?.revenue30d ?? null)}</span>
                <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1">Holders: {item.holders !== null && item.holders !== undefined ? formatNumber(item.holders) : 'N/A'}</span>
                <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1">Unlock: {item.unlockData?.found ? item.unlockData.risk : 'N/A'}</span>
              </div>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                <p className="m-0 rounded-lg bg-success/5 border border-success/10 p-2 text-[11px] text-white/55">
                  <span className="font-bold text-success">Forca: </span>{item.reasons?.[0] || 'Sem confluencia forte confirmada.'}
                </p>
                <p className="m-0 rounded-lg bg-destructive/5 border border-destructive/10 p-2 text-[11px] text-white/55">
                  <span className="font-bold text-destructive">Risco: </span>{item.risks?.[0] || item.missingData?.[0] || 'Nenhum risco critico retornado.'}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {research.length > 0 && (
        <div className="mt-5">
          <div className="mb-3">
            <p className="m-0 text-[10px] font-black uppercase tracking-[0.25em] text-amber-300">Projetos relevantes para aprofundar: {research.length}</p>
            <p className="m-0 mt-1 text-[11px] text-white/45">Sao moedas relevantes do universo analisado, mas nao foram aprovadas como hold pelo filtro conservador.</p>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {research.map((item, index) => (
              <div key={`research-${item.symbol}-${index}`} className="rounded-xl border border-amber-400/15 bg-amber-400/[0.04] p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <CoinAvatar symbol={item.symbol} logoUrl={item.logoUrl} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-white">{item.symbol}</span>
                        <span className="text-[10px] text-white/35">{item.token}</span>
                        <span className="rounded-md border border-amber-300/25 bg-amber-300/10 px-2 py-0.5 text-[9px] font-black uppercase text-amber-200">
                          {item.researchStatus === 'HIGH_RISK' ? 'Risco alto' : item.researchStatus === 'NEEDS_DATA' ? 'Faltam dados' : 'Revisar'}
                        </span>
                      </div>
                      <p className="m-0 mt-1 text-[11px] leading-relaxed text-white/50">{item.researchNote || item.recommendation}</p>
                      {item.holdTiming && <p className="m-0 mt-1 text-[10px] font-bold text-amber-200/80">Momento: {item.holdTiming.label}</p>}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectSymbol?.(auditTargetFor(item))}
                      disabled={Boolean(activeAuditTarget)}
                      className="rounded-lg border border-amber-300/20 bg-amber-300/10 px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wider text-amber-100 hover:bg-amber-300/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isAuditing(auditTargetFor(item)) ? 'Analisando...' : 'Analisar'}
                    </button>
                    <HoldListButton saved={savedHoldIds.has(auditTargetFor(item))} mutationTarget={holdMutationTarget} onToggle={onToggleHold} asset={scanHoldInput(item)} />
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-white/10 bg-black/15 px-2 py-1.5">
                    <p className="m-0 text-[8px] uppercase text-white/30">Fundamento</p>
                    <p className="m-0 text-xs font-black text-white">{item.score}/100</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/15 px-2 py-1.5">
                    <p className="m-0 text-[8px] uppercase text-white/30">Risco</p>
                    <p className="m-0 text-xs font-black text-orange-300">{item.riskScore}/100</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/15 px-2 py-1.5">
                    <p className="m-0 text-[8px] uppercase text-white/30">Dados</p>
                    <p className="m-0 text-xs font-black" style={{ color: qualityColor(item.dataQuality?.level) }}>{item.dataConfidenceScore}/100</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {scan && top.length === 0 && (
        <div className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/8 p-4">
          <p className="m-0 text-xs font-bold text-amber-200">Nenhum ativo foi aprovado pelo filtro conservador nesta rodada.</p>
          <p className="m-0 mt-1 text-[11px] text-white/45">
            Isso nao significa que nao existam moedas boas. Projetos relevantes para aprofundar: {research.length}. Fora do radar por risco muito elevado, baixa qualidade ou score fraco: {scan.excluded?.length || 0}.
          </p>
        </div>
      )}
    </div>
  );
}

function EmptyState({ query, setQuery, onSearch, isLoading, onHoldScan, isHoldScanning, holdScan, onSelectSymbol, activeAuditTarget, auditProgress, auditError, personalHoldAssets, isHoldListLoading, savedHoldIds, holdMutationTarget, onToggleHold }: { query: string; setQuery: (v: string) => void; onSearch: () => void; isLoading: boolean; onHoldScan: () => void; isHoldScanning: boolean; holdScan: FundamentalScanResult | null; onSelectSymbol?: (symbol: string) => void; activeAuditTarget?: string | null; auditProgress?: string; auditError?: string | null; personalHoldAssets: PersonalHoldAsset[]; isHoldListLoading: boolean; savedHoldIds: Set<string>; holdMutationTarget?: string | null; onToggleHold?: (asset: HoldAssetInput) => void }) {
  const { t } = useI18n();
  const examples = ["BTC", "ETH", "SOL", "ARB", "PEPE", "ONDO", "WLD"];
  return (
    <div style={{ fontFamily: "'Inter', sans-serif" }}>
      <div style={{ marginBottom: "24px" }}>
        <h2 style={{ margin: "0 0 4px", fontSize: "20px", fontWeight: 800, color: "#e6edf3" }}>{t("fundamental_analysis_title")}</h2>
        <p style={{ margin: 0, fontSize: "13px", color: MUTED }}>{t("real_data_desc")}</p>
      </div>
      <SearchBar query={query} setQuery={setQuery} onSearch={onSearch} isLoading={isLoading} />
      <PersonalHoldListPanel assets={personalHoldAssets} isLoading={isHoldListLoading} onSelectSymbol={onSelectSymbol} onRemove={(asset) => onToggleHold?.({ coinGeckoId: asset.coinGeckoId, symbol: asset.symbol, token: asset.token, source: asset.source })} mutationTarget={holdMutationTarget} />
      <HoldScanPanel onScan={onHoldScan} isScanning={isHoldScanning} scan={holdScan} onSelectSymbol={onSelectSymbol} activeAuditTarget={activeAuditTarget} auditProgress={auditProgress} auditError={auditError} savedHoldIds={savedHoldIds} holdMutationTarget={holdMutationTarget} onToggleHold={onToggleHold} />
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "32px" }}>
        {examples.map((s) => (
          <button key={s} onClick={() => setQuery(s)}
            style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "6px", padding: "5px 14px", color: MUTED, fontSize: "12px", cursor: "pointer", fontFamily: "inherit" }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = BLUE; e.currentTarget.style.color = BLUE; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = BORDER; e.currentTarget.style.color = MUTED; }}>
            {s}
          </button>
        ))}
        <span style={{ fontSize: "11px", color: "#444c56", alignSelf: "center" }}>{t("examples_label")}</span>
      </div>
      {/* Modules preview */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "8px" }}>
        {[
          { icon: "📊", label: "Open Interest + Funding Rate", sub: "Binance Futures API" },
          { icon: "💹", label: "Performance vs BTC/ETH (7d)", sub: "CoinGecko Market Chart" },
          { icon: "🏦", label: "Fluxo Smart Money", sub: "Heurística volume/preço" },
          { icon: "🏛️", label: "Listagens em Exchanges", sub: "CEX vs DEX" },
          { icon: "🧬", label: "Dev Activity (GitHub)", sub: "Commits & contribuidores" },
          { icon: "🐋", label: "Movimento de Baleias", sub: "Vol/MCap ratio" },
          { icon: "⚖️", label: "Risco × Recompensa", sub: "Score cruzado" },
          { icon: "🧠", label: "Conclusão de Analista", sub: "Tipo · Estratégia · Confiança" },
        ].map((m) => (
          <div key={m.label} style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "8px", padding: "12px 14px" }}>
            <p style={{ margin: "0 0 3px", fontSize: "12px", fontWeight: 600, color: TEXT }}>{m.icon} {m.label}</p>
            <p style={{ margin: 0, fontSize: "10px", color: MUTED }}>{m.sub}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
