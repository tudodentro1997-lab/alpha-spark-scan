import React, { useEffect, useState, useTransition } from "react";
import { 
  Lock, Sparkles, Loader2, TrendingUp, TrendingDown, 
  AlertTriangle, ShieldCheck, Flame, Info, CheckCircle2, X
} from "lucide-react";
import { authApi } from "@/lib/auth-api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { WhaleRadarFeed } from "@/components/WhaleRadarFeed";
import { getUserFacingErrorMessage, getUserFacingPublicText, getUserFacingSetupLabel, getUserFacingStageLabel } from "@/lib/public-messages";

export interface Opportunity {
  id: string;
  market: string;
  direction: 'BUY' | 'SELL';
  source: 'AUTO_SIGNALS' | 'NEXUS_RADAR';
  title: 'Sinal Detectado' | 'Pré-Movimento Detectado' | 'Ativo em observação';
  signalType: 'CONFIRMED' | 'PRE_MOVEMENT' | 'RADAR_WATCH';
  strength: number;
  status: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  costCredits: number;
  timeframe: string;
  createdAt: string;
  isUnlocked?: boolean;

  // Unlocked details
  entry?: number;
  stopLoss?: number;
  takeProfits?: number[];
  aiReason?: string;
  indicators?: string[];
}

export function OverviewOpportunities() {
  const { user, refreshProfile, isAuthenticated } = useAuth();
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(false);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  
  // Selected opportunity for detail modal
  const [selectedOpportunity, setSelectedOpportunity] = useState<Opportunity | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  const loadOpportunities = async (showSkeleton = true) => {
    if (!isAuthenticated) return;
    if (showSkeleton) setLoading(true);
    try {
      const data = await authApi.fetchOpportunities();
      setOpportunities(data);
    } catch (err: unknown) {
      console.error("Erro ao buscar oportunidades:", err);
    } finally {
      if (showSkeleton) setLoading(false);
    }
  };

  useEffect(() => {
    loadOpportunities(true);
    // Poll every 60 seconds
    const interval = setInterval(() => loadOpportunities(false), 60_000);
    return () => clearInterval(interval);
  }, [isAuthenticated]);

  const handleUnlock = async (op: Opportunity) => {
    if (unlockingId) return; // avoid double click
    
    // Check if user has sufficient credits
    const balance = user?.creditBalance ?? 0;
    if (balance < op.costCredits && !user?.isAdmin) {
      toast.error("Créditos insuficientes para liberar esta oportunidade.");
      return;
    }

    setUnlockingId(op.id);
    try {
      await authApi.unlockOpportunity(op.id);
      toast.success("Oportunidade liberada com sucesso! 🔓");
      
      // Update profile credits balance
      await refreshProfile();
      
      // Reload opportunities from backend (this will return the unlocked details)
      const data = await authApi.fetchOpportunities();
      setOpportunities(data);

      // Open detail modal with unlocked details
      const unlockedOp = data.find((o: Opportunity) => o.id === op.id);
      if (unlockedOp) {
        setSelectedOpportunity(unlockedOp);
        setIsDetailOpen(true);
      }
    } catch (err: unknown) {
      toast.error(getUserFacingErrorMessage(err, "Não foi possível liberar esta oportunidade. Confira seu saldo e tente novamente."));
    } finally {
      setUnlockingId(null);
    }
  };

  const handleOpenDetail = (op: Opportunity) => {
    setSelectedOpportunity(op);
    setIsDetailOpen(true);
  };

  if (!isAuthenticated) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <div>
          <h4 className="text-xs font-black uppercase tracking-widest text-white/50 flex items-center gap-1.5">
            <Flame size={12} className="text-primary animate-pulse" />
            Oportunidades do Sistema
          </h4>
        </div>
      </div>

      <WhaleRadarFeed limit={1} compact />

      {loading ? (
        <div className="rounded-2xl border border-white/5 bg-white/[0.01] p-6 text-center">
          <Loader2 size={24} className="animate-spin text-white/40 mx-auto" />
          <p className="mt-2 text-xs text-white/40 font-bold">Buscando varreduras de mercado...</p>
        </div>
      ) : opportunities.length === 0 ? (
        <div className="rounded-2xl border border-white/5 bg-white/[0.01] p-5 text-center">
          <p className="text-xs text-white/45 font-medium leading-relaxed m-0">
            Nenhuma oportunidade relevante encontrada no momento.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {opportunities.map((op) => {
            const isRadar = op.source === "NEXUS_RADAR";
            const isUnlocked = op.isUnlocked;
            const statusLabel = isRadar
              ? getUserFacingStageLabel(op.status, "Em observação")
              : getUserFacingSetupLabel(op.status, "Critérios técnicos em avaliação");

            return (
              <article 
                key={op.id}
                className={`relative overflow-hidden rounded-2xl border transition-all duration-300 bg-[#080B12]/80 backdrop-blur-md p-4 shadow-[0_8px_30px_rgba(0,0,0,0.4)] ${
                  isRadar 
                    ? "border-cyan-500/15 hover:border-cyan-500/30" 
                    : "border-purple-500/15 hover:border-purple-500/30"
                }`}
              >
                {/* Left accent bar */}
                <div className={`absolute inset-y-0 left-0 w-1 ${
                  isRadar ? "bg-gradient-to-b from-cyan-400 to-blue-500" : "bg-gradient-to-b from-purple-500 to-indigo-500"
                }`} />

                {/* Header */}
                <div className="flex items-start justify-between gap-3 pl-1">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-black text-white tracking-tight">
                        {op.market.includes(":") ? op.market.split(":")[0] : op.market}
                      </h4>
                      <span className={`rounded-full border px-2 py-0.5 text-[8px] font-black uppercase tracking-wider ${
                        isRadar 
                          ? "border-cyan-500/20 bg-cyan-500/10 text-cyan-300" 
                          : "border-purple-500/20 bg-purple-500/10 text-purple-300"
                      }`}>
                        {isRadar ? "Nexus Radar" : "Sinais Automáticos"}
                      </span>
                      {isRadar && (
                        <span className="rounded-full border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-[8px] font-black uppercase tracking-wider text-rose-400">
                          Risco Alto
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[10px] font-bold text-white/45">
                      Período do gráfico: {op.timeframe}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[9px] font-black uppercase ${
                      op.direction === "BUY"
                        ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300"
                        : "border-rose-500/20 bg-rose-500/10 text-rose-300"
                    }`}>
                      {op.direction === "BUY" ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                      {op.direction === "BUY" ? "Compra" : "Venda"}
                    </span>
                  </div>
                </div>

                {/* Content */}
                <div className="mt-3.5 pl-1 space-y-3">
                  <div className="flex items-center justify-between text-xs border-b border-white/5 pb-2">
                    <span className="text-white/40 font-medium">Status</span>
                    <span className="text-white font-bold">{statusLabel}</span>
                  </div>

                  {isUnlocked ? (
                    <div className="pt-1 flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleOpenDetail(op)}
                        className="w-full bg-white/5 border border-white/10 hover:bg-white/10 text-white font-bold text-xs uppercase tracking-wider h-9 rounded-xl transition-all"
                      >
                        Visualizar Detalhes 🔓
                      </Button>
                    </div>
                  ) : (
                    <div className="pt-2 space-y-3">
                      <Button
                        type="button"
                        disabled={unlockingId !== null}
                        onClick={() => handleUnlock(op)}
                        className={`w-full font-black text-white text-xs uppercase tracking-wider h-10 rounded-xl transition-all ${
                          isRadar 
                            ? "bg-gradient-to-r from-cyan-500 to-blue-600 hover:opacity-90 shadow-[0_4px_15px_rgba(6,182,212,0.2)]" 
                            : "bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-90 shadow-[0_4px_15px_rgba(147,51,234,0.2)]"
                        }`}
                      >
                        {unlockingId === op.id ? (
                          <Loader2 size={13} className="animate-spin mr-1.5" />
                        ) : (
                          <Lock size={12} className="mr-1.5" />
                        )}
                        {isRadar 
                          ? `Liberar pré-movimento — ${op.costCredits} créditos` 
                          : `Liberar sinal completo — ${op.costCredits} créditos`
                        }
                      </Button>
                      <p className="text-[10px] leading-relaxed text-white/35 m-0 text-center">
                        {isRadar 
                          ? "Pré-movimentos são detectados antes da confirmação completa do mercado e possuem maior risco."
                          : "Entrada, stop, alvos e justificativa ficam disponíveis após liberar o sinal."
                        }
                      </p>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Opportunity details modal */}
      {selectedOpportunity && (
        <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
          <DialogContent className="w-[calc(100%-24px)] sm:w-full bg-[#0B0F19] border-white/10 text-white max-w-lg rounded-2xl shadow-2xl overflow-hidden p-0 focus:outline-none">
            {/* Header */}
            <div className="flex items-center justify-between p-5 border-b border-white/5 bg-[#0e1422]">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-xl border ${
                  selectedOpportunity.source === "NEXUS_RADAR" 
                    ? "border-cyan-500/20 bg-cyan-500/10 text-cyan-300"
                    : "border-purple-500/20 bg-purple-500/10 text-purple-300"
                }`}>
                  {selectedOpportunity.direction === "BUY" ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                </div>
                <div>
                  <h2 className="text-sm font-black text-white uppercase tracking-widest">{selectedOpportunity.title}</h2>
                  <p className="text-[10px] text-white/40 font-bold mt-0.5">
                    {selectedOpportunity.market} · {selectedOpportunity.source === "NEXUS_RADAR" ? "Nexus Radar" : "Sinais Automáticos"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsDetailOpen(false)}
                className="text-white/40 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-white/5 focus:outline-none"
              >
                <X size={16} />
              </button>
            </div>

            {/* Content */}
            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
              
              {/* Alert Warning Legal Disclaimer */}
              <div className="bg-rose-500/5 border border-rose-500/20 rounded-xl p-3 flex gap-2.5 items-start">
                <AlertTriangle size={15} className="text-rose-400 shrink-0 mt-0.5 animate-pulse" />
                <div>
                  <span className="block text-[9px] font-black text-rose-400 uppercase tracking-wider">Aviso de Risco</span>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-rose-200/80 m-0">
                    Esta análise é gerada por IA e não representa recomendação financeira. O mercado possui risco de perda.
                  </p>
                </div>
              </div>

              {/* Grid values */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/5 bg-white/[0.015] p-3 text-left">
                  <span className="block text-[8px] font-black uppercase tracking-widest text-white/40">Zona de Entrada</span>
                  <strong className="mt-1 block text-base font-black text-white">
                    {selectedOpportunity.entry ? `$${selectedOpportunity.entry.toLocaleString()}` : "Indisponível"}
                  </strong>
                </div>
                <div className="rounded-xl border border-white/5 bg-white/[0.015] p-3 text-left">
                  <span className="block text-[8px] font-black uppercase tracking-widest text-white/40">Stop Loss</span>
                  <strong className="mt-1 block text-base font-black text-rose-300">
                    {selectedOpportunity.stopLoss ? `$${selectedOpportunity.stopLoss.toLocaleString()}` : "Indisponível"}
                  </strong>
                </div>
              </div>

              {/* Targets */}
              <div className="rounded-xl border border-white/5 bg-white/[0.015] p-3 text-left">
                <span className="block text-[8px] font-black uppercase tracking-widest text-white/40">Alvos planejados (Take Profit)</span>
                {selectedOpportunity.takeProfits && selectedOpportunity.takeProfits.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {selectedOpportunity.takeProfits.map((tp, idx) => (
                      <span key={idx} className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 text-[11px] font-black text-emerald-300">
                        Alvo {idx + 1}: ${tp.toLocaleString()}
                      </span>
                    ))}
                  </div>
                ) : (
                  <strong className="mt-1 block text-xs font-bold text-white/50">Nenhum alvo definido</strong>
                )}
              </div>

              {/* AI Justification */}
              <div className="rounded-xl border border-white/5 bg-white/[0.015] p-3 text-left">
                <span className="block text-[8px] font-black uppercase tracking-widest text-white/40">Contexto da oportunidade</span>
                <p className="mt-1.5 text-xs leading-relaxed text-white/70 m-0">
                  {getUserFacingPublicText(selectedOpportunity.aiReason, "A oportunidade foi identificada por critérios técnicos. Confirme os dados atuais e os riscos antes de decidir.")}
                </p>
              </div>

              {/* Technical details (indicators, timeframes) */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-white/5 bg-white/[0.015] p-3 text-left">
                  <span className="block text-[8px] font-black uppercase tracking-widest text-white/40">Validação / Indicadores</span>
                  {selectedOpportunity.indicators && selectedOpportunity.indicators.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {selectedOpportunity.indicators.map((ind, idx) => (
                        <span key={idx} className="rounded bg-white/5 border border-white/5 px-1.5 py-0.5 text-[10px] font-bold text-white/60">
                          {getUserFacingSetupLabel(ind, "Critério técnico em avaliação")}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="mt-1 block text-white/50">Nenhum</span>
                  )}
                </div>

                <div className="rounded-xl border border-white/5 bg-white/[0.015] p-3 text-left">
                  <span className="block text-[8px] font-black uppercase tracking-widest text-white/40">Nível de Risco</span>
                  <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    selectedOpportunity.riskLevel === "HIGH" 
                      ? "bg-rose-500/10 text-rose-300 border border-rose-500/20" 
                      : "bg-amber-500/10 text-amber-300 border border-amber-500/20"
                  }`}>
                    {selectedOpportunity.riskLevel === "HIGH" ? "Risco Alto" : "Risco Médio"}
                  </span>
                </div>
              </div>

              {/* Created At Date/Time */}
              <div className="text-[10px] text-white/30 text-right pr-1">
                Detecção em: {new Date(selectedOpportunity.createdAt).toLocaleString("pt-BR")}
              </div>

            </div>

            {/* Footer */}
            <div className="bg-[#0e1422] p-4 flex justify-end border-t border-white/5">
              <Button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="bg-primary hover:opacity-90 text-white font-black text-xs uppercase tracking-widest px-6 h-9 rounded-xl shadow-andros-sm"
              >
                Concluído
              </Button>
            </div>

          </DialogContent>
        </Dialog>
      )}

    </div>
  );
}
