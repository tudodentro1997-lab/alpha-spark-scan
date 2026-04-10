import { useState } from "react";
import {
  analyzeFundamentals,
  formatUSD,
  formatNumber,
  type FundamentalResult,
} from "@/lib/fundamental-api";
import {
  Search, AlertTriangle, CheckCircle2, XCircle, HelpCircle,
  TrendingUp, TrendingDown, Shield, Users, Coins, BarChart3,
  Globe, FileText, Lock, Zap, Activity, ExternalLink, RefreshCw,
} from "lucide-react";

// ─── Styles ──────────────────────────────────────────────────────────────────

const BG = "#0d1117";
const CARD = "#161b22";
const BORDER = "#21262d";
const TEXT = "#c9d1d9";
const MUTED = "#6e7681";
const BLUE = "#4a90e2";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function nivelColor(nivel: string): string {
  if (nivel === "BAIXO") return "#26a69a";
  if (nivel === "MÉDIO") return "#f7c948";
  if (nivel === "ALTO") return "#ef5350";
  return "#ab47bc";
}

function ScoreBar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = Math.round((value / max) * 100);
  return (
    <div style={{ marginBottom: "10px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "3px" }}>
        <span style={{ fontSize: "11px", color: MUTED }}>{label}</span>
        <span style={{ fontSize: "11px", fontWeight: 700, color }}>{value}/{max}</span>
      </div>
      <div style={{ height: "5px", borderRadius: "3px", background: BORDER, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: `linear-gradient(90deg, ${color}80, ${color})`, borderRadius: "3px", transition: "width 0.7s ease" }} />
      </div>
    </div>
  );
}

function InfoRow({ label, value, mono = false }: { label: string; value: string | null; mono?: boolean }) {
  const display = value ?? "desconhecido";
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${BORDER}` }}>
      <span style={{ fontSize: "12px", color: MUTED }}>{label}</span>
      <span style={{ fontSize: "12px", color: display === "desconhecido" ? "#444c56" : TEXT, fontFamily: mono ? "monospace" : "inherit", maxWidth: "60%", textAlign: "right", wordBreak: "break-all" }}>
        {display}
      </span>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ background: CARD, borderRadius: "10px", border: `1px solid ${BORDER}`, marginBottom: "12px", overflow: "hidden" }}>
      <div style={{ padding: "12px 16px", borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", gap: "8px" }}>
        {icon}
        <span style={{ fontSize: "12px", fontWeight: 700, color: TEXT, textTransform: "uppercase", letterSpacing: "0.5px" }}>{title}</span>
      </div>
      <div style={{ padding: "12px 16px" }}>{children}</div>
    </div>
  );
}

function Badge({ text, color }: { text: string; color: string }) {
  return (
    <span style={{ display: "inline-block", background: `${color}20`, color, border: `1px solid ${color}40`, borderRadius: "4px", padding: "2px 8px", fontSize: "10px", fontWeight: 700, letterSpacing: "0.5px" }}>
      {text}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function FundamentalAnalysis() {
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<FundamentalResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string>("");

  const handleSearch = async () => {
    if (!query.trim()) return;
    setIsLoading(true);
    setError(null);
    setResult(null);
    setProgress("Buscando no CoinGecko...");

    try {
      setTimeout(() => setProgress("Consultando DexScreener..."), 1500);
      setTimeout(() => setProgress("Calculando score fundamental..."), 3000);

      const data = await analyzeFundamentals(query.trim());
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido ao buscar dados.");
    } finally {
      setIsLoading(false);
      setProgress("");
    }
  };

  const nivelCol = result ? nivelColor(result.score.nivel) : BLUE;

  return (
    <div style={{ fontFamily: "'Inter', sans-serif", color: TEXT, maxWidth: "900px", margin: "0 auto", padding: "0 0 80px" }}>

      {/* Header */}
      <div style={{ marginBottom: "24px" }}>
        <h2 style={{ margin: "0 0 4px", fontSize: "20px", fontWeight: 800, color: "#e6edf3" }}>
          📈 Análise Fundamental de Mercado
        </h2>
        <p style={{ margin: 0, fontSize: "13px", color: MUTED }}>
          Analise qualquer criptomoeda listada com dados reais de market cap, tokenomics, liquidez e risco.
        </p>
      </div>

      {/* Search */}
      <div style={{ display: "flex", gap: "10px", marginBottom: "24px" }}>
        <div style={{ flex: 1, position: "relative" }}>
          <Search size={16} color={MUTED} style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            placeholder="Digite o símbolo ou nome: BTC, ARIA, Ethereum..."
            style={{
              width: "100%", boxSizing: "border-box",
              background: CARD, border: `1px solid ${BORDER}`,
              borderRadius: "10px", padding: "13px 16px 13px 42px",
              color: TEXT, fontSize: "14px", outline: "none",
              transition: "border-color 0.2s",
            }}
            onFocus={(e) => (e.target.style.borderColor = BLUE)}
            onBlur={(e) => (e.target.style.borderColor = BORDER)}
          />
        </div>
        <button
          onClick={handleSearch}
          disabled={isLoading || !query.trim()}
          style={{
            padding: "13px 24px", borderRadius: "10px",
            background: isLoading ? BORDER : "linear-gradient(135deg, #1f6feb, #7c3aed)",
            border: "none", cursor: isLoading ? "not-allowed" : "pointer",
            color: "white", fontWeight: 700, fontSize: "14px",
            display: "flex", alignItems: "center", gap: "8px",
            transition: "opacity 0.2s", whiteSpace: "nowrap",
          }}
        >
          {isLoading
            ? <><RefreshCw size={15} style={{ animation: "spin 0.8s linear infinite" }} /> Analisando...</>
            : <><Search size={15} /> Analisar</>}
        </button>
      </div>

      {/* Examples */}
      {!result && !isLoading && (
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "24px" }}>
          {["BTC", "ETH", "SOL", "ARB", "PEPE", "ARIA"].map((s) => (
            <button
              key={s}
              onClick={() => { setQuery(s); }}
              style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "6px", padding: "5px 12px", color: MUTED, fontSize: "12px", cursor: "pointer", transition: "all 0.15s" }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = BLUE; e.currentTarget.style.color = BLUE; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = BORDER; e.currentTarget.style.color = MUTED; }}
            >
              {s}
            </button>
          ))}
          <span style={{ fontSize: "11px", color: "#444c56", alignSelf: "center", marginLeft: "4px" }}>exemplos rápidos</span>
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <div style={{ textAlign: "center", padding: "60px 0" }}>
          <div style={{ width: "40px", height: "40px", border: "3px solid #1f6feb", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 16px" }} />
          <p style={{ color: MUTED, fontSize: "14px" }}>{progress}</p>
        </div>
      )}

      {/* Error */}
      {error && (
        <div style={{ padding: "16px", background: "#ef535010", border: "1px solid #ef535040", borderRadius: "10px", display: "flex", gap: "10px", alignItems: "flex-start", marginBottom: "24px" }}>
          <XCircle size={18} color="#ef5350" style={{ flexShrink: 0, marginTop: "1px" }} />
          <div>
            <p style={{ margin: "0 0 4px", fontSize: "13px", fontWeight: 700, color: "#ef5350" }}>Moeda não encontrada</p>
            <p style={{ margin: 0, fontSize: "12px", color: MUTED }}>{error}</p>
          </div>
        </div>
      )}

      {/* Result */}
      {result && (
        <div>
          {/* Token Header */}
          <div style={{ background: CARD, borderRadius: "12px", border: `1px solid ${BORDER}`, padding: "20px", marginBottom: "16px", display: "flex", gap: "16px", alignItems: "flex-start" }}>
            {result.logoUrl && (
              <img src={result.logoUrl} alt={result.token} style={{ width: "52px", height: "52px", borderRadius: "50%", border: `2px solid ${BORDER}` }} />
            )}
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "6px" }}>
                <h3 style={{ margin: 0, fontSize: "20px", fontWeight: 800, color: "#e6edf3" }}>{result.token}</h3>
                <span style={{ fontSize: "13px", color: MUTED, background: BORDER, padding: "2px 8px", borderRadius: "4px" }}>{result.simbolo}</span>
                {result.setor.slice(0, 2).map((s) => <Badge key={s} text={s} color={BLUE} />)}
              </div>
              {result.preco !== null && (
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span style={{ fontSize: "22px", fontWeight: 700, color: "#e6edf3" }}>{formatUSD(result.preco, result.preco < 1 ? 6 : 2)}</span>
                  {result.change24h !== null && (
                    <span style={{ fontSize: "13px", fontWeight: 600, color: result.change24h >= 0 ? "#26a69a" : "#ef5350", display: "flex", alignItems: "center", gap: "2px" }}>
                      {result.change24h >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                      {result.change24h >= 0 ? "+" : ""}{result.change24h.toFixed(2)}%
                    </span>
                  )}
                </div>
              )}
              <p style={{ margin: "8px 0 0", fontSize: "12px", color: MUTED, lineHeight: 1.6, maxWidth: "600px" }}>
                {result.descricao.slice(0, 220)}{result.descricao.length > 220 ? "..." : ""}
              </p>
            </div>

            {/* Score Card */}
            <div style={{ textAlign: "center", background: `${nivelCol}10`, border: `2px solid ${nivelCol}40`, borderRadius: "10px", padding: "14px 18px", minWidth: "110px" }}>
              <p style={{ margin: "0 0 2px", fontSize: "10px", color: MUTED, textTransform: "uppercase" }}>Score Risco</p>
              <p style={{ margin: "0 0 4px", fontSize: "28px", fontWeight: 800, color: nivelCol }}>{result.score.total}</p>
              <p style={{ margin: 0, fontSize: "10px", fontWeight: 700, color: nivelCol }}>/ 100</p>
              <div style={{ marginTop: "6px" }}>
                <Badge text={result.score.nivel} color={nivelCol} />
              </div>
            </div>
          </div>

          {/* 2-column layout */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>

            {/* Left column */}
            <div>
              {/* Score Breakdown */}
              <Section title="Motor de Risco" icon={<Shield size={14} color={nivelCol} />}>
                <ScoreBar label="Liquidez" value={result.score.liquidez} max={25} color="#4a90e2" />
                <ScoreBar label="Tokenomics" value={result.score.tokenomics} max={20} color="#26a69a" />
                <ScoreBar label="Vesting / Unlock" value={result.score.unlock} max={20} color="#f7c948" />
                <ScoreBar label="Segurança" value={result.score.seguranca} max={15} color="#ef5350" />
                <ScoreBar label="Equipe" value={result.score.equipe} max={10} color="#7c3aed" />
                <ScoreBar label="Comunidade" value={result.score.comunidade} max={10} color="#ab47bc" />
                <div style={{ marginTop: "10px", padding: "8px 12px", background: `${nivelCol}10`, borderRadius: "8px", border: `1px solid ${nivelCol}30` }}>
                  <span style={{ fontSize: "11px", color: nivelCol, fontWeight: 600 }}>
                    Score maior = MAIS arriscado · Nível: {result.score.nivel}
                  </span>
                </div>
              </Section>

              {/* Tokenomics */}
              <Section title="Tokenomics" icon={<Coins size={14} color="#26a69a" />}>
                <InfoRow label="Preço" value={formatUSD(result.preco, result.preco && result.preco < 1 ? 6 : 2)} />
                <InfoRow label="Market Cap" value={formatUSD(result.tokenomics.marketCap)} />
                <InfoRow label="FDV" value={formatUSD(result.tokenomics.fdv)} />
                <InfoRow label="Supply Circulante" value={formatNumber(result.tokenomics.circulatingSupply)} />
                <InfoRow label="Supply Total" value={formatNumber(result.tokenomics.totalSupply)} />
                <InfoRow label="Supply Máximo" value={formatNumber(result.tokenomics.maxSupply)} />
                {result.tokenomics.percentCirculating !== null && (
                  <div style={{ marginTop: "10px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                      <span style={{ fontSize: "11px", color: MUTED }}>% do supply circulando</span>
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
              <Section title="Comunidade" icon={<Users size={14} color="#ab47bc" />}>
                <InfoRow label="Twitter/X seguidores" value={formatNumber(result.community.twitterFollowers)} />
                <InfoRow label="Membros Telegram" value={formatNumber(result.community.telegramMembers)} />
                <InfoRow label="Reddit subscribers" value={formatNumber(result.community.redditSubscribers)} />
                <div style={{ marginTop: "10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                    <span style={{ fontSize: "11px", color: MUTED }}>Score de Engajamento</span>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: result.community.scoreEngajamento >= 7 ? "#26a69a" : result.community.scoreEngajamento >= 4 ? "#f7c948" : "#ef5350" }}>
                      {result.community.scoreEngajamento}/10
                    </span>
                  </div>
                  <div style={{ height: "5px", borderRadius: "3px", background: BORDER }}>
                    <div style={{ height: "100%", width: `${result.community.scoreEngajamento * 10}%`, background: result.community.scoreEngajamento >= 7 ? "#26a69a" : "#f7c948", borderRadius: "3px" }} />
                  </div>
                </div>
              </Section>
            </div>

            {/* Right column */}
            <div>
              {/* Liquidez */}
              <Section title="Mercado e Liquidez" icon={<BarChart3 size={14} color={BLUE} />}>
                <InfoRow label="Liquidez Total (DEX)" value={formatUSD(result.liquidity.liquidezTotal)} />
                <InfoRow label="Volume 24h" value={formatUSD(result.liquidity.volume24h)} />
                <InfoRow label="Holders" value={formatNumber(result.liquidity.holders)} />
                <InfoRow label="Concentração Baleias" value={result.liquidity.topHoldersConcentracao ? `${result.liquidity.topHoldersConcentracao.toFixed(1)}%` : null} />

                {/* DEX Pairs */}
                {result.liquidity.pares.length > 0 && (
                  <div style={{ marginTop: "12px" }}>
                    <p style={{ margin: "0 0 8px", fontSize: "10px", fontWeight: 700, color: MUTED, textTransform: "uppercase" }}>Pares DEX Encontrados</p>
                    {result.liquidity.pares.slice(0, 3).map((pair, i) => (
                      <div key={i} style={{ padding: "8px", background: BG, borderRadius: "6px", marginBottom: "6px", fontSize: "11px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between" }}>
                          <span style={{ color: BLUE, fontWeight: 600 }}>{pair.dex.toUpperCase()} · {pair.chainId}</span>
                          {pair.priceUsd && <span style={{ color: "#26a69a" }}>${pair.priceUsd.toFixed(pair.priceUsd < 1 ? 6 : 4)}</span>}
                        </div>
                        <div style={{ display: "flex", gap: "12px", marginTop: "4px", color: MUTED }}>
                          {pair.liquidityUsd && <span>Liq: {formatUSD(pair.liquidityUsd)}</span>}
                          {pair.volume24h && <span>Vol: {formatUSD(pair.volume24h)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Section>

              {/* Segurança */}
              <Section title="Segurança do Contrato" icon={<Shield size={14} color="#ef5350" />}>
                <InfoRow label="Contrato verificado" value={result.security.contratoVerificado === null ? null : result.security.contratoVerificado ? "✅ Sim" : "❌ Não"} />
                <InfoRow label="Auditorias" value={result.security.auditoria.length > 0 ? result.security.auditoria.join(", ") : null} />
                <InfoRow label="Honeypot detectado" value={result.security.honeypot === null ? null : result.security.honeypot ? "⚠️ Sim" : "✅ Não"} />
                <InfoRow label="Mint infinito" value={result.security.mintInfinito === null ? null : result.security.mintInfinito ? "⚠️ Sim" : "✅ Não"} />
                <div style={{ marginTop: "8px" }}>
                  <Badge text={`Risco: ${result.security.risco}`} color={result.security.risco === "Baixo" ? "#26a69a" : result.security.risco === "Médio" ? "#f7c948" : "#ef5350"} />
                </div>
                <p style={{ margin: "8px 0 0", fontSize: "10px", color: MUTED }}>
                  ⚠ Dados de auditoria requerem acesso às APIs da CertiK/Hacken (não disponíveis gratuitamente). Verificação manual recomendada.
                </p>
              </Section>

              {/* Vesting */}
              <Section title="Vesting / Unlock" icon={<Lock size={14} color="#f7c948" />}>
                <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
                  <Badge
                    text={`Risco: ${result.vesting.risco}`}
                    color={result.vesting.risco === "Baixo" ? "#26a69a" : result.vesting.risco === "Alto" ? "#ef5350" : result.vesting.risco === "Desconhecido" ? MUTED : "#f7c948"}
                  />
                </div>
                <p style={{ margin: 0, fontSize: "12px", color: MUTED, lineHeight: 1.6 }}>{result.vesting.descricao}</p>
                <InfoRow label="% Unlock próx. 60 dias" value={result.vesting.percentUnlock60dias ? `${result.vesting.percentUnlock60dias}%` : null} />
              </Section>

              {/* Equipe */}
              <Section title="Equipe" icon={<Users size={14} color="#7c3aed" />}>
                <InfoRow label="Status da equipe" value={result.team.status === "desconhecido" ? null : result.team.status} />
                <InfoRow label="Membros conhecidos" value={result.team.members.length > 0 ? result.team.members.join(", ") : null} />
                <InfoRow label="Transparência" value={result.team.transparencia === "Desconhecida" ? null : result.team.transparencia} />
                <p style={{ margin: "8px 0 0", fontSize: "10px", color: MUTED }}>
                  ⚠ Dados de equipe requerem fontes externas (LinkedIn, whitepaper). Verificação manual recomendada.
                </p>
              </Section>

              {/* Info técnica */}
              <Section title="Informações Técnicas" icon={<Globe size={14} color={MUTED} />}>
                <InfoRow label="Blockchain" value={result.blockchain} />
                <InfoRow label="Contrato" value={result.contrato !== "desconhecido" ? result.contrato.slice(0, 20) + (result.contrato.length > 20 ? "..." : "") : null} mono />
                <InfoRow label="Data de lançamento" value={result.dataLancamento} />
                <InfoRow label="Nota de Utilidade" value={`${result.notaUtilidade}/10`} />
                <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
                  {result.website !== "desconhecido" && (
                    <a href={result.website} target="_blank" rel="noopener noreferrer"
                      style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "11px", color: BLUE, textDecoration: "none" }}>
                      <Globe size={11} /> Site Oficial <ExternalLink size={10} />
                    </a>
                  )}
                  {result.whitepaper !== "desconhecido" && (
                    <a href={result.whitepaper} target="_blank" rel="noopener noreferrer"
                      style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "11px", color: BLUE, textDecoration: "none" }}>
                      <FileText size={11} /> Whitepaper <ExternalLink size={10} />
                    </a>
                  )}
                </div>
              </Section>
            </div>
          </div>

          {/* Conclusão */}
          <div style={{ background: `${nivelCol}08`, border: `1px solid ${nivelCol}30`, borderRadius: "10px", padding: "16px", marginTop: "4px" }}>
            <p style={{ margin: "0 0 6px", fontSize: "10px", fontWeight: 700, color: nivelCol, textTransform: "uppercase" }}>📊 Conclusão Final da Análise</p>
            <p style={{ margin: 0, fontSize: "13px", color: TEXT, lineHeight: 1.7 }}>{result.conclusao}</p>
            <p style={{ margin: "12px 0 0", fontSize: "10px", color: MUTED }}>
              Análise baseada em dados de CoinGecko e DexScreener em {new Date(result.timestamp).toLocaleString("pt-BR")}. Não constitui conselho financeiro. DYOR.
            </p>
          </div>
        </div>
      )}

      {/* Empty state */}
      {!result && !isLoading && !error && (
        <div style={{ textAlign: "center", padding: "60px 20px", color: MUTED }}>
          <Activity size={40} style={{ marginBottom: "16px", opacity: 0.3 }} />
          <h3 style={{ margin: "0 0 8px", fontSize: "16px", color: "#444c56" }}>Pronto para analisar</h3>
          <p style={{ margin: 0, fontSize: "13px" }}>
            Digite o símbolo ou nome de qualquer criptomoeda listada no mercado.
            <br />Dados reais de CoinGecko e DexScreener. Zero invenção.
          </p>
        </div>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        input::placeholder { color: #444c56; }
      `}</style>
    </div>
  );
}
