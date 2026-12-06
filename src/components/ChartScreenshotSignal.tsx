import React, { useRef, useState } from "react";
import { ExperimentalPlanDiagnostic } from './ExperimentalPlanDiagnostic';
import {
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Target,
  Trash2,
  Upload
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { analyzeChartScreenshot, type ChartScreenshotAnalysis } from "@/lib/exchange-hub-api";
import { cn } from "@/lib/utils";
import { FeatureCostBadge } from "@/components/FeatureCostBadge";
import { useAuth } from "@/context/AuthContext";
import { getUserFacingChecklistStatus, getUserFacingDecisionReason, getUserFacingErrorMessage, getUserFacingPublicText, getUserFacingSetupLabel } from "@/lib/public-messages";

const TIMEFRAMES = ["5m", "15m", "1h", "4h", "1d"];

const decisionStyle: Record<string, string> = {
  COMPRAR: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300",
  VENDER: "border-red-400/40 bg-red-400/10 text-red-300",
  AGUARDAR: "border-cyan-400/40 bg-cyan-400/10 text-cyan-300",
  EVITAR: "border-amber-400/40 bg-amber-400/10 text-amber-300"
};

const validationTone = (agreement?: string) => {
  const value = String(agreement || "").toUpperCase();
  if (value === "ALINHADO") return "border-emerald-400/25 bg-emerald-400/10 text-emerald-200";
  if (value === "CONFLITO" || value === "DIVERGENTE") return "border-red-400/25 bg-red-400/10 text-red-200";
  if (value === "PARCIAL") return "border-amber-400/25 bg-amber-400/10 text-amber-200";
  return "border-cyan-400/25 bg-cyan-400/10 text-cyan-200";
};

const textFromValue = (value: unknown, fallback = "Nao definido") => {
  if (value === null || value === undefined || value === "") return fallback;
  if (Array.isArray(value)) return value.map(item => textFromValue(item, "")).filter(Boolean).join(" | ") || fallback;
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => `${key}: ${textFromValue(item, "")}`)
      .filter(Boolean)
      .join(" | ") || fallback;
  }
  return String(value);
};

const agreementLabel = (value?: string) => ({
  ALINHADO: "Leitura coerente",
  PARCIAL: "Coerência parcial",
  DIVERGENTE: "Leituras diferentes",
  CONFLITO: "Leituras em conflito",
  NAO_VERIFICADO: "Sem confirmação",
}[String(value || "").toUpperCase()] || "Sem confirmação");

const directionLabel = (value?: string) => ({
  LONG: "Viés comprador",
  SHORT: "Viés vendedor",
  NEUTRAL: "Sem direção predominante",
  NO_TRADE: "Sem entrada validada",
}[String(value || "").toUpperCase()] || "Não definido");

const regimeLabel = (value?: string) => ({
  RANGE: "Mercado lateral",
  SQUEEZE: "Compressão de preço",
  BREAKOUT: "Rompimento em avaliação",
  TRENDING_UP: "Tendência de alta",
  TRENDING_DOWN: "Tendência de baixa",
  REVERSAL: "Possível reversão",
}[String(value || "").toUpperCase()] || getUserFacingDecisionReason(value, "Contexto em avaliação."));

const InfoLine = ({ label, value }: { label: string; value: unknown }) => (
  <div className="rounded-xl border border-white/8 bg-[#080817]/55 p-3">
    <p className="text-[9px] font-black uppercase tracking-[0.18em] text-[#9CA3D4]/70">{label}</p>
    <p className="mt-1 text-xs font-bold leading-relaxed text-white">{textFromValue(value)}</p>
  </div>
);

const ListBlock = ({ title, items }: { title: string; items?: unknown[] }) => {
  const normalized = Array.isArray(items) ? items.filter(Boolean).slice(0, 6) : [];
  if (normalized.length === 0) return null;

  return (
    <div className="rounded-xl border border-[#4F46E5]/15 bg-[#080817]/45 p-3">
      <p className="text-[9px] font-black uppercase tracking-[0.18em] text-[#9CA3D4]/70">{title}</p>
      <div className="mt-2 space-y-1.5">
        {normalized.map((item, index) => (
          <p key={`${title}-${index}`} className="text-xs font-semibold leading-relaxed text-[#DDE4FF]">
            {textFromValue(item)}
          </p>
        ))}
      </div>
    </div>
  );
};

