import { useState } from "react";
import {
  Activity,
  BarChart3,
  ChevronDown,
  Clock3,
  Eye,
  EyeOff,
  Info,
  Lock,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { AutoSignalFeedItem } from "@/lib/exchange-hub-api";
import { formatAssetPrice } from "@/lib/price-format";
import { cn } from "@/lib/utils";

export type SignalPresentationMode = "SIMPLE" | "PRO";

type SignalWithLock = AutoSignalFeedItem & { isLocked?: boolean };

type SignalExperienceProps = {
  signal: SignalWithLock;
  isAdmin: boolean;
  watching?: boolean;
  mode: SignalPresentationMode;
  onAnalyzeAsset?: (symbol: string) => void;
  onUnlock?: (signalId: string) => void;
  onViewNexusDetection?: (detectionId: string, symbol: string) => void;
};

type SignalPresentation = {
  decision: "ENTRAR" | "AGUARDAR" | "EVITAR";
  quality: "Fraca" | "Razoável" | "Boa" | "Excelente";
  risk: "Baixo" | "Médio" | "Alto";
  direction: "LONG" | "SHORT";
  reasons: string[];
  releaseCondition: string;
};

const SIMPLE_TERM_MAP: Array<[RegExp, string]> = [
  [/\bCHOCH\b/gi, "possível mudança de direção"],
  [/\bBOS\b/gi, "confirmação de continuidade"],
  [/\bOBI\b/gi, "pressão no livro de ofertas"],
  [/\bCVD\b/gi, "pressão compradora e vendedora"],
  [/\bfunding\s+elevado/gi, "mercado muito inclinado para um lado"],
  [/\bopen\s+interest/gi, "quantidade de posições abertas"],
  [/\bENTRY_TOO_LATE[^,;.]*/gi, "o preço já se afastou da zona ideal"],
  [/\bWAIT[_\s-]*PULLBACK\b/gi, "aguardar uma correção saudável"],
];

function simpleText(value: unknown, fallback: string) {
  const text = String(value || "").trim();
  if (!text) return fallback;
  return SIMPLE_TERM_MAP.reduce((current, [pattern, replacement]) => current.replace(pattern, replacement), text)
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatLevel(value: number | null | undefined, market: string, fallback = "N/D") {
  if (!Number.isFinite(Number(value)) || Number(value) <= 0) return fallback;
  if (market === "forex") return `$${Number(value).toFixed(5)}`;
  if (market === "stock") return `$${Number(value).toFixed(2)}`;
  return formatAssetPrice(Number(value), { currency: true, empty: fallback });
}

function formatRange(signal: AutoSignalFeedItem) {
  const low = signal.entryLow || signal.entryRange?.low;
  const high = signal.entryHigh || signal.entryRange?.high;
  if (low && high && low !== high) {
    return `${formatLevel(low, signal.market)} – ${formatLevel(high, signal.market)}`;
  }
  return formatLevel(signal.entry, signal.market);
}

function getSignalPresentation(signal: AutoSignalFeedItem, watching: boolean, isAdmin: boolean): SignalPresentation {
  const direction = signal.direction;
  const isReady = !watching && signal.readyToTrade === true && ["ENTRY", "EXECUTABLE"].includes(signal.stage);
  const hasPlan = Number(signal.entry) > 0 && Number(signal.stopLoss) > 0 && Number(signal.takeProfit1) > 0;
  const blocked = signal.executionBlocked === true || Boolean(signal.executionBlockers?.length);
  const decision = watching || !isReady || !hasPlan || blocked
    ? "AGUARDAR"
    : direction === "SHORT" && signal.market === "spot"
      ? "EVITAR"
      : "ENTRAR";
  const score = Number(signal.score || 0);
  const quality = score >= 85 ? "Excelente" : score >= 75 ? "Boa" : score >= 60 ? "Razoável" : "Fraca";
  const rr = Number(signal.riskReward || 0);
  const risk = blocked || !hasPlan || rr < 1 ? "Alto" : rr < 1.5 ? "Médio" : "Baixo";
  const reasons = watching
    ? [
        "O gatilho ainda não foi confirmado.",
        "A zona ideal protege contra entrar depois do movimento.",
        simpleText(signal.reason, "A leitura precisa de mais confirmação.") + ".",
      ]
    : [
        simpleText(signal.reason, isReady ? "O plano passou pela leitura atual." : "O plano ainda precisa de confirmação.") + (String(signal.reason || "").endsWith(".") ? "" : "."),
        blocked ? `Há um bloqueio antes da entrada: ${simpleText(signal.blockedReason, "aguardar nova confirmação")}.` : "A entrada continua dependente da zona planejada.",
        direction === "SHORT" && signal.market === "spot" ? "No Spot, queda significa proteção ou espera, não short automático." : "Confirme o candle fechado antes de agir.",
      ];
  const releaseCondition = decision === "ENTRAR"
    ? "O preço permanecer na zona de entrada e o candle fechado confirmar o plano."
    : decision === "EVITAR"
      ? "O risco de queda desaparecer e uma nova leitura liberar compra no Spot."
      : "O gatilho aparecer dentro da zona, sem perder a invalidação e sem atraso de preço.";

  return {
    decision,
    quality,
    risk,
    direction,
    reasons: reasons.map((reason) => reason.replace(/\.\.$/, ".")).slice(0, 3),
    releaseCondition,
  };
}

function toneForDecision(decision: SignalPresentation["decision"]) {
  if (decision === "ENTRAR") return "border-emerald-300/30 bg-emerald-400/10 text-emerald-200";
  if (decision === "EVITAR") return "border-rose-300/30 bg-rose-400/10 text-rose-200";
  return "border-amber-300/30 bg-amber-400/10 text-amber-200";
}

function toneForRisk(risk: SignalPresentation["risk"]) {
  if (risk === "Baixo") return "text-emerald-200";
  if (risk === "Alto") return "text-rose-200";
  return "text-amber-200";
}

export function SignalDecisionSummary({ signal, watching = false, isAdmin, onAnalyzeAsset, onViewDetails }: Omit<SignalExperienceProps, "mode" | "onUnlock" | "onViewNexusDetection"> & { onViewDetails: () => void }) {
  const presentation = getSignalPresentation(signal, watching, isAdmin);
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-white/45">Sinal Andros</p>
          <h3 className="mt-1 text-2xl font-black tracking-tight text-white">{signal.symbol}</h3>
          <p className="mt-1 text-xs font-semibold text-white/45">{signal.timeframe} · {simpleText(signal.setup, "Setup de mercado")}</p>
        </div>
        <div className={cn("rounded-2xl border px-3 py-2 text-right", toneForDecision(presentation.decision))}>
          <span className="block text-[9px] font-black uppercase tracking-[0.2em] opacity-70">Decisão</span>
          <strong className="mt-0.5 block text-lg font-black">{presentation.decision}</strong>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3">
          <span className="block text-[9px] font-black uppercase tracking-widest text-white/40">Direção</span>
          <strong className={cn("mt-1 block text-sm font-black", presentation.direction === "LONG" ? "text-emerald-200" : "text-rose-200")}>{presentation.direction}</strong>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3">
          <span className="block text-[9px] font-black uppercase tracking-widest text-white/40">Qualidade</span>
          <strong className="mt-1 block text-sm font-black text-white">{presentation.quality}</strong>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3">
          <span className="block text-[9px] font-black uppercase tracking-widest text-white/40">Risco</span>
          <strong className={cn("mt-1 block text-sm font-black", toneForRisk(presentation.risk))}>{presentation.risk}</strong>
        </div>
      </div>

      <SignalActionPlan signal={signal} watching={watching} releaseCondition={presentation.releaseCondition} />
      <SignalChartSimple signal={signal} presentation={presentation} />
      <SignalSimpleReasons reasons={presentation.reasons} />

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={() => onAnalyzeAsset?.(signal.symbol)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-black uppercase tracking-wider text-slate-950 transition active:scale-[0.98] disabled:opacity-50" disabled={!onAnalyzeAsset}>
          <BarChart3 size={15} /> Ver gráfico
        </button>
        <button type="button" onClick={() => onAnalyzeAsset?.(signal.symbol)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-xs font-black uppercase tracking-wider text-white transition hover:bg-white/[0.08] active:scale-[0.98] disabled:opacity-50" disabled={!onAnalyzeAsset}>
          <Info size={15} /> Entender análise
        </button>
      </div>
      <button type="button" onClick={onViewDetails} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-cyan-300/20 bg-cyan-300/[0.06] px-4 text-xs font-black uppercase tracking-wider text-cyan-100 transition hover:bg-cyan-300/10 active:scale-[0.99]">
        <Sparkles size={15} /> Ver detalhes técnicos
      </button>
    </div>
  );
}

export function SignalSimpleReasons({ reasons }: { reasons: string[] }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-4" aria-label="Motivos da decisão">
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/45">Por que esta decisão?</p>
      <ul className="mt-3 space-y-2">
        {reasons.slice(0, 3).map((reason, index) => (
          <li key={`${reason}-${index}`} className="flex items-start gap-2.5 text-sm leading-5 text-white/75">
            <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-black text-white/70">{index + 1}</span>
            <span>{reason}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SignalActionPlan({ signal, watching, releaseCondition }: { signal: AutoSignalFeedItem; watching: boolean; releaseCondition: string }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-[#080b12] p-4" aria-label="Plano de ação">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Level label={watching ? "Zona planejada" : "Entrada"} value={formatRange(signal)} tone="text-sky-200" />
        <Level label="Stop" value={formatLevel(signal.stopLoss, signal.market)} tone="text-rose-200" />
        <Level label="Alvo principal" value={formatLevel(signal.takeProfit1, signal.market)} tone="text-emerald-200" />
        <Level label="Validade" value="Próximo ciclo" tone="text-amber-200" />
      </div>
      <div className="mt-4 rounded-xl border border-amber-300/15 bg-amber-300/[0.05] p-3">
        <p className="text-[9px] font-black uppercase tracking-[0.18em] text-amber-100/70">O que precisa acontecer</p>
        <p className="mt-1 text-xs leading-5 text-white/70">{releaseCondition}</p>
      </div>
    </section>
  );
}

function Level({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="min-w-0">
      <span className="block truncate text-[9px] font-black uppercase tracking-widest text-white/40">{label}</span>
      <strong className={cn("mt-1 block truncate text-[13px] font-black tabular-nums", tone)}>{value}</strong>
    </div>
  );
}

export function SignalChartSimple({ signal, presentation }: { signal: AutoSignalFeedItem; presentation: SignalPresentation }) {
  const stop = Number(signal.stopLoss) || 0;
  const entry = Number(signal.entry) || 0;
  const target = Number(signal.takeProfit1) || 0;
  const values = [stop, entry, target].filter((value) => value > 0);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);
  const position = (value: number) => `${Math.max(4, Math.min(96, ((value - min) / Math.max(1, max - min)) * 100))}%`;
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4" aria-label="Gráfico simples do sinal">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/45">Mapa rápido do preço</p>
        <span className={cn("inline-flex items-center gap-1 text-[10px] font-black uppercase", presentation.direction === "LONG" ? "text-emerald-200" : "text-rose-200")}>
          {presentation.direction === "LONG" ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {presentation.direction}
        </span>
      </div>
      <div className="relative mt-8 h-10">
        <div className="absolute left-0 right-0 top-3 h-1 rounded-full bg-gradient-to-r from-rose-400/70 via-sky-300/80 to-emerald-400/70" />
        <Marker label="Stop" value={stop} position={position(stop)} tone="bg-rose-300" />
        <Marker label="Entrada" value={entry} position={position(entry)} tone="bg-sky-200" />
        <Marker label="Alvo" value={target} position={position(target)} tone="bg-emerald-300" />
      </div>
    </section>
  );
}

function Marker({ label, value, position, tone }: { label: string; value: number; position: string; tone: string }) {
  return (
    <div className="absolute top-0 -translate-x-1/2" style={{ left: position }}>
      <span className={cn("mx-auto block h-3 w-3 rounded-full border-2 border-[#050609]", tone)} />
      <span className="mt-2 block whitespace-nowrap text-center text-[9px] font-black text-white/65">{label}</span>
      <span className="mt-0.5 block whitespace-nowrap text-center text-[9px] tabular-nums text-white/40">{formatLevel(value, "spot")}</span>
    </div>
  );
}

export function SignalTechnicalDetails({ signal, isAdmin, onViewNexusDetection }: { signal: AutoSignalFeedItem; isAdmin: boolean; onViewNexusDetection?: (detectionId: string, symbol: string) => void }) {
  return (
    <div className="space-y-3">
      <SignalChartPro signal={signal} />
      <SignalTimeline signal={signal} />
      <details open className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-xs font-black uppercase tracking-widest text-white/75">
          Evidências técnicas <ChevronDown size={15} />
        </summary>
        <div className="mt-3 grid gap-2 text-xs text-white/65 sm:grid-cols-2">
          <Technical label="Timeframe" value={signal.timeframe} />
          <Technical label="Estágio" value={signal.stage} />
          <Technical label="Score" value={`${signal.score}/100`} />
          <Technical label="Qualidade do plano" value={signal.signalTierLabel || signal.signalTier || "N/D"} />
          <Technical label="R:R no alvo 1" value={signal.riskReward ? `1:${signal.riskReward.toFixed(2)}` : "N/D"} />
          <Technical label="Bloqueadores" value={signal.executionBlockers?.join(", ") || "Nenhum informado"} />
        </div>
      </details>
      <details className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-xs font-black uppercase tracking-widest text-white/75">
          Por dentro da leitura <ChevronDown size={15} />
        </summary>
        <div className="mt-3 space-y-3 text-xs leading-5 text-white/65">
          <p><strong className="text-white/85">Motivo bruto:</strong> {signal.reason || "N/D"}</p>
          <p><strong className="text-white/85">Invalidação:</strong> {signal.invalidation || "N/D"}</p>
          <p><strong className="text-white/85">Derivativos e fluxo:</strong> aparecem quando o backend fornece o snapshot; ausência não é convertida em zero.</p>
          {signal.nexusMatch?.matched && onViewNexusDetection && (
            <button type="button" onClick={() => onViewNexusDetection(signal.nexusMatch!.nexusDetectionId, signal.symbol)} className="min-h-11 text-left font-black text-cyan-200 underline underline-offset-4">Abrir evidência original do Radar</button>
          )}
          {!isAdmin && signal.direction === "SHORT" && signal.market === "spot" && <p className="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-3 text-amber-100">Spot público não executa short. Esta leitura representa proteção, saída ou espera.</p>}
        </div>
      </details>
    </div>
  );
}

function Technical({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-white/10 bg-black/20 p-3"><span className="block text-[9px] font-black uppercase tracking-widest text-white/35">{label}</span><strong className="mt-1 block break-words text-white/80">{value}</strong></div>;
}

export function SignalTimeline({ signal }: { signal: AutoSignalFeedItem }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-4" aria-label="Histórico da decisão">
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/45">Histórico da decisão</p>
      <div className="mt-3 grid grid-cols-3 gap-2 text-[10px] text-white/60">
        <span>Detectado<strong className="mt-1 block text-white/80">{formatTime(signal.detectedAt)}</strong></span>
        <span>Publicado<strong className="mt-1 block text-white/80">{formatTime(signal.publishedAt)}</strong></span>
        <span>Atualizado<strong className="mt-1 block text-white/80">{formatTime(signal.lastSeenAt)}</strong></span>
      </div>
    </section>
  );
}

function formatTime(value?: string | null) {
  if (!value) return "N/D";
  return new Date(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function SignalChartPro({ signal }: { signal: AutoSignalFeedItem }) {
  return (
    <section className="rounded-2xl border border-cyan-300/15 bg-gradient-to-br from-cyan-300/[0.07] to-white/[0.02] p-4" aria-label="Gráfico Pro">
      <div className="flex items-center justify-between gap-3">
        <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-100/65">Gráfico Pro</p><p className="mt-1 text-xs text-white/55">Camadas técnicas continuam disponíveis na análise completa.</p></div>
        <BarChart3 className="text-cyan-200" size={22} />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[10px] font-black uppercase tracking-widest text-white/55"><span className="rounded-xl border border-white/10 bg-black/15 p-3">Preço</span><span className="rounded-xl border border-white/10 bg-black/15 p-3">Entrada</span><span className="rounded-xl border border-white/10 bg-black/15 p-3">Stop / alvo</span></div>
      <p className="mt-3 text-[10px] text-white/45">Ativo {signal.symbol} · {signal.timeframe}. Abra “Ver gráfico” para candles, timeframes, indicadores e fluxo.</p>
    </section>
  );
}

export function AndrosSignalCard({ signal, isAdmin, watching = false, mode, onAnalyzeAsset, onUnlock, onViewNexusDetection }: SignalExperienceProps) {
  const [showTechnical, setShowTechnical] = useState(mode === "PRO");
  const [unlocking, setUnlocking] = useState(false);
  const presentation = getSignalPresentation(signal, watching, isAdmin);

  if (signal.isLocked) {
    return (
      <article className="relative overflow-hidden rounded-3xl border border-amber-300/20 bg-[#080b12] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.28)]">
        <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-200/70">Sinal protegido</p><h3 className="mt-1 text-2xl font-black text-white">{signal.symbol}</h3></div><Lock className="text-amber-200" size={20} /></div>
        <p className="mt-5 text-sm leading-6 text-white/65">Libere o sinal para consultar entrada, stop, alvo e evidências completas.</p>
        <button type="button" disabled={unlocking} onClick={async () => { if (!onUnlock) return; setUnlocking(true); try { await onUnlock(signal.id); } finally { setUnlocking(false); } }} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-200 px-4 text-xs font-black uppercase tracking-wider text-slate-950 disabled:opacity-60">{unlocking ? <Activity className="animate-spin" size={16} /> : <Sparkles size={16} />} Liberar sinal</button>
      </article>
    );
  }

  return (
    <article className={cn("relative overflow-hidden rounded-3xl border bg-[#080b12]/95 p-4 shadow-[0_18px_45px_rgba(0,0,0,0.28)] sm:p-5", presentation.decision === "ENTRAR" ? "border-emerald-300/20" : presentation.decision === "EVITAR" ? "border-rose-300/20" : "border-amber-300/20")}>
      <div className={cn("absolute inset-y-0 left-0 w-1", presentation.decision === "ENTRAR" ? "bg-emerald-300" : presentation.decision === "EVITAR" ? "bg-rose-300" : "bg-amber-300")} />
      {showTechnical ? <>
        <div className="mb-4 flex items-center justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-100/60">Modo Pro</p><h3 className="mt-1 text-xl font-black text-white">{signal.symbol}</h3></div><button type="button" onClick={() => setShowTechnical(false)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 px-3 text-[10px] font-black uppercase tracking-wider text-white/70"><EyeOff size={14} /> Resumo</button></div>
        <SignalDecisionSummary signal={signal} watching={watching} isAdmin={isAdmin} onAnalyzeAsset={onAnalyzeAsset} onViewDetails={() => setShowTechnical(false)} />
        <div className="mt-4 border-t border-white/10 pt-4"><SignalTechnicalDetails signal={signal} isAdmin={isAdmin} onViewNexusDetection={onViewNexusDetection} /></div>
      </> : <>
        <SignalDecisionSummary signal={signal} watching={watching} isAdmin={isAdmin} onAnalyzeAsset={onAnalyzeAsset} onViewDetails={() => setShowTechnical(true)} />
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/10 pt-3 text-[10px] text-white/40"><span className="inline-flex items-center gap-1.5"><Clock3 size={13} /> Válido até o próximo ciclo</span><span className="inline-flex items-center gap-1.5"><Eye size={13} /> Simples</span></div>
      </>}
    </article>
  );
}
