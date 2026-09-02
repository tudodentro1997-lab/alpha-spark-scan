import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatAssetPrice } from "@/lib/price-format";

export type AnalysisStatus = "NO_TRADE" | "SETUP_FORMING" | "TRADE_VALIDATED";

type ScenarioQuality = "STRONG" | "MEDIUM" | "WEAK" | "INVALID" | string;

type ValidationMapScenario = {
  enabled?: boolean;
  scenarioQuality?: ScenarioQuality;
  title?: string;
  activationCondition?: string;
  confirmationRules?: string[];
  reasons?: string[];
  warnings?: string[];
  rejectedBecause?: string[];
  invalidationCondition?: string;
  stopLoss?: number | null;
  targets?: { tp1?: number | null; tp2?: number | null; tp3?: number | null } | null;
  riskReward?: { tp1?: number | null; tp2?: number | null; tp3?: number | null } | null;
};

type ValidationMap = {
  symbol?: string;
  currentDecision?: {
    message?: string;
    mainReason?: string;
    missingConfirmations?: string[];
  };
  longScenario?: ValidationMapScenario | null;
  shortScenario?: ValidationMapScenario | null;
  marketContext?: {
    trend1D?: string;
    trend4H?: string;
    trend1H?: string;
    volumeState?: string;
    volatilityState?: string;
    structureQuality?: string;
    notes?: string[];
  };
};

export interface ValidationMapCardProps {
  validationMap: ValidationMap | null;
  analysisStatus: AnalysisStatus;
  fallbackMessage?: string;
  className?: string;
}

export const FORBIDDEN_VALIDATION_MAP_TERMS = [
  "vai subir",
  "vai cair",
  "compra garantida",
  "venda garantida",
  "lucro certo",
  "alvo garantido",
  "sinal infalível",
  "sinal infalivel",
  "certeza",
];

function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
}

export function collectAllDisplayStrings(validationMap: ValidationMap | null | undefined): string[] {
  if (!validationMap) return [];

  const scenarios = [validationMap.longScenario, validationMap.shortScenario].filter(Boolean) as ValidationMapScenario[];

  return [
    validationMap.currentDecision?.message,
    validationMap.currentDecision?.mainReason,
    ...asList(validationMap.currentDecision?.missingConfirmations),
    ...scenarios.flatMap((scenario) => [
      scenario.title,
      scenario.activationCondition,
      scenario.invalidationCondition,
      ...asList(scenario.reasons),
      ...asList(scenario.warnings),
      ...asList(scenario.confirmationRules),
      ...asList(scenario.rejectedBecause),
    ]),
    ...asList(validationMap.marketContext?.notes),
  ].filter((text): text is string => typeof text === "string" && text.trim().length > 0);
}

export function assertNoAbsoluteLanguage(validationMap: ValidationMap | null | undefined) {
  const violations = collectAllDisplayStrings(validationMap).filter((text) => {
    const normalized = text.toLowerCase();
    return FORBIDDEN_VALIDATION_MAP_TERMS.some((term) => normalized.includes(term));
  });

  if (violations.length > 0) {
    throw new Error(`Linguagem absoluta detectada no Mapa de Validacao: ${JSON.stringify(violations)}`);
  }
}

function isValidScenario(scenario: ValidationMapScenario | null | undefined) {
  return Boolean(scenario?.enabled && String(scenario.scenarioQuality || "").toUpperCase() !== "INVALID");
}

function StatusBadge({ children, tone = "neutral" }: { children: string; tone?: "neutral" | "warning" | "success" }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em]",
        tone === "warning" && "border-amber-300/25 bg-amber-300/10 text-amber-200",
        tone === "success" && "border-emerald-300/25 bg-emerald-300/10 text-emerald-200",
        tone === "neutral" && "border-white/10 bg-white/[0.04] text-white/55",
      )}
    >
      {children}
    </span>
  );
}

function QualityBadge({ quality }: { quality?: ScenarioQuality }) {
  const normalized = String(quality || "").toUpperCase();
  const label = normalized === "STRONG" ? "Forte" : normalized === "MEDIUM" ? "Medio" : normalized === "WEAK" ? "Fraco" : "Indefinido";

  return (
    <span
      className={cn(
        "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em]",
        normalized === "STRONG" && "border-emerald-300/30 bg-emerald-300/10 text-emerald-200",
        normalized === "MEDIUM" && "border-sky-300/25 bg-sky-300/10 text-sky-200",
        normalized === "WEAK" && "border-amber-300/25 bg-amber-300/10 text-amber-200",
        !["STRONG", "MEDIUM", "WEAK"].includes(normalized) && "border-white/10 bg-white/[0.04] text-white/50",
      )}
    >
      {label}
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
      <p className="mb-2 text-[10px] font-black uppercase tracking-[0.18em] text-white/45">{title}</p>
      {children}
    </section>
  );
}

