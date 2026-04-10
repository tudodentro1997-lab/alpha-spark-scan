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

// ─── Design tokens ────────────────────────────────────────────────────────────
const BG    = "#0d1117";
const CARD  = "#161b22";
const BORDER = "#21262d";
const TEXT  = "#c9d1d9";
const MUTED = "#6e7681";
const BLUE  = "#4a90e2";

const nivelColor = (n: string) =>
  n === "BAIXO" ? "#26a69a" : n === "MÉDIO" ? "#f7c948" : n === "ALTO" ? "#ef5350" : "#ab47bc";

const sentimentColor = (l: string) =>
  l === "Bullish" ? "#26a69a" : l === "Bearish" ? "#ef5350" : "#f7c948";

const perfColor = (cls: string) =>
  cls === "Outperform" ? "#26a69a" : cls === "Underperform" ? "#ef5350" : "#f7c948";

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

function InfoRow({ label, value, highlight }: { label: string; value: string | null; highlight?: string }) {
  const display = value ?? "desconhecido";
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: `1px solid ${BORDER}` }}>
      <span style={{ fontSize: "11px", color: MUTED, flexShrink: 0, marginRight: "8px" }}>{label}</span>
      <span style={{ fontSize: "11px", color: highlight ?? (display === "desconhecido" ? "#444c56" : TEXT), fontWeight: highlight ? 700 : 400, textAlign: "right", maxWidth: "65%", wordBreak: "break-all" }}>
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