export const ChartScreenshotSignal = () => {
  const { refreshProfile } = useAuth();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const imageRevision = useRef(0);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [symbol, setSymbol] = useState("");
  const [exchange, setExchange] = useState<"" | "binance" | "bybit">("");
  const [market, setMarket] = useState<"" | "spot" | "futures">("");
  const [timeframe, setTimeframe] = useState("1h");
  const [notes, setNotes] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<ChartScreenshotAnalysis | null>(null);

  const handleFile = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Envie uma imagem do gráfico.");
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      toast.error("Print muito pesado. Use uma imagem de até 6 MB.");
      return;
    }

    const revision = ++imageRevision.current;
    const reader = new FileReader();
    reader.onload = () => {
      if (revision !== imageRevision.current) return;
      setImagePreview(String(reader.result || ""));
      setResult(null);
    };
    reader.onerror = () => toast.error("Não consegui ler esse arquivo.");
    reader.readAsDataURL(file);
  };

  const analyze = async () => {
    if (!imagePreview) {
      toast.info("Envie primeiro uma captura do gráfico.");
      return;
    }

    setIsAnalyzing(true);
    setResult(null);
    const revision = imageRevision.current;
    try {
      const analysis = await analyzeChartScreenshot({
        image: imagePreview,
        symbol: symbol.trim(),
        timeframe,
        notes: notes.trim(),
        market: market || undefined,
        exchange: exchange || undefined
      });
      void refreshProfile();
      if (revision !== imageRevision.current) return;
      setResult(analysis);
      if (analysis.available === false) {
        toast.info("Análise visual retornou em modo seguro.");
      } else {
        toast.success("Print analisado com sucesso.");
      }
    } catch (error) {
      if (revision === imageRevision.current) toast.error(getUserFacingErrorMessage(error, "Não foi possível analisar a imagem agora. Tente novamente."));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const decision = result?.decision || "AGUARDAR";

  return (
    <section className="relative group">
      <div className="absolute -inset-px rounded-2xl bg-gradient-to-br from-[#00D1FF]/35 via-transparent to-[#4F46E5]/35 opacity-70 group-hover:opacity-100 transition-opacity pointer-events-none" />
      <div className="relative glass-premium overflow-hidden p-4 md:p-7">
        <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#00D1FF]/30 bg-[#00D1FF]/15">
              <ImageIcon size={17} className="text-[#00D1FF]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[11px] font-black uppercase tracking-[0.18em] text-white md:text-[12px]">
                  Sinal por Print
                </h3>
                <FeatureCostBadge feature="screenshotSignal" />
              </div>
              <p className="mt-0.5 text-[9px] font-bold text-[#9CA3D4]/70 md:text-[10px]">
                Envie uma captura do gráfico para receber uma leitura operacional
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.16em] text-amber-200">
            <AlertTriangle size={12} />
            apoio manual
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDrop={(event) => {
                event.preventDefault();
                handleFile(event.dataTransfer.files?.[0]);
              }}
              onDragOver={(event) => event.preventDefault()}
              className={cn(
                "flex min-h-[220px] w-full flex-col items-center justify-center rounded-2xl border border-dashed border-[#4F46E5]/35 bg-[#080817]/60 p-4 text-center transition-all hover:border-[#00D1FF]/60 hover:bg-[#0A1025]/70",
                imagePreview && "border-solid p-2"
              )}
            >
              {imagePreview ? (
                <img
                  src={imagePreview}
                  alt="Captura do gráfico"
                  className="max-h-[300px] w-full rounded-xl object-contain"
                />
              ) : (
                <>
                  <Upload size={30} className="mb-3 text-[#00D1FF]" />
                  <p className="text-sm font-black text-white">Enviar captura do gráfico</p>
                  <p className="mt-1 max-w-sm text-xs font-medium leading-relaxed text-[#9CA3D4]">
                    Use um print com candles, volume e escala visíveis. Pode arrastar a imagem aqui.
                  </p>
                </>
              )}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => handleFile(event.target.files?.[0])}
            />

            {imagePreview && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  imageRevision.current += 1;
                  setImagePreview(null);
                  setResult(null);
                }}
                className="h-10 w-full rounded-xl border-red-400/20 bg-red-400/10 text-xs font-black uppercase tracking-widest text-red-200 hover:bg-red-400/15"
              >
                <Trash2 size={14} className="mr-2" />
                trocar print
              </Button>
            )}
          </div>

          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-[1fr_auto]">
              <Input
                value={symbol}
                onChange={(event) => { imageRevision.current += 1; setResult(null); setSymbol(event.target.value); }}
                placeholder="Ativo opcional: BTC, SOL, WIF..."
                className="h-12 rounded-xl border-[#4F46E5]/20 bg-[#080817]/60 text-xs font-bold text-white placeholder:text-[#9CA3D4]/45 focus-visible:border-[#00D1FF]/50"
              />
              <div className="grid grid-cols-5 gap-1 rounded-xl border border-[#4F46E5]/15 bg-[#080817]/60 p-1 md:w-[260px]">
                {TIMEFRAMES.map(item => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => { imageRevision.current += 1; setResult(null); setTimeframe(item); }}
                    className={cn(
                      "h-10 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                      timeframe === item
                        ? "bg-gradient-to-br from-[#4F46E5] to-[#00D1FF] text-white shadow-[0_0_16px_rgba(79,70,229,0.35)]"
                        : "text-[#9CA3D4] hover:bg-white/5 hover:text-white"
                    )}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <Textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Opcional: diga o que você quer avaliar. Ex: já subiu muito, quero saber se ainda dá entrada."
              className="min-h-[86px] rounded-xl border-[#4F46E5]/20 bg-[#080817]/60 text-xs font-semibold text-white placeholder:text-[#9CA3D4]/45 focus-visible:border-[#00D1FF]/50"
            />

            <div className="grid grid-cols-2 gap-2">
              <select aria-label="Corretora do print" value={exchange} onChange={event => { imageRevision.current += 1; setResult(null); setExchange(event.target.value as typeof exchange); }} className="h-10 rounded-lg border border-white/15 bg-[#080817] px-2 text-xs text-white">
                <option value="">Corretora nao informada</option><option value="binance">Binance</option><option value="bybit">Bybit</option>
              </select>
              <select aria-label="Mercado do print" value={market} onChange={event => { imageRevision.current += 1; setResult(null); setMarket(event.target.value as typeof market); }} className="h-10 rounded-lg border border-white/15 bg-[#080817] px-2 text-xs text-white">
                <option value="">Mercado nao informado</option><option value="spot">Spot</option><option value="futures">Futuros</option>
              </select>
            </div>

            <Button
              type="button"
              onClick={analyze}
              disabled={isAnalyzing || !imagePreview}
              className="h-12 w-full rounded-xl bg-gradient-to-r from-[#00D1FF] via-[#4F46E5] to-[#7C3AED] text-xs font-black uppercase tracking-[0.18em] text-white shadow-[0_8px_24px_rgba(0,209,255,0.25)] hover:opacity-95"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 size={16} className="mr-2 animate-spin" />
                  analisando print...
                </>
              ) : (
                <>
                  <Sparkles size={16} className="mr-2" />
                  analisar print
                </>
              )}
            </Button>

            {result?.available === false ? (
              <div role="alert" className="space-y-3 rounded-2xl border border-amber-500/30 bg-[#060612]/70 p-4">
                <p className="text-sm font-bold text-white">Não foi possível concluir a análise visual.</p>
                <p className="text-xs text-white/75">Nenhuma direção ou plano foi confirmado. Verifique a imagem e tente novamente.</p>
                <p className="text-xs text-amber-200">Uma nova tentativa pode consumir créditos.</p>
                <Button type="button" onClick={analyze} disabled={isAnalyzing}>
                  Tentar novamente
                </Button>
              </div>
            ) : result ? (
              <div className="space-y-3 rounded-2xl border border-[#4F46E5]/20 bg-[#060612]/70 p-4">
                <ExperimentalPlanDiagnostic value={(result as unknown as { experimentalPlanDiagnostic?: unknown }).experimentalPlanDiagnostic} />
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-[0.22em] text-[#9CA3D4]/70">Decisao do print</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className={cn("rounded-full border px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.16em]", decisionStyle[decision] || decisionStyle.AGUARDAR)}>
                        {decision}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-white">
                        {result.bias}
                      </span>
                    </div>
                  </div>
                  <p className="max-w-44 text-right text-[10px] leading-relaxed text-[#9CA3D4]">
                    Leitura visual auxiliar; não é uma probabilidade de acerto.
                  </p>
                </div>

                <div className="rounded-xl border border-primary/20 bg-primary/10 p-3">
                  <div className="mb-1 flex items-center gap-2 text-primary">
                    <Target size={14} />
                    <p className="text-[9px] font-black uppercase tracking-[0.18em]">Melhor caminho</p>
                  </div>
                  <p className="text-sm font-black leading-relaxed text-white">{result.bestPath}</p>
                </div>

                {result.apiValidation && (
                  <div className={cn("rounded-xl border p-3", validationTone(result.apiValidation.agreement))}>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {result.apiValidation.agreement === "ALINHADO" ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                        <p className="text-[9px] font-black uppercase tracking-[0.18em]">Validacao por candles reais</p>
                      </div>
                      <span className="rounded-full border border-white/10 bg-black/20 px-2 py-1 text-[9px] font-black uppercase tracking-widest">
                        {agreementLabel(result.apiValidation.agreement)}
                      </span>
                    </div>
                    <p className="text-xs font-bold leading-relaxed text-white">{result.apiValidation.summary}</p>
                    <p className="mt-1 text-[11px] font-semibold leading-relaxed text-white/75">{result.apiValidation.recommendation}</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <InfoLine label="Viés dos dados de mercado" value={directionLabel(result.apiValidation.apiDirection)} />
                      <InfoLine label="Contexto dos dados de mercado" value={regimeLabel(result.apiValidation.apiRegime)} />
                    </div>
                    {result.apiValidation.nextTrigger && (
                      <div className="mt-2 rounded-lg border border-white/10 bg-black/20 p-2">
                        <p className="text-[9px] font-black uppercase tracking-[0.16em] text-white/45">O que falta</p>
                        <p className="mt-1 text-[11px] font-bold leading-relaxed text-white">{textFromValue(result.apiValidation.nextTrigger)}</p>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-2">
                  <InfoLine label="Ativo identificado no print" value={result.visibility?.symbolVisible ? result.symbol : 'Nao confirmado no print'} />
                  <InfoLine label="Intervalo identificado" value={result.visibility?.timeframeVisible ? result.timeframe : 'Nao confirmado no print'} />
                  <InfoLine label="Contexto observado" value={regimeLabel(result.regime)} />
                  <InfoLine label="Padrão em avaliação" value={getUserFacingSetupLabel(result.setup, "Sem padrão claro") } />
                  <InfoLine label="Entrada" value={result.entryZone || result.entryStyle} />
                  <InfoLine label="Stop" value={result.stopLoss} />
                  <InfoLine label="Alvos" value={result.takeProfits} />
                  <InfoLine label="Invalida se" value={result.invalidation} />
                </div>

                <ListBlock title="O que falta confirmar" items={result.needsConfirmation} />
                <ListBlock title="Avisos importantes" items={result.warnings} />
                <ListBlock title="Observações do gráfico" items={result.observations} />

                {result.checklist?.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    {result.checklist.slice(0, 6).map((item, index) => (
                      <div key={`${item.label}-${index}`} className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
                        <div className="mb-1 flex items-center gap-1.5 text-[#00D1FF]">
                          <CheckCircle2 size={13} />
                          <span className="text-[9px] font-black uppercase tracking-[0.14em]">{getUserFacingChecklistStatus(item.status)}</span>
                        </div>
                        <p className="text-[11px] font-bold leading-relaxed text-white">{getUserFacingPublicText(item.label, "Ponto de verificação indisponível.")}</p>
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-xs font-semibold leading-relaxed text-[#DDE4FF]">{result.summary}</p>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#4F46E5]/15 bg-[#080817]/45 p-4">
                <p className="text-xs font-bold leading-relaxed text-[#DDE4FF]">
                  Essa leitura nao entra em ordem sozinha. Ela serve para te mostrar se o print parece uma oportunidade real,
                  se esta tarde demais, se falta rompimento/reteste ou se o melhor e ficar fora.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