function TargetSummary({ scenario }: { scenario: ValidationMapScenario }) {
  const targetRows = [
    ["TP1", scenario.targets?.tp1, scenario.riskReward?.tp1],
    ["TP2", scenario.targets?.tp2, scenario.riskReward?.tp2],
    ["TP3", scenario.targets?.tp3, scenario.riskReward?.tp3],
  ].filter(([, price]) => Number.isFinite(Number(price)));

  if (!scenario.stopLoss && targetRows.length === 0) return null;

  return (
    <div className="grid gap-2 rounded-xl border border-white/[0.06] bg-black/20 p-3 text-xs md:grid-cols-4">
      {Number.isFinite(Number(scenario.stopLoss)) && (
        <div>
          <p className="text-[9px] font-black uppercase tracking-widest text-red-200/80">Stop</p>
          <p className="mt-1 font-bold text-white">{formatAssetPrice(Number(scenario.stopLoss))}</p>
        </div>
      )}
      {targetRows.map(([label, price, rr]) => (
        <div key={label}>
          <p className="text-[9px] font-black uppercase tracking-widest text-emerald-200/80">{label}</p>
          <p className="mt-1 font-bold text-white">{formatAssetPrice(Number(price))}</p>
          {Number.isFinite(Number(rr)) && <p className="mt-0.5 text-[10px] text-white/40">RR {Number(rr).toFixed(2)}</p>}
        </div>
      ))}
    </div>
  );
}

