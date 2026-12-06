import { AlertTriangle, CheckCircle2, Lock, Minus, Zap } from "lucide-react";
import { formatCurrency } from "@/lib/crypto-data";
import { cn } from "@/lib/utils";
import type { RadarCurrentContext, RadarMemoryContext } from '@/lib/radar-context-types';
import {
  classifyRadarReasons,
  getRadarMovementPresentation,
  getRadarStatusLabel,
  humanizeRadarReason,
} from "@/lib/radar-presentation";

const MAX_VISIBLE_REASONS = 3;

export function formatRadarElapsedTime(value?: string) {
  const timestamp = new Date(value || "").getTime();
  if (!Number.isFinite(timestamp)) return "em horário não disponível";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "há menos de 1 min";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `há ${days} d`;
  return `em ${new Date(timestamp).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`;
}

function ReasonList({ items, tone = "evidence" }: { items: string[]; tone?: "evidence" | "blocker" }) {
  const visible = items.slice(0, MAX_VISIBLE_REASONS);
  const remaining = Math.max(0, items.length - visible.length);
  if (visible.length === 0) return null;

  return (
    <>
      <ul className="mt-2 space-y-1.5 text-xs leading-5 text-white/70">
        {visible.map((reason) => (
          <li key={`${tone}-${reason}`} className="flex items-start gap-2">
            {tone === "evidence" ? (
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#D8BE78]" aria-hidden="true" />
            ) : (
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-200/80" aria-hidden="true" />
            )}
            <span>{humanizeRadarReason(reason)}</span>
          </li>
        ))}
      </ul>
      {remaining > 0 && (
        <p className="mt-2 text-[11px] text-white/42">
          +{remaining} {tone === "evidence" ? "evidência(s)" : "bloqueio(s)"} registrados no histórico completo.
        </p>
      )}
    </>
  );
}

function MovementBadge({
  direction,
  current,
}: {
  direction?: string | null;
  current?: RadarCurrentContext;
}) {
  const movement = getRadarMovementPresentation({
    direction,
    rawPriceChangePct: current?.rawPriceChangePct,
    contextualMovePct: current?.contextualMovePct,
    contextualMovement: current?.contextualMovement,
  });
  const toneClasses = movement.tone === "positive"
    ? "border-[#00FF9C]/20 bg-[#00FF9C]/[0.06] text-[#A7F3D0]"
    : movement.tone === "warning"
      ? "border-amber-300/20 bg-amber-300/[0.06] text-amber-100"
      : "border-white/[0.10] bg-white/[0.035] text-white/65";
  const Icon = movement.icon === "check" ? CheckCircle2 : movement.icon === "warning" ? AlertTriangle : Minus;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40">Movimento desde a detecção</p>
      <span
        className={cn("inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", toneClasses)}
        aria-label={movement.ariaLabel}
      >
        <span aria-hidden="true">{movement.value}</span>
        <Icon size={13} aria-hidden="true" />
      </span>
      <span className={cn("text-xs", movement.tone === "positive" ? "text-[#A7F3D0]" : movement.tone === "warning" ? "text-amber-100/80" : "text-white/50")}>
        {movement.alignmentLabel}
      </span>
    </div>
  );
}

function PriceComparison({ firstPrice, currentPrice, current }: { firstPrice?: number; currentPrice?: number; current?: RadarCurrentContext }) {
  return (
    <div className="mt-4 grid gap-3 border-y border-white/[0.08] py-3 sm:grid-cols-2">
      <div>
        <p className="text-[10px] uppercase tracking-[0.14em] text-white/35">Preço na detecção</p>
        <p className="mt-1 number-mono text-sm font-semibold text-white">{firstPrice ? formatCurrency(firstPrice) : "—"}</p>
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-[0.14em] text-white/35">Preço atual</p>
        <p className="mt-1 number-mono text-sm font-semibold text-white">{currentPrice ? formatCurrency(currentPrice) : "—"}</p>
      </div>
      <div className="sm:col-span-2">
        <MovementBadge direction={current?.direction} current={current} />
      </div>
    </div>
  );
}

