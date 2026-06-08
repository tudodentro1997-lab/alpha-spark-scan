import { useMemo, useState } from "react";
import {
  BarChart3,
  Check,
  Compass,
  LineChart,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ObjectiveId = "signals" | "manual" | "hold" | "nexus" | "ico" | "live";
type RiskId = "conservative" | "moderate" | "aggressive";
type MarketId = "spot" | "futures";

type OnboardingResult = {
  tab: string;
  marketType: MarketId;
  scanMode: "safe" | "aggressive";
};

type OnboardingModalProps = {
  open: boolean;
  isAdmin: boolean;
  onClose: () => void;
  onComplete: (result: OnboardingResult) => void;
};

const objectives: Array<{
  id: ObjectiveId;
  title: string;
  description: string;
  tab: string;
  icon: typeof Radar;
}> = [
  {
    id: "signals",
    title: "Encontrar oportunidade agora",
    description: "Abre a varredura grafica e mostra sinais com entrada, stop e alvos.",
    tab: "signals",
    icon: Radar,
  },
  {
    id: "manual",
    title: "Analisar uma moeda",
    description: "Vai para a busca manual para digitar BTC, SOL, PEPE ou qualquer ativo.",
    tab: "signals",
    icon: Search,
  },
  {
    id: "hold",
    title: "Buscar moedas para hold",
    description: "Abre a analise fundamentalista para avaliar projeto, liquidez e risco.",
    tab: "analysis",
    icon: Target,
  },
  {
    id: "nexus",
    title: "Acompanhar Radar Nexus",
    description: "Mostra oportunidades em observacao, scouts e gatilhos ainda pendentes.",
    tab: "nexus",
    icon: ShieldCheck,
  },
  {
    id: "ico",
    title: "Procurar ICO e pre-listagem",
    description: "Abre o scanner de projetos nao lancados ou em fase inicial.",
    tab: "ico",
    icon: Sparkles,
  },
  {
    id: "live",
    title: "Ver grafico profissional",
    description: "Abre o Live Pro para acompanhar candles, indicadores e leitura visual.",
    tab: "live",
    icon: LineChart,
  },
];

const riskProfiles: Array<{
  id: RiskId;
  title: string;
  description: string;
}> = [
  {
    id: "conservative",
    title: "Conservador",
    description: "Mais filtros, menos sinais e foco em setups mais limpos.",
  },
  {
    id: "moderate",
    title: "Moderado",
    description: "Equilibrio entre quantidade de oportunidades e qualidade do sinal.",
  },
  {
    id: "aggressive",
    title: "Agressivo",
    description: "Mais oportunidades, maior risco de ruido e falso rompimento.",
  },
];

export function OnboardingModal({ open, isAdmin, onClose, onComplete }: OnboardingModalProps) {
  const [step, setStep] = useState(0);
  const [objective, setObjective] = useState<ObjectiveId>("signals");
  const [market, setMarket] = useState<MarketId>(isAdmin ? "futures" : "spot");
  const [risk, setRisk] = useState<RiskId>("moderate");

  const selectedObjective = useMemo(
    () => objectives.find((item) => item.id === objective) || objectives[0],
    [objective]
  );

  if (!open) return null;

  const finish = () => {
    onComplete({
      tab: selectedObjective.tab,
      marketType: isAdmin ? market : "spot",
      scanMode: risk === "aggressive" ? "aggressive" : "safe",
    });
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-[#4F46E5]/30 bg-[#090919] shadow-[0_30px_100px_rgba(0,0,0,0.55)]">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#090919]/95 px-5 py-4 backdrop-blur-md">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-[#00D1FF]">Guia rapido</p>
            <h2 className="mt-1 text-xl font-black text-white">Configure seu primeiro uso</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-white/50 hover:bg-white/5 hover:text-white" aria-label="Fechar">
            <X size={18} />
          </button>
        </header>

        <div className="p-4 md:p-6">
          <div className="mb-5 grid grid-cols-3 gap-2">
            {["Objetivo", "Perfil", "Comecar"].map((label, index) => (
              <div key={label} className="rounded-full border border-white/10 bg-white/[0.03] p-1">
                <div className={cn(
                  "rounded-full px-3 py-2 text-center text-[10px] font-black uppercase tracking-widest",
                  step >= index ? "bg-[#4F46E5] text-white" : "text-white/35"
                )}>
                  {label}
                </div>
              </div>
            ))}
          </div>

          {step === 0 && (
            <section>
              <div className="mb-4 flex items-start gap-3">
                <Compass size={20} className="mt-0.5 text-[#00D1FF]" />
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-white">O que voce quer fazer primeiro?</h3>
                  <p className="mt-1 text-xs leading-relaxed text-white/50">O app abre direto no modulo certo. Voce pode trocar depois a qualquer momento.</p>
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {objectives.map((item) => {
                  const Icon = item.icon;
                  const active = objective === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setObjective(item.id)}
                      className={cn(
                        "rounded-xl border p-4 text-left transition",
                        active ? "border-[#00D1FF]/60 bg-[#00D1FF]/10" : "border-white/10 bg-white/[0.025] hover:border-[#4F46E5]/40"
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <div className={cn("rounded-lg border p-2", active ? "border-[#00D1FF]/40 bg-[#00D1FF]/15 text-[#00D1FF]" : "border-white/10 text-white/50")}>
                          <Icon size={18} />
                        </div>
                        <div>
                          <p className="text-sm font-black text-white">{item.title}</p>
                          <p className="mt-1 text-xs leading-relaxed text-white/50">{item.description}</p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {step === 1 && (
            <section>
              <div className="mb-4 flex items-start gap-3">
                <BarChart3 size={20} className="mt-0.5 text-[#00D1FF]" />
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-white">Mercado e nivel de filtro</h3>
                  <p className="mt-1 text-xs leading-relaxed text-white/50">Publico usa spot. Futuros ficam liberados apenas para admin.</p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-[0.8fr_1.2fr]">
                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                  <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-white/45">Mercado</p>
                  <div className="grid gap-2">
                    <ChoiceButton active={market === "spot"} onClick={() => setMarket("spot")} title="Spot" description="Compra de ativo. Publico fica aqui." />
                    <ChoiceButton active={market === "futures"} onClick={() => isAdmin && setMarket("futures")} title="Futures" description={isAdmin ? "Liberado para sua conta admin." : "Bloqueado para usuarios publicos."} disabled={!isAdmin} />
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                  <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-white/45">Perfil de filtro</p>
                  <div className="grid gap-2">
                    {riskProfiles.map((item) => (
                      <ChoiceButton
                        key={item.id}
                        active={risk === item.id}
                        onClick={() => setRisk(item.id)}
                        title={item.title}
                        description={item.description}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="space-y-4">
              <div className="rounded-2xl border border-[#00D1FF]/25 bg-gradient-to-br from-[#00D1FF]/10 to-[#4F46E5]/10 p-5">
                <p className="text-[10px] font-black uppercase tracking-[0.24em] text-[#00D1FF]">Resumo</p>
                <h3 className="mt-2 text-2xl font-black text-white">{selectedObjective.title}</h3>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/60">{selectedObjective.description}</p>
                <div className="mt-4 grid gap-2 text-xs text-white/60 md:grid-cols-3">
                  <InfoPill label="Aba" value={selectedObjective.tab.toUpperCase()} />
                  <InfoPill label="Mercado" value={(isAdmin ? market : "spot").toUpperCase()} />
                  <InfoPill label="Filtro" value={risk === "aggressive" ? "AGRESSIVO" : "SEGURO"} />
                </div>
              </div>

              <div className="rounded-xl border border-amber-400/20 bg-amber-400/8 p-4 text-xs leading-relaxed text-amber-100/75">
                O Alpha Spark entrega leitura, radar, entrada sugerida, stop e alvos. Isso nao e recomendacao financeira. Execucao automatica publica continua em breve.
              </div>
            </section>
          )}

          <footer className="mt-6 flex flex-col-reverse gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <Button variant="ghost" onClick={onClose} className="text-white/45 hover:text-white">
              Pular por enquanto
            </Button>
            <div className="flex gap-2">
              {step > 0 && (
                <Button variant="outline" onClick={() => setStep((prev) => Math.max(0, prev - 1))}>
                  Voltar
                </Button>
              )}
              {step < 2 ? (
                <Button onClick={() => setStep((prev) => Math.min(2, prev + 1))} className="bg-gradient-to-r from-[#4F46E5] to-[#00D1FF] font-black">
                  Continuar
                </Button>
              ) : (
                <Button onClick={finish} className="bg-gradient-to-r from-[#4F46E5] to-[#00D1FF] font-black">
                  <Check size={16} className="mr-2" />
                  Comecar agora
                </Button>
              )}
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}

function ChoiceButton({ active, disabled, onClick, title, description }: { active: boolean; disabled?: boolean; onClick: () => void; title: string; description: string }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded-lg border px-3 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45",
        active ? "border-[#00D1FF]/55 bg-[#00D1FF]/10" : "border-white/10 bg-black/20 hover:border-[#4F46E5]/40"
      )}
    >
      <p className="text-xs font-black text-white">{title}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-white/45">{description}</p>
    </button>
  );
}

function InfoPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-3">
      <p className="text-[9px] font-black uppercase tracking-widest text-white/35">{label}</p>
      <p className="mt-1 font-black text-white">{value}</p>
    </div>
  );
}