function TextList({ items, icon: Icon, tone }: { items: string[]; icon: typeof Info; tone: "info" | "warning" | "danger" }) {
  if (!items.length) return null;
  return (
    <ul className="space-y-1.5">
      {items.map((item, index) => (
        <li key={`${item}-${index}`} className="flex gap-2 text-xs leading-relaxed text-white/62">
          <Icon
            size={14}
            className={cn(
              "mt-0.5 shrink-0",
              tone === "info" && "text-sky-200/80",
              tone === "warning" && "text-amber-200/80",
              tone === "danger" && "text-red-200/80",
            )}
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function ScenarioBlock({ scenario, direction }: { scenario: ValidationMapScenario; direction: "LONG" | "SHORT" }) {
  const isWeak = String(scenario.scenarioQuality || "").toUpperCase() === "WEAK";
  const accent = direction === "LONG" ? "emerald" : "red";

  return (
    <section
      className={cn(
        "rounded-2xl border p-4",
        accent === "emerald" && "border-emerald-300/18 bg-emerald-300/[0.045]",
        accent === "red" && "border-red-300/18 bg-red-300/[0.045]",
      )}
    >
      <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div>
          <p className={cn("text-[10px] font-black uppercase tracking-[0.18em]", accent === "emerald" ? "text-emerald-200" : "text-red-200")}>
            Cenario {direction}
          </p>
          {scenario.title && <h4 className="mt-1 text-base font-black tracking-tight text-white">{scenario.title}</h4>}
        </div>
        <QualityBadge quality={scenario.scenarioQuality} />
      </div>

      {scenario.activationCondition && <p className="text-sm font-semibold leading-relaxed text-white/78">{scenario.activationCondition}</p>}

      <div className="mt-4 grid gap-4">
        <TextList items={asList(scenario.confirmationRules)} icon={CheckCircle2} tone="info" />
        {!isWeak && <TargetSummary scenario={scenario} />}
        <TextList items={asList(scenario.warnings)} icon={AlertTriangle} tone="warning" />
        {scenario.invalidationCondition && (
          <div className="rounded-xl border border-red-300/12 bg-red-300/[0.04] p-3 text-xs leading-relaxed text-white/58">
            <p className="mb-1 text-[9px] font-black uppercase tracking-widest text-red-200/80">Invalida se</p>
            {scenario.invalidationCondition}
          </div>
        )}
      </div>
    </section>
  );
}

function RejectedReasons({ validationMap }: { validationMap: ValidationMap }) {
  const rejected = [
    ...asList(validationMap.longScenario?.rejectedBecause).map((reason) => `LONG: ${reason}`),
    ...asList(validationMap.shortScenario?.rejectedBecause).map((reason) => `SHORT: ${reason}`),
  ];

  if (!rejected.length) return null;
  return (
    <Section title="Cenarios rejeitados">
      <TextList items={rejected} icon={ShieldAlert} tone="danger" />
    </Section>
  );
}

function ContextFooter({ marketContext }: { marketContext?: ValidationMap["marketContext"] }) {
  if (!marketContext) return null;

  const contextItems = [
    ["1D", marketContext.trend1D],
    ["4H", marketContext.trend4H],
    ["1H", marketContext.trend1H],
    ["Volume", marketContext.volumeState],
    ["Volatilidade", marketContext.volatilityState],
    ["Estrutura", marketContext.structureQuality],
  ].filter(([, value]) => Boolean(value));

  if (!contextItems.length && !asList(marketContext.notes).length) return null;

  return (
    <footer className="rounded-2xl border border-white/[0.06] bg-black/20 p-4">
      {contextItems.length > 0 && (
        <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-3">
          {contextItems.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-white/[0.05] bg-white/[0.025] p-2">
              <p className="text-[9px] font-black uppercase tracking-widest text-white/35">{label}</p>
              <p className="mt-1 font-bold text-white/72">{value}</p>
            </div>
          ))}
        </div>
      )}
      <TextList items={asList(marketContext.notes)} icon={Info} tone="info" />
    </footer>
  );
}

function NoTradeCard({ message }: { message?: string }) {
  return (
    <Card className="overflow-hidden border-white/[0.08] bg-[#050609]/98">
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <CardTitle className="text-lg font-black tracking-[-0.03em] text-white">Mapa de Validacao Andros</CardTitle>
          <StatusBadge>Sem estrutura suficiente</StatusBadge>
        </div>
      </CardHeader>
      <CardContent>
        {message && <p className="text-sm leading-relaxed text-white/62">{message}</p>}
      </CardContent>
    </Card>
  );
}

export function ValidationMapCard({ validationMap, analysisStatus, fallbackMessage, className }: ValidationMapCardProps) {
  if (analysisStatus === "TRADE_VALIDATED") return null;

  if (analysisStatus === "NO_TRADE" || !validationMap) {
    return (
      <div className={className}>
        <NoTradeCard message={fallbackMessage} />
      </div>
    );
  }

  const hasLong = isValidScenario(validationMap.longScenario);
  const hasShort = isValidScenario(validationMap.shortScenario);
  const missingConfirmations = asList(validationMap.currentDecision?.missingConfirmations);

  return (
    <div className={className}>
      <Card className="overflow-hidden border-white/[0.08] bg-[#050609]/98">
        <CardHeader className="pb-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/35">{validationMap.symbol}</p>
              <CardTitle className="mt-1 text-lg font-black tracking-[-0.03em] text-white">Mapa de Validacao Andros</CardTitle>
            </div>
            <StatusBadge tone="warning">Setup em formacao</StatusBadge>
          </div>
        </CardHeader>

        <CardContent className="grid gap-4">
          <Section title="Decisao atual">
            {validationMap.currentDecision?.message && <p className="text-sm font-semibold leading-relaxed text-white/78">{validationMap.currentDecision.message}</p>}
            {validationMap.currentDecision?.mainReason && <p className="mt-2 text-xs leading-relaxed text-white/45">{validationMap.currentDecision.mainReason}</p>}
          </Section>

          {hasLong && hasShort && (
            <div className="rounded-2xl border border-sky-300/18 bg-sky-300/[0.06] p-3 text-xs font-semibold leading-relaxed text-sky-100/80">
              Ativo em zona de decisao - ambos os cenarios sao tecnicamente possiveis.
            </div>
          )}

          {hasLong && validationMap.longScenario && <ScenarioBlock scenario={validationMap.longScenario} direction="LONG" />}
          {hasShort && validationMap.shortScenario && <ScenarioBlock scenario={validationMap.shortScenario} direction="SHORT" />}

          {!hasLong && !hasShort && (
            <Section title="Cenario condicional">
              <p className="text-sm leading-relaxed text-white/58">Nenhum cenario condicional atingiu qualidade minima no momento.</p>
            </Section>
          )}

          <RejectedReasons validationMap={validationMap} />

          {missingConfirmations.length > 0 && (
            <Section title="Confirmacoes faltantes">
              <TextList items={missingConfirmations} icon={CheckCircle2} tone="info" />
            </Section>
          )}

          <ContextFooter marketContext={validationMap.marketContext} />
        </CardContent>
      </Card>
    </div>
  );
}