export function RadarMemoryCard({
  context,
  onOpenRadar,
  onOpenPricing,
}: {
  context: RadarMemoryContext;
  onOpenRadar?: () => void;
  onOpenPricing?: () => void;
}) {
  if (!context?.available || !context?.found || context.detectedBeforeSearch !== true) return null;

  const detailed = context.visibility?.detailed === true;
  const firstDetection = detailed ? context.firstDetection : context.teaser?.firstDetection;
  const current = detailed ? context.current : context.teaser?.current;
  if (!firstDetection) return null;

  const rawStatus = String(context.status?.raw || "WATCHING").toUpperCase();
  const statusLabel = getRadarStatusLabel(rawStatus);
  const direction = firstDetection.direction ? String(firstDetection.direction).toUpperCase() : null;
  const directionAuthority = String(firstDetection.directionAuthority || "HISTORICAL_UNKNOWN").toUpperCase();
  const directionAuthorityHint = directionAuthority === "RADAR_OBSERVATION"
    ? "Observação direcional do Radar — entrada ainda não estava liberada."
    : directionAuthority === "OFFICIAL_ANALYSIS"
      ? "Direção registrada pelo motor oficial."
      : "Registro histórico — direção não comprova que houve entrada liberada.";
  const reasonModel = classifyRadarReasons({
    reasons: firstDetection.reasons,
    evidence: firstDetection.evidence,
    blockers: firstDetection.blockers,
    // The backend already tells us whether blockers were captured at the
    // original detection. Never reinterpret old reasons as historical blockers
    // when that capture is unavailable.
    inferBlockers: false,
  });
  const evidenceCount = detailed
    ? (Number.isFinite(Number(firstDetection.evidenceCount)) ? Number(firstDetection.evidenceCount) : reasonModel.evidence.length)
    : context.teaser?.evidenceCount;
  const primaryReason = detailed ? reasonModel.evidence[0] : context.teaser?.primaryReason;
  const primaryReasonModel = classifyRadarReasons({ reasons: primaryReason ? [primaryReason] : [], inferBlockers: false });
  const isHistoricalOnly = context.status?.isActive !== true;

  return (
    <section className="relative overflow-hidden rounded-xl border border-[#C7A85F]/20 bg-[#C7A85F]/[0.045] px-4 py-4" aria-label="Memória do Nexus Radar">
      <div className="pointer-events-none absolute -right-12 -top-12 h-28 w-28 rounded-full bg-[#C7A85F]/10 blur-3xl" />
      <div className="relative">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#D8BE78]">
              <Zap size={13} aria-hidden="true" />
              {detailed ? "Andros já estava acompanhando" : "O Andros viu este movimento antes da sua busca"}
            </p>
            <p className="mt-1 max-w-2xl text-sm font-semibold leading-5 text-white">
              Você encontrou esta moeda agora. O Andros começou a acompanhá-la {formatRadarElapsedTime(firstDetection.detectedAt)}.
            </p>
          </div>
          <span className={cn(
            "rounded-full border px-2.5 py-1 text-[10px] font-medium",
            isHistoricalOnly ? "border-white/[0.10] bg-black/20 text-white/55" : "border-[#C7A85F]/25 bg-[#C7A85F]/10 text-[#E9D7A0]"
          )}>
            {statusLabel}
          </span>
        </div>

        <div className="mt-4 grid gap-3 rounded-lg border border-white/[0.08] bg-black/15 p-3 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-white/35">Contexto detectado</p>
            <p className="mt-1 text-sm font-semibold text-white">
              {direction || "Direção não registrada"}{firstDetection.timeframe ? ` • ${String(firstDetection.timeframe).toUpperCase()}` : ""}
            </p>
            <p className="mt-1 text-[11px] leading-4 text-white/45">{directionAuthorityHint}</p>
          </div>
          {isHistoricalOnly && <p className="text-[11px] leading-4 text-white/45 sm:max-w-[190px] sm:text-right">Este registro é histórico e não representa Radar ativo agora.</p>}
        </div>

        <PriceComparison firstPrice={firstDetection.price} currentPrice={current?.price} current={{ ...current, direction }} />

        {!detailed ? (
          <>
            <div className="mt-4 rounded-lg border border-[#C7A85F]/15 bg-black/15 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-white/45">O que chamou a atenção do Andros</p>
              {primaryReason ? (
                <p className="mt-2 flex items-start gap-2 text-xs leading-5 text-white/75">
                  {primaryReasonModel.blockers.length > 0 ? <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-200/80" aria-hidden="true" /> : <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#D8BE78]" aria-hidden="true" />}
                  <span>{humanizeRadarReason(primaryReason)}</span>
                </p>
              ) : (
                <p className="mt-2 text-xs leading-5 text-white/48">A detecção foi registrada, mas nenhuma evidência separada ficou disponível neste histórico.</p>
              )}
              {Number.isFinite(Number(evidenceCount)) && Number(evidenceCount) > 1 && (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-white/45"><Lock size={12} aria-hidden="true" /> +{Number(evidenceCount) - 1} evidências disponíveis no Radar PRO</p>
              )}
            </div>

            <div className="mt-4 border-t border-white/[0.08] pt-3">
              <p className="text-sm font-semibold leading-5 text-white">Você encontrou este ativo agora. O Andros já estava acompanhando antes.</p>
              <p className="mt-2 text-xs leading-5 text-white/55">Na Análise Manual, você escolhe a moeda. No Radar PRO, o Andros procura as moedas para você.</p>
              <ul className="mt-3 grid gap-1.5 text-xs text-white/55 sm:grid-cols-2">
                {[
                  "Histórico completo da oportunidade",
                  "Evolução e confirmações do cenário",
                  "Motivos completos da detecção",
                  "Eventos de invalidação, quando registrados",
                ].map((item) => <li key={item} className="flex items-center gap-2"><Lock size={12} className="text-[#D8BE78]" aria-hidden="true" />{item}</li>)}
              </ul>
              {onOpenPricing && (
                <button type="button" onClick={onOpenPricing} className="mt-4 min-h-11 w-full rounded-lg bg-[#C7A85F] px-4 py-2.5 text-xs font-black uppercase tracking-[0.12em] text-[#050608] transition hover:bg-[#E0C77F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0D99A]">
                  Desbloquear Radar PRO
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-white/45">O que chamou a atenção do Andros</p>
                {reasonModel.evidence.length > 0 ? <ReasonList items={reasonModel.evidence} /> : <p className="mt-2 text-xs leading-5 text-white/45">Nenhuma evidência separada foi persistida nesta detecção.</p>}
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-white/45">O que ainda impedia uma entrada</p>
                {reasonModel.blockers.length > 0 ? <ReasonList items={reasonModel.blockers} tone="blocker" /> : (
                  <p className="mt-2 text-xs leading-5 text-white/45">
                    {firstDetection.blockersAvailable === true ? "Nenhum blocker foi registrado na captura inicial." : "Blockers separados não foram persistidos nesta detecção."}
                  </p>
                )}
              </div>
            </div>

            {context.integrity?.sameDirection === false && (
              <p className="mt-3 rounded-lg border border-amber-200/15 bg-amber-200/[0.04] p-3 text-xs leading-5 text-amber-100/75">A direção atual mudou. Este bloco preserva o histórico anterior e não o apresenta como a oportunidade atual.</p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-3 text-xs text-white/45">
              <span>{firstDetection.source === "NEXUS_RADAR_DETECTION" ? "Registro histórico imutável" : "Contexto inicial registrado"}</span>
              {onOpenRadar && <button type="button" onClick={onOpenRadar} className="min-h-10 rounded-md px-2 font-semibold text-[#D8BE78] hover:text-[#F0D99A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0D99A]">Ver histórico no Radar</button>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
