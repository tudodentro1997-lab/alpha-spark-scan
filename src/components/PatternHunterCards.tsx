import React, { useEffect, useState } from "react";
import { 
  Lock, Sparkles, Loader2, TrendingUp, TrendingDown, 
  AlertTriangle, ShieldCheck, Flame, Info, CheckCircle2, ChevronRight, X 
} from "lucide-react";
import { authApi } from "@/lib/auth-api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { getUserFacingErrorMessage } from "@/lib/public-messages";

export interface PatternCard {
  id: string;
  asset: string;
  market: string;
  timeframe: string;
  patternType: string;
  patternName: string;
  detectedAt: string;
  patternStatus: 'FORMING' | 'NEAR_BREAKOUT' | 'BROKEN_WAITING_RETEST' | 'CONFIRMED' | 'INVALIDATED';
  patternStatusPt: string;
  directionBias: 'LONG' | 'SHORT' | 'NEUTRAL';
  directionBiasPt: string;
  strengthScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  costCredits: number;
  isUnlocked?: boolean;

  // Unlocked fields
  entryTrigger?: number;
  aggressiveEntry?: number;
  conservativeEntry?: number;
  invalidationLevel?: number;
  stopSuggestion?: number;
  technicalTargets?: number[];
  currentDistanceToBreakout?: number;
  candlesSinceBreakout?: number;
  volumeConfirmation?: boolean;
  multiTimeframeContext?: Record<string, { trend?: string; signal?: string }>;
}

export interface PatternHunterAnalysis {
  patternName?: string;
  hasDivergences?: boolean;
  divergences?: Array<{ field: string; original: string | number; current: string | number; reason: string }>;
  aggressiveEntry?: string;
  conservativeEntry?: string;
  candleCloseRequired?: string;
  invalidationLevel?: string;
  lowerTimeframeBias?: string[];
  patternStillValid?: boolean;
  patternValidityReason?: string;
  requiredBreakout?: string;
  retestZone?: string;
  riskChange?: string;
  stopSuggestion?: string;
  technicalTargets?: string[];
  trendStartedReason?: string;
  volumeStatus?: string;
}