function StatusDot({ status }: { status: "ok" | "warn" | "bad" | "unknown" }) {
  const colors = { ok: "#26a69a", warn: "#f7c948", bad: "#ef5350", unknown: "#444c56" };
  return <span style={{ display: "inline-block", width: "7px", height: "7px", borderRadius: "50%", background: colors[status], marginRight: "5px" }} />;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function FundamentalAnalysis() {
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<FundamentalResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("");

  const handleSearch = async () => {
    if (!query.trim()) return;
    setIsLoading(true); setError(null); setResult(null);
    const steps = [
      "Buscando no CoinGecko...",
      "Consultando Binance Futures (OI + Funding)...",
      "Verificando DEX via DexScreener...",
      "Calculando performance vs BTC/ETH...",
      "Rodando motor de análise fundamental...",
    ];
    let si = 0;
    setProgress(steps[0]);
    const timer = setInterval(() => { si = Math.min(si + 1, steps.length - 1); setProgress(steps[si]); }, 1800);
    try {
      const data = await analyzeFundamentals(query.trim());
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao buscar dados.");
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
          <p style={{ margin: "0 0 4px", fontSize: "13px", fontWeight: 700, color: "#ef5350" }}>Não encontrado</p>
          <p style={{ margin: 0, fontSize: "12px", color: MUTED }}>{error}</p>
        </div>
      </div>
    </div>
  );

  if (!result) return null;
  const nivelCol = nivelColor(result.score.nivel);
  const sentCol = sentimentColor(result.marketSentiment.label);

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
            <Badge text={result.conclusion.tipoAtivo} color={result.conclusion.tipoAtivo === "Projeto sólido" ? "#26a69a" : result.conclusion.tipoAtivo === "Possível scam" ? "#ef5350" : "#f7c948"} />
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
            <p style={{ margin: "0 0 2px", fontSize: "9px", color: MUTED, textTransform: "uppercase" }}>RISCO</p>
            <p style={{ margin: "0 0 4px", fontSize: "28px", fontWeight: 800, color: nivelCol }}>{result.score.total}</p>
            <p style={{ margin: 0, fontSize: "9px", color: MUTED }}>de 100</p>
            <div style={{ marginTop: "6px" }}><Badge text={result.score.nivel} color={nivelCol} /></div>
          </div>
          <div style={{ textAlign: "center", background: "#7c3aed10", border: "1px solid #7c3aed30", borderRadius: "8px", padding: "8px 10px" }}>
            <p style={{ margin: "0 0 2px", fontSize: "9px", color: MUTED, textTransform: "uppercase" }}>Estratégia</p>
            <p style={{ margin: 0, fontSize: "11px", fontWeight: 700, color: "#a78bfa" }}>{result.conclusion.estrategia}</p>
          </div>
          <div style={{ textAlign: "center", background: sentCol + "10", border: `1px solid ${sentCol}30`, borderRadius: "8px", padding: "8px 10px" }}>
            <p style={{ margin: "0 0 2px", fontSize: "9px", color: MUTED, textTransform: "uppercase" }}>Sentimento</p>
            <p style={{ margin: 0, fontSize: "11px", fontWeight: 700, color: sentCol }}>{result.marketSentiment.label}</p>
          </div>
        </div>
      </div>

      {/* ── Grid Layout ─────────────────────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: "12px" }}>

        {/* Left Column */}
        <div>
          {/* Score Breakdown */}
          <Section title="Motor de Risco (0 = seguro, 100 = extemo)" icon={<Shield size={13} color={nivelCol} />} accent={nivelCol}>
            <ScoreBar label="Liquidez" value={result.score.liquidez} max={25} color="#4a90e2" />
            <ScoreBar label="Tokenomics" value={result.score.tokenomics} max={20} color="#26a69a" />
            <ScoreBar label="Vesting / Unlock" value={result.score.unlock} max={20} color="#f7c948" />
            <ScoreBar label="Segurança" value={result.score.seguranca} max={15} color="#ef5350" />
            <ScoreBar label="Equipe" value={result.score.equipe} max={10} color="#7c3aed" />
            <ScoreBar label="Comunidade" value={result.score.comunidade} max={10} color="#ab47bc" />
          </Section>

          {/* Open Interest */}
          <Section title="Open Interest (Derivativos)" icon={<Activity size={13} color="#4a90e2" />}>
            {result.openInterest.value !== null ? (
              <>
                <InfoRow label="OI atual" value={formatUSD(result.openInterest.value)} />
                <InfoRow label="Variação 24h" value={result.openInterest.change24h !== null ? `${result.openInterest.change24h > 0 ? "+" : ""}${result.openInterest.change24h.toFixed(2)}%` : null} highlight={result.openInterest.change24h !== null ? (result.openInterest.change24h > 0 ? "#26a69a" : "#ef5350") : undefined} />
                <InfoRow label="Sinal" value={result.openInterest.signal} highlight={result.openInterest.signal === "Long dominante" ? "#26a69a" : result.openInterest.signal === "Short dominante" ? "#ef5350" : undefined} />
              </>
            ) : null}
            <InsightBox text={result.openInterest.insight} color="#4a90e2" icon={<Activity size={12} />} />
          </Section>

          {/* Funding Rate */}
          <Section title="Funding Rate" icon={<DollarSign size={13} color="#f7c948" />}>
            {result.fundingRate.rate !== null ? (
              <>
                <InfoRow label="Funding atual" value={`${(result.fundingRate.rate * 100).toFixed(4)}%`} />
                <InfoRow label="Status" value={result.fundingRate.status} highlight={["Muito positivo", "Positivo"].includes(result.fundingRate.status) ? "#f7c948" : result.fundingRate.status.includes("negativo") ? "#26a69a" : undefined}/>
              </>
            ) : null}
            <InsightBox text={result.fundingRate.insight} color="#f7c948" icon={<DollarSign size={12} />} />
          </Section>

          {/* Exchange Flow */}
          <Section title="Fluxo de Exchanges (Smart Money)" icon={<ArrowUpRight size={13} color="#ab47bc" />}>
            <div style={{ marginBottom: "8px" }}>
              <Badge text={result.exchangeFlow.estimatedFlow} color={result.exchangeFlow.estimatedFlow === "Inflow alto" ? "#ef5350" : result.exchangeFlow.estimatedFlow === "Outflow alto" ? "#26a69a" : MUTED} />
            </div>
            <InsightBox text={result.exchangeFlow.insight} color="#ab47bc" icon={<ArrowUpRight size={12} />} />
          </Section>

          {/* Tokenomics */}
          <Section title="Tokenomics" icon={<Coins size={13} color="#26a69a" />}>
            <InfoRow label="Preço" value={formatUSD(result.preco, result.preco && result.preco < 1 ? 6 : 2)} />
            <InfoRow label="Market Cap" value={formatUSD(result.tokenomics.marketCap)} />
            <InfoRow label="FDV" value={formatUSD(result.tokenomics.fdv)} />
            <InfoRow label="Supply Circulante" value={formatNumber(result.tokenomics.circulatingSupply)} />
            <InfoRow label="Supply Total" value={formatNumber(result.tokenomics.totalSupply)} />
            <InfoRow label="Supply Máximo" value={formatNumber(result.tokenomics.maxSupply)} />
            {result.tokenomics.percentCirculating !== null && (
              <div style={{ marginTop: "10px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                  <span style={{ fontSize: "11px", color: MUTED }}>% circulando</span>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: result.tokenomics.percentCirculating > 70 ? "#26a69a" : "#f7c948" }}>
                    {result.tokenomics.percentCirculating.toFixed(1)}%
                  </span>
                </div>
                <div style={{ height: "6px", borderRadius: "3px", background: BORDER }}>
                  <div style={{ height: "100%", width: `${Math.min(result.tokenomics.percentCirculating, 100)}%`, background: result.tokenomics.percentCirculating > 70 ? "#26a69a" : "#f7c948", borderRadius: "3px" }} />
                </div>
              </div>
            )}
          </Section>

          {/* Comunidade */}
          <Section title="Comunidade" icon={<Users size={13} color="#ab47bc" />}>
            <InfoRow label="Twitter/X" value={formatNumber(result.community.twitterFollowers)} />
            <InfoRow label="Telegram" value={formatNumber(result.community.telegramMembers)} />
            <InfoRow label="Reddit" value={formatNumber(result.community.redditSubscribers)} />
            <div style={{ marginTop: "8px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ fontSize: "11px", color: MUTED }}>Score de Engajamento</span>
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
          <Section title="Sentimento de Mercado" icon={<Flame size={13} color={sentCol} />} accent={sentCol}>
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
          <Section title="Performance vs BTC e ETH (7d)" icon={<Target size={13} color="#4a90e2" />}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "10px" }}>
              {[
                { label: "vs BTC", val: result.relativePerformance.vsBTC7d, cls: result.relativePerformance.classBTC },
                { label: "vs ETH", val: result.relativePerformance.vsETH7d, cls: result.relativePerformance.classETH },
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
          <Section title="Listagens em Exchanges" icon={<Building2 size={13} color="#26a69a" />}>
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "10px" }}>
              <Badge text={result.exchangeListings.topTier ? "✅ Top Tier" : "⚠ Sem Tier 1"} color={result.exchangeListings.topTier ? "#26a69a" : "#f7c948"} />
              <Badge text={result.exchangeListings.dexOnly ? "Apenas DEX" : `${result.exchangeListings.cexList.length} CEXs`} color={result.exchangeListings.dexOnly ? "#ef5350" : "#4a90e2"} />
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
          <Section title="Idade do Projeto" icon={<Clock size={13} color="#4a90e2" />}>
            <InfoRow label="Data de criação" value={result.projectAge.genesisDate} />
            <InfoRow label="Idade" value={result.projectAge.ageMonths !== null ? `${result.projectAge.ageMonths} meses` : null} />
            <div style={{ marginTop: "6px" }}><Badge text={result.projectAge.categoria} color={result.projectAge.categoria === "Novo (<6m)" ? "#ef5350" : result.projectAge.categoria === "Maduro (18m+)" ? "#26a69a" : "#f7c948"} /></div>
            <InsightBox text={result.projectAge.insight} color="#4a90e2" />
          </Section>

          {/* Dev Activity */}
          <Section title="Atividade de Desenvolvimento" icon={<Code2 size={13} color="#7c3aed" />}>
            <InfoRow label="Commits (4 semanas)" value={result.devActivity.commits4w !== null ? result.devActivity.commits4w.toString() : null} />
            <InfoRow label="Contribuidores" value={formatNumber(result.devActivity.contributors)} />
            <InfoRow label="Stars no GitHub" value={formatNumber(result.devActivity.stars)} />
            <div style={{ marginTop: "6px" }}>
              <Badge text={result.devActivity.status} color={["Muito ativo","Ativo"].includes(result.devActivity.status) ? "#26a69a" : result.devActivity.status === "Parado" ? "#ef5350" : "#f7c948"} />
            </div>
            <InsightBox text={result.devActivity.insight} color="#7c3aed" icon={<GitCommit size={12} />} />
          </Section>

          {/* Whale Activity */}
          <Section title="Movimento de Baleias" icon={<AlertTriangle size={13} color={result.whaleActivity.alert ? "#ef5350" : MUTED} />} accent={result.whaleActivity.alert ? "#ef5350" : undefined}>
            {result.whaleActivity.estimatedLargeVolPct !== null && (
              <InfoRow label="Vol/MCap ratio" value={`${result.whaleActivity.estimatedLargeVolPct}%`} highlight={result.whaleActivity.alert ? "#ef5350" : undefined} />
            )}
            {result.whaleActivity.alert && (
              <div style={{ display: "flex", gap: "6px", alignItems: "center", padding: "8px 10px", background: "#ef535015", borderRadius: "6px", marginBottom: "8px" }}>
                <AlertTriangle size={13} color="#ef5350" />
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#ef5350" }}>Movimentação de baleias detectada</span>
              </div>
            )}
            <InsightBox text={result.whaleActivity.insight} color={result.whaleActivity.alert ? "#ef5350" : MUTED} />
          </Section>

          {/* Liquidez + DEX Pairs */}
          <Section title="Mercado e Liquidez" icon={<BarChart3 size={13} color={BLUE} />}>
            <InfoRow label="Liquidez Total (DEX)" value={formatUSD(result.liquidity.liquidezTotal)} />
            <InfoRow label="Volume 24h" value={formatUSD(result.liquidity.volume24h)} />
            {result.liquidity.pares.length > 0 && (
              <div style={{ marginTop: "10px" }}>
                <p style={{ margin: "0 0 6px", fontSize: "10px", fontWeight: 700, color: MUTED, textTransform: "uppercase" }}>Pares DEX</p>
                {result.liquidity.pares.slice(0, 3).map((pair, i) => (
                  <div key={i} style={{ padding: "7px 10px", background: BG, borderRadius: "6px", marginBottom: "5px", fontSize: "11px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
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
          <Section title="Relação Risco × Recompensa" icon={<Zap size={13} color="#f7c948" />}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "8px" }}>
              {[
                { label: "Potencial", value: result.riskReward.potencialCrescimento, color: result.riskReward.potencialCrescimento === "Alto" ? "#26a69a" : result.riskReward.potencialCrescimento === "Médio" ? "#f7c948" : MUTED },
                { label: "Risco", value: result.riskReward.riscoAtual, color: result.riskReward.riscoAtual === "Alto" ? "#ef5350" : result.riskReward.riscoAtual === "Médio" ? "#f7c948" : "#26a69a" },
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
          <Section title="Vesting / Unlock" icon={<Lock size={13} color="#f7c948" />}>
            <div style={{ marginBottom: "8px" }}><Badge text={`Risco: ${result.vesting.risco}`} color={result.vesting.risco === "Baixo" ? "#26a69a" : result.vesting.risco === "Alto" ? "#ef5350" : "#f7c948"} /></div>
            <p style={{ margin: 0, fontSize: "12px", color: MUTED, lineHeight: 1.6 }}>{result.vesting.descricao}</p>
          </Section>

          {/* Info técnica */}
          <Section title="Informações Técnicas" icon={<Globe size={13} color={MUTED} />}>
            <InfoRow label="Blockchain" value={result.blockchain} />
            <InfoRow label="Contrato" value={result.contrato !== "desconhecido" ? result.contrato.slice(0, 22) + "..." : null} />
            <InfoRow label="Nota de Utilidade" value={`${result.notaUtilidade}/10`} />
            <InfoRow label="Confiança da Análise" value={result.conclusion.confiancaAnalise} highlight={result.conclusion.confiancaAnalise === "Alta" ? "#26a69a" : result.conclusion.confiancaAnalise === "Baixa" ? "#ef5350" : "#f7c948"} />
            <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
              {result.website !== "desconhecido" && (
                <a href={result.website} target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "11px", color: BLUE, textDecoration: "none" }}>
                  <Globe size={11} /> Site <ExternalLink size={10} />
                </a>
              )}
              {result.whitepaper !== "desconhecido" && (
                <a href={result.whitepaper} target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "11px", color: BLUE, textDecoration: "none" }}>
                  <FileText size={11} /> Whitepaper <ExternalLink size={10} />
                </a>
              )}
            </div>
          </Section>
        </div>
      </div>

      {/* ── Conclusão Avançada ────────────────────────────────────────────────── */}
      <div style={{ background: `${nivelCol}08`, border: `2px solid ${nivelCol}30`, borderRadius: "12px", padding: "20px", marginTop: "8px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
          <div>
            <p style={{ margin: "0 0 4px", fontSize: "10px", fontWeight: 700, color: nivelCol, textTransform: "uppercase" }}>📊 Conclusão Final do Analista</p>
            <p style={{ margin: 0, fontSize: "14px", color: TEXT, lineHeight: 1.7 }}>{result.conclusion.resumo}</p>
          </div>
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            <Badge text={result.conclusion.tipoAtivo} color={result.conclusion.tipoAtivo === "Projeto sólido" ? "#26a69a" : result.conclusion.tipoAtivo === "Possível scam" ? "#ef5350" : "#f7c948"} />
            <Badge text={`Confiança: ${result.conclusion.confiancaAnalise}`} color={result.conclusion.confiancaAnalise === "Alta" ? "#26a69a" : "#f7c948"} />
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
          {result.conclusion.riscos.length > 0 && (
            <div>
              <p style={{ margin: "0 0 8px", fontSize: "10px", fontWeight: 700, color: "#ef5350", textTransform: "uppercase" }}>⚠ Riscos Identificados</p>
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
              <p style={{ margin: "0 0 8px", fontSize: "10px", fontWeight: 700, color: "#26a69a", textTransform: "uppercase" }}>✅ Oportunidades</p>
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
          Análise gerada em {new Date(result.timestamp).toLocaleString("pt-BR")} via CoinGecko + Binance Futures + DexScreener. Não constitui conselho financeiro. DYOR.
        </p>
      </div>
    </div>
  );
}

// ─── Sub-views ────────────────────────────────────────────────────────────────

function SearchBar({ query, setQuery, onSearch, isLoading }: { query: string; setQuery: (v: string) => void; onSearch: () => void; isLoading: boolean }) {
  return (
    <div style={{ display: "flex", gap: "10px", marginBottom: "20px", fontFamily: "'Inter', sans-serif" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} input::placeholder{color:#444c56}`}</style>
      <div style={{ flex: 1, position: "relative" }}>
        <Search size={16} color={MUTED} style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onSearch()}
          placeholder="BTC, ETH, ARIA, SOL... qualquer criptomoeda listada"
          style={{ width: "100%", boxSizing: "border-box", background: CARD, border: `1px solid ${BORDER}`, borderRadius: "10px", padding: "13px 16px 13px 42px", color: TEXT, fontSize: "14px", outline: "none" }}
        />
      </div>
      <button onClick={onSearch} disabled={isLoading || !query.trim()} style={{ padding: "13px 22px", borderRadius: "10px", background: isLoading ? BORDER : "linear-gradient(135deg, #1f6feb, #7c3aed)", border: "none", cursor: isLoading ? "not-allowed" : "pointer", color: "white", fontWeight: 700, fontSize: "14px", display: "flex", alignItems: "center", gap: "8px", whiteSpace: "nowrap" }}>
        {isLoading ? <><RefreshCw size={14} style={{ animation: "spin 0.8s linear infinite" }} /> Analisando...</> : <><Search size={14} /> Analisar</>}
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
  const examples = ["BTC", "ETH", "SOL", "ARB", "PEPE", "ONDO", "WLD"];
  return (
    <div style={{ fontFamily: "'Inter', sans-serif" }}>
      <div style={{ marginBottom: "24px" }}>
        <h2 style={{ margin: "0 0 4px", fontSize: "20px", fontWeight: 800, color: "#e6edf3" }}>📈 Análise Fundamental de Mercado</h2>
        <p style={{ margin: 0, fontSize: "13px", color: MUTED }}>Dados reais · OI · Funding Rate · Performance vs BTC/ETH · Dev Activity · Baleias · Score de Risco</p>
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
        <span style={{ fontSize: "11px", color: "#444c56", alignSelf: "center" }}>exemplos rápidos</span>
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
