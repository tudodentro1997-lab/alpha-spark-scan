// @ts-nocheck
import { useState } from "react";
import { analyzeFundamentals, scanFundamentalHoldOpportunities, formatUSD, formatNumber, FundamentalResult, FundamentalScanResult } from "@/lib/fundamental-api";
import {
  Search, TrendingUp, TrendingDown, Shield, Users, Coins,
  BarChart3, Globe, FileText, Lock, Activity, ExternalLink,
  RefreshCw, Zap, AlertTriangle, CheckCircle2, XCircle,
  ArrowUpRight, ArrowDownRight, Minus, Code2, GitCommit,
  Building2, Clock, Target, DollarSign, Flame, HelpCircle
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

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
        <div className="grid flex-1 grid-cols-2 gap-2 md:grid-cols-3">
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

export function FundamentalAnalysis() {
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isHoldScanning, setIsHoldScanning] = useState(false);
  const [result, setResult] = useState<FundamentalResult | null>(null);
  const [holdScan, setHoldScan] = useState<FundamentalScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const { t, locale } = useI18n();

  const runAnalysis = async (symbol: string) => {
    const target = String(symbol || "").trim();
    if (!target) return;
    setQuery(target.toUpperCase());
    setIsLoading(true); setError(null); setResult(null);
    const steps = [
      t("searching_coingecko"),
      t("consulting_binance"),
      t("checking_dex"),
      t("calculating_perf"),
      t("running_motor"),
    ];
    let si = 0;
    setProgress(steps[0]);
    const timer = setInterval(() => { si = Math.min(si + 1, steps.length - 1); setProgress(steps[si]); }, 1800);
    try {
      const data = await analyzeFundamentals(target);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("not_found"));
    } finally {
      clearInterval(timer); setIsLoading(false); setProgress("");
    }
  };

  const handleHoldScan = async () => {
    setIsHoldScanning(true);
    setError(null);
    try {
      const data = await scanFundamentalHoldOpportunities(12);
      setHoldScan(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na varredura fundamentalista.");
    } finally {
      setIsHoldScanning(false);
    }
  };

  const handleSearch = async () => runAnalysis(query);

  if (!result && !isLoading && !error) return <EmptyState query={query} setQuery={setQuery} onSearch={handleSearch} isLoading={isLoading} onHoldScan={handleHoldScan} isHoldScanning={isHoldScanning} holdScan={holdScan} onSelectSymbol={runAnalysis} />;
  if (isLoading) return <LoadingView progress={progress} />;
  if (error) return (
    <div>
      <SearchBar query={query} setQuery={setQuery} onSearch={handleSearch} isLoading={isLoading} />

      <HoldScanPanel onScan={handleHoldScan} isScanning={isHoldScanning} scan={holdScan} onSelectSymbol={runAnalysis} />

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

  if (!result) return null;
  const nivelCol = nivelColor(result.score.nivel);
  const sentCol = sentimentColor(result.marketSentiment.label);

  const getTipoAtivoLabel = (tipo: string) => {
    if (tipo === "Projeto sólido") return t("solid_project");
    if (tipo === "Possível scam") return t("possible_scam");
    return tipo;
  };

  return (
    <div style={{ fontFamily: "'Inter', sans-serif", color: TEXT, maxWidth: "1000px", margin: "0 auto", paddingBottom: "80px" }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } } input::placeholder { color: #444c56; }`}</style>

      <SearchBar query={query} setQuery={setQuery} onSearch={handleSearch} isLoading={isLoading} />

      {/* ── Token Header ────────────────────────────────────────────────────── */}
      <div className="bg-card/40 backdrop-blur-md rounded-xl border border-border/50 p-6 mb-6 flex gap-6 items-start flex-wrap shadow-lg">
        <CoinAvatar symbol={result.simbolo} logoUrl={result.logoUrl} size="lg" />
        <div className="flex-1 min-w-[200px]">
          <div className="flex items-center gap-3 flex-wrap mb-2">
            <h3 className="m-0 text-2xl font-black text-foreground drop-shadow-sm">{result.token}</h3>
            <span className="text-xs text-muted-foreground bg-secondary/80 px-2 py-1 rounded-md font-bold uppercase">{result.simbolo}</span>
            {result.setor.slice(0, 3).map((s) => <Badge key={s} text={s} color={BLUE} />)}
            <Badge text={getTipoAtivoLabel(result.conclusion.tipoAtivo)} color={result.conclusion.tipoAtivo === "Projeto sólido" ? "#26a69a" : result.conclusion.tipoAtivo === "Possível scam" ? "#ef5350" : "#f7c948"} />
          </div>
          {result.preco !== null && (
            <div className="flex items-center gap-3 mb-3">
              <span className="text-3xl font-black text-foreground tracking-tight">{formatUSD(result.preco, result.preco < 1 ? 6 : 2)}</span>
              {result.change24h !== null && (
                <span className={`text-sm font-bold flex items-center gap-1 ${result.change24h >= 0 ? "text-success" : "text-destructive"}`}>
                  {result.change24h >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                  {result.change24h >= 0 ? "+" : ""}{result.change24h.toFixed(2)}%
                </span>
              )}
              <Badge text={result.marketSentiment.label} color={sentCol} />
            </div>
          )}
          <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl m-0">
            {result.descricao.slice(0, 240)}{result.descricao.length > 240 ? "..." : ""}
          </p>
          {/* Social Links */}
          {result.socialLinks && (
            <div className="flex gap-2 mt-3 flex-wrap">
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

        {/* Score card (Painel Principal) */}
        <div className="flex flex-col gap-2 shrink-0">
          <div className="text-center rounded-xl p-4 min-w-[140px] shadow-sm relative overflow-hidden" style={{ background: `${nivelCol}10`, border: `2px solid ${nivelCol}40` }}>
            <div className="absolute top-0 left-0 w-full h-1" style={{ background: nivelCol }} />
            <p className="m-0 mb-1 text-[10px] text-muted-foreground uppercase font-bold tracking-wider">{t("risk_level").split(' ')[0]}</p>
            <p className="m-0 mb-1 text-4xl font-black drop-shadow-sm" style={{ color: nivelCol }}>{result.score.total}</p>
            <p className="m-0 text-[10px] text-muted-foreground">{t("of_10").replace('10.0', '100')}</p>
            <div className="mt-2"><Badge text={result.score.nivel} color={nivelCol} /></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="text-center rounded-lg p-2.5 bg-purple-500/10 border border-purple-500/30">
              <p className="m-0 mb-1 text-[9px] text-muted-foreground uppercase font-bold">{t("trade_strategy").split(' ')[0]}</p>
              <p className="m-0 text-[11px] font-black text-purple-400">{result.conclusion.estrategia}</p>
            </div>
            <div className="text-center rounded-lg p-2.5" style={{ background: sentCol + "10", border: `1px solid ${sentCol}30` }}>
              <p className="m-0 mb-1 text-[9px] text-muted-foreground uppercase font-bold">{t("market_sentiment").split(' ')[1]}</p>
              <p className="m-0 text-[11px] font-black" style={{ color: sentCol }}>{result.marketSentiment.label}</p>
            </div>
          </div>
        </div>
      </div>

      <SourceTrustPanel result={result} />

      {/* ── Grid Layout ─────────────────────────────────────────────────────── */}
      <TooltipProvider>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "16px" }}>

        {/* Left Column - Risco & Tokenomics */}
        <div className="space-y-4">
          {/* Score Breakdown */}
          <Section title={t("risk_engine_desc")} icon={<Shield size={13} color={nivelCol} />} accent={nivelCol}>
            <ScoreBar label={t("liquidity")} value={result.score.liquidez} max={25} color="#4a90e2" />
            <ScoreBar label={t("tokenomics")} value={result.score.tokenomics} max={20} color="#26a69a" />
            <ScoreBar label={t("vesting_unlock") || "Vesting / Unlock"} value={result.score.unlock} max={20} color="#f7c948" />
            <ScoreBar label={t("security_audit").split('&')[0].trim()} value={result.score.seguranca} max={15} color="#ef5350" />
            <ScoreBar label={t("team")} value={result.score.equipe} max={10} color="#7c3aed" />
            <ScoreBar label={t("community") || "Community"} value={result.score.comunidade} max={10} color="#ab47bc" />
          </Section>

          {/* Tokenomics */}
          <Section title={t("tokenomics")} icon={<Coins size={13} color="#26a69a" />}>
            <InfoRow label={t("market_cap")} value={formatUSD(result.tokenomics.marketCap)} t={t} tooltip="Valor total das moedas atualmente em circulação." />
            <InfoRow label="FDV (Diluição)" value={formatUSD(result.tokenomics.fdv)} t={t} tooltip="Valor totalmente diluído. O que o Market Cap seria se todas as moedas existissem hoje. Um FDV muito maior que o Market Cap indica risco severo de inflação." />
            <InfoRow label={t("circulating_supply")} value={formatNumber(result.tokenomics.circulatingSupply)} t={t} />
            <InfoRow label={t("total_supply") || "Total Supply"} value={formatNumber(result.tokenomics.totalSupply)} t={t} />
            <InfoRow label={t("max_supply")} value={formatNumber(result.tokenomics.maxSupply)} t={t} />
            {result.tokenomics.percentCirculating !== null && (
              <div style={{ marginTop: "10px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                  <span style={{ fontSize: "11px", color: MUTED }}>{t("percent_circulating")}</span>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: result.tokenomics.percentCirculating > 70 ? "#26a69a" : "#f7c948" }}>
                    {result.tokenomics.percentCirculating.toFixed(1)}%
                  </span>
                </div>
                <div style={{ height: "6px", borderRadius: "3px", background: BORDER }}>
                  <div style={{ height: "100%", width: `${Math.min(result.tokenomics.percentCirculating, 100)}%`, background: result.tokenomics.percentCirculating > 70 ? "#26a69a" : "#f7c948", borderRadius: "3px" }} />
                </div>
              </div>
            )}
            {!result.tokenomics.distribuicao && (
              <InsightBox text="A distribuição de equipe e investidores não pôde ser verificada de forma confiável na blockchain. Cuidado com possíveis despejos." color="#f7c948" icon={<AlertTriangle size={12} />} />
            )}
          </Section>

          {/* Info técnica & Security */}
          <Section title={t("project_profile").split('&')[1].trim()} icon={<Globe size={13} color={MUTED} />}>
            <InfoRow label={t("blockchain")} value={result.blockchain} t={t} />
            <InfoRow label={t("audit_contract").split('&')[1].trim()} value={result.contrato !== "desconhecido" && result.contrato !== "unknown" ? result.contrato.slice(0, 22) + "..." : null} t={t} />
            
            {/* @ts-ignore */}
            {result.securityAudit && (
              <div className="mt-4 border-t border-border/50 pt-4">
                <div className="flex items-center gap-1.5 mb-2">
                  <Shield size={12} className="text-primary" />
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Auditoria GoPlus (On-Chain)</span>
                </div>
                {/* @ts-ignore */}
                {result.securityAudit.isScam ? (
                  <div className="p-3 bg-destructive/10 border border-destructive/30 rounded-lg mb-3">
                    <p className="m-0 text-[11px] font-bold text-destructive flex items-center gap-1.5"><XCircle size={14}/> ALERTA DE SCAM</p>
                    <p className="m-0 mt-1.5 text-[10px] text-destructive leading-relaxed">
                      {/* @ts-ignore */}
                      {result.securityAudit.isHoneypot && "⚠️ Contrato bloqueia vendas (Honeypot). "}
                      {/* @ts-ignore */}
                      {(result.securityAudit.buyTax >= 0.1 || result.securityAudit.sellTax >= 0.1) && "⚠️ Taxas abusivas detetadas. "}
                      {/* @ts-ignore */}
                      {result.securityAudit.cannotSellAll && "⚠️ Não é possível vender todo o saldo. "}
                    </p>
                  </div>
                ) : (
                  <div className="p-3 bg-success/10 border border-success/30 rounded-lg mb-3">
                     <p className="m-0 text-[11px] font-bold text-success flex items-center gap-1.5"><CheckCircle2 size={14}/> CONTRATO SEGURO</p>
                  </div>
                )}
                
                <div className="grid grid-cols-2 gap-2 text-[10px]">
                  {/* @ts-ignore */}
                  <div className="flex justify-between items-center"><span className="text-muted-foreground">Buy Tax:</span><span className={`font-bold ${result.securityAudit.buyTax > 0.05 ? "text-warning" : "text-success"}`}>{(result.securityAudit.buyTax * 100).toFixed(1)}%</span></div>
                  {/* @ts-ignore */}
                  <div className="flex justify-between items-center"><span className="text-muted-foreground">Sell Tax:</span><span className={`font-bold ${result.securityAudit.sellTax > 0.05 ? "text-warning" : "text-success"}`}>{(result.securityAudit.sellTax * 100).toFixed(1)}%</span></div>
                  {/* @ts-ignore */}
                  <div className="flex justify-between items-center"><span className="text-muted-foreground">Mint Ativo:</span><span className={`font-bold ${result.securityAudit.hasMint ? "text-destructive" : "text-success"}`}>{result.securityAudit.hasMint ? "SIM" : "NÃO"}</span></div>
                  {/* @ts-ignore */}
                  <div className="flex justify-between items-center"><span className="text-muted-foreground">Renunciado:</span><span className={`font-bold ${result.securityAudit.ownershipRenounced ? "text-success" : "text-warning"}`}>{result.securityAudit.ownershipRenounced ? "SIM" : "NÃO"}</span></div>
                  {/* @ts-ignore */}
                  <div className="flex justify-between items-center"><span className="text-muted-foreground">Código Aberto:</span><span className={`font-bold ${result.securityAudit.isOpenSource ? "text-success" : "text-warning"}`}>{result.securityAudit.isOpenSource ? "SIM" : "NÃO"}</span></div>
                  {/* @ts-ignore */}
                  <div className="flex justify-between items-center"><span className="text-muted-foreground">Proxy:</span><span className={`font-bold ${result.securityAudit.isProxy ? "text-destructive" : "text-success"}`}>{result.securityAudit.isProxy ? "SIM ⚠️" : "NÃO"}</span></div>
                  {/* @ts-ignore */}
                  <div className="flex justify-between items-center"><span className="text-muted-foreground">Blacklist:</span><span className={`font-bold ${result.securityAudit.isBlacklisted ? "text-destructive" : "text-success"}`}>{result.securityAudit.isBlacklisted ? "SIM ⚠️" : "NÃO"}</span></div>
                  {/* @ts-ignore */}
                  <div className="flex justify-between items-center"><span className="text-muted-foreground">Owner Oculto:</span><span className={`font-bold ${result.securityAudit.hiddenOwner ? "text-destructive" : "text-success"}`}>{result.securityAudit.hiddenOwner ? "SIM ⚠️" : "NÃO"}</span></div>
                </div>
              </div>
            )}
          </Section>
        </div>

        {/* Middle Column - Mercado & Smart Money */}
        <div className="space-y-4">
          {/* Liquidez + DEX Pairs */}
          <Section title={`${t("market")} & ${t("liquidity")}`} icon={<BarChart3 size={13} color={BLUE} />}>
            <InfoRow label={`Total ${t("liquidity")} (DEX)`} value={formatUSD(result.liquidity.liquidezTotal)} t={t} />
            <InfoRow label={t("volume_24h")} value={formatUSD(result.liquidity.volume24h)} t={t} />
            <InfoRow label="Holders" value={result.liquidity.holders != null ? formatNumber(result.liquidity.holders) : null} t={t} />
            <InfoRow label="Top 10 holders" value={result.liquidity.topHoldersConcentracao != null ? `${result.liquidity.topHoldersConcentracao.toFixed(2)}%` : null} t={t} />
            {result.liquidity.volumeMcapRatio != null && (
              <InfoRow label="Vol/MCap Ratio" value={`${result.liquidity.volumeMcapRatio}x`} highlight={result.liquidity.volumeFalsoDetectado ? "#ef5350" : undefined} t={t} tooltip="Ratio acima de 1.5x pode indicar wash trading (volume artificial)." />
            )}
            {result.liquidity.volumeFalsoDetectado && (
              <div className="flex items-center gap-2 p-2.5 bg-destructive/10 rounded-lg mt-2 mb-2 border border-destructive/25">
                <AlertTriangle size={13} className="text-destructive shrink-0" />
                <span className="text-[10px] font-bold text-destructive">⚠️ Possível wash trading detectado (Vol/MCap &gt; 150%)</span>
              </div>
            )}
            {result.protocolMetrics?.matched && (
              <div className="mt-3 rounded-lg border border-primary/15 bg-primary/5 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-primary">DefiLlama</span>
                  <Badge text={result.protocolMetrics.category || "Protocol"} color={BLUE} size="xs" />
                </div>
                <InfoRow label="TVL" value={formatUSD(result.protocolMetrics.tvl ?? null)} t={t} />
                <InfoRow label="Fees 30d" value={formatUSD(result.protocolMetrics.fees30d ?? null)} t={t} />
                <InfoRow label="Revenue 30d" value={formatUSD(result.protocolMetrics.revenue30d ?? null)} t={t} />
              </div>
            )}
            {result.liquidity.pares.length > 0 && (
              <div className="mt-3">
                <p className="m-0 mb-1.5 text-[10px] font-bold text-muted-foreground uppercase">DEX Pairs</p>
                {result.liquidity.pares.slice(0, 3).map((pair, i) => (
                  <div key={i} className="p-2.5 bg-background/50 rounded-lg mb-1.5 text-[11px] border border-border/50">
                    <div className="flex justify-between mb-1">
                      <span className="text-primary font-bold">{pair.dex.toUpperCase()} · {pair.chainId}</span>
                      {pair.priceUsd && <span className="text-success">${pair.priceUsd.toFixed(pair.priceUsd < 1 ? 6 : 4)}</span>}
                    </div>
                    <div className="flex gap-3 text-muted-foreground text-[10px]">
                      {pair.liquidityUsd && <span>Liq: {formatUSD(pair.liquidityUsd)}</span>}
                      {pair.volume24h && <span>Vol: {formatUSD(pair.volume24h)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Open Interest */}
          <Section title={`${t("open_interest")} (Derivativos)`} icon={<Activity size={13} color="#4a90e2" />}>
            {result.openInterest.value !== null ? (
              <>
                <InfoRow label={t("oi_current")} value={formatUSD(result.openInterest.value)} t={t} tooltip="Total de contratos futuros abertos. Alta significa entrada de novo dinheiro." />
                <InfoRow label={t("volume_24h").split(' ')[1] + " 24h"} value={result.openInterest.change24h !== null ? `${result.openInterest.change24h > 0 ? "+" : ""}${result.openInterest.change24h.toFixed(2)}%` : null} highlight={result.openInterest.change24h !== null ? (result.openInterest.change24h > 0 ? "#26a69a" : "#ef5350") : undefined} t={t} />
                <InfoRow label={t("signal_label")} value={result.openInterest.signal === "Long dominante" ? t("long_dominant") : result.openInterest.signal === "Short dominante" ? t("short_dominant") : result.openInterest.signal} highlight={result.openInterest.signal === "Long dominante" ? "#26a69a" : result.openInterest.signal === "Short dominante" ? "#ef5350" : undefined} t={t} />
              </>
            ) : null}
            <InsightBox text={result.openInterest.insight} color="#4a90e2" icon={<Activity size={12} />} />
          </Section>
          {/* Sentimento de Mercado */}
          <Section title={t("market_sentiment")} icon={<Flame size={13} color={sentCol} />} accent={sentCol}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "12px" }}>
              <span style={{ fontSize: "22px", fontWeight: 800, color: sentCol }}>{result.marketSentiment.label}</span>
              <div style={{ textAlign: "right" }}>
                <p style={{ margin: 0, fontSize: "9px", color: MUTED, textTransform: "uppercase" }}>Score</p>
                <p style={{ margin: 0, fontSize: "18px", fontWeight: 700, color: sentCol }}>{result.marketSentiment.score > 0 ? "+" : ""}{result.marketSentiment.score}</p>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              {result.marketSentiment.factores.map((f, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: "6px", padding: "5px 8px", background: BG, borderRadius: "6px" }}>
                  <CheckCircle2 size={10} color={sentCol} />
                  <span style={{ fontSize: "11px", color: MUTED }}>{f}</span>
                </div>
              ))}
            </div>
          </Section>

          {/* Performance Relativa */}
          <Section title={`${t("performance_tab") || "Performance"} vs BTC & ETH (7d)`} icon={<Target size={13} color="#4a90e2" />}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "10px" }}>
              {[
                { label: t("vs_btc"), val: result.relativePerformance.vsBTC7d, cls: result.relativePerformance.classBTC },
                { label: t("vs_eth"), val: result.relativePerformance.vsETH7d, cls: result.relativePerformance.classETH },
              ].map((item) => (
                <div key={item.label} style={{ padding: "10px", background: BG, borderRadius: "8px", textAlign: "center" }}>
                  <p style={{ margin: "0 0 4px", fontSize: "10px", color: MUTED }}>{item.label}</p>
                  {item.val !== null ? (
                    <p style={{ margin: "0 0 4px", fontSize: "16px", fontWeight: 700, color: perfColor(item.cls) }}>
                      {item.val > 0 ? "+" : ""}{item.val.toFixed(1)}%
                    </p>
                  ) : <p style={{ margin: "0 0 4px", fontSize: "12px", color: "#444c56" }}>N/A</p>}
                  <Badge text={item.cls} color={perfColor(item.cls)} size="xs" />
                </div>
              ))}
            </div>
            <InsightBox text={result.relativePerformance.insight} color="#4a90e2" />
          </Section>

          {/* Listagens em Exchanges */}
          <Section title={t("sources").split(' ')[0]} icon={<Building2 size={13} color="#26a69a" />}>
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "10px" }}>
              <Badge text={result.exchangeListings.topTier ? `✅ ${t("top_tier")}` : `⚠️ ${t("no_tier_1")}`} color={result.exchangeListings.topTier ? "#26a69a" : "#f7c948"} />
              <Badge text={result.exchangeListings.dexOnly ? t("only_dex") : `${result.exchangeListings.cexList.length} CEXs`} color={result.exchangeListings.dexOnly ? "#ef5350" : "#4a90e2"} />
            </div>
            {result.exchangeListings.cexList.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginBottom: "8px" }}>
                {result.exchangeListings.cexList.slice(0, 8).map((ex) => (
                  <span key={ex} style={{ fontSize: "10px", background: BG, border: `1px solid ${BORDER}`, borderRadius: "4px", padding: "2px 6px", color: MUTED }}>{ex}</span>
                ))}
              </div>
            )}
            <InsightBox text={result.exchangeListings.insight} color="#26a69a" icon={<Building2 size={12} />} />
          </Section>

          {/* Funding Rate */}
          <Section title={t("funding_rate")} icon={<DollarSign size={13} color="#f7c948" />}>
            {result.fundingRate.rate !== null ? (
              <>
                <InfoRow label={t("funding_current")} value={`${(result.fundingRate.rate * 100).toFixed(4)}%`} t={t} tooltip="Taxa paga entre compradores/vendedores de futuros. Muito alta = mercado superalavancado." />
                <InfoRow label={t("status")} value={result.fundingRate.status} highlight={["Muito positivo", "Positivo", "Very positive", "Positive"].includes(result.fundingRate.status) ? "#f7c948" : result.fundingRate.status.toLowerCase().includes("negativo") || result.fundingRate.status.toLowerCase().includes("negative") ? "#26a69a" : undefined} t={t} />
              </>
            ) : null}
            <InsightBox text={result.fundingRate.insight} color="#f7c948" icon={<DollarSign size={12} />} />
          </Section>

          {/* Whale Activity */}
          <Section title={t("whale_activity") || "Whale Activity"} icon={<AlertTriangle size={13} color={result.whaleActivity.alert ? "#ef5350" : MUTED} />} accent={result.whaleActivity.alert ? "#ef5350" : undefined}>
            {result.whaleActivity.estimatedLargeVolPct !== null && (
              <InfoRow label="Vol/MCap ratio" value={`${result.whaleActivity.estimatedLargeVolPct}%`} highlight={result.whaleActivity.alert ? "#ef5350" : undefined} t={t} tooltip="Se o volume 24h for muito alto em relação ao valor de mercado, baleias podem estar manipulando." />
            )}
            {result.whaleActivity.alert && (
              <div className="flex items-center gap-2 p-2.5 bg-destructive/10 rounded-lg mt-2 mb-2">
                <AlertTriangle size={13} className="text-destructive shrink-0" />
                <span className="text-[11px] font-bold text-destructive">{t("whale_movement_detected")}</span>
              </div>
            )}
            <InsightBox text={result.whaleActivity.insight} color={result.whaleActivity.alert ? "#ef5350" : MUTED} />
          </Section>
        </div>

        {/* Right Column - Desenvolvimento, Comunidade, Social */}
        <div className="space-y-4">
          {/* Comunidade */}
          <Section title={t("community") || "Community"} icon={<Users size={13} color="#ab47bc" />}>
            <InfoRow label="Twitter/X" value={formatNumber(result.community.twitterFollowers)} t={t} />
            <InfoRow label="Telegram" value={formatNumber(result.community.telegramMembers)} t={t} />
            <InfoRow label="Reddit" value={formatNumber(result.community.redditSubscribers)} t={t} />
            <div className="mt-3">
              <div className="flex justify-between items-center mb-1">
                <span className="text-[11px] text-muted-foreground">{t("engagement_score")}</span>
                <span className={`text-[11px] font-bold ${result.community.scoreEngajamento >= 7 ? "text-success" : result.community.scoreEngajamento >= 4 ? "text-warning" : "text-destructive"}`}>
                  {result.community.scoreEngajamento}/10
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-border">
                <div className={`h-full rounded-full ${result.community.scoreEngajamento >= 7 ? "bg-success" : result.community.scoreEngajamento >= 4 ? "bg-warning" : "bg-destructive"}`} style={{ width: `${result.community.scoreEngajamento * 10}%` }} />
              </div>
            </div>
          </Section>

          {/* Dev Activity */}
          <Section title={t("dev_activity") || "Dev Activity"} icon={<Code2 size={13} color="#7c3aed" />}>
            <InfoRow label={t("commits_4w")} value={result.devActivity.commits4w !== null ? result.devActivity.commits4w.toString() : null} t={t} />
            <InfoRow label={t("contributors")} value={formatNumber(result.devActivity.contributors)} t={t} />
            <InfoRow label="Stars" value={result.devActivity.stars !== null ? formatNumber(result.devActivity.stars) : null} t={t} />
            <div className="mt-2.5">
              <Badge text={result.devActivity.status} color={["Muito ativo","Ativo", "Very active", "Active"].includes(result.devActivity.status) ? "#26a69a" : result.devActivity.status === "Parado" || result.devActivity.status === "Stopped" ? "#ef5350" : "#f7c948"} />
            </div>
            <InsightBox text={result.devActivity.insight} color="#7c3aed" icon={<GitCommit size={12} />} />
          </Section>

          {/* Idade do Projeto */}
          <Section title={t("age")} icon={<Clock size={13} color="#4a90e2" />}>
            <InfoRow label={t("creation_date")} value={result.projectAge.genesisDate} t={t} />
            <InfoRow label={t("age")} value={result.projectAge.ageMonths !== null ? `${result.projectAge.ageMonths} ${t("months")}` : null} t={t} />
            <div className="mt-2.5">
              <Badge text={result.projectAge.categoria === "Novo (<6m)" ? t("new_project") : result.projectAge.categoria === "Maduro (18m+)" ? t("mature_project") : result.projectAge.categoria} color={result.projectAge.categoria === "Novo (<6m)" ? "#ef5350" : result.projectAge.categoria === "Maduro (18m+)" ? "#26a69a" : "#f7c948"} />
            </div>
          </Section>

          {/* Equipe & Transparência */}
          <Section title={t("team_transparency") || "Equipe & Transparência"} icon={<Users size={13} color="#7c3aed" />}>
            <div className="flex gap-2 mb-3">
              <Badge 
                text={result.team.status === "publica" ? "Equipe Pública" : result.team.status === "anonima" ? "Equipe Anônima" : "Status Desconhecido"} 
                color={result.team.status === "publica" ? "#26a69a" : result.team.status === "anonima" ? "#ef5350" : "#f7c948"} 
              />
              <Badge 
                text={`Transparência: ${result.team.transparencia}`} 
                color={result.team.transparencia === "Alta" ? "#26a69a" : result.team.transparencia === "Média" ? "#f7c948" : "#ef5350"} 
              />
            </div>
            
            {result.team.members && result.team.members.length > 0 ? (
              <div className="space-y-1.5 mt-2">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">Membros / Fundadores</span>
                <div className="flex flex-wrap gap-1.5">
                  {result.team.members.map((member, i) => (
                    <span key={i} className="text-[11px] bg-background/60 border border-border/60 rounded-md px-2.5 py-1 text-foreground flex items-center gap-1.5 font-medium">
                      <Users size={10} className="text-primary/70 shrink-0" />
                      {member}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <InsightBox text="Membros fundadores públicos não identificados ou anônimos. Equipes anônimas elevam drasticamente o risco de rugpull e falta de responsabilidade jurídica." color="#ef5350" icon={<AlertTriangle size={12} />} />
            )}
          </Section>

          {/* Vesting & Desbloqueio */}
          <Section title={t("vesting_schedule") || "Vesting & Desbloqueios"} icon={<Lock size={13} color="#f7c948" />}>
            <div className="flex justify-between items-center mb-3">
              <span className="text-[11px] text-muted-foreground">Risco de Diluição:</span>
              <Badge 
                text={result.vesting.risco} 
                color={
                  result.vesting.risco === "Baixo" || result.vesting.risco === "Low" ? "#26a69a" : 
                  result.vesting.risco === "Médio" || result.vesting.risco === "Medium" ? "#f7c948" : 
                  result.vesting.risco === "Alto" || result.vesting.risco === "High" ? "#ff9800" :
                  "#ef5350"
                } 
              />
            </div>
            {result.unlockData?.found && (
              <div className="mb-3 rounded-lg border border-amber-500/25 bg-amber-500/8 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">Fonte: DropsTab</span>
                  <Badge text={result.unlockData.risk || "Desconhecido"} color={result.unlockData.risk === "Baixo" ? "#26a69a" : result.unlockData.risk === "Alto" ? "#ff9800" : "#f7c948"} size="xs" />
                </div>
                <InfoRow label="Proximo unlock" value={result.unlockData.nextUnlockDate || null} t={t} />
                <InfoRow label="Valor estimado" value={formatUSD(result.unlockData.nextUnlockUsd ?? null)} t={t} />
                <InfoRow label="% mcap" value={result.unlockData.nextUnlockMarketCapPercent !== null && result.unlockData.nextUnlockMarketCapPercent !== undefined ? `${result.unlockData.nextUnlockMarketCapPercent.toFixed(2)}%` : null} t={t} />
                <InfoRow label="% supply" value={result.unlockData.nextUnlockSupplyPercent !== null && result.unlockData.nextUnlockSupplyPercent !== undefined ? `${result.unlockData.nextUnlockSupplyPercent.toFixed(2)}%` : null} t={t} />
              </div>
            )}
            
            {result.vesting.percentUnlock60dias !== null && result.vesting.percentUnlock60dias > 0 && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg mb-3">
                <span className="text-[10px] text-muted-foreground uppercase font-bold block mb-1">Destrancamento em 60 Dias</span>
                <span className="text-xl font-extrabold text-amber-500">{result.vesting.percentUnlock60dias.toFixed(2)}% do Supply</span>
                <div style={{ height: "4px", borderRadius: "2px", background: BORDER, overflow: "hidden", marginTop: "6px" }}>
                  <div style={{ height: "100%", width: `${Math.min(result.vesting.percentUnlock60dias, 100)}%`, background: "#ff9800" }} />
                </div>
              </div>
            )}
            
            <div className="p-3.5 rounded-lg border leading-relaxed text-[11.5px]" style={{
              background: 
                result.vesting.risco === "Baixo" || result.vesting.risco === "Low" ? "#26a69a0a" : 
                result.vesting.risco === "Médio" || result.vesting.risco === "Medium" ? "#f7c9480a" : 
                result.vesting.risco === "Alto" || result.vesting.risco === "High" ? "#ff98000a" :
                "#ef53500a",
              borderColor: 
                result.vesting.risco === "Baixo" || result.vesting.risco === "Low" ? "#26a69a30" : 
                result.vesting.risco === "Médio" || result.vesting.risco === "Medium" ? "#f7c94830" : 
                result.vesting.risco === "Alto" || result.vesting.risco === "High" ? "#ff980030" :
                "#ef535030",
              color: TEXT
            }}>
              <div className="flex gap-2 items-start">
                <Lock size={12} className="shrink-0 mt-0.5" style={{
                  color: 
                    result.vesting.risco === "Baixo" || result.vesting.risco === "Low" ? "#26a69a" : 
                    result.vesting.risco === "Médio" || result.vesting.risco === "Medium" ? "#f7c948" : 
                    result.vesting.risco === "Alto" || result.vesting.risco === "High" ? "#ff9800" :
                    "#ef5350"
                }} />
                <span>{result.vesting.descricao}</span>
              </div>
            </div>
          </Section>
        </div>
      </div>
      </TooltipProvider>

      {/* ── Conclusão Avançada ────────────────────────────────────────────────── */}
      <div className="rounded-xl border p-6 mt-6 shadow-xl relative overflow-hidden" style={{
        background: `linear-gradient(180deg, ${nivelCol}08, rgba(22, 27, 34, 0.4))`,
        borderColor: `${nivelCol}35`,
      }}>
        {/* Glow effect */}
        <div className="absolute top-0 left-0 w-full h-[3px]" style={{ background: `linear-gradient(90deg, transparent, ${nivelCol}, transparent)` }} />
        
        <div className="flex justify-between items-start flex-wrap gap-4 mb-5">
          <div className="flex-1 min-w-[280px]">
            <p className="m-0 mb-2.5 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5" style={{ color: nivelCol }}>
              <Target size={14} /> {t("final_conclusion_analyst")}
            </p>
            <p className="m-0 text-sm font-medium leading-relaxed text-foreground/90">
              {result.conclusion.resumo}
            </p>
          </div>
          <div className="flex gap-2 shrink-0 flex-wrap">
            <Badge text={getTipoAtivoLabel(result.conclusion.tipoAtivo)} color={result.conclusion.tipoAtivo === "Projeto sólido" ? "#26a69a" : result.conclusion.tipoAtivo === "Possível scam" ? "#ef5350" : "#f7c948"} />
            <Badge text={`${t("confidence_label")}: ${result.conclusion.confiancaAnalise}`} color={result.conclusion.confiancaAnalise === "Alta" || result.conclusion.confiancaAnalise === "High" ? "#26a69a" : "#f7c948"} />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {result.conclusion.riscos.length > 0 && (
            <div className="space-y-2">
              <p className="m-0 text-[10px] font-bold text-destructive uppercase tracking-wider flex items-center gap-1">
                <AlertTriangle size={12} /> {t("risks_identified")}
              </p>
              <div className="space-y-1.5">
                {result.conclusion.riscos.map((r, i) => (
                  <div key={i} className="flex gap-2.5 items-start p-2.5 bg-destructive/5 rounded-lg border border-destructive/15 transition-all hover:bg-destructive/10">
                    <XCircle size={13} className="text-destructive shrink-0 mt-0.5" />
                    <span className="text-[11px] text-muted-foreground leading-normal font-medium">{r}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          {result.conclusion.oportunidades.length > 0 && (
            <div className="space-y-2">
              <p className="m-0 text-[10px] font-bold text-success uppercase tracking-wider flex items-center gap-1">
                <CheckCircle2 size={12} /> {t("opportunities_detected") || "Oportunidades"}
              </p>
              <div className="space-y-1.5">
                {result.conclusion.oportunidades.map((o, i) => (
                  <div key={i} className="flex gap-2.5 items-start p-2.5 bg-success/5 rounded-lg border border-success/15 transition-all hover:bg-success/10">
                    <CheckCircle2 size={13} className="text-success shrink-0 mt-0.5" />
                    <span className="text-[11px] text-muted-foreground leading-normal font-medium">{o}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <p className="m-0 mt-6 text-[10px] text-muted-foreground/60 border-t border-border/40 pt-3">
          {t("generated_at_source", { date: new Date(result.timestamp).toLocaleString(locale === "pt" ? "pt-BR" : "en-US") })}
        </p>
      </div>

      {/* ── Hold Assessment (Recomendação de Investimento) ───────────────────── */}
      {result.holdAssessment && (
        <div className="rounded-xl border p-6 mt-6 shadow-xl relative overflow-hidden" style={{
          background: `linear-gradient(180deg, #1f6feb08, rgba(22, 27, 34, 0.4))`,
          borderColor: `#1f6feb35`,
        }}>
          <div className="absolute top-0 left-0 w-full h-[3px]" style={{ background: `linear-gradient(90deg, transparent, #1f6feb, #7c3aed, transparent)` }} />
          
          <div className="flex justify-between items-start flex-wrap gap-4 mb-5">
            <div className="flex-1 min-w-[280px]">
              <p className="m-0 mb-3 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 text-blue-400">
                <Target size={14} /> RECOMENDAÇÃO DE HOLD
              </p>
              <p className="m-0 text-lg font-extrabold" style={{
                color: result.holdAssessment.recommendation.includes('Evitar') ? '#ef5350'
                  : result.holdAssessment.recommendation.includes('Boa') ? '#26a69a'
                  : result.holdAssessment.recommendation.includes('especula') ? '#ff9800'
                  : '#f7c948'
              }}>
                {result.holdAssessment.recommendation}
              </p>
            </div>
            <div className="flex gap-3 shrink-0 flex-wrap">
              <div className="text-center rounded-lg p-3 min-w-[100px]" style={{ background: '#1f6feb10', border: '1px solid #1f6feb30' }}>
                <p className="m-0 mb-1 text-[9px] text-muted-foreground uppercase font-bold">Máx. Portfólio</p>
                <p className="m-0 text-2xl font-black text-blue-400">{result.holdAssessment.maxPortfolioPct}%</p>
              </div>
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Motivos positivos */}
            {result.holdAssessment.reasons.length > 0 && (
              <div className="space-y-2">
                <p className="m-0 text-[10px] font-bold text-success uppercase tracking-wider flex items-center gap-1">
                  <CheckCircle2 size={12} /> Motivos Positivos
                </p>
                <div className="space-y-1.5">
                  {result.holdAssessment.reasons.map((r, i) => (
                    <div key={i} className="flex gap-2 items-start p-2 bg-success/5 rounded-lg border border-success/15">
                      <CheckCircle2 size={11} className="text-success shrink-0 mt-0.5" />
                      <span className="text-[10px] text-muted-foreground leading-normal">{r}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Riscos */}
            {result.holdAssessment.risks.length > 0 && (
              <div className="space-y-2">
                <p className="m-0 text-[10px] font-bold text-destructive uppercase tracking-wider flex items-center gap-1">
                  <AlertTriangle size={12} /> Riscos para Hold
                </p>
                <div className="space-y-1.5">
                  {result.holdAssessment.risks.map((r, i) => (
                    <div key={i} className="flex gap-2 items-start p-2 bg-destructive/5 rounded-lg border border-destructive/15">
                      <XCircle size={11} className="text-destructive shrink-0 mt-0.5" />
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
                  <Zap size={12} /> Condições para Melhorar
                </p>
                <div className="space-y-1.5">
                  {result.holdAssessment.conditionsToImprove.map((c, i) => (
                    <div key={i} className="flex gap-2 items-start p-2 bg-amber-500/5 rounded-lg border border-amber-500/15">
                      <ArrowUpRight size={11} className="text-amber-400 shrink-0 mt-0.5" />
                      <span className="text-[10px] text-muted-foreground leading-normal">{c}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <p className="m-0 mt-5 text-[9px] text-muted-foreground/50 border-t border-border/30 pt-2.5">
            ⚠️ Recomendação informativa baseada em dados públicos. Não constitui conselho financeiro. Faça sua própria pesquisa (DYOR).
          </p>
        </div>
      )}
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
        {isLoading ? <><RefreshCw size={14} style={{ animation: "spin 0.8s linear infinite" }} /> {t("scanning")}</> : <><Search size={14} /> {t("analyze")}</>}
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

function HoldScanPanel({ onScan, isScanning, scan, onSelectSymbol }: { onScan: () => void; isScanning: boolean; scan: FundamentalScanResult | null; onSelectSymbol?: (symbol: string) => void }) {
  const top = scan?.results || [];
  const qualityColor = (level?: string) => level === 'high' ? '#26a69a' : level === 'medium' ? '#f7c948' : '#ef5350';

  return (
    <div className="mb-6 rounded-2xl border border-cyan-400/20 bg-gradient-to-br from-cyan-400/8 via-white/[0.02] to-purple-500/8 p-4 md:p-5 shadow-[0_18px_60px_rgba(0,0,0,0.22)]">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-400/10">
            <Target size={18} className="text-cyan-300" />
          </div>
          <div>
            <p className="m-0 text-[10px] font-black uppercase tracking-[0.25em] text-cyan-300">Varredura fundamentalista de hold</p>
            <h3 className="m-0 mt-1 text-lg font-black text-white">Encontrar melhores moedas para segurar</h3>
            <p className="m-0 mt-1 max-w-2xl text-xs leading-relaxed text-white/50">
              Analisa fundamentos, liquidez, tokenomics, seguranca, equipe, comunidade, desenvolvimento e lacunas de dados. Nao executa ordem e nao usa o radar grafico.
            </p>
          </div>
        </div>
        <button
          onClick={onScan}
          disabled={isScanning}
          className="h-11 rounded-xl border border-cyan-400/30 bg-cyan-400/15 px-5 text-[11px] font-black uppercase tracking-widest text-cyan-100 transition hover:bg-cyan-400/25 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isScanning ? 'Varrendo fundamentos...' : 'Varrer oportunidades de hold'}
        </button>
      </div>

      {scan?.warnings?.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/8 p-3">
          <p className="m-0 text-[10px] font-bold uppercase tracking-widest text-amber-300">Avisos da varredura</p>
          <p className="m-0 mt-1 text-[11px] leading-relaxed text-white/50">{scan.warnings[0]}</p>
        </div>
      )}

      {top.length > 0 && (
        <div className="mt-5 grid grid-cols-1 gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-[0.25em] text-white/45">Top {top.length} candidatos</span>
            <span className="text-[10px] font-bold text-white/35">Escaneadas: {scan.scanned}</span>
          </div>
          {top.map((item, index) => (
            <div
              key={`${item.symbol}-${index}`}
              role={onSelectSymbol ? "button" : undefined}
              tabIndex={onSelectSymbol ? 0 : undefined}
              onClick={() => onSelectSymbol?.(item.symbol)}
              onKeyDown={(event) => {
                if ((event.key === "Enter" || event.key === " ") && onSelectSymbol) {
                  event.preventDefault();
                  onSelectSymbol(item.symbol);
                }
              }}
              className="rounded-xl border border-white/10 bg-black/20 p-3 transition hover:border-cyan-300/35 hover:bg-cyan-300/[0.04] cursor-pointer"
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
                      <span className="rounded-md border px-2 py-0.5 text-[9px] font-black uppercase" style={{ color: qualityColor(item.dataQuality?.level), borderColor: `${qualityColor(item.dataQuality?.level)}55`, background: `${qualityColor(item.dataQuality?.level)}12` }}>
                        Dados {item.dataQuality?.label || 'N/A'}
                      </span>
                    </div>
                    <p className="m-0 mt-1 text-[11px] text-white/45">{item.recommendation} · max {item.maxPortfolioPct}% carteira</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-right md:min-w-[260px]">
                  <div>
                    <p className="m-0 text-[9px] uppercase text-white/30">Score</p>
                    <p className="m-0 text-base font-black text-white">{item.score}</p>
                  </div>
                  <div>
                    <p className="m-0 text-[9px] uppercase text-white/30">MCap</p>
                    <p className="m-0 text-xs font-bold text-white/70">{formatUSD(item.marketCap)}</p>
                  </div>
                  <div>
                    <p className="m-0 text-[9px] uppercase text-white/30">Conf.</p>
                    <p className="m-0 text-xs font-bold" style={{ color: qualityColor(item.dataQuality?.level) }}>{item.confidence}</p>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelectSymbol?.(item.symbol);
                  }}
                  className="rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-cyan-100 hover:bg-cyan-300/20"
                >
                  Abrir analise completa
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
    </div>
  );
}

function EmptyState({ query, setQuery, onSearch, isLoading, onHoldScan, isHoldScanning, holdScan, onSelectSymbol }: { query: string; setQuery: (v: string) => void; onSearch: () => void; isLoading: boolean; onHoldScan: () => void; isHoldScanning: boolean; holdScan: FundamentalScanResult | null; onSelectSymbol?: (symbol: string) => void }) {
  const { t } = useI18n();
  const examples = ["BTC", "ETH", "SOL", "ARB", "PEPE", "ONDO", "WLD"];
  return (
    <div style={{ fontFamily: "'Inter', sans-serif" }}>
      <div style={{ marginBottom: "24px" }}>
        <h2 style={{ margin: "0 0 4px", fontSize: "20px", fontWeight: 800, color: "#e6edf3" }}>{t("fundamental_analysis_title")}</h2>
        <p style={{ margin: 0, fontSize: "13px", color: MUTED }}>{t("real_data_desc")}</p>
      </div>
      <SearchBar query={query} setQuery={setQuery} onSearch={onSearch} isLoading={isLoading} />
      <HoldScanPanel onScan={onHoldScan} isScanning={isHoldScanning} scan={holdScan} onSelectSymbol={onSelectSymbol} />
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
