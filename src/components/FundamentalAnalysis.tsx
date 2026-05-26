// @ts-nocheck
import { useState } from "react";
import {
  analyzeFundamentals, formatUSD, formatNumber,
  type FundamentalResult,
} from "@/lib/fundamental-api";
import {
  Search, TrendingUp, TrendingDown, Shield, Users, Coins,
  BarChart3, Globe, FileText, Lock, Activity, ExternalLink,
  RefreshCw, Zap, AlertTriangle, CheckCircle2, XCircle,
  ArrowUpRight, ArrowDownRight, Minus, Code2, GitCommit,
  Building2, Clock, Target, DollarSign, Flame,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";

// ─── Design tokens ────────────────────────────────────────────────────────────
const BG    = "#0d1117";
const CARD  = "#161b22";
const BORDER = "#21262d";
const TEXT  = "#c9d1d9";
const MUTED = "#6e7681";
const BLUE  = "#4a90e2";

const nivelColor = (n: string) =>
  n === "BAIXO" || n === "LOW" || n === "BAJO" || n === "낮음" ? "#26a69a" : 
  n === "MÉDIO" || n === "MEDIUM" || n === "MEDIO" || n === "중간" ? "#f7c948" : 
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

function InfoRow({ label, value, highlight, t }: { label: string; value: string | null; highlight?: string; t: any }) {
  const display = value ?? t("unavailable");
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: `1px solid ${BORDER}` }}>
      <span style={{ fontSize: "11px", color: MUTED, flexShrink: 0, marginRight: "8px" }}>{label}</span>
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

// ─── Main Component ───────────────────────────────────────────────────────────