export function PatternHunterCards() {
  const { user, refreshProfile, isAuthenticated } = useAuth();
  const [cards, setCards] = useState<PatternCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  
  // Modal de Detalhes / Análise Completa
  const [selectedCard, setSelectedCard] = useState<PatternCard | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [analysis, setAnalysis] = useState<PatternHunterAnalysis>(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);

  const loadCards = async (showSkeleton = false) => {
    if (!isAuthenticated) return;
    if (showSkeleton) setLoading(true);
    try {
      const data = await authApi.fetchPatternHunterCards();
      setCards(data);
    } catch (err: unknown) {
      console.error("Erro ao buscar cards do Pattern Hunter:", err);
    } finally {
      if (showSkeleton) setLoading(false);
    }
  };

  useEffect(() => {
    loadCards(true);
    const interval = setInterval(() => loadCards(false), 60_000);
    return () => clearInterval(interval);
  }, [isAuthenticated]);

  const handleUnlock = async (card: PatternCard) => {
    if (unlockingId) return;
    
    const balance = user?.creditBalance ?? 0;
    if (balance < card.costCredits && !user?.isAdmin) {
      toast.error("Créditos insuficientes para revelar os detalhes.");
      return;
    }

    setUnlockingId(card.id);
    try {
      await authApi.unlockPatternHunterCard(card.id);
      toast.success("Análise do padrão gráfico liberada! 🔓");
      
      await refreshProfile();
      await loadCards(false);

      // Abrir modal de análise completa imediatamente
      const updatedCards = await authApi.fetchPatternHunterCards();
      const updatedCard = updatedCards.find((c: PatternCard) => c.id === card.id);
      if (updatedCard) {
        handleOpenAnalysis(updatedCard);
      }
    } catch (err: unknown) {
      toast.error(getUserFacingErrorMessage(err, "Não foi possível liberar este padrão. Confira seu saldo e tente novamente."));
    } finally {
      setUnlockingId(null);
    }
  };

  const handleOpenAnalysis = async (card: PatternCard) => {
    setSelectedCard(card);
    setIsDetailOpen(true);
    setLoadingAnalysis(true);
    setAnalysis(null);
    
    try {
      const data = await authApi.fetchPatternHunterAnalysis(card.id);
      setAnalysis(data);
    } catch (err: unknown) {
      toast.error(getUserFacingErrorMessage(err, "Não foi possível carregar esta análise agora. Tente novamente."));
      setIsDetailOpen(false);
    } finally {
      setLoadingAnalysis(false);
    }
  };

  const formatPrice = (val: number | undefined) => {
    if (val === undefined || val === null) return "Indisponível";
    if (Math.abs(val) >= 1000) return val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (Math.abs(val) >= 1) return val.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 4 });
    return val.toLocaleString(undefined, { minimumFractionDigits: 6, maximumFractionDigits: 6 });
  };

  if (!isAuthenticated || cards.length === 0) return null;

  return (
    <div className="space-y-4 mt-6">
      <div className="flex items-center justify-between px-1">
        <div>
          <h4 className="text-xs font-black uppercase tracking-widest text-white/50 flex items-center gap-1.5">
            <Sparkles size={12} className="text-amber-400 animate-pulse" />
            Nexus Pattern Hunter — Timeframes Maiores
          </h4>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-white/5 bg-white/[0.01] p-6 text-center">
          <Loader2 size={24} className="animate-spin text-white/40 mx-auto" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {cards.map((card) => {
            const isLong = card.directionBias === "LONG";
            const statusColor = 
              card.patternStatus === 'CONFIRMED' ? 'text-emerald-400 border-emerald-400/20 bg-emerald-400/5' :
              card.patternStatus === 'NEAR_BREAKOUT' ? 'text-amber-400 border-amber-400/20 bg-amber-400/5' :
              'text-blue-400 border-blue-400/20 bg-blue-400/5';

            return (
              <div 
                key={card.id}
                className="relative rounded-2xl border border-white/5 bg-gradient-to-b from-white/[0.02] to-transparent p-5 flex flex-col justify-between overflow-hidden group hover:border-white/10 transition-all duration-300"
              >
                {/* Cabeçalho do Card */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full border border-white/10 bg-white/5 text-white/90">
                      {card.asset} ({card.timeframe})
                    </span>
                    <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${statusColor}`}>
                      {card.patternStatusPt}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-white tracking-tight flex items-center gap-1.5">
                      {card.patternName}
                      {isLong ? (
                        <TrendingUp size={16} className="text-emerald-400" />
                      ) : card.directionBias === 'SHORT' ? (
                        <TrendingDown size={16} className="text-rose-400" />
                      ) : null}
                    </h3>
                    <p className="text-xs text-white/40 mt-0.5">
                      Viés: <span className={isLong ? "text-emerald-400" : "text-rose-400"}>{card.directionBiasPt}</span>
                    </p>
                  </div>

                  {/* Níveis Mascarados ou Exibidos */}
                  <div className="space-y-2 border-t border-white/5 pt-3">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/40">Gatilho Rompimento:</span>
                      <span className="font-semibold text-white/80">
                        {card.isUnlocked ? formatPrice(card.entryTrigger) : "🔒 R$ ••••"}
                      </span>
                    </div>
                    {card.isUnlocked && (
                      <>
                        <div className="flex justify-between text-xs">
                          <span className="text-white/40">Stop Sugerido:</span>
                          <span className="font-semibold text-rose-400/90">{formatPrice(card.stopSuggestion)}</span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span className="text-white/40">Alvo Principal:</span>
                          <span className="font-semibold text-emerald-400/90">
                            {card.technicalTargets && card.technicalTargets.length > 0 
                              ? formatPrice(card.technicalTargets[0]) 
                              : "Indisponível"}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-4 border-t border-white/5 pt-3 text-xs leading-relaxed text-white/45">
                  O padrão é um ponto de partida, não uma previsão. Confira a confirmação, a invalidação e o risco antes de decidir.
                </div>

                  {card.isUnlocked ? (
                    <Button 
                      variant="outline"
                      onClick={() => handleOpenAnalysis(card)}
                      className="w-full bg-white/10 hover:bg-white/15 text-white/90 font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1"
                    >
                      Ver Análise Contextual
                      <ChevronRight size={14} />
                    </Button>
                  ) : (
                    <Button
                      onClick={() => handleUnlock(card)}
                      disabled={unlockingId === card.id}
                      className="w-full bg-amber-500 hover:bg-amber-600 text-black font-black py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/10"
                    >
                      {unlockingId === card.id ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <>
                          <Lock size={12} />
                          Desbloquear — 20 Créditos
                        </>
                      )}
                    </Button>
                  )}
                </div>
            );
          })}
        </div>
      )}

      {/* Modal de Análise Contextual Completa */}
      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="w-[calc(100%-24px)] sm:w-full max-w-2xl bg-zinc-950 border border-white/10 text-white rounded-2xl sm:rounded-3xl overflow-hidden max-h-[85vh] flex flex-col p-0">
          <DialogHeader className="p-6 border-b border-white/5 bg-zinc-900/50 flex flex-row items-center justify-between space-y-0">
            <div>
              <DialogTitle className="text-lg font-black flex items-center gap-2">
                <Sparkles className="text-amber-400 w-5 h-5 animate-pulse" />
                Análise Completa Contextualizada
              </DialogTitle>
              <DialogDescription className="text-xs text-white/40 mt-1">
                Padrão gráfico de timeframe maior para {selectedCard?.asset} ({selectedCard?.timeframe})
              </DialogDescription>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {loadingAnalysis ? (
              <div className="py-20 text-center space-y-3">
                <Loader2 className="animate-spin w-8 h-8 text-amber-400 mx-auto" />
                <p className="text-xs text-white/40">Calculando confluências e cruzando dados em tempo real...</p>
              </div>
            ) : analysis ? (
              <div className="space-y-6">
                {/* Banner de Risco de Direção */}
                <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4 flex items-start gap-3">
                  <Info className="text-amber-400 w-5 h-5 mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-white/80">Direção e Status de Entrada</h4>
                    <p className="text-xs text-white/50">
                      Padrão de <span className="font-bold text-white">{analysis.patternName}</span> com viés de <span className={selectedCard?.directionBias === 'LONG' ? "text-emerald-400 font-bold" : "text-rose-400 font-bold"}>{selectedCard?.directionBiasPt}</span>.
                    </p>
                  </div>
                </div>

                {/* Exibição de Divergências */}
                {analysis.hasDivergences && (
                  <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-4 space-y-2">
                    <h4 className="text-xs font-bold text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
                      <AlertTriangle size={14} />
                      Mudanças desde a detecção original
                    </h4>
                    <div className="space-y-1">
                      {analysis.divergences.map((div, i: number) => (
                        <p key={i} className="text-xs text-white/70">
                          • <strong>{div.field}</strong>: alterou de <span className="text-white/40">{div.original}</span> para <span className="text-white">{div.current}</span> ({div.reason})
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {/* Questionário Técnico - 13 Perguntas */}
                <div className="space-y-4">
                  <h4 className="text-xs font-black uppercase tracking-widest text-white/40">Análise Estrutural & Checklist</h4>
                  
                  <div className="grid grid-cols-1 gap-4">
                    {/* Q1: Padrão Válido */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1">
                      <p className="text-xs font-bold text-white/40">1. O padrão gráfico continua válido?</p>
                      <p className="text-sm font-semibold text-white/90 flex items-center gap-1.5">
                        {analysis.patternStillValid ? (
                          <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                        ) : (
                          <X size={16} className="text-rose-400 shrink-0" />
                        )}
                        {analysis.patternValidityReason}
                      </p>
                    </div>

                    {/* Q2: Tendência Iniciou */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1">
                      <p className="text-xs font-bold text-white/40">2. A tendência do movimento projetado já iniciou?</p>
                      <p className="text-sm font-semibold text-white/90">{analysis.trendStartedReason}</p>
                    </div>

                    {/* Q3: Rompimento Requerido */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1">
                      <p className="text-xs font-bold text-white/40">3. Qual nível de rompimento precisa acontecer para confirmar?</p>
                      <p className="text-sm font-semibold text-white/90">{analysis.requiredBreakout}</p>
                    </div>

                    {/* Q4: Fechamento de Candle */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1">
                      <p className="text-xs font-bold text-white/40">4. Qual fechamento de candle de timeframe menor/maior valida a entrada?</p>
                      <p className="text-sm font-semibold text-white/90">{analysis.candleCloseRequired}</p>
                    </div>

                    {/* Q5: Zona de Reteste */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1">
                      <p className="text-xs font-bold text-white/40">5. Existe zona de reteste pendente ou acontecendo?</p>
                      <p className="text-sm font-semibold text-white/90">{analysis.retestZone}</p>
                    </div>

                    {/* Q6: Invalidação */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1 col-span-1">
                      <p className="text-xs font-bold text-white/40">6. Qual fundo ou topo anula completamente o padrão?</p>
                      <p className="text-sm font-bold text-rose-400">{analysis.invalidationLevel}</p>
                    </div>

                    {/* Q7: Entrada Agressiva */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1">
                      <p className="text-xs font-bold text-white/40">7. Entrada Agressiva (Antecipada):</p>
                      <p className="text-sm font-semibold text-white/90">{analysis.aggressiveEntry}</p>
                    </div>

                    {/* Q8: Entrada Conservadora */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1">
                      <p className="text-xs font-bold text-white/40">8. Entrada Conservadora (Confirmada):</p>
                      <p className="text-sm font-semibold text-white/90">{analysis.conservativeEntry}</p>
                    </div>

                    {/* Q9: Stop Técnico */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1">
                      <p className="text-xs font-bold text-white/40">9. Stop-Loss Técnico Sugerido:</p>
                      <p className="text-sm font-semibold text-rose-400">{analysis.stopSuggestion}</p>
                    </div>

                    {/* Q10: Alvos Técnicos */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-2">
                      <p className="text-xs font-bold text-white/40">10. Alvos Técnicos Baseados no Tamanho do Padrão:</p>
                      <div className="flex flex-wrap gap-2">
                        {analysis.technicalTargets.map((t: string, idx: number) => (
                          <span key={idx} className="text-xs font-bold px-3 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Q11: Alinhamento de Timeframes Menores */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-2">
                      <p className="text-xs font-bold text-white/40">11. Como estão os timeframes menores (4H e 1H)?</p>
                      <div className="space-y-1">
                        {analysis.lowerTimeframeBias.map((bias: string, idx: number) => (
                          <p key={idx} className="text-xs font-medium text-white/80">• {bias}</p>
                        ))}
                      </div>
                    </div>

                    {/* Q12: Volume */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1">
                      <p className="text-xs font-bold text-white/40">12. Houve aumento de volume confirmando a estrutura?</p>
                      <p className="text-sm font-semibold text-white/90">{analysis.volumeStatus}</p>
                    </div>

                    {/* Q13: Risco Atual */}
                    <div className="border border-white/5 rounded-2xl p-4 bg-zinc-900/30 space-y-1">
                      <p className="text-xs font-bold text-white/40">13. O risco atual aumentou ou diminuiu desde a detecção?</p>
                      <p className="text-sm font-bold text-amber-400">{analysis.riskChange}</p>
                    </div>
                  </div>
                </div>

                {/* Termo de Risco Legal */}
                <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-4 space-y-1">
                  <h5 className="text-[10px] font-black text-red-400 uppercase tracking-widest flex items-center gap-1">
                    <AlertTriangle size={12} />
                    AVISO DE RISCO LEGAL
                  </h5>
                  <p className="text-[10px] text-white/50 leading-relaxed">
                    Esta análise é gerada automaticamente por algoritmos de inteligência técnica baseados em dados estatísticos históricos de candles. Não representa sob nenhuma hipótese recomendação financeira direta ou conselho de investimento. Negociar ativos digitais e contratos futuros envolve elevado risco de perda patrimonial. Gerencie seu risco de forma autônoma.
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          <div className="p-4 border-t border-white/5 bg-zinc-900/20 flex justify-end">
            <Button 
              onClick={() => setIsDetailOpen(false)}
              className="bg-white/10 hover:bg-white/15 text-white/90 font-bold px-5 py-2 rounded-xl text-xs"
            >
              Fechar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