export function FundamentalAnalysis() {
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<FundamentalResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const { t, locale } = useI18n();

  const handleSearch = async () => {
    if (!query.trim()) return;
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
      const data = await analyzeFundamentals(query.trim());
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("not_found"));
    } finally {
      clearInterval(timer); setIsLoading(false); setProgress("");
    }
  };

  if (!result && !isLoading && !error) return <EmptyState query={query} setQuery={setQuery} onSearch={handleSearch} isLoading={isLoading} />;
  if (isLoading) return <LoadingView progress={progress} />;
  if (error) return (
    <div>
      <SearchBar query={query} setQuery={setQuery} onSearch={handleSearch} isLoading={isLoading} />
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
      <div style={{ background: CARD, borderRadius: "12px", border: `1px solid ${BORDER}`, padding: "20px", marginBottom: "16px", display: "flex", gap: "16px", alignItems: "flex-start", flexWrap: "wrap" }}>
        {result.logoUrl && <img src={result.logoUrl} alt={result.token} style={{ width: "52px", height: "52px", borderRadius: "50%", border: `2px solid ${BORDER}`, flexShrink: 0 }} />}
        <div style={{ flex: 1, minWidth: "200px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "6px" }}>
            <h3 style={{ margin: 0, fontSize: "20px", fontWeight: 800, color: "#e6edf3" }}>{result.token}</h3>
            <span style={{ fontSize: "12px", color: MUTED, background: BORDER, padding: "2px 8px", borderRadius: "4px" }}>{result.simbolo}</span>
            {result.setor.slice(0, 3).map((s) => <Badge key={s} text={s} color={BLUE} />)}
            <Badge text={getTipoAtivoLabel(result.conclusion.tipoAtivo)} color={result.conclusion.tipoAtivo === "Projeto sólido" ? "#26a69a" : result.conclusion.tipoAtivo === "Possível scam" ? "#ef5350" : "#f7c948"} />
          </div>
          {result.preco !== null && (
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
              <span style={{ fontSize: "22px", fontWeight: 700, color: "#e6edf3" }}>{formatUSD(result.preco, result.preco < 1 ? 6 : 2)}</span>
              {result.change24h !== null && (
                <span style={{ fontSize: "13px", fontWeight: 600, color: result.change24h >= 0 ? "#26a69a" : "#ef5350", display: "flex", alignItems: "center", gap: "2px" }}>
                  {result.change24h >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                  {result.change24h >= 0 ? "+" : ""}{result.change24h.toFixed(2)}%
                </span>
              )}
              <Badge text={result.marketSentiment.label} color={sentCol} />
            </div>
          )}
          <p style={{ margin: 0, fontSize: "12px", color: MUTED, lineHeight: 1.6, maxWidth: "600px" }}>
            {result.descricao.slice(0, 240)}{result.descricao.length > 240 ? "..." : ""}
          </p>
        </div>

        {/* Score card */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ textAlign: "center", background: `${nivelCol}10`, border: `2px solid ${nivelCol}40`, borderRadius: "10px", padding: "14px 16px", minWidth: "100px" }}>
            <p style={{ margin: "0 0 2px", fontSize: "9px", color: MUTED, textTransform: "uppercase" }}>{t("risk_level").split(' ')[0]}</p>
            <p style={{ margin: "0 0 4px", fontSize: "28px", fontWeight: 800, color: nivelCol }}>{result.score.total}</p>
            <p style={{ margin: 0, fontSize: "9px", color: MUTED }}>{t("of_10").replace('10.0', '100')}</p>
            <div style={{ marginTop: "6px" }}><Badge text={result.score.nivel} color={nivelCol} /></div>
          </div>
          <div style={{ textAlign: "center", background: "#7c3aed10", border: "1px solid #7c3aed30", borderRadius: "8px", padding: "8px 10px" }}>
            <p style={{ margin: "0 0 2px", fontSize: "9px", color: MUTED, textTransform: "uppercase" }}>{t("trade_strategy").split(' ')[0]}</p>
            <p style={{ margin: 0, fontSize: "11px", fontWeight: 700, color: "#a78bfa" }}>{result.conclusion.estrategia}</p>
          </div>
          <div style={{ textAlign: "center", background: sentCol + "10", border: `1px solid ${sentCol}30`, borderRadius: "8px", padding: "8px 10px" }}>
            <p style={{ margin: "0 0 2px", fontSize: "9px", color: MUTED, textTransform: "uppercase" }}>{t("market_sentiment").split(' ')[1]}</p>
            <p style={{ margin: 0, fontSize: "11px", fontWeight: 700, color: sentCol }}>{result.marketSentiment.label}</p>
          </div>
        </div>
      </div>

      {/* ── Grid Layout ─────────────────────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: "12px" }}>

        {/* Left Column */}
        <div>
          {/* Score Breakdown */}
          <Section title={t("risk_engine_desc")} icon={<Shield size={13} color={nivelCol} />} accent={nivelCol}>
            <ScoreBar label={t("liquidity")} value={result.score.liquidez} max={25} color="#4a90e2" />
            <ScoreBar label={t("tokenomics")} value={result.score.tokenomics} max={20} color="#26a69a" />
            <ScoreBar label={t("vesting_unlock") || "Vesting / Unlock"} value={result.score.unlock} max={20} color="#f7c948" />
            <ScoreBar label={t("security_audit").split('&')[0].trim()} value={result.score.seguranca} max={15} color="#ef5350" />
            <ScoreBar label={t("team")} value={result.score.equipe} max={10} color="#7c3aed" />
            <ScoreBar label={t("community") || "Community"} value={result.score.comunidade} max={10} color="#ab47bc" />
          </Section>

          {/* Open Interest */}
          <Section title={`${t("open_interest")} (Derivativos)`} icon={<Activity size={13} color="#4a90e2" />}>
            {result.openInterest.value !== null ? (
              <>
                <InfoRow label={t("oi_current")} value={formatUSD(result.openInterest.value)} t={t} />
                <InfoRow label={t("volume_24h").split(' ')[1] + " 24h"} value={result.openInterest.change24h !== null ? `${result.openInterest.change24h > 0 ? "+" : ""}${result.openInterest.change24h.toFixed(2)}%` : null} highlight={result.openInterest.change24h !== null ? (result.openInterest.change24h > 0 ? "#26a69a" : "#ef5350") : undefined} t={t} />
                <InfoRow label={t("signal_label")} value={result.openInterest.signal === "Long dominante" ? t("long_dominant") : result.openInterest.signal === "Short dominante" ? t("short_dominant") : result.openInterest.signal} highlight={result.openInterest.signal === "Long dominante" ? "#26a69a" : result.openInterest.signal === "Short dominante" ? "#ef5350" : undefined} t={t} />
              </>
            ) : null}
            <InsightBox text={result.openInterest.insight} color="#4a90e2" icon={<Activity size={12} />} />
          </Section>

          {/* Funding Rate */}
          <Section title={t("funding_rate")} icon={<DollarSign size={13} color="#f7c948" />}>
            {result.fundingRate.rate !== null ? (
              <>
                <InfoRow label={t("funding_current")} value={`${(result.fundingRate.rate * 100).toFixed(4)}%`} t={t} />
                <InfoRow label={t("status")} value={result.fundingRate.status} highlight={["Muito positivo", "Positivo", "Very positive", "Positive"].includes(result.fundingRate.status) ? "#f7c948" : result.fundingRate.status.toLowerCase().includes("negativo") || result.fundingRate.status.toLowerCase().includes("negative") ? "#26a69a" : undefined} t={t} />
              </>
            ) : null}
            <InsightBox text={result.fundingRate.insight} color="#f7c948" icon={<DollarSign size={12} />} />
          </Section>

          {/* Exchange Flow */}
          <Section title={`${t("exchange_flow") || "Exchange Flow"} (Smart Money)`} icon={<ArrowUpRight size={13} color="#ab47bc" />}>
            <div style={{ marginBottom: "8px" }}>
              <Badge text={result.exchangeFlow.estimatedFlow === "Inflow alto" ? t("inflow_high") : result.exchangeFlow.estimatedFlow === "Outflow alto" ? t("outflow_high") : result.exchangeFlow.estimatedFlow} color={result.exchangeFlow.estimatedFlow === "Inflow alto" ? "#ef5350" : result.exchangeFlow.estimatedFlow === "Outflow alto" ? "#26a69a" : MUTED} />
            </div>
            <InsightBox text={result.exchangeFlow.insight} color="#ab47bc" icon={<ArrowUpRight size={12} />} />
          </Section>

          {/* Tokenomics */}
          <Section title={t("tokenomics")} icon={<Coins size={13} color="#26a69a" />}>
            <InfoRow label={t("price_label")} value={formatUSD(result.preco, result.preco && result.preco < 1 ? 6 : 2)} t={t} />
            <InfoRow label={t("market_cap")} value={formatUSD(result.tokenomics.marketCap)} t={t} />
            <InfoRow label="FDV" value={formatUSD(result.tokenomics.fdv)} t={t} />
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

          {/* Comunidade */}
          <Section title={t("community") || "Community"} icon={<Users size={13} color="#ab47bc" />}>
            <InfoRow label="Twitter/X" value={formatNumber(result.community.twitterFollowers)} t={t} />
            <InfoRow label="Telegram" value={formatNumber(result.community.telegramMembers)} t={t} />
            <InfoRow label="Reddit" value={formatNumber(result.community.redditSubscribers)} t={t} />
            <div style={{ marginTop: "8px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ fontSize: "11px", color: MUTED }}>{t("engagement_score")}</span>
                <span style={{ fontSize: "11px", fontWeight: 700, color: result.community.scoreEngajamento >= 7 ? "#26a69a" : "#f7c948" }}>
                  {result.community.scoreEngajamento}/10
                </span>
              </div>
              <div style={{ height: "5px", borderRadius: "3px", background: BORDER }}>
                <div style={{ height: "100%", width: `${result.community.scoreEngajamento * 10}%`, background: result.community.scoreEngajamento >= 7 ? "#26a69a" : "#f7c948", borderRadius: "3px" }} />
              </div>
            </div>
          </Section>
        </div>

        {/* Right Column */}
        <div>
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

          {/* Idade do Projeto */}
          <Section title={t("age")} icon={<Clock size={13} color="#4a90e2" />}>
            <InfoRow label={t("creation_date")} value={result.projectAge.genesisDate} t={t} />
            <InfoRow label={t("age")} value={result.projectAge.ageMonths !== null ? `${result.projectAge.ageMonths} ${t("months")}` : null} t={t} />
            <div style={{ marginTop: "6px" }}><Badge text={result.projectAge.categoria === "Novo (<6m)" ? t("new_project") : result.projectAge.categoria === "Maduro (18m+)" ? t("mature_project") : result.projectAge.categoria} color={result.projectAge.categoria === "Novo (<6m)" ? "#ef5350" : result.projectAge.categoria === "Maduro (18m+)" ? "#26a69a" : "#f7c948"} /></div>
            <InsightBox text={result.projectAge.insight} color="#4a90e2" />
          </Section>

          {/* Dev Activity */}
          <Section title={t("dev_activity") || "Dev Activity"} icon={<Code2 size={13} color="#7c3aed" />}>
            <InfoRow label={t("commits_4w")} value={result.devActivity.commits4w !== null ? result.devActivity.commits4w.toString() : null} t={t} />
            <InfoRow label={t("contributors")} value={formatNumber(result.devActivity.contributors)} t={t} />
            <InfoRow label={t("github_stars")} value={formatNumber(result.devActivity.stars)} t={t} />
            <div style={{ marginTop: "6px" }}>
              <Badge text={result.devActivity.status} color={["Muito ativo","Ativo", "Very active", "Active"].includes(result.devActivity.status) ? "#26a69a" : result.devActivity.status === "Parado" || result.devActivity.status === "Stopped" ? "#ef5350" : "#f7c948"} />
            </div>
            <InsightBox text={result.devActivity.insight} color="#7c3aed" icon={<GitCommit size={12} />} />
          </Section>

          {/* Whale Activity */}
          <Section title={t("whale_activity") || "Whale Activity"} icon={<AlertTriangle size={13} color={result.whaleActivity.alert ? "#ef5350" : MUTED} />} accent={result.whaleActivity.alert ? "#ef5350" : undefined}>
            {result.whaleActivity.estimatedLargeVolPct !== null && (
              <InfoRow label="Vol/MCap ratio" value={`${result.whaleActivity.estimatedLargeVolPct}%`} highlight={result.whaleActivity.alert ? "#ef5350" : undefined} t={t} />
            )}
            {result.whaleActivity.alert && (
              <div style={{ display: "flex", gap: "6px", alignItems: "center", padding: "8px 10px", background: "#ef535015", borderRadius: "6px", marginBottom: "8px" }}>
                <AlertTriangle size={13} color="#ef5350" />
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#ef5350" }}>{t("whale_movement_detected")}</span>
              </div>
            )}
            <InsightBox text={result.whaleActivity.insight} color={result.whaleActivity.alert ? "#ef5350" : MUTED} />
          </Section>

          {/* Liquidez + DEX Pairs */}
          <Section title={`${t("market")} & ${t("liquidity")}`} icon={<BarChart3 size={13} color={BLUE} />}>
            <InfoRow label={`Total ${t("liquidity")} (DEX)`} value={formatUSD(result.liquidity.liquidezTotal)} t={t} />
            <InfoRow label={t("volume_24h")} value={formatUSD(result.liquidity.volume24h)} t={t} />
            {result.liquidity.pares.length > 0 && (
              <div style={{ marginTop: "10px" }}>
                <p style={{ margin: "0 0 6px", fontSize: "10px", fontWeight: 700, color: MUTED, textTransform: "uppercase" }}>DEX Pairs</p>
                {result.liquidity.pares.slice(0, 3).map((pair, i) => (
                  <div key={i} style={{ padding: "7px 10px", background: BG, borderRadius: "6px", marginBottom: "5px", fontSize: "11px" }}>
                    <div style={{ display: "flex", justifyBetween: "space-between" }}>
                      <span style={{ color: BLUE, fontWeight: 600 }}>{pair.dex.toUpperCase()} · {pair.chainId}</span>
                      {pair.priceUsd && <span style={{ color: "#26a69a" }}>${pair.priceUsd.toFixed(pair.priceUsd < 1 ? 6 : 4)}</span>}
                    </div>
                    <div style={{ display: "flex", gap: "12px", marginTop: "3px", color: MUTED }}>
                      {pair.liquidityUsd && <span>Liq: {formatUSD(pair.liquidityUsd)}</span>}
                      {pair.volume24h && <span>Vol: {formatUSD(pair.volume24h)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Risk / Reward */}
          <Section title={t("risk_reward")} icon={<Zap size={13} color="#f7c948" />}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "8px" }}>
              {[
                { label: t("potential"), value: result.riskReward.potencialCrescimento, color: result.riskReward.potencialCrescimento === "Alto" || result.riskReward.potencialCrescimento === "High" ? "#26a69a" : result.riskReward.potencialCrescimento === "Médio" || result.riskReward.potencialCrescimento === "Medium" ? "#f7c948" : MUTED },
                { label: t("risk_level").split(' ')[0], value: result.riskReward.riscoAtual, color: result.riskReward.riscoAtual === "Alto" || result.riskReward.riscoAtual === "High" ? "#ef5350" : result.riskReward.riscoAtual === "Médio" || result.riskReward.riscoAtual === "Medium" ? "#f7c948" : "#26a69a" },
              ].map((item) => (
                <div key={item.label} style={{ padding: "8px", background: BG, borderRadius: "6px", textAlign: "center" }}>
                  <p style={{ margin: 0, fontSize: "9px", color: MUTED, textTransform: "uppercase" }}>{item.label}</p>
                  <p style={{ margin: 0, fontSize: "13px", fontWeight: 700, color: item.color }}>{item.value}</p>
                </div>
              ))}
            </div>
            <div style={{ textAlign: "center", marginBottom: "8px" }}>
              <Badge text={result.riskReward.classificacao} color="#f7c948" />
            </div>
            <InsightBox text={result.riskReward.insight} color="#f7c948" icon={<Zap size={12} />} />
          </Section>

          {/* Vesting / Unlock */}
          <Section title={t("vesting_unlock") || "Vesting / Unlock"} icon={<Lock size={13} color="#f7c948" />}>
            <div style={{ marginBottom: "8px" }}><Badge text={`${t("risk_level").split(' ')[0]}: ${result.vesting.risco}`} color={result.vesting.risco === "Baixo" || result.vesting.risco === "Low" ? "#26a69a" : result.vesting.risco === "Alto" || result.vesting.risco === "High" ? "#ef5350" : "#f7c948"} /></div>
            <p style={{ margin: 0, fontSize: "12px", color: MUTED, lineHeight: 1.6 }}>{result.vesting.descricao}</p>
          </Section>

          {/* Info técnica */}
          <Section title={t("project_profile").split('&')[1].trim()} icon={<Globe size={13} color={MUTED} />}>
            <InfoRow label={t("blockchain")} value={result.blockchain} t={t} />
            <InfoRow label={t("audit_contract").split('&')[1].trim()} value={result.contrato !== "desconhecido" && result.contrato !== "unknown" ? result.contrato.slice(0, 22) + "..." : null} t={t} />
            <InfoRow label="Utility Note" value={`${result.notaUtilidade}/10`} t={t} />
            <InfoRow label={t("confidence_label")} value={result.conclusion.confiancaAnalise} highlight={result.conclusion.confiancaAnalise === "Alta" || result.conclusion.confiancaAnalise === "High" ? "#26a69a" : result.conclusion.confiancaAnalise === "Baixa" || result.conclusion.confiancaAnalise === "Low" ? "#ef5350" : "#f7c948"} t={t} />
            <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
              {result.website !== "desconhecido" && result.website !== "unknown" && (
                <a href={result.website} target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "11px", color: BLUE, textDecoration: "none" }}>
                  <Globe size={11} /> Site <ExternalLink size={10} />
                </a>
              )}
              {result.whitepaper !== "desconhecido" && result.whitepaper !== "unknown" && (
                <a href={result.whitepaper} target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "11px", color: BLUE, textDecoration: "none" }}>
                  <FileText size={11} /> Whitepaper <ExternalLink size={10} />
                </a>
              )}
            </div>

            {/* @ts-ignore */}
            {result.securityAudit && (
              <div style={{ marginTop: "12px", borderTop: `1px solid ${BORDER}`, paddingTop: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px" }}>
                  <Shield size={12} color="#26a69a" />
                  <span style={{ fontSize: "10px", fontWeight: 700, color: MUTED, textTransform: "uppercase" }}>Auditoria GoPlus (On-Chain)</span>
                </div>
                {/* @ts-ignore */}
                {result.securityAudit.isScam ? (
                  <div style={{ padding: "8px", background: "#ef535020", border: "1px solid #ef535050", borderRadius: "6px", marginBottom: "8px" }}>
                    <p style={{ margin: 0, fontSize: "11px", fontWeight: 700, color: "#ef5350", display: "flex", alignItems: "center", gap: "4px" }}><XCircle size={12}/> ALERTA DE SCAM</p>
                    <p style={{ margin: "4px 0 0", fontSize: "10px", color: "#ef5350" }}>
                      {/* @ts-ignore */}
                      {result.securityAudit.isHoneypot && "⚠️ Contrato bloqueia vendas (Honeypot). "}
                      {/* @ts-ignore */}
                      {(result.securityAudit.buyTax >= 0.1 || result.securityAudit.sellTax >= 0.1) && "⚠️ Taxas abusivas detetadas. "}
                      {/* @ts-ignore */}
                      {result.securityAudit.cannotSellAll && "⚠️ Não é possível vender todo o saldo. "}
                    </p>
                  </div>
                ) : (
                  <div style={{ padding: "8px", background: "#26a69a10", border: "1px solid #26a69a30", borderRadius: "6px", marginBottom: "8px" }}>
                     <p style={{ margin: 0, fontSize: "11px", fontWeight: 700, color: "#26a69a", display: "flex", alignItems: "center", gap: "4px" }}><CheckCircle2 size={12}/> CONTRATO SEGURO</p>
                  </div>
                )}
                
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", fontSize: "10px" }}>
                  {/* @ts-ignore */}
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: MUTED }}>Buy Tax:</span><span style={{ color: result.securityAudit.buyTax > 0.05 ? "#f7c948" : "#26a69a", fontWeight: 600 }}>{(result.securityAudit.buyTax * 100).toFixed(1)}%</span></div>
                  {/* @ts-ignore */}
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: MUTED }}>Sell Tax:</span><span style={{ color: result.securityAudit.sellTax > 0.05 ? "#f7c948" : "#26a69a", fontWeight: 600 }}>{(result.securityAudit.sellTax * 100).toFixed(1)}%</span></div>
                  {/* @ts-ignore */}
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: MUTED }}>Mint Ativo:</span><span style={{ color: result.securityAudit.hasMint ? "#ef5350" : "#26a69a", fontWeight: 600 }}>{result.securityAudit.hasMint ? "SIM" : "NÃO"}</span></div>
                  {/* @ts-ignore */}
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: MUTED }}>Owner Renounced:</span><span style={{ color: result.securityAudit.ownershipRenounced ? "#26a69a" : "#f7c948", fontWeight: 600 }}>{result.securityAudit.ownershipRenounced ? "SIM" : "NÃO"}</span></div>
                </div>
              </div>
            )}
          </Section>
        </div>
      </div>

      {/* ── Conclusão Avançada ────────────────────────────────────────────────── */}
      <div style={{ background: `${nivelCol}08`, border: `2px solid ${nivelCol}30`, borderRadius: "12px", padding: "20px", marginTop: "8px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
          <div>
            <p style={{ margin: "0 0 4px", fontSize: "10px", fontWeight: 700, color: nivelCol, textTransform: "uppercase" }}>📊 {t("final_conclusion_analyst")}</p>
            <p style={{ margin: 0, fontSize: "14px", color: TEXT, lineHeight: 1.7 }}>{result.conclusion.resumo}</p>
          </div>
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            <Badge text={getTipoAtivoLabel(result.conclusion.tipoAtivo)} color={result.conclusion.tipoAtivo === "Projeto sólido" ? "#26a69a" : result.conclusion.tipoAtivo === "Possível scam" ? "#ef5350" : "#f7c948"} />
            <Badge text={`${t("confidence_label")}: ${result.conclusion.confiancaAnalise}`} color={result.conclusion.confiancaAnalise === "Alta" || result.conclusion.confiancaAnalise === "High" ? "#26a69a" : "#f7c948"} />
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
          {result.conclusion.riscos.length > 0 && (
            <div>
              <p style={{ margin: "0 0 8px", fontSize: "10px", fontWeight: 700, color: "#ef5350", textTransform: "uppercase" }}>⚠️ {t("risks_identified")}</p>
              {result.conclusion.riscos.map((r, i) => (
                <div key={i} style={{ display: "flex", gap: "6px", alignItems: "flex-start", padding: "6px 8px", background: "#ef535010", borderRadius: "5px", marginBottom: "4px" }}>
                  <XCircle size={10} color="#ef5350" style={{ flexShrink: 0, marginTop: "2px" }} />
                  <span style={{ fontSize: "11px", color: MUTED, lineHeight: 1.5 }}>{r}</span>
                </div>
              ))}
            </div>
          )}
          {result.conclusion.oportunidades.length > 0 && (
            <div>
              <p style={{ margin: "0 0 8px", fontSize: "10px", fontWeight: 700, color: "#26a69a", textTransform: "uppercase" }}>✅ {t("opportunities_detected").split(' ')[0]}</p>
              {result.conclusion.oportunidades.map((o, i) => (
                <div key={i} style={{ display: "flex", gap: "6px", alignItems: "flex-start", padding: "6px 8px", background: "#26a69a10", borderRadius: "5px", marginBottom: "4px" }}>
                  <CheckCircle2 size={10} color="#26a69a" style={{ flexShrink: 0, marginTop: "2px" }} />
                  <span style={{ fontSize: "11px", color: MUTED, lineHeight: 1.5 }}>{o}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <p style={{ margin: "16px 0 0", fontSize: "10px", color: "#444c56" }}>
          {t("generated_at_source", { date: new Date(result.timestamp).toLocaleString(locale === "pt" ? "pt-BR" : "en-US") })}
        </p>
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

function EmptyState({ query, setQuery, onSearch, isLoading }: { query: string; setQuery: (v: string) => void; onSearch: () => void; isLoading: boolean }) {
  const { t } = useI18n();
  const examples = ["BTC", "ETH", "SOL", "ARB", "PEPE", "ONDO", "WLD"];
  return (
    <div style={{ fontFamily: "'Inter', sans-serif" }}>
      <div style={{ marginBottom: "24px" }}>
        <h2 style={{ margin: "0 0 4px", fontSize: "20px", fontWeight: 800, color: "#e6edf3" }}>{t("fundamental_analysis_title")}</h2>
        <p style={{ margin: 0, fontSize: "13px", color: MUTED }}>{t("real_data_desc")}</p>
      </div>
      <SearchBar query={query} setQuery={setQuery} onSearch={onSearch} isLoading={isLoading} />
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