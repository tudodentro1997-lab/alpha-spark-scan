// @ts-nocheck
import { useState } from "react";
import { type CryptoAsset, formatCurrency, getSignalColor } from "@/lib/crypto-data";
import { SignalBadge } from "./SignalBadge";
import { RiskIndicator } from "./RiskIndicator";
import {
  ChevronDown, ChevronUp, Target, Shield, BarChart3, Activity, Info,
  Crosshair, MessageSquareText, TrendingUp, AlertTriangle, CheckCircle2,
  XCircle, Clock, ListChecks, Zap, Eye, Layers, Compass, BookOpen,
  Play, ArrowLeft, Box, Lock, Map, LayoutDashboard, Database, Scale
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { TradingChart } from "./TradingChart";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useI18n } from "@/lib/i18n";

interface CoinDetailViewProps {
  asset: CryptoAsset;
  onBack: () => void;
  onSimulate?: () => void;
}

export function CoinDetailView({ asset, onBack, onSimulate }: CoinDetailViewProps) {
  const isMobile = useIsMobile();
  const { t } = useI18n();
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["regime", "indicators", "patterns", "setup"]));
  const [isQuickTrade, setIsQuickTrade] = useState(false);
  const { user } = useAuth();
  const isFree = user?.plano === 'free';

  // Derive the trading symbol (clean RAW format for charts ex: BTCUSDT)
  const baseRaw = asset?.symbol ? asset.symbol.split(':')[0].replace('/', '').toUpperCase() : "BTC";
  const chartSymbol = baseRaw.endsWith("USDT") ? baseRaw : `${baseRaw}USDT`;
  
  // 🔍 NOVO: PAINEL DE AUDITORIA INSTITUCIONAL (v2.1)
  const instFlow = asset.institutionalFlow || {
    long: { confluences: [], cvdBullish: false, volumeMomentumBullish: false, shortSqueeze: false },
    short: { confluences: [], cvdBearish: false, volumeMomentumBearish: false, longSqueeze: false },
    adx: { value: 0, prevValue: 0 }
  };
  const mtfComposite = asset.multiTimeframeComposite || asset.manualMultiTimeframe || asset.multiTFConfluence?.composite || null;
  const timeframeRows = mtfComposite?.timeframes?.length
    ? mtfComposite.timeframes.map((tf: any) => ({
        label: tf.timeframe?.toUpperCase?.() || tf.timeframe,
        value: tf.signal || "Aguardar",
        confidence: tf.confidence || 0,
        selected: tf.isExecutionTimeframe,
      }))
    : [
        { label: "5M", value: asset.timeframeConsensus?.m5 || "Aguardar", confidence: 0, selected: asset.executionTF === "5m" },
        { label: "15M", value: asset.timeframeConsensus?.m15 || "Aguardar", confidence: 0, selected: asset.executionTF === "15m" },
        { label: "1H", value: asset.timeframeConsensus?.h1 || "Aguardar", confidence: 0, selected: asset.executionTF === "1h" },
        { label: "4H", value: asset.timeframeConsensus?.h4 || "Aguardar", confidence: 0, selected: asset.executionTF === "4h" },
        { label: "1D", value: asset.timeframeConsensus?.daily || "Aguardar", confidence: 0, selected: asset.executionTF === "1d" },
      ];
  const marketRegime = asset.marketRegime;
  const regimeModules = marketRegime?.modules
    ? Object.values(marketRegime.modules).sort((a: any, b: any) => (b.score || 0) - (a.score || 0))
    : [];
  const regimeSignal = (direction?: string) => (
    direction === "LONG" ? "Long" : direction === "SHORT" ? "Short" : "Aguardar"
  );
  const regimeTone = marketRegime?.dominantRegime === "RANGE"
    ? "border-destructive/30 bg-destructive/10 text-destructive"
    : marketRegime?.dominantRegime === "SQUEEZE"
      ? "border-warning/30 bg-warning/10 text-warning"
      : marketRegime?.dominantRegime === "BREAKOUT"
        ? "border-primary/30 bg-primary/10 text-primary"
        : "border-success/30 bg-success/10 text-success";

  const toggle = (s: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev);
      next.has(s) ? next.delete(s) : next.add(s);
      return next;
    });
  };

  const signalEmoji = asset?.signal === "Long" ? "🟢" : asset?.signal === "Short" ? "🔴" : "🟡";
  const actionEmoji = asset?.decisionFilter?.action === "Entrar" ? "✅" : asset?.decisionFilter?.action === "Esperar" ? "⏳" : "🚫";
  const actionColor = asset?.decisionFilter?.action === "Entrar" ? "text-success" : asset?.decisionFilter?.action === "Esperar" ? "text-warning" : "text-destructive";

  const renderPrice = (val: number | null | undefined) => (val !== null && val !== undefined && val !== 0) ? formatCurrency(val) : "N/D";
  
  const tpSourceBadge = asset?.tradeStrategy?.tpSource === 'trend_fallback' ? (
    <span className="text-[8px] px-1 py-0.5 rounded bg-warning/20 text-warning border border-warning/30 ml-1" title="Projeção por Tendência">
      {t('trend')}
    </span>
  ) : (
    <span className="text-[8px] px-1 py-0.5 rounded bg-primary/20 text-primary border border-primary/30 ml-1" title="Nível Estrutural">
      {t('structural')}
    </span>
  );

  if (isMobile) {
    return (
      <div className="w-full h-full bg-[#05060f] flex flex-col overflow-hidden relative">
        {/* Ambient backdrop */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-32 -left-24 w-72 h-72 bg-[#4F46E5]/20 rounded-full blur-[100px]" />
          <div className="absolute -top-24 -right-24 w-72 h-72 bg-[#00D1FF]/15 rounded-full blur-[100px]" />
          <div
            className="absolute inset-0 opacity-[0.05]"
            style={{
              backgroundImage:
                "linear-gradient(rgba(79,70,229,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(79,70,229,0.5) 1px, transparent 1px)",
              backgroundSize: "32px 32px",
              maskImage: "radial-gradient(ellipse at top, black 30%, transparent 75%)",
            }}
          />
        </div>

        {/* Futuristic Header */}
        <header className="relative z-10 px-4 pt-4 pb-3 border-b border-[#4F46E5]/15 bg-gradient-to-b from-[#0a0a1a]/95 to-[#05060f]/70 backdrop-blur-xl">
          <div className="absolute bottom-0 left-4 right-4 h-px bg-gradient-to-r from-transparent via-[#00D1FF]/60 to-transparent" />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={onBack}
                className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/[0.03] border border-white/10 text-white/60 hover:text-white hover:border-[#00D1FF]/40 hover:bg-[#4F46E5]/10 transition-all"
                aria-label="Voltar"
              >
                <ArrowLeft size={16} />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-black text-white tracking-wide truncate">{asset.symbol}</h2>
                  <button
                    onClick={() => setIsQuickTrade(!isQuickTrade)}
                    className={cn(
                      "text-[8px] font-black px-1.5 py-0.5 rounded-md border tracking-widest uppercase transition-all",
                      isQuickTrade
                        ? "bg-[#00D1FF] text-[#05060f] border-[#00D1FF] shadow-[0_0_10px_rgba(0,209,255,0.5)]"
                        : "text-[#9CA3D4] border-white/10 hover:border-[#4F46E5]/50"
                    )}
                  >
                    {t('quick_trade')}
                  </button>
                </div>
                <p className="text-[10px] font-mono text-[#9CA3D4]/70 leading-none mt-1 tracking-wider uppercase truncate">{asset.name}</p>
              </div>
            </div>
            <div className="text-right pl-2">
              <p className="text-base font-black number-mono text-white leading-none tabular-nums">{formatCurrency(asset.price)}</p>
              <p className={cn(
                "text-[10px] font-bold number-mono tabular-nums mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border",
                (asset.change24h || 0) >= 0
                  ? "text-[#00FF9C] border-[#00FF9C]/30 bg-[#00FF9C]/10"
                  : "text-destructive border-destructive/30 bg-destructive/10"
              )}>
                {(asset.change24h || 0) >= 0 ? "▲" : "▼"} {(asset.change24h || 0).toFixed(2)}%
              </p>
            </div>
          </div>
        </header>

        {/* HUD strip */}
        <div className="relative z-10 px-4 py-2.5 flex items-center justify-between gap-2 border-b border-white/5 bg-[#0a0a1a]/40 backdrop-blur-md">
          <div className="flex items-center gap-2 min-w-0 overflow-hidden">
            <SignalBadge signal={asset.signal} size="sm" />
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-gradient-to-br from-[#4F46E5]/15 to-[#00D1FF]/5 border border-[#4F46E5]/30 shadow-[0_0_12px_rgba(79,70,229,0.15)]">
              <Zap size={11} className="text-[#00D1FF]" />
              <span className="text-[10px] font-black tabular-nums text-white tracking-wider">{asset.confidenceScore || 0}%</span>
              <span className="text-[8px] font-mono text-[#9CA3D4] uppercase tracking-widest">conf</span>
            </div>
            {asset.sessionInfo && (
              <div className="flex items-center gap-1 px-1.5 py-1 rounded-lg bg-white/[0.03] border border-white/10">
                <span className="text-[10px]">{asset.sessionInfo.emoji}</span>
                <span className="text-[9px] font-black text-white/70 uppercase tracking-wider">{asset.sessionInfo.name}</span>
              </div>
            )}
          </div>
          <RiskIndicator level={asset.riskLevel} />
        </div>

        {/* Central Graphic Element - Focused in Quick Trade */}
        <div className="flex-1 min-h-0 relative w-full bg-black/40">
          <TradingChart
            symbol={chartSymbol}
            market={asset.marketType}
            initialPrice={asset.price}
            entryPrice={asset.entryPrice}
            takeProfit={asset.tradeStrategy.takeProfit ?? undefined}
            stopLoss={asset.tradeStrategy.stopLoss ?? undefined}
            analysis={asset.detailedAnalysis}
          />
          
          <div className="absolute top-4 left-4 right-4 flex items-start justify-between pointer-events-none">
             <div className="glass-premium px-3 py-1.5 border border-white/5 flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
                <span className="text-[10px] font-black text-white/60 uppercase tracking-widest">Live Analysis</span>
             </div>
             
             {asset.sessionInfo && (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/60 backdrop-blur-md border border-white/10">
                  <span className="text-xs">{asset.sessionInfo.emoji}</span>
                  <span className="text-[10px] font-black text-white/80 uppercase tracking-tight">{asset.sessionInfo.name}</span>
                </div>
             )}
          </div>

          {isQuickTrade && (
            <div className="absolute bottom-6 right-6 flex flex-col gap-2 pointer-events-none">
               <div className="glass-premium p-4 border-l-4 border-l-primary flex items-center gap-4 animate-in fade-in slide-in-from-right-4">
                  <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center">
                    <Zap size={24} className="text-primary" />
                  </div>
                  <div>
                    <h4 className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-0.5">{t('entry_signal')}</h4>
                    <p className="text-base font-black text-white">{(asset.signal || t('wait')).toUpperCase()}</p>
                  </div>
               </div>
            </div>
          )}
        </div>

        {/* Action area - Large in Quick Trade */}
        {isQuickTrade ? (
          <div className="p-6 bg-[#0B0F14] border-t border-white/5 flex flex-col gap-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-[10px] font-black text-white/40 uppercase tracking-widest">{t('confidence')}</h4>
                  <p className="text-lg font-black text-primary">{asset.confidenceScore}%</p>
                </div>
                <div className="text-right">
                  <h4 className="text-[10px] font-black text-white/40 uppercase tracking-widest">{t('action')}</h4>
                  <p className={cn("text-lg font-black uppercase", actionColor)}>{asset.decisionFilter.action}</p>
                </div>
              </div>
              <Button 
                onClick={onSimulate}
                size="lg" 
                className="w-full h-16 rounded-2xl bg-white text-black font-black text-base shadow-[0_10px_30px_rgba(255,255,255,0.1)] hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-3"
              >
                <Play size={20} fill="currentColor" />
                SIMULAR OPERAÇÃO
              </Button>
              <button onClick={() => setIsQuickTrade(false)} className="text-[10px] font-black text-white/20 uppercase tracking-widest mt-2">
                {t('back_to_analysis')}
              </button>
          </div>
        ) : (
          /* Scrollable Modular Cards (Bottom Sheet Style) */
          <div className="relative h-[55%] bg-gradient-to-b from-[#0a0a1a] to-[#05060f] border-t border-[#4F46E5]/25 rounded-t-[32px] shadow-[0_-20px_60px_rgba(79,70,229,0.15)] z-10 overflow-hidden flex flex-col shrink-0">
            <div className="absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-[#00D1FF]/60 to-transparent" />
            <div className="w-12 h-1 bg-gradient-to-r from-[#4F46E5] to-[#00D1FF] rounded-full mx-auto my-3 shrink-0 shadow-[0_0_8px_rgba(0,209,255,0.6)]" />
            
            <div className="flex-1 overflow-y-auto px-4 pb-10 space-y-4">
              {asset.cockpit ? (
                <>
                  {/* COCKPIT MOBILE v3.0 */}
                  <div className="flex items-center gap-2 mb-2 px-2">
                    <Zap size={14} className="text-primary animate-pulse" />
                    <h3 className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em]">Alpha Spark Decision Cockpit</h3>
                  </div>

                  <Accordion type="single" collapsible className="w-full space-y-3">
                    {/* PASSO 1: CONTEXTO */}
                    <AccordionItem value="context" className="border-none bg-white/5 rounded-2xl overflow-hidden px-4">
                      <AccordionTrigger className="hover:no-underline py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center text-primary font-black text-xs">01</div>
                          <span className="text-sm font-black text-white uppercase tracking-wider">Contexto do Preço</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                         <div className="space-y-3 pt-2">
                            <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                               <p className="text-[9px] font-black text-white/30 uppercase mb-1">Estrutura</p>
                               <p className="text-xs font-bold text-white">{asset.cockpit.context.structure}</p>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                               <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                                  <p className="text-[9px] font-black text-white/30 uppercase mb-1">EMA 50</p>
                                  <p className="text-[11px] font-bold text-white">{asset.cockpit.context.ema50Status}</p>
                               </div>
                               <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                                  <p className="text-[9px] font-black text-white/30 uppercase mb-1">ATR Stretch</p>
                                  <p className="text-[11px] font-bold text-warning">{asset.cockpit.context.atrStretch}</p>
                               </div>
                            </div>
                         </div>
                      </AccordionContent>
                    </AccordionItem>

                    {/* PASSO 2: ZONAS */}
                    <AccordionItem value="zones" className="border-none bg-white/5 rounded-2xl overflow-hidden px-4">
                      <AccordionTrigger className="hover:no-underline py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-accent/20 flex items-center justify-center text-accent font-black text-xs">02</div>
                          <span className="text-sm font-black text-white uppercase tracking-wider">Zonas Sniper</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                         <div className="grid grid-cols-1 gap-3 pt-2">
                            <div className="p-4 rounded-xl bg-success/5 border border-success/20">
                               <p className="text-[9px] font-black text-success/50 uppercase mb-1">Zona de Compra</p>
                               <p className="text-xs font-black text-white">{asset.cockpit.zones.buyZone.range}</p>
                               <p className="text-[10px] text-white/40 mt-1 italic">{asset.cockpit.zones.buyZone.reason}</p>
                            </div>
                            <div className="p-4 rounded-xl bg-destructive/5 border border-destructive/20">
                               <p className="text-[9px] font-black text-destructive/50 uppercase mb-1">Zona de Venda</p>
                               <p className="text-xs font-black text-white">{asset.cockpit.zones.sellZone.range}</p>
                               <p className="text-[10px] text-white/40 mt-1 italic">{asset.cockpit.zones.sellZone.reason}</p>
                            </div>
                         </div>
                      </AccordionContent>
                    </AccordionItem>

                    {/* PASSO 3: FLUXO */}
                    <AccordionItem value="flow" className="border-none bg-white/5 rounded-2xl overflow-hidden px-4">
                      <AccordionTrigger className="hover:no-underline py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center text-primary font-black text-xs">03</div>
                          <span className="text-sm font-black text-white uppercase tracking-wider">Fluxo Institucional</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                        <div className="space-y-2 pt-2">
                          <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                            <span className="text-[10px] font-bold text-white/40 uppercase">Volume Momentum</span>
                            <span className="text-[10px] font-black text-white uppercase">{asset.cockpit.indicators.volume.status}</span>
                          </div>
                          <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                            <span className="text-[10px] font-bold text-white/40 uppercase">Liquidez Acima</span>
                            <span className="text-[10px] font-black text-destructive">{asset.cockpit.institutional.liquidityAbove}</span>
                          </div>
                          <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                            <span className="text-[10px] font-bold text-white/40 uppercase">Liquidez Abaixo</span>
                            <span className="text-[10px] font-black text-success">{asset.cockpit.institutional.liquidityBelow}</span>
                          </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>

                    {/* PASSO 4: ALERTAS */}
                    <AccordionItem value="alerts" className="border-none bg-white/5 rounded-2xl overflow-hidden px-4">
                      <AccordionTrigger className="hover:no-underline py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-warning/20 flex items-center justify-center text-warning font-black text-xs">04</div>
                          <span className="text-sm font-black text-white uppercase tracking-wider">Alertas de Risco</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                        <div className="space-y-2 pt-2">
                          {asset.cockpit.alerts.map((alert, idx) => (
                            <div key={idx} className={cn(
                              "p-3 rounded-xl border text-[11px] font-bold leading-tight",
                              alert.type === 'danger' ? "bg-destructive/10 border-destructive/20 text-destructive" :
                              alert.type === 'warning' ? "bg-warning/10 border-warning/20 text-warning" : "bg-primary/10 border-primary/20 text-primary"
                            )}>
                              {alert.message}
                            </div>
                          ))}
                        </div>
                      </AccordionContent>
                    </AccordionItem>

                    {/* PASSO 6: ESTRATÉGIA */}
                    <AccordionItem value="strategy" className="border-none bg-white/5 rounded-2xl overflow-hidden px-4">
                      <AccordionTrigger className="hover:no-underline py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-success/20 flex items-center justify-center text-success font-black text-xs">06</div>
                          <span className="text-sm font-black text-white uppercase tracking-wider">Alvos Sniper</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                        <div className="space-y-4 pt-2">
                           <div className="grid grid-cols-2 gap-3">
                              <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                                 <p className="text-[9px] font-black text-white/30 uppercase mb-1">Entrada</p>
                                 <p className="text-sm font-black text-white">{asset.cockpit.tradePlan.idealEntry}</p>
                              </div>
                              <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                                 <p className="text-[9px] font-black text-white/30 uppercase mb-1">Confirmação</p>
                                 <p className="text-[10px] font-bold text-success leading-tight">{asset.cockpit.tradePlan.confirmation}</p>
                              </div>
                           </div>
                           <div className="grid grid-cols-2 gap-3">
                              <div className="p-3 rounded-xl bg-success/10 border border-success/20">
                                 <p className="text-[9px] font-black text-success/50 uppercase mb-1">Alvo (TP)</p>
                                 <p className="text-sm font-black text-success">{asset.cockpit.tradePlan.tp}</p>
                              </div>
                              <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20">
                                 <p className="text-[9px] font-black text-destructive/50 uppercase mb-1">Proteção (SL)</p>
                                 <p className="text-sm font-black text-destructive">{asset.cockpit.tradePlan.sl}</p>
                              </div>
                           </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>

                  {/* VEREDITO FINAL MOBILE */}
                  <div className="mt-6 p-6 rounded-[32px] bg-primary relative overflow-hidden shadow-[0_20px_40px_rgba(31,111,235,0.3)]">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-16 -mt-16 blur-2xl"></div>
                    <div className="relative z-10">
                      <div className="flex items-center justify-between mb-4">
                         <div className="flex items-center gap-2">
                           <Shield size={16} className="text-white" />
                           <span className="text-[10px] font-black text-white/60 uppercase tracking-widest">Veredito Alpha Spark</span>
                         </div>
                         <div className="w-10 h-10 rounded-full bg-black/20 flex items-center justify-center font-black text-white text-lg border border-white/20">
                           {asset.cockpit.finalScore}
                         </div>
                      </div>
                      <h3 className="text-2xl font-black text-white uppercase italic mb-1">{asset.cockpit.tradePlan.action}</h3>
                      <p className="text-[11px] font-bold text-white/80 leading-relaxed mb-6">
                        Análise confirmada. Execute com gestão de risco estrita. Alvos projetados e proteção validada por ATR.
                      </p>
                      <Button 
                        size="lg" 
                        className="w-full h-14 rounded-2xl bg-white text-primary font-black text-sm shadow-xl flex items-center justify-center gap-2"
                      >
                        <Zap size={16} fill="currentColor" />
                        EXECUTAR AGORA
                      </Button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className={cn("p-5 rounded-[24px] border-2", asset.decisionFilter.action === "Entrar" ? "bg-success/5 border-success/30" : "bg-warning/5 border-warning/30")}>
                    <p className="text-xl font-black text-white uppercase">{asset.decisionFilter.action}</p>
                  </div>
                  <div className="p-5 rounded-[24px] bg-white/5 border border-white/10">
                    <p className="text-xs text-white/60">{asset.signalReason}</p>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }


  return (
    <div className="space-y-4">
      <button onClick={onBack} className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
        ← {t('back')}
      </button>

      {/* AVISO DE NORMALIZAÇÃO DE ATIVO */}
      {asset.normalizationNote && (
        <div className="bg-sky-500/10 border-l-4 border-sky-500 p-4 rounded-r-lg flex items-start gap-3">
          <Info size={20} className="text-sky-400 shrink-0 mt-0.5" />
          <p className="text-sm text-sky-100/90 leading-relaxed font-medium">
            {asset.normalizationNote}
          </p>
        </div>
      )}

      {/* 2️⃣ RESULTADO PRINCIPAL */}
      <div className="glass-card p-6 glow-primary">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <h2 className="text-3xl font-bold text-foreground">{asset.symbol}</h2>
              <span className="text-lg text-muted-foreground">{asset.name}</span>
              <span className={`text-xs font-bold uppercase px-2 py-1 rounded ${
                asset.marketType === "futures" 
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" 
                  : "bg-sky-500/20 text-sky-400 border border-sky-500/30"
              }`}>
                {asset.exchangeSource ? (asset.marketType === "futures" ? "⚡ " + asset.exchangeSource : "💱 " + asset.exchangeSource) : (asset.marketType === "futures" ? "⚡ Binance Futuros" : "💱 Binance Spot")}
              </span>
            </div>
            <p className="text-4xl font-bold number-mono text-foreground mb-1">{formatCurrency(asset.price)}</p>
            
            {/* BADGE DE FALLBACK (Resiliência) */}
            {asset.fallbackActive && (
              <div className="flex items-center gap-1.5 text-warning mb-3">
                <AlertTriangle size={12} className="animate-pulse" />
                <span className="text-[10px] font-bold uppercase tracking-wider">
                  {t('data_fallback', { source: asset.exchangeSource || 'Bybit' })}
                </span>
              </div>
            )}
            
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-secondary/50">
                <span className="text-2xl">{signalEmoji}</span>
                <span className="text-xl font-bold text-foreground">{(asset?.signal || t('wait')).toUpperCase()}</span>
              </div>
              <div className="flex items-center gap-3">
                   <div className="px-3 py-1.5 rounded-xl bg-primary/10 border border-primary/20 flex items-center gap-2">
                      <Zap size={14} className="text-primary" />
                      <span className="text-[11px] font-black text-white uppercase tracking-widest">{t('confidence_score')}: {asset?.confidenceScore || 0}/100</span>
                   </div>
                   {asset.sessionInfo && (
                     <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 flex items-center gap-2 cursor-help hover:bg-white/10 transition-colors">
                            <Clock size={14} className="text-white/60" />
                            <span className="text-[11px] font-bold text-white/80">{asset.sessionInfo.emoji} {asset.sessionInfo.name}</span>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent className="bg-black/90 border-white/10 text-[10px] font-bold">
                          <p>Qualidade da Sessão: {asset.sessionInfo.quality.toUpperCase()}</p>
                          <p>Ajuste no Score: {asset.sessionInfo.scoreAdj > 0 ? '+' : ''}{asset.sessionInfo.scoreAdj} pts</p>
                        </TooltipContent>
                     </Tooltip>
                   )}
                   <RiskIndicator level={asset.riskLevel} />
              </div>
              
              {/* ALERTA DE BAIXA CONFLUÊNCIA (GATEKEEPER) */}
              {asset.gatekeeperRejected && (
                <div className="bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-lg flex items-center gap-2 animate-pulse">
                  <AlertTriangle size={14} className="text-amber-400" />
                  <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                    {t('insufficient_confluence')}
                  </span>
                </div>
              )}
            </div>

            <div className={`flex items-center gap-2 text-sm ${(asset?.change24h || 0) >= 0 ? "text-success" : "text-destructive"}`}>
              <span className="number-mono">{(asset?.change24h || 0) >= 0 ? "+" : ""}{(asset?.change24h || 0).toFixed(2)}%</span>
              <span className="text-muted-foreground">{t('24h')}</span>
              <span className="text-muted-foreground">•</span>
              <span className="gradient-text-primary font-semibold number-mono">↑{asset.potentialMove}% {t('potential')}</span>
            </div>
          </div>
          <div className="md:text-right text-sm space-y-1">
            <div className="flex justify-between md:justify-end gap-4"><span className="text-muted-foreground">{t('volume_24h')}</span><span className="number-mono text-foreground">{formatCurrency(asset.volume24h)}</span></div>
          </div>
        </div>

        <div className="mt-4 p-4 rounded-lg bg-secondary/50">
          <p className="text-sm font-medium text-foreground mb-1">📊 {t('analysis_summary')}</p>
          <p className="text-sm text-muted-foreground leading-relaxed">{asset.signalReason}</p>
        </div>
      </div>

      {/* 🧠 JUSTIFICATIVA INTELIGENTE DO SINAL */}
      {asset.signalJustification && (
        <div className={`glass-card p-5 border-2 ${
          asset.signalJustification.confidenceLevel === "Alta" ? "border-success/50 bg-success/5" :
          asset.signalJustification.confidenceLevel === "Média" ? "border-warning/40 bg-warning/5" :
          asset.signalJustification.confidenceLevel === "Ignorado" ? "border-muted/30 bg-muted/5" :
          "border-destructive/30 bg-destructive/5"
        }`}>
          <div className="flex items-start gap-3 mb-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider ${
                  asset.signalJustification.confidenceLevel === "Alta" ? "bg-success/20 text-success border border-success/30" :
                  asset.signalJustification.confidenceLevel === "Média" ? "bg-warning/20 text-warning border border-warning/30" :
                  asset.signalJustification.confidenceLevel === "Ignorado" ? "bg-muted/20 text-muted-foreground border border-muted/30" :
                  "bg-destructive/20 text-destructive border border-destructive/30"
                }`}>
                  {asset.signalJustification.confidenceLevel === "Alta" ? t('high_confidence') :
                   asset.signalJustification.confidenceLevel === "Média" ? t('medium_confidence') :
                   asset.signalJustification.confidenceLevel === "Ignorado" ? t('signal_ignored') :
                   t('low_confidence')}
                </span>
                {asset.signalJustification.probability > 0 && (
                  <span className="text-xs font-semibold text-muted-foreground">
                    {t('estimated_probability')}: <span className={`font-bold ${
                      asset.signalJustification.probability >= 80 ? "text-success" :
                      asset.signalJustification.probability >= 60 ? "text-warning" : "text-muted-foreground"
                    }`}>{asset.signalJustification.probability}%</span>
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-foreground leading-relaxed">
                {asset.signalJustification.headline}
              </p>
            </div>
          </div>

          {/* Indicadores Confirmados */}
          {asset.signalJustification.indicators.length > 0 && (
            <div className="mb-3">
              <p className="text-[10px] uppercase font-semibold text-muted-foreground mb-2 tracking-wider">{t('confirmed_indicators')}</p>
              <div className="space-y-1.5">
                {asset.signalJustification.indicators.map((ind, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <CheckCircle2 size={13} className="text-success shrink-0 mt-0.5" />
                    <p className="text-xs text-foreground/80">{ind}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Razões de Filtro (se houver) */}
          {asset.signalJustification.filteredReasons && asset.signalJustification.filteredReasons.length > 0 && (
            <div className="mb-3 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
              <p className="text-[10px] uppercase font-semibold text-destructive mb-1.5 tracking-wider">⚠️ {t('applied_filters')}</p>
              <div className="space-y-1">
                {asset.signalJustification.filteredReasons.map((r, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <XCircle size={12} className="text-destructive shrink-0 mt-0.5" />
                    <p className="text-xs text-muted-foreground">{r}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Nota de Risco */}
          <div className="p-3 rounded-lg bg-background/50 border border-border/30 mb-2">
            <p className="text-xs text-foreground/90 leading-relaxed">{asset.signalJustification.riskNote}</p>
          </div>

          {/* Nota do ATR */}
          <div className="flex items-start gap-1.5">
            <Activity size={12} className="text-primary shrink-0 mt-0.5" />
            <p className="text-[11px] text-muted-foreground leading-relaxed italic">{asset.signalJustification.atrNote}</p>
          </div>
        </div>
      )}

      {/* 1️⃣1️⃣ FILTRO DE DECISÃO - O MAIS IMPORTANTE */}
      <div className={`glass-card p-6 border-2 ${asset.decisionFilter.action === "Entrar" ? "border-success/30" : asset.decisionFilter.action === "Esperar" ? "border-warning/30" : "border-destructive/30"}`}>
        <div className="flex items-center gap-3 mb-4">
          <span className="text-3xl">{actionEmoji}</span>
          <div>
            <h3 className={`text-xl font-bold ${actionColor}`}>
              {asset.decisionFilter.action === "Entrar" ? t('enter') : asset.decisionFilter.action === "Esperar" ? t('wait') : t('avoid')}
            </h3>
            <p className="text-xs text-muted-foreground">{t('decision_filter')}</p>
          </div>
        </div>
        <ul className="space-y-2">
          {asset.decisionFilter.reasons.map((r, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
              {asset.decisionFilter.action === "Entrar" ? <CheckCircle2 size={16} className="text-success shrink-0 mt-0.5" /> :
               asset.decisionFilter.action === "Esperar" ? <Clock size={16} className="text-warning shrink-0 mt-0.5" /> :
               <XCircle size={16} className="text-destructive shrink-0 mt-0.5" />}
              {r}
            </li>
          ))}
        </ul>
      </div>

      {/* 1️⃣2️⃣ DETECÇÃO DE MANIPULAÇÃO (SMART MONEY) */}
      {asset.manipulationDetection?.manipulationDetected && (
        <div className="glass-card p-6 border-l-4 border-l-destructive bg-destructive/10 animate-pulse-glow">
          <div className="flex items-center gap-3 mb-3">
            <AlertTriangle className="text-destructive w-8 h-8" />
            <div>
              <h3 className="font-bold text-destructive text-lg uppercase tracking-wider">{t('manipulation_alert')}</h3>
              <p className="text-xs font-semibold text-destructive/80">{t('identified')}: {asset.manipulationDetection.type}</p>
            </div>
            <div className="ml-auto text-right">
              <span className="text-2xl font-black text-destructive">{asset.manipulationDetection.probability}%</span>
              <p className="text-[10px] uppercase text-destructive/70">{t('probability')}</p>
            </div>
          </div>
          <p className="text-sm text-foreground/90 mt-2 p-3 bg-background/50 rounded-lg">
            {asset.manipulationDetection.justification}
          </p>
        </div>
      )}

          {/* 🧠 JUSTIFICATIVA INTELIGENTE DO SINAL */}
          {asset.detailedAnalysis && (
            <div className="space-y-6">
              <div className="glass-premium p-0 overflow-hidden border-2 border-primary/20 relative">
                <div className="bg-primary/10 px-8 py-4 border-b border-primary/20 flex items-center justify-between gap-4">
                   <div className="flex items-center gap-3">
                     <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
                        <BarChart3 size={22} className="text-primary" />
                     </div>
                     <div>
                        <h3 className="font-black text-base uppercase tracking-widest text-white">Análise Estratégica Alpha</h3>
                        <p className="text-[10px] text-primary font-black uppercase tracking-tighter">Motor de Inteligência Institucional</p>
                     </div>
                   </div>
                   <div className="flex items-center gap-3">
                     {asset.detailedAnalysis.tradeContextLabel && !isFree && (
                       <span className={cn(
                         "text-[10px] font-black px-3 py-1 rounded-full border",
                         asset.detailedAnalysis.tradeContextLabel.includes("TENDÊNCIA") && !asset.detailedAnalysis.tradeContextLabel.includes("CONTRA")
                          ? "bg-success/20 text-success border-success/30"
                          : "bg-amber-500/20 text-amber-400 border-amber-500/30 animate-pulse"
                       )}>
                         {asset.detailedAnalysis.tradeContextLabel}
                       </span>
                     )}
                     {isFree && <Lock size={16} className="text-amber-500" />}
                   </div>
                </div>
                {isFree ? (
                  <div className="p-16 flex flex-col items-center justify-center text-center bg-black/60 backdrop-blur-sm">
                    <Lock size={64} className="text-amber-500 mb-6 opacity-80" />
                    <p className="text-lg font-black text-amber-500 uppercase tracking-widest mb-2">Relatório de Elite Bloqueado</p>
                    <p className="text-sm text-white/50 max-w-lg mx-auto mb-8 leading-relaxed">A análise institucional de alta densidade, mapeamento de alvos estruturais e cenários de probabilidade são exclusivos para membros Premium.</p>
                    <button onClick={() => {}} className="px-10 py-4 bg-gradient-to-r from-amber-500 to-orange-500 text-white font-black text-sm uppercase tracking-widest rounded-2xl hover:scale-105 transition-transform shadow-xl shadow-amber-500/20">
                      Fazer Upgrade Agora
                    </button>
                  </div>
                ) : (
                  <>
                    {asset.detailedAnalysis.tradeContextWarning && !asset.cockpit && (
                      <div className="px-8 py-3 bg-amber-500/5 border-b border-amber-500/10 flex items-center gap-3">
                        <AlertTriangle size={16} className="text-amber-400 shrink-0" />
                        <p className="text-xs font-bold text-amber-400/90 uppercase tracking-tight">
                          {asset.detailedAnalysis.tradeContextWarning}
                        </p>
                      </div>
                    )}

                    {/* 🚀 NOVO COCKPIT DE DECISÃO (v3.0) */}
                    {asset.cockpit ? (
                      <div className="p-8 space-y-8">
                        {/* 1. CONTEXTO & 2. ZONAS */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                          {/* 📍 CONTEXTO DO MOVIMENTO */}
                          <div className="glass-premium p-6 border-l-4 border-l-primary relative overflow-hidden group">
                            <div className="absolute -right-8 -top-8 p-12 opacity-5 group-hover:opacity-10 transition-opacity rotate-12">
                              <Map size={120} className="text-primary" />
                            </div>
                            <div className="flex items-center gap-3 mb-6">
                              <div className="p-2.5 rounded-xl bg-primary/20 text-primary">
                                <Compass size={20} />
                              </div>
                              <div>
                                <h3 className="font-black text-sm uppercase tracking-widest text-white">📍 Contexto do Movimento</h3>
                                <p className="text-[10px] text-primary font-bold uppercase tracking-tighter">Localização na Estrutura</p>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-6">
                              <div className="space-y-1">
                                <p className="text-[9px] font-black text-white/30 uppercase tracking-widest">Estrutura</p>
                                <p className="text-xs font-black text-white">{asset.cockpit.context.structure}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-black text-white/30 uppercase tracking-widest">Status EMA 50</p>
                                <p className={cn("text-xs font-black", asset.cockpit.context.ema50Status.includes('Acima') ? 'text-success' : 'text-destructive')}>
                                  {asset.cockpit.context.ema50Status}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-black text-white/30 uppercase tracking-widest">Afastamento ATR</p>
                                <p className={cn("text-xs font-black", asset.cockpit.context.atrStretch === 'Esticado' ? 'text-amber-500' : 'text-white/60')}>
                                  {asset.cockpit.context.atrStretch}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-black text-white/30 uppercase tracking-widest">Alvo Recente</p>
                                <p className="text-xs font-black text-white/60">{asset.cockpit.context.proximityToResistance}</p>
                              </div>
                            </div>
                          </div>

                          {/* 🎯 ZONAS OPERACIONAIS */}
                          <div className="glass-premium p-6 border-l-4 border-l-accent relative overflow-hidden group">
                            <div className="absolute -right-8 -top-8 p-12 opacity-5 group-hover:opacity-10 transition-opacity rotate-12">
                              <Target size={120} className="text-accent" />
                            </div>
                            <div className="flex items-center gap-3 mb-6">
                              <div className="p-2.5 rounded-xl bg-accent/20 text-accent">
                                <LayoutDashboard size={20} />
                              </div>
                              <div>
                                <h3 className="font-black text-sm uppercase tracking-widest text-white">🎯 Zonas de Interesse</h3>
                                <p className="text-[10px] text-accent font-bold uppercase tracking-tighter">Níveis Institucionais</p>
                              </div>
                            </div>
                            <div className="space-y-3">
                              <div className="flex items-center justify-between p-3 rounded-2xl bg-success/5 border border-success/10 hover:bg-success/10 transition-colors">
                                <div>
                                  <p className="text-[10px] font-black text-success uppercase">Zona de Compra</p>
                                  <p className="text-xs font-black text-white/90">{asset.cockpit.zones.buyZone.range}</p>
                                </div>
                                <span className="text-[9px] font-bold text-white/30 italic uppercase tracking-tighter">{asset.cockpit.zones.buyZone.reason}</span>
                              </div>
                              <div className="flex items-center justify-between p-3 rounded-2xl bg-destructive/5 border border-destructive/10 hover:bg-destructive/10 transition-colors">
                                <div>
                                  <p className="text-[10px] font-black text-destructive uppercase">Zona de Venda</p>
                                  <p className="text-xs font-black text-white/90">{asset.cockpit.zones.sellZone.range}</p>
                                </div>
                                <span className="text-[9px] font-bold text-white/30 italic uppercase tracking-tighter">{asset.cockpit.zones.sellZone.reason}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* 📊 INDICADORES & ⚠️ ALERTAS */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                          <div className="glass-premium p-6 border-l-4 border-l-primary/40">
                            <div className="flex items-center gap-3 mb-6">
                              <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                                <Activity size={20} />
                              </div>
                              <h3 className="font-black text-sm uppercase tracking-widest text-white">📊 Leitura Técnica</h3>
                            </div>
                            <div className="grid grid-cols-3 gap-3">
                              <div className="p-3 rounded-2xl bg-white/5 border border-white/5 text-center group hover:bg-white/10 transition-all">
                                <p className="text-[9px] font-black text-white/20 uppercase mb-2">RSI ({asset.cockpit.indicators.rsi.value})</p>
                                <p className="text-[10px] font-black text-white leading-tight uppercase">{asset.cockpit.indicators.rsi.interpretation}</p>
                              </div>
                              <div className="p-3 rounded-2xl bg-white/5 border border-white/5 text-center group hover:bg-white/10 transition-all">
                                <p className="text-[9px] font-black text-white/20 uppercase mb-2">MACD</p>
                                <p className="text-[10px] font-black text-white leading-tight uppercase">{asset.cockpit.indicators.macd.momentum}</p>
                              </div>
                              <div className="p-3 rounded-2xl bg-white/5 border border-white/5 text-center group hover:bg-white/10 transition-all">
                                <p className="text-[9px] font-black text-white/20 uppercase mb-2">Volume</p>
                                <p className="text-[10px] font-black text-white leading-tight uppercase">{asset.cockpit.indicators.volume.continuity}</p>
                              </div>
                            </div>
                          </div>

                          <div className="glass-premium p-6 border-l-4 border-l-amber-500">
                            <div className="flex items-center gap-3 mb-6">
                              <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500">
                                <AlertTriangle size={20} />
                              </div>
                              <h3 className="font-black text-sm uppercase tracking-widest text-white">⚠️ Alertas de Risco</h3>
                            </div>
                            <div className="space-y-2.5">
                              {asset.cockpit.alerts.map((alert, i) => (
                                <div key={i} className={cn(
                                  "flex items-center gap-3 p-3 rounded-2xl border transition-all",
                                  alert.type === 'RISK' ? 'bg-destructive/10 border-destructive/20 text-destructive' :
                                  alert.type === 'WARNING' ? 'bg-amber-500/10 border-amber-500/20 text-amber-500' :
                                  'bg-success/10 border-success/20 text-success'
                                )}>
                                  <div className="shrink-0 p-1.5 rounded-lg bg-black/20">
                                    {alert.type === 'RISK' ? <Zap size={14} /> : alert.type === 'WARNING' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
                                  </div>
                                  <p className="text-[10px] font-black uppercase tracking-tight">{alert.message}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* 🏦 INSTITUCIONAL & 📌 PLANO */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                          <div className="glass-premium p-6 border-l-4 border-l-purple-500">
                            <div className="flex items-center gap-3 mb-6">
                              <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-500">
                                <Database size={20} />
                              </div>
                              <h3 className="font-black text-sm uppercase tracking-widest text-white">🏦 Leitura Institutional (SMC)</h3>
                            </div>
                            <div className="space-y-4">
                              <div className="flex items-center justify-between p-3 rounded-xl bg-black/20">
                                <span className="text-[10px] text-white/30 font-black uppercase tracking-widest">Liquidez Superior</span>
                                <span className="font-black text-xs text-destructive number-mono">{asset.cockpit.institutional.liquidityAbove}</span>
                              </div>
                              <div className="flex items-center justify-between p-3 rounded-xl bg-black/20">
                                <span className="text-[10px] text-white/30 font-black uppercase tracking-widest">Liquidez Inferior</span>
                                <span className="font-black text-xs text-success number-mono">{asset.cockpit.institutional.liquidityBelow}</span>
                              </div>
                              <div className="flex items-center justify-between p-3 rounded-xl bg-black/20">
                                <span className="text-[10px] text-white/30 font-black uppercase tracking-widest">Último Sweep</span>
                                <span className="font-black text-xs text-primary">{asset.cockpit.institutional.sweep}</span>
                              </div>
                            </div>
                          </div>

                          <div className="glass-premium p-6 border-l-4 border-l-success bg-success/5 border-2 border-success/20">
                            <div className="flex items-center gap-3 mb-6">
                              <div className="p-2.5 rounded-xl bg-success/20 text-success">
                                <Target size={20} />
                              </div>
                              <h3 className="font-black text-sm uppercase tracking-widest text-white">📌 Sugestão de Trade</h3>
                            </div>
                            <div className="space-y-5">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black text-white/20 uppercase tracking-widest">Veredito</span>
                                <span className={cn(
                                  "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border shadow-lg",
                                  asset.cockpit.tradePlan.action.includes('COMPRA') ? 'bg-success text-white border-success/40 shadow-success/20' :
                                  asset.cockpit.tradePlan.action.includes('VENDA') ? 'bg-destructive text-white border-destructive/40 shadow-destructive/20' :
                                  'bg-white/10 text-white/40 border-white/20'
                                )}>
                                  {asset.cockpit.tradePlan.action}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-3">
                                <div className="p-3 rounded-2xl bg-black/60 border border-white/5 text-center">
                                  <p className="text-[9px] font-black text-white/20 uppercase mb-1">Entrada</p>
                                  <p className="text-xs font-black text-primary number-mono">{asset.cockpit.tradePlan.idealEntry}</p>
                                </div>
                                <div className="p-3 rounded-2xl bg-black/60 border border-white/5 text-center">
                                  <p className="text-[9px] font-black text-white/20 uppercase mb-1">Alvo (TP)</p>
                                  <p className="text-xs font-black text-success number-mono">{asset.cockpit.tradePlan.tp}</p>
                                </div>
                                <div className="p-3 rounded-2xl bg-black/60 border border-white/5 text-center">
                                  <p className="text-[9px] font-black text-white/20 uppercase mb-1">Stop (SL)</p>
                                  <p className="text-xs font-black text-destructive number-mono">{asset.cockpit.tradePlan.sl}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* 🧮 SCORE EXPLICADO */}
                        <div className="glass-premium p-8 border-l-4 border-l-primary bg-primary/5 border-2 border-primary/20 shadow-2xl shadow-primary/5">
                          <div className="flex items-center justify-between mb-8">
                            <div className="flex items-center gap-4">
                              <div className="p-3 rounded-2xl bg-primary/20 text-primary">
                                <Scale size={24} />
                              </div>
                              <div>
                                <h3 className="font-black text-base uppercase tracking-widest text-white">🧮 Score Alpha Explicado</h3>
                                <p className="text-[10px] text-white/30 font-bold uppercase tracking-tighter">Transparência Total na Pontuação</p>
                              </div>
                            </div>
                            <div className="text-right">
                              <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-1">Confiança Final</p>
                              <p className="text-4xl font-black text-white tracking-tighter">
                                {asset.cockpit.finalScore}
                                <span className="text-lg text-white/20 ml-1">/10</span>
                              </p>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                            {asset.cockpit.scoreBreakdown.map((item, i) => (
                              <div key={i} className="p-4 rounded-2xl bg-black/60 border border-white/5 flex flex-col items-center gap-2 group hover:border-primary/40 transition-all">
                                <span className="text-[10px] font-black text-white/20 uppercase tracking-tight text-center">{item.label}</span>
                                <span className={cn(
                                  "text-lg font-black",
                                  item.value.startsWith('+') ? 'text-success' : item.value.startsWith('-') ? 'text-destructive' : 'text-white/40'
                                )}>
                                  {item.value}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        {asset.detailedAnalysis.tradeContextWarning && (
                          <div className="px-8 py-3 bg-amber-500/5 border-b border-amber-500/10 flex items-center gap-3">
                            <AlertTriangle size={16} className="text-amber-400 shrink-0" />
                            <p className="text-xs font-bold text-amber-400/90 uppercase tracking-tight">
                              {asset.detailedAnalysis.tradeContextWarning}
                            </p>
                          </div>
                        )}
                        <div className="p-8 grid grid-cols-1 lg:grid-cols-2 gap-12">
                          <div className="space-y-8">
                            <div className="space-y-3">
                              <h4 className="text-[11px] font-black text-primary uppercase tracking-widest flex items-center gap-2">
                                 <div className="w-1 h-3 bg-primary rounded-full" /> {t('why_moving')}
                              </h4>
                              <p className="text-base text-white/80 leading-relaxed font-medium">{asset.detailedAnalysis.movementReasoning}</p>
                            </div>
                            <div className="space-y-3">
                              <h4 className="text-[11px] font-black text-primary uppercase tracking-widest flex items-center gap-2">
                                 <div className="w-1 h-3 bg-primary rounded-full" /> {t('target_explanation')}
                              </h4>
                              <p className="text-sm text-white/70 leading-relaxed">{asset.detailedAnalysis.targetExplanation}</p>
                            </div>
                          </div>
                          
                          <div className="space-y-6">
                            <div className="p-6 rounded-2xl bg-success/5 border border-success/10 space-y-3 relative overflow-hidden group">
                              <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                                 <ChevronUp size={48} className="text-success" />
                              </div>
                              <h4 className="text-[11px] font-black text-success uppercase tracking-widest">{t('bullish_scenario')}</h4>
                              <p className="text-sm text-white/80 leading-relaxed relative z-10">{asset.detailedAnalysis.bullishConditions}</p>
                            </div>
                            <div className="p-6 rounded-2xl bg-destructive/5 border border-destructive/10 space-y-3 relative overflow-hidden group">
                              <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                                 <ChevronDown size={48} className="text-destructive" />
                              </div>
                              <h4 className="text-[11px] font-black text-destructive uppercase tracking-widest">{t('bearish_scenario')}</h4>
                              <p className="text-sm text-white/80 leading-relaxed relative z-10">{asset.detailedAnalysis.bearishConditions}</p>
                            </div>
                            
                            <div className="pt-6 border-t border-white/5 grid grid-cols-2 gap-6">
                               <div className="space-y-2">
                                  <h5 className="text-[10px] font-black text-success uppercase flex items-center gap-2">
                                     <CheckCircle2 size={12} /> Quando Entrar
                                  </h5>
                                  <p className="text-xs text-white/40">{asset.detailedAnalysis.operationalPlan?.whyEnter || 'Confirmacao de volume acima da media e estrutura mantendo a direcao.'}</p>
                               </div>
                               <div className="space-y-2">
                                  <h5 className="text-[10px] font-black text-destructive uppercase flex items-center gap-2">
                                     <XCircle size={12} /> Quando Não Entrar
                                  </h5>
                                  <p className="text-xs text-white/40">{asset.detailedAnalysis.operationalPlan?.whyNotEnter || 'Se o preco romper a invalidacao antes da ativacao.'}</p>
                               </div>
                            </div>
                            {asset.detailedAnalysis.operationalPlan && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
                                <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                                  <h5 className="text-[10px] font-black text-white/50 uppercase mb-2">Invalidacao</h5>
                                  <p className="text-xs text-white/55">{asset.detailedAnalysis.operationalPlan.invalidation}</p>
                                </div>
                                <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                                  <h5 className="text-[10px] font-black text-white/50 uppercase mb-2">Confirmacao Necessaria</h5>
                                  <p className="text-xs text-white/55">{asset.detailedAnalysis.operationalPlan.requiredConfirmation}</p>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* 📊 DETALHAMENTO TÉCNICO (INDICADORES) */}
                        {asset.detailedAnalysis.indicatorExplanations && asset.detailedAnalysis.indicatorExplanations.length > 0 && (
                          <div className="px-8 pb-8">
                            <div className="p-6 rounded-2xl bg-white/5 border border-white/10">
                              <h4 className="text-[11px] font-black text-white/60 uppercase tracking-widest mb-4 flex items-center gap-2">
                                 <Compass size={14} className="text-primary" /> Detalhamento Técnico dos Indicadores
                              </h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                {asset.detailedAnalysis.indicatorExplanations.map((exp, i) => (
                                  <div key={i} className="flex gap-3">
                                    <div className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-1.5" />
                                    <p className="text-[11px] font-bold text-white/50 leading-relaxed italic">{exp}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>

      {/* 🚀 NOVO: COCKPIT DE DECISÃO ALPHA (v3.0) */}
      {asset.cockpit && (
        <div className="space-y-8 mb-10">
          <div className="flex items-center gap-4 mb-6">
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-primary/50 to-transparent"></div>
            <div className="flex items-center gap-2 px-6 py-2 rounded-full bg-primary/10 border border-primary/30 backdrop-blur-md">
              <Zap size={18} className="text-primary animate-pulse" />
              <h2 className="text-sm font-black text-white uppercase tracking-[0.2em]">Alpha Spark Decision Cockpit</h2>
            </div>
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-primary/50 to-transparent"></div>
          </div>

          <div className="grid grid-cols-1 gap-6">
            {/* PASSO 1: CONTEXTO DO MOVIMENTO */}
            <div className="glass-premium p-6 border-l-4 border-l-primary/60 relative overflow-hidden group hover:border-l-primary transition-all duration-500">
              <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                <Compass size={80} />
              </div>
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-primary/20 border border-primary/30 flex items-center justify-center shrink-0 shadow-lg shadow-primary/10">
                  <span className="text-xl font-black text-primary">01</span>
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-lg font-black text-white uppercase tracking-wider">Contexto do Movimento</h3>
                      <p className="text-[10px] text-white/40 font-bold uppercase tracking-tighter">Estrutura de Preço e Médias Chave</p>
                    </div>
                    <div className="px-3 py-1 rounded-lg bg-black/40 border border-white/5">
                      <span className="text-[11px] font-black text-primary uppercase">Mapeamento Ativo</span>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="p-4 rounded-xl bg-white/5 border border-white/5 hover:bg-white/10 transition-colors">
                      <p className="text-[9px] font-black text-white/30 uppercase mb-1">Tendência Estrutural</p>
                      <p className="text-sm font-bold text-white">{asset.cockpit.context.structure}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-white/5 border border-white/5 hover:bg-white/10 transition-colors">
                      <p className="text-[9px] font-black text-white/30 uppercase mb-1">Status vs EMA 50</p>
                      <p className={cn("text-sm font-bold", asset.cockpit.context.ema50Status.includes("Acima") ? "text-success" : "text-destructive")}>
                        {asset.cockpit.context.ema50Status}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-white/5 border border-white/5 hover:bg-white/10 transition-colors">
                      <p className="text-[9px] font-black text-white/30 uppercase mb-1">Exaustão (ATR Stretch)</p>
                      <p className={cn("text-sm font-bold", asset.cockpit.context.atrStretch.includes("Esticado") ? "text-warning" : "text-primary")}>
                        {asset.cockpit.context.atrStretch}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* PASSO 2: ZONAS OPERACIONAIS */}
            <div className="glass-premium p-6 border-l-4 border-l-accent/60 relative overflow-hidden group hover:border-l-accent transition-all duration-500">
              <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                <Target size={80} />
              </div>
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-accent/20 border border-accent/30 flex items-center justify-center shrink-0 shadow-lg shadow-accent/10">
                  <span className="text-xl font-black text-accent">02</span>
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-lg font-black text-white uppercase tracking-wider">Zonas de Interesse</h3>
                      <p className="text-[10px] text-white/40 font-bold uppercase tracking-tighter">Liquidez e Blocos de Ordem</p>
                    </div>
                    <div className="flex gap-2">
                      <div className="px-3 py-1 rounded-lg bg-success/10 border border-success/20">
                        <span className="text-[9px] font-black text-success uppercase">Compra</span>
                      </div>
                      <div className="px-3 py-1 rounded-lg bg-destructive/10 border border-destructive/20">
                        <span className="text-[9px] font-black text-destructive uppercase">Venda</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-xl bg-success/5 border border-success/20 relative">
                      <div className="absolute top-2 right-2 w-2 h-2 rounded-full bg-success animate-pulse" />
                      <p className="text-[9px] font-black text-success/50 uppercase mb-1">Zona de Compra</p>
                      <p className="text-sm font-black text-white mb-1">{asset.cockpit.zones.buyZone.range}</p>
                      <p className="text-[10px] text-white/40 leading-tight italic">{asset.cockpit.zones.buyZone.reason}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-destructive/5 border border-destructive/20">
                      <p className="text-[9px] font-black text-destructive/50 uppercase mb-1">Zona de Venda</p>
                      <p className="text-sm font-black text-white mb-1">{asset.cockpit.zones.sellZone.range}</p>
                      <p className="text-[10px] text-white/40 leading-tight italic">{asset.cockpit.zones.sellZone.reason}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-white/5 border border-white/5">
                      <p className="text-[9px] font-black text-white/30 uppercase mb-1">Zona de Risco / Neutra</p>
                      <p className="text-sm font-black text-white mb-1">{asset.cockpit.zones.neutralZone.range}</p>
                      <p className="text-[10px] text-warning font-bold uppercase">{asset.cockpit.zones.neutralZone.status}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* PASSO 3 & 4: FLUXO E SENTIMENTO (GRID) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* FLUXO INSTITUCIONAL */}
              <div className="glass-premium p-6 border-l-4 border-l-primary relative">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
                    <span className="text-sm font-black text-primary">03</span>
                  </div>
                  <h3 className="font-black text-white uppercase tracking-widest">Fluxo Institucional</h3>
                </div>
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                    <div className="flex items-center gap-2">
                      <Activity size={14} className="text-primary" />
                      <span className="text-xs text-white/60">Volume Momentum</span>
                    </div>
                    <span className="text-xs font-black text-white uppercase">{asset.cockpit.indicators.volume.status}</span>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                    <div className="flex items-center gap-2">
                      <Layers size={14} className="text-primary" />
                      <span className="text-xs text-white/60">Liquidez Acima</span>
                    </div>
                    <span className="text-xs font-black text-destructive">{asset.cockpit.institutional.liquidityAbove}</span>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                    <div className="flex items-center gap-2">
                      <Layers size={14} className="text-primary" />
                      <span className="text-xs text-white/60">Liquidez Abaixo</span>
                    </div>
                    <span className="text-xs font-black text-success">{asset.cockpit.institutional.liquidityBelow}</span>
                  </div>
                </div>
              </div>

              {/* ALERTAS E SENTIMENTO */}
              <div className="glass-premium p-6 border-l-4 border-l-warning relative">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-10 h-10 rounded-xl bg-warning/20 flex items-center justify-center">
                    <span className="text-sm font-black text-warning">04</span>
                  </div>
                  <h3 className="font-black text-white uppercase tracking-widest">Alertas & Filtros</h3>
                </div>
                <div className="space-y-3">
                  {asset.cockpit.alerts.map((alert, idx) => (
                    <div key={idx} className={cn(
                      "p-3 rounded-xl border flex items-start gap-3",
                      alert.type === 'danger' ? "bg-destructive/10 border-destructive/20 text-destructive" :
                      alert.type === 'warning' ? "bg-warning/10 border-warning/20 text-warning" : "bg-primary/10 border-primary/20 text-primary"
                    )}>
                      <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                      <p className="text-[11px] font-bold leading-tight">{alert.message}</p>
                    </div>
                  ))}
                  {asset.cockpit.alerts.length === 0 && (
                    <div className="p-8 text-center bg-white/5 rounded-2xl border border-dashed border-white/10">
                      <ShieldCheck size={24} className="mx-auto mb-2 text-success opacity-50" />
                      <p className="text-xs text-white/40 font-bold uppercase">Nenhum Impedimento Detectado</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* PASSO 5 & 6: CHECKLIST E SNIPER */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
               {/* CHECKLIST */}
               <div className="glass-premium p-6 border-l-4 border-l-white/20">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
                      <span className="text-sm font-black text-white">05</span>
                    </div>
                    <h3 className="font-black text-white uppercase tracking-widest">Confirmações Chave</h3>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {asset.cockpit.scoreBreakdown.map((item, idx) => (
                      <div key={idx} className="p-3 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between">
                        <span className="text-[10px] text-white/40 font-bold uppercase">{item.label}</span>
                        <span className={cn(
                          "text-[10px] font-black uppercase px-2 py-0.5 rounded",
                          item.value === "OK" ? "bg-success/20 text-success" : "bg-warning/20 text-warning"
                        )}>{item.value}</span>
                      </div>
                    ))}
                  </div>
               </div>

               {/* ESTRATÉGIA SNIPER */}
               <div className="glass-premium p-6 border-l-4 border-l-success">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-10 h-10 rounded-xl bg-success/20 flex items-center justify-center">
                      <span className="text-sm font-black text-success">06</span>
                    </div>
                    <h3 className="font-black text-white uppercase tracking-widest">Estratégia Sniper</h3>
                  </div>
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <p className="text-[9px] font-black text-white/30 uppercase">Entrada Sugerida</p>
                        <p className="text-lg font-black text-white number-mono">{asset.cockpit.tradePlan.idealEntry}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[9px] font-black text-white/30 uppercase">Confirmação</p>
                        <p className="text-xs font-bold text-success italic leading-tight">{asset.cockpit.tradePlan.confirmation}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4 pt-4 border-t border-white/5">
                      <div className="space-y-1">
                        <p className="text-[9px] font-black text-success/50 uppercase">Alvo (TP)</p>
                        <p className="text-sm font-black text-success number-mono">{asset.cockpit.tradePlan.tp}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[9px] font-black text-destructive/50 uppercase">Proteção (SL)</p>
                        <p className="text-sm font-black text-destructive number-mono">{asset.cockpit.tradePlan.sl}</p>
                      </div>
                    </div>
                  </div>
               </div>
            </div>

            {/* PASSO 7: VEREDITO ALPHA */}
            <div className="relative">
              <div className="absolute inset-0 bg-primary/20 blur-[100px] rounded-full"></div>
              <div className="relative glass-premium p-8 border-2 border-primary/50 shadow-[0_0_50px_rgba(31,111,235,0.2)]">
                <div className="flex flex-col md:flex-row items-center gap-8">
                  <div className="w-24 h-24 rounded-full border-4 border-primary/30 flex items-center justify-center relative bg-black/60">
                    <div className="absolute inset-0 border-t-4 border-primary rounded-full animate-spin"></div>
                    <span className="text-3xl font-black text-white">{asset.cockpit.finalScore}</span>
                  </div>
                  <div className="flex-1 text-center md:text-left">
                    <div className="flex items-center justify-center md:justify-start gap-3 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center">
                        <span className="text-sm font-black text-primary">07</span>
                      </div>
                      <h3 className="text-2xl font-black text-white uppercase tracking-tighter italic">Veredito Alpha Spark</h3>
                    </div>
                    <p className="text-lg font-bold text-primary mb-2">Ação Recomendada: <span className="uppercase italic">{asset.cockpit.tradePlan.action}</span></p>
                    <p className="text-xs text-white/50 leading-relaxed max-w-2xl">
                      A análise institucional confirmou a estrutura de preço atual. O risco/retorno está validado pelos filtros de exaustão e fluxo de ordens. Execute apenas após a confirmação do gatilho técnico no candle de H1.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 shrink-0">
                    <button className="px-8 py-3 rounded-xl bg-primary text-white font-black uppercase tracking-widest hover:bg-primary/80 transition-all shadow-[0_0_20px_rgba(31,111,235,0.4)]">
                      Executar Agora
                    </button>
                    <button className="px-8 py-3 rounded-xl bg-white/5 border border-white/10 text-white/60 font-black uppercase tracking-widest hover:bg-white/10 transition-all">
                      Avisar no Telegram
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🔍 PAINÉIS LEGADOS (Ocultos se o Cockpit estiver ativo) */}
      {!asset.cockpit && (

        <>
          {/* 🔍 NOVO: PAINEL DE AUDITORIA INSTITUCIONAL (v2.1) */}
          <div className="glass-premium p-0 overflow-hidden border border-primary/20 bg-primary/5 mb-8">
            <div className="bg-primary/10 px-6 py-4 border-b border-primary/20 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Shield size={20} className="text-primary" />
                <h3 className="font-black text-base uppercase tracking-widest text-white">Auditoria Institucional (Adaptive v2.1)</h3>
              </div>
              {instFlow.adx?.value !== undefined && (
                <div className="flex items-center gap-3">
                  <span className={cn(
                    "text-[10px] font-black px-3 py-1 rounded-full border transition-all",
                    (instFlow.adx?.value || 0) > 25 ? "bg-success/20 text-success border-success/30 shadow-[0_0_10px_rgba(34,197,94,0.2)]" : "bg-white/10 text-white/40 border-white/10"
                  )}>
                    ADX: {(instFlow.adx?.value || 0).toFixed(1)} {(instFlow.adx?.prevValue || 0) < (instFlow.adx?.value || 0) ? "↑" : "↓"}
                  </span>
                </div>
              )}
            </div>
            <div className="p-8 grid grid-cols-2 lg:grid-cols-4 gap-8">
              {/* Momentum Check */}
              <div className="space-y-2">
                <p className="text-[10px] font-black text-white/30 uppercase tracking-widest">Momentum Trend</p>
                <div className="flex items-center gap-3">
                   {instFlow.adx?.value > 25 ? (
                     <div className="flex items-center gap-2 text-success">
                        <CheckCircle2 size={18} />
                        <span className="text-sm font-black uppercase">ADX Confirmado</span>
                     </div>
                   ) : (
                     <div className="flex items-center gap-2 text-white/20">
                        <Activity size={18} />
                        <span className="text-sm font-black uppercase">Trend Neutra</span>
                     </div>
                   )}
                </div>
              </div>

              {/* Volume Momentum Bias */}
              <div className="space-y-2">
                <p className="text-[10px] font-black text-white/30 uppercase tracking-widest">Pressão de volume</p>
                <div className="flex items-center gap-3">
                   <div className={cn(
                     "w-3 h-3 rounded-full",
                     (instFlow.long?.volumeMomentumBullish || instFlow.short?.volumeMomentumBearish) ? "bg-primary animate-pulse shadow-[0_0_12px_rgba(31,111,235,0.6)]" : "bg-white/10"
                   )} />
                   <span className="text-sm font-black text-white uppercase">
                     {instFlow.long?.volumeMomentumBullish ? "Volume Bullish" : instFlow.short?.volumeMomentumBearish ? "Volume Bearish" : "Volume Neutro"}
                   </span>
                </div>
              </div>

              {/* Squeeze Alert */}
              <div className="space-y-2">
                <p className="text-[10px] font-black text-white/30 uppercase tracking-widest">Squeeze Risk</p>
                <div className="flex items-center gap-3">
                   {instFlow.long?.shortSqueeze || instFlow.short?.longSqueeze ? (
                     <div className="flex items-center gap-2 text-accent">
                        <Zap size={18} className="animate-bounce" />
                        <span className="text-sm font-black uppercase">Risco de Squeeze!</span>
                     </div>
                   ) : (
                     <div className="flex items-center gap-2 text-white/20">
                        <Activity size={18} />
                        <span className="text-sm font-black uppercase">Risco Normal</span>
                     </div>
                   )}
                </div>
              </div>

              {/* Entry Type */}
              <div className="space-y-2">
                <p className="text-[10px] font-black text-white/30 uppercase tracking-widest">Modo de Execução</p>
                <div className="flex items-center gap-3 text-white/60">
                   <Target size={18} className="text-primary" />
                   <span className="text-sm font-black uppercase tracking-tighter">Pullback ATR (0.5x)</span>
                </div>
              </div>
            </div>
            
            {/* Detailed Confluences Banner */}
            <div className="px-8 pb-8">
               <div className="p-4 bg-black/60 rounded-2xl border border-white/5 flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 text-[10px] font-black text-white/20 uppercase mr-2 border-r border-white/10 pr-4">
                     <Activity size={14} /> Confluências
                  </div>
                  {instFlow.long?.confluences?.map((c: any, i: number) => (
                    <span key={`l-${i}`} className="text-[11px] font-black text-success bg-success/10 px-3 py-1 rounded-xl border border-success/20 flex items-center gap-1.5 animate-in fade-in zoom-in duration-300">
                       <CheckCircle2 size={12} /> {c}
                    </span>
                  ))}
                  {instFlow.short?.confluences?.map((c: any, i: number) => (
                    <span key={`s-${i}`} className="text-[11px] font-black text-destructive bg-destructive/10 px-3 py-1 rounded-xl border border-destructive/20 flex items-center gap-1.5 animate-in fade-in zoom-in duration-300">
                       <CheckCircle2 size={12} /> {c}
                    </span>
                  ))}
                  {(!instFlow.long?.confluences?.length && !instFlow.short?.confluences?.length) && (
                    <span className="text-[11px] font-bold text-white/20 italic">Aguardando gatilhos de agressão institucional em tempo real...</span>
                  )}
               </div>
            </div>
          </div>

          {/* 🔍 PAINEL TÉCNICO SMART MONEY (SMC) — Compact */}
          <div className="glass-card p-0 overflow-hidden border border-white/10 bg-black/40 mb-8">
            <div className="bg-white/5 px-4 py-2.5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers size={15} className="text-primary" />
                <h3 className="font-black text-[11px] uppercase tracking-widest text-white">{t('technical_data_smc')}</h3>
              </div>
              <div className="flex items-center gap-2">
                {asset.smartMoneyData?.bosDetected && (
                  <span className="bg-success/20 text-success text-[9px] font-black px-2 py-0.5 rounded-full border border-success/30">BOS ✓</span>
                )}
                {asset.smartMoneyData?.chochDetected && (
                  <span className="bg-accent/20 text-accent text-[9px] font-black px-2 py-0.5 rounded-full border border-accent/30">CHoCH ✓</span>
                )}
              </div>
            </div>

            <div className="p-4 grid grid-cols-3 gap-4">
              {/* ── Order Blocks ── */}
              <div className="space-y-2">
                <p className="text-[9px] font-black text-white/30 uppercase tracking-widest flex items-center gap-1">
                  <Box size={10} className="text-primary" /> OBs
                </p>
                {asset.smartMoneyData?.orderBlocks?.length > 0 ? (
                  asset.smartMoneyData.orderBlocks.slice(0, 3).map((ob: any, i: number) => (
                    <div key={i} className={cn(
                      "flex items-center justify-between px-2 py-1.5 rounded-lg border",
                      ob.type === 'bullish'
                        ? "bg-success/5 border-success/20"
                        : "bg-destructive/5 border-destructive/20"
                    )}>
                      <span className={cn("text-[9px] font-black uppercase", ob.type === 'bullish' ? 'text-success' : 'text-destructive')}>
                        {ob.type === 'bullish' ? '▲' : '▼'} {ob.strength === 'Forte' ? '●●' : '●○'}
                      </span>
                      <span className="text-[10px] font-bold text-white number-mono">{ob.price}</span>
                    </div>
                  ))
                ) : (
                  <p className="text-[9px] text-white/20 italic pt-1">{t('no_relevant_ob')}</p>
                )}
              </div>

              {/* ── Fair Value Gaps ── */}
              <div className="space-y-2">
                <p className="text-[9px] font-black text-white/30 uppercase tracking-widest flex items-center gap-1">
                  <Activity size={10} className="text-accent" /> FVGs
                </p>
                {asset.smartMoneyData?.fvgs?.length > 0 ? (
                  asset.smartMoneyData.fvgs.slice(0, 4).map((fvg: any, i: number) => (
                    <div key={i} className={cn(
                      "px-2 py-1.5 rounded-lg border",
                      fvg.type === 'bullish'
                        ? "bg-success/5 border-success/20"
                        : "bg-destructive/5 border-destructive/20"
                    )}>
                      <div className="flex items-center justify-between">
                        <span className={cn("text-[9px] font-black", fvg.type === 'bullish' ? 'text-success' : 'text-destructive')}>
                          {fvg.type === 'bullish' ? '▲' : '▼'}
                        </span>
                        <span className="text-[9px] font-bold text-white/70 number-mono">{fvg.gap}</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-[9px] text-white/20 italic pt-1">{t('no_liquidity_gaps')}</p>
                )}
                {(asset.smartMoneyData?.fvgs?.length ?? 0) > 4 && (
                  <p className="text-[9px] text-white/20 text-center">+{asset.smartMoneyData.fvgs.length - 4} mais</p>
                )}
              </div>

              {/* ── Liquidity Zones ── */}
              <div className="space-y-2">
                <p className="text-[9px] font-black text-white/30 uppercase tracking-widest flex items-center gap-1">
                  <Zap size={10} className="text-yellow-400" /> Liquidez
                </p>
                {(asset.smartMoneyData?.liquidityZones?.length ?? 0) > 0 ? (
                  <div className="space-y-1.5">
                    {asset.smartMoneyData.liquidityZones
                      .filter((z: any) => parseFloat(z.price) > asset.price)
                      .sort((a: any, b: any) => parseFloat(a.price) - parseFloat(b.price))
                      .slice(0, 3)
                      .map((liq: any, i: number) => (
                        <div key={`a${i}`} className="flex items-center justify-between px-2 py-1 rounded bg-destructive/5 border border-destructive/10">
                          <span className="text-[9px] text-red-400 font-black">↑ R</span>
                          <span className="text-[9px] font-bold text-white/70 number-mono">{liq.price}</span>
                        </div>
                      ))}
                    <div className="border-t border-white/10 my-1" />
                    {asset.smartMoneyData.liquidityZones
                      .filter((z: any) => parseFloat(z.price) < asset.price)
                      .sort((a: any, b: any) => parseFloat(b.price) - parseFloat(a.price))
                      .slice(0, 3)
                      .map((liq: any, i: number) => (
                        <div key={`b${i}`} className="flex items-center justify-between px-2 py-1 rounded bg-success/5 border border-success/10">
                          <span className="text-[9px] text-green-400 font-black">↓ S</span>
                          <span className="text-[9px] font-bold text-white/70 number-mono">{liq.price}</span>
                        </div>
                      ))}
                  </div>
                ) : (
                  <p className="text-[9px] text-white/20 italic pt-1">{t('liquidity_captured')}</p>
                )}
              </div>
            </div>
          </div>

          {/* 3️⃣ CENÁRIO DO MERCADO */}
          <div className="glass-card p-5 mb-8">
            <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
              <Eye size={18} className="text-primary" />
              {t('market_scenario')}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-secondary/30">
                <p className="text-xs text-muted-foreground mb-1">{t('main_trend')}</p>
                <p className="text-sm font-semibold text-foreground">{asset.marketScenario.trend === "Alta" ? "📈" : asset.marketScenario.trend === "Baixa" ? "📉" : "↔️"} {asset.marketScenario.trend}</p>
              </div>
              <div className="p-3 rounded-lg bg-secondary/30">
                <p className="text-xs text-muted-foreground mb-1">{t('current_situation')}</p>
                <p className="text-sm font-semibold text-foreground">{asset.marketScenario.situation}</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-3">{asset.marketScenario.description}</p>
          </div>

          {/* 8️⃣ CONDIÇÕES DE ENTRADA */}
          <div className="glass-card p-5 mb-8">
            <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
              <Crosshair size={18} className="text-accent" />
              {t('entry_conditions')}
            </h3>
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-success/5 border border-success/20">
                <p className="text-xs font-medium text-success mb-1">📍 {t('when_to_enter')}:</p>
                <p className="text-sm text-muted-foreground">{asset.entryConditions.whenToEnter}</p>
              </div>
              <div className="p-3 rounded-lg bg-destructive/5 border border-destructive/20">
                <p className="text-xs font-medium text-destructive mb-1">📍 {t('when_not_to_enter')}:</p>
                <p className="text-sm text-muted-foreground">{asset.entryConditions.whenNotToEnter}</p>
              </div>
            </div>
          </div>

          {/* 9️⃣ ESTRATÉGIA DE TRADE */}
          <div className="glass-card p-5 mb-8">
            <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
              <Target size={18} className="text-primary" />
              {t('trade_strategy')}
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
              <div className="p-3 rounded-lg bg-primary/10 text-center">
                <p className="text-xs text-muted-foreground mb-1">{t('entry')}</p>
                <p className="text-sm font-bold number-mono text-primary">{asset.entryPrice && asset.entryPrice > 0 ? formatCurrency(asset.entryPrice) : "Aguardar"}</p>
              </div>
              <div className="p-3 rounded-lg bg-success/10 text-center">
                <p className="text-xs text-muted-foreground mb-1 flex items-center justify-center gap-1">{t('take_profit')} {tpSourceBadge}</p>
                <p className="text-sm font-bold number-mono text-success">{renderPrice(asset.tradeStrategy.takeProfit)}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{asset.tradeStrategy.takeProfitReason}</p>
              </div>
              <div className="p-3 rounded-lg bg-destructive/10 text-center">
                <p className="text-xs text-muted-foreground mb-1 flex items-center justify-center gap-1">{t('stop_loss')} {tpSourceBadge}</p>
                <p className="text-sm font-bold number-mono text-destructive">{renderPrice(asset.tradeStrategy.stopLoss)}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{asset.tradeStrategy.stopLossReason}</p>
              </div>
              <div className="p-3 rounded-lg bg-secondary/50 text-center">
                <p className="text-xs text-muted-foreground mb-1">{t('risk_reward')}</p>
                <p className="text-sm font-bold number-mono text-foreground">{asset.tradeStrategy.riskReward}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{t('risk')}: {asset.tradeStrategy.riskLevel}</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground italic">{asset.tradeStrategy.entry}</p>
          </div>

          {/* 🚀 NOVO: GESTÃO SNIPER (Vindo do Motor Oficial) */}
          {asset.management && (
            <div className="glass-card p-5 border-2 border-primary/30 bg-primary/5 mb-8">
              <div className="flex items-center gap-3 mb-4">
                <Shield size={22} className="text-primary" />
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-widest">{t('sniper_risk_management') || 'Gestão de Risco Alpha'}</h3>
                  <p className="text-[10px] text-primary font-black uppercase tracking-tighter">Proteção de Capital Ativada</p>
                </div>
              </div>
              
              <div className="grid grid-cols-3 gap-3 mb-4">
                <div className="p-3 rounded-xl bg-black/40 border border-white/5 text-center">
                  <p className="text-[9px] font-bold text-white/40 uppercase mb-1">TP1 Parcial</p>
                  <p className="text-sm font-black text-white">{(asset.management.tp1_weight * 100)}%</p>
                </div>
                <div className="p-3 rounded-xl bg-black/40 border border-white/5 text-center">
                  <p className="text-[9px] font-bold text-white/40 uppercase mb-1">TP2 Parcial</p>
                  <p className="text-sm font-black text-white">{(asset.management.tp2_weight * 100)}%</p>
                </div>
                <div className="p-3 rounded-xl bg-black/40 border border-white/5 text-center">
                  <p className="text-[9px] font-bold text-white/40 uppercase mb-1">TP3 Final</p>
                  <p className="text-sm font-black text-white">{(asset.management.tp3_weight * 100)}%</p>
                </div>
              </div>
              
              <div className="p-3 rounded-xl bg-success/10 border border-success/20 flex items-start gap-3">
                <CheckCircle2 size={16} className="text-success shrink-0 mt-0.5" />
                <p className="text-xs font-bold text-white/90 leading-tight">
                  {asset.management.description}
                </p>
              </div>
            </div>
          )}
        </>
      )}

    </div>
  )}

      {/* 🔟 DETECÇÃO DE ARMADILHAS */}
      {asset.traps.length > 0 && (
        <div className="glass-card p-5 border border-warning/30">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <AlertTriangle size={18} className="text-warning" />
            {t('trap_detection')}
          </h3>
          <div className="space-y-2">
            {asset.traps.map((trap, i) => (
              <div key={i} className="flex items-start gap-2 p-3 rounded-lg bg-warning/5">
                <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-foreground">{trap.type}</p>
                  <p className="text-xs text-muted-foreground">{trap.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 💎 NOVO: PERFIL DO PROJETO & FUNDAMENTOS (DESKTOP) */}
      {asset.fundamentals && (
        <div className="glass-card p-0 overflow-hidden border border-white/5 bg-secondary/5">
          <div className="bg-white/5 px-6 py-4 border-b border-white/5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Compass size={22} className="text-accent" />
              <div>
                <h3 className="font-black text-base uppercase tracking-widest text-white">{t('fundamental_profile')}</h3>
                <p className="text-[10px] text-white/40 font-bold uppercase">{asset.fundamentals.setor[0] || 'Blockchain Asset'}</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-[9px] font-bold text-white/40 uppercase tracking-tighter">{t('blockchain')}</p>
                <p className="text-xs font-black text-white uppercase">{asset.fundamentals.blockchain}</p>
              </div>
              <a href={asset.fundamentals.website} target="_blank" rel="noreferrer" className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors">
                <Zap size={18} className="text-primary" />
              </a>
            </div>
          </div>
          
          <div className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-4">
              <h4 className="text-[11px] font-black text-white/40 uppercase tracking-widest">{t('about_project')}</h4>
              <p className="text-sm text-white/70 leading-relaxed">
                {asset.fundamentals.descricao}
              </p>
            </div>
            
            <div className="space-y-6">
              <div className="space-y-3">
                <h4 className="text-[11px] font-black text-white/40 uppercase tracking-widest">{t('tokenomics')}</h4>
                <div className="space-y-2">
                  <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                    <span className="text-xs text-white/40">{t('market_cap')}</span>
                    <span className="text-xs font-black text-white number-mono">
                      ${asset.fundamentals.tokenomics.marketCap ? (asset.fundamentals.tokenomics.marketCap > 1_000_000_000 
                        ? (asset.fundamentals.tokenomics.marketCap / 1_000_000_000).toFixed(2) + 'B' 
                        : (asset.fundamentals.tokenomics.marketCap / 1_000_000).toFixed(2) + 'M') : 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                    <span className="text-xs text-white/40">{t('circulating_supply')}</span>
                    <span className="text-xs font-black text-white number-mono">
                      {asset.fundamentals.tokenomics.circulatingSupply ? (asset.fundamentals.tokenomics.circulatingSupply / 1_000_000).toFixed(1) + 'M' : 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                    <span className="text-xs text-white/40">{t('max_supply')}</span>
                    <span className="text-xs font-black text-white number-mono">
                      {asset.fundamentals.tokenomics.maxSupply ? (asset.fundamentals.tokenomics.maxSupply / 1_000_000).toFixed(1) + 'M' : '∞'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-primary/20 bg-primary/5">
                <div className="flex items-center gap-2 mb-2">
                  <Activity size={14} className="text-primary" />
                  <span className="text-[10px] font-black text-white uppercase">{t('ai_sentiment')}</span>
                </div>
                <p className="text-xs font-bold text-primary">{asset.fundamentals.marketSentiment.label} ({asset.fundamentals.marketSentiment.score} pts)</p>
                <p className="text-[10px] text-white/40 mt-1">{t('sentiment_basis')}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🚀 MOVIMENTO CONFIRMADO */}
      {asset.confirmedMovement.ativo && (
        <div className="glass-card p-5 border-2 border-success/40">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <TrendingUp size={18} className="text-success" />
            <span className="text-success">🚀 {t('confirmed_movement')}</span>
          </h3>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div className="p-3 rounded-lg bg-success/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('strength')}</p>
              <p className={`text-sm font-bold ${asset.confirmedMovement.forca === "FORTE" ? "text-success" : asset.confirmedMovement.forca === "MÉDIO" ? "text-warning" : "text-muted-foreground"}`}>
                {asset.confirmedMovement.forca}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{t('score')}: {asset.confirmedMovement.score}/100</p>
            </div>
            <div className="p-3 rounded-lg bg-success/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('direction')}</p>
              <p className={`text-sm font-bold ${asset.confirmedMovement.direcao === "LONG" ? "text-success" : "text-destructive"}`}>
                {asset.confirmedMovement.direcao === "LONG" ? "🟢" : "🔴"} {asset.confirmedMovement.direcao}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-success/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('status')}</p>
              <p className="text-xs font-medium text-foreground">{t('in_progress')}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mb-2">{asset.confirmedMovement.status}</p>
          <div className="space-y-1">
            {asset.confirmedMovement.detalhes.map((d, i) => (
              <div key={i} className="flex items-start gap-2">
                <TrendingUp size={12} className="text-success shrink-0 mt-0.5" />
                <p className="text-xs text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ⚡ PRÉ-MOVIMENTO */}
      {asset.preMovimento.ativo && !asset.confirmedMovement.ativo && (
        <div className="glass-card p-5 border-2 border-primary/40 glow-primary">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <Zap size={18} className="text-primary" />
            <span className="gradient-text-primary">⚡ {t('pre_movement_detected')}</span>
          </h3>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div className="p-3 rounded-lg bg-primary/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('probability')}</p>
              <p className={`text-sm font-bold ${asset.preMovimento.intensidade === "ALTA" ? "text-success" : asset.preMovimento.intensidade === "MÉDIO" ? "text-warning" : "text-muted-foreground"}`}>
                {asset.preMovimento.intensidade}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{t('score')}: {asset.preMovimento.score}/100</p>
            </div>
            <div className="p-3 rounded-lg bg-primary/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('likely_direction')}</p>
              <p className={`text-sm font-bold ${asset.preMovimento.direcaoProvavel === "LONG" ? "text-success" : "text-destructive"}`}>
                {asset.preMovimento.direcaoProvavel === "LONG" ? "🟢" : "🔴"} {asset.preMovimento.direcaoProvavel}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-primary/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">{t('status')}</p>
              <p className="text-xs font-medium text-foreground">{t('waiting_breakout')}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mb-2">{asset.preMovimento.status}</p>
          <div className="space-y-1">
            {asset.preMovimento.detalhes.map((d, i) => (
              <div key={i} className="flex items-start gap-2">
                <Zap size={12} className="text-primary shrink-0 mt-0.5" />
                <p className="text-xs text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 p-2 rounded bg-warning/10 border border-warning/20">
            <p className="text-[10px] text-warning">⚠️ {t('warning_complementary')}</p>
          </div>
        </div>
      )}

      {/* Leitura do Gráfico */}
      {asset.chartAnalysis && (
        <div className="glass-card p-5">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <MessageSquareText size={18} className="text-primary" />
            {t('chart_reading')}
          </h3>
          <p className="text-sm text-muted-foreground leading-relaxed">{asset.chartAnalysis}</p>
        </div>
      )}

      {/* 📊 GRÁFICO PROFISSIONAL TRADINGVIEW */}
      <div className="glass-card overflow-hidden p-0">
        <div className="flex items-center gap-2 px-5 py-3 border-b border-border/40">
          <BarChart3 size={18} className="text-primary" />
          <h3 className="text-base font-semibold text-foreground">{t('professional_chart')}</h3>
          <span className="text-xs text-muted-foreground ml-1">· powered by lightweight-charts</span>
        </div>
        <TradingChart
          symbol={chartSymbol}
          market={asset.marketType}
          initialPrice={asset.price}
          entryPrice={asset.entryPrice}
          takeProfit={asset.tradeStrategy.takeProfit}
          stopLoss={asset.tradeStrategy.stopLoss}
          analysis={asset.detailedAnalysis}
        />
      </div>

      {/* 7️⃣ SETUP IDENTIFICADO */}
      <CollapsibleSection title={t('setup_identified')} icon={<Zap size={18} className="text-accent" />} isOpen={expandedSections.has("setup")} onToggle={() => toggle("setup")}>
        <div className="p-4 rounded-lg bg-secondary/30">
          <div className="flex items-center justify-between mb-2">
            <span className="font-medium text-foreground">{asset.setup.name}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full ${asset.setup.status === "Confirmado" ? "bg-success/20 text-success" : asset.setup.status === "Aguardando" ? "bg-warning/20 text-warning" : "bg-destructive/20 text-destructive"}`}>
              {asset.setup.status}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{asset.setup.description}</p>
        </div>
      </CollapsibleSection>

      {/* 5️⃣ ESTRUTURA DE MERCADO */}
      <CollapsibleSection title="Estrutura de Mercado (Price Action)" icon={<Layers size={18} className="text-primary" />} isOpen={expandedSections.has("structure")} onToggle={() => toggle("structure")}>
        <div className="space-y-2">
          {[
            { label: "Topos e Fundos", value: asset.marketStructure.topsBottoms },
            { label: "BOS (Break of Structure)", value: asset.marketStructure.bos },
            { label: "CHOCH (Change of Character)", value: asset.marketStructure.choch },
          ].map(item => (
            <div key={item.label} className="p-3 rounded-lg bg-secondary/30">
              <p className="text-xs text-muted-foreground mb-0.5">{item.label}</p>
              <p className="text-sm text-foreground">{item.value}</p>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* 4️⃣ INDICADORES */}
      <CollapsibleSection title="Indicadores Técnicos" icon={<Activity size={18} className="text-primary" />} isOpen={expandedSections.has("indicators")} onToggle={() => toggle("indicators")}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {asset.indicators.map((ind) => (
            <div key={ind.name} className="p-3 rounded-lg bg-secondary/30 hover:bg-secondary/50 transition-colors border border-transparent hover:border-primary/20 group">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-foreground uppercase tracking-tight">{ind.name}</span>
                  <Tooltip>
                    <TooltipTrigger><Info size={13} className="text-muted-foreground group-hover:text-primary transition-colors" /></TooltipTrigger>
                    <TooltipContent className="max-w-xs p-3 bg-popover/95 backdrop-blur-md border-primary/20">
                      <p className="text-[10px] font-black uppercase text-primary mb-1">{ind.name} - Detalhes</p>
                      <p className="text-xs leading-relaxed">{ind.description}</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
                <SignalBadge signal={ind.signal} size="sm" />
              </div>
              <div className="flex items-baseline gap-2 mb-1">
                <p className="text-xs font-black number-mono text-white">{ind.value}</p>
                <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-tighter">Valor Atual</span>
              </div>
              <div className="flex items-center gap-1.5 p-1.5 rounded bg-black/20 mt-1">
                <div className={cn("w-1.5 h-1.5 rounded-full", ind.signal === "Long" ? "bg-success" : ind.signal === "Short" ? "bg-destructive" : "bg-warning")} />
                <p className="text-[10px] font-black text-primary/80 italic uppercase tracking-wider">{ind.interpretation}</p>
              </div>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* Padrões Gráficos */}
      <CollapsibleSection title="Padrões Gráficos" icon={<Target size={18} className="text-accent" />} isOpen={expandedSections.has("patterns")} onToggle={() => toggle("patterns")}>
        <div className="space-y-4">
          {(asset.detectedPatterns || asset.patterns || []).map((p: any) => (
            <div key={p.name} className="rounded-xl bg-secondary/30 border border-white/5 overflow-hidden">
              {/* Header do padrão */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/5">
                <div className="flex items-center gap-3">
                  <span className="font-black text-foreground text-sm">{p.name}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-bold uppercase">
                    {p.type === "reversal" ? "Reversão" : "Continuação"}
                  </span>
                  {p.timeframe && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/20 text-primary font-black">
                      {p.timeframe}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {p.confirmed !== undefined && (
                    <span className={cn(
                      "text-[9px] px-2 py-0.5 rounded-full font-black uppercase",
                      p.confirmed ? "bg-success/20 text-success border border-success/30" : "bg-warning/20 text-warning border border-warning/30"
                    )}>
                      {p.confirmed ? "Confirmado" : "Formando"}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground font-bold">{p.confidence ? `${(p.confidence * 10).toFixed(0)}%` : ''}</span>
                  <SignalBadge signal={p.direction === 'LONG' ? 'Long' : p.direction === 'SHORT' ? 'Short' : p.direction} size="sm" />
                </div>
              </div>
              
              {/* Gráfico real com padrão desenhado */}
              {p.chartSvg && (
                <div className="p-2 bg-black/40">
                  <img 
                    src={p.chartSvg} 
                    alt={`Gráfico ${p.name}`}
                    className="w-full h-auto rounded-lg"
                    style={{ imageRendering: 'crisp-edges' }}
                  />
                </div>
              )}

              {/* Imagem de referência (fallback se não tiver chartSvg) */}
              {!p.chartSvg && p.imageUrl && (
                <div className="p-2 bg-black/40">
                  <img 
                    src={p.imageUrl} 
                    alt={`Referência ${p.name}`}
                    className="w-full h-auto rounded-lg opacity-70"
                  />
                </div>
              )}

              {/* Descrição */}
              {p.description && (
                <div className="px-4 py-2">
                  <p className="text-xs text-muted-foreground">{p.description}</p>
                </div>
              )}
            </div>
          ))}
          {(asset.detectedPatterns || asset.patterns || []).length === 0 && (
            <div className="p-4 text-center">
              <p className="text-xs text-muted-foreground italic">Nenhum padrão gráfico detectado no timeframe atual</p>
            </div>
          )}
        </div>
      </CollapsibleSection>

      {/* 6️⃣ SUPORTES & RESISTÊNCIAS */}
      <CollapsibleSection title="Suportes & Resistências" icon={<Shield size={18} className="text-warning" />} isOpen={expandedSections.has("sr")} onToggle={() => toggle("sr")}>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <h4 className="text-xs font-medium text-success mb-2">Suportes</h4>
            {asset.supports.map((s, i) => (
              <div key={i} className="flex items-center justify-between p-2 rounded bg-success/10 mb-1">
                <span className="text-xs text-muted-foreground">S{i + 1}</span>
                <span className="text-sm font-medium number-mono text-success">{formatCurrency(s)}</span>
              </div>
            ))}
          </div>
          <div>
            <h4 className="text-xs font-medium text-destructive mb-2">Resistências</h4>
            {asset.resistances.map((r, i) => (
              <div key={i} className="flex items-center justify-between p-2 rounded bg-destructive/10 mb-1">
                <span className="text-xs text-muted-foreground">R{i + 1}</span>
                <span className="text-sm font-medium number-mono text-destructive">{formatCurrency(r)}</span>
              </div>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* Regime de Mercado */}
      {marketRegime?.available && (
        <CollapsibleSection title="Regime de Mercado" icon={<Compass size={18} className="text-primary" />} isOpen={expandedSections.has("regime")} onToggle={() => toggle("regime")}>
          <div className="space-y-4">
            <div className={cn("p-3 rounded-lg border", regimeTone)}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] uppercase tracking-widest opacity-70">Regime dominante</p>
                  <p className="text-sm font-black uppercase">{marketRegime.dominantRegime}</p>
                </div>
                <div className="flex items-center gap-2">
                  <SignalBadge signal={regimeSignal(marketRegime.direction)} size="sm" />
                  <span className="text-xs number-mono font-black">{marketRegime.confidence || 0}/100</span>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                <div className="p-2 rounded bg-black/20 border border-white/5">
                  <p className="text-[10px] uppercase tracking-widest opacity-60">Acao de regime</p>
                  <p className="font-bold text-foreground">{marketRegime.action}</p>
                </div>
                <div className="p-2 rounded bg-black/20 border border-white/5">
                  <p className="text-[10px] uppercase tracking-widest opacity-60">Score operacional</p>
                  <p className="font-bold text-foreground number-mono">{marketRegime.executionScore ?? marketRegime.executionPolicy?.executionScore ?? 0}/100</p>
                </div>
                <div className="p-2 rounded bg-black/20 border border-white/5">
                  <p className="text-[10px] uppercase tracking-widest opacity-60">Proximo gatilho</p>
                  <p className="text-muted-foreground">{marketRegime.nextTrigger || "Aguardar confirmacao"}</p>
                </div>
              </div>
              {marketRegime.executionPolicy?.mode === "shadow" && (
                <div className="mt-3 space-y-2 text-[10px] text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <Eye size={12} />
                    <span>Shadow mode: classifica o contexto, mas nao altera execucao do Nexus.</span>
                  </div>
                  {(marketRegime.executionPolicy.blockers || []).length > 0 && (
                    <p className="text-warning">
                      Bloqueios: {(marketRegime.executionPolicy.blockers || []).slice(0, 3).join(", ")}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
              {regimeModules.map((module: any) => (
                <div key={module.key} className="p-3 rounded-lg bg-secondary/30 border border-white/5">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{module.key}</span>
                    <span className={cn(
                      "text-[9px] px-1.5 py-0.5 rounded font-black uppercase",
                      module.status === "VALID" ? "bg-success/15 text-success" : module.status === "WATCH" ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground"
                    )}>
                      {module.status}
                    </span>
                  </div>
                  <p className="text-lg font-black number-mono text-foreground">{module.score?.toFixed?.(1) || module.score}/10</p>
                  <div className="h-1.5 rounded-full bg-black/30 overflow-hidden mt-2">
                    <div
                      className="h-full bg-primary"
                      style={{ width: `${Math.max(0, Math.min(100, (module.score || 0) * 10))}%` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <SignalBadge signal={regimeSignal(module.direction)} size="sm" />
                    <span className="text-[9px] text-muted-foreground uppercase truncate">{module.action}</span>
                  </div>
                </div>
              ))}
            </div>

            {(marketRegime.conflicts || []).length > 0 && (
              <div className="space-y-2">
                {(marketRegime.conflicts || []).map((conflict: any) => (
                  <div key={conflict.type} className="flex items-start gap-2 p-2 rounded-lg bg-warning/10 border border-warning/20">
                    <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-black text-warning uppercase">{conflict.type}</p>
                      <p className="text-xs text-muted-foreground">{conflict.message}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CollapsibleSection>
      )}

      {/* Consenso Timeframes */}
      <CollapsibleSection title="Consenso por Timeframe" icon={<BarChart3 size={18} className="text-primary" />} isOpen={expandedSections.has("tf")} onToggle={() => toggle("tf")}>
        <div className="space-y-3">
          {mtfComposite && (
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-primary/5 border border-primary/20">
              <span className="text-xs text-muted-foreground">Resultado MTF</span>
              <SignalBadge signal={mtfComposite.signal || asset.timeframeConsensus?.composite || "Aguardar"} size="sm" />
              <span className="text-xs number-mono text-primary">{mtfComposite.confidence || 0}/100</span>
              <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
                Execucao {String(asset.executionTF || mtfComposite.executionTimeframe || "1h").toUpperCase()}
              </span>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            {timeframeRows.map(tf => (
              <div key={tf.label} className={cn(
                "flex items-center gap-2 p-2 rounded-lg bg-secondary/30 border",
                tf.selected ? "border-primary/40" : "border-transparent"
              )}>
                <span className="text-xs text-muted-foreground">{tf.label}</span>
                <SignalBadge signal={tf.value} size="sm" />
                {tf.confidence > 0 && <span className="text-[10px] number-mono text-muted-foreground">{tf.confidence}%</span>}
              </div>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* 1️⃣2️⃣ PASSO A PASSO */}
      <div className="glass-card p-5">
        <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
          <ListChecks size={18} className="text-primary" />
          Passo a Passo para o Usuário
        </h3>
        <div className="space-y-2">
          {asset.stepByStep.map((step, i) => (
            <div key={i} className="flex items-start gap-2 p-2 rounded-lg bg-secondary/20">
              <BookOpen size={14} className="text-primary shrink-0 mt-0.5" />
              <p className="text-sm text-muted-foreground">{step}</p>
            </div>
          ))}
        </div>
      </div>
      {/* ISENÇÃO DE RESPONSABILIDADE */}
      <div className="mt-6 p-4 rounded-lg bg-secondary/20 border border-border/40 text-center">
        <p className="text-[10px] text-muted-foreground max-w-3xl mx-auto leading-relaxed">
          <strong className="block mb-1 text-foreground/70">Aviso de Isenção de Responsabilidade (Disclaimer):</strong>
          As análises, classificações e pontuações fornecidas por este sistema baseiam-se em algoritmos técnicos automatizados e não constituem aconselhamento financeiro, recomendação de investimento ou indicação de compra ou venda. O mercado de criptomoedas é altamente volátil e envolve riscos significativos de perda de capital. Sempre faça sua própria pesquisa (DYOR) e consulte um profissional financeiro certificado antes de tomar qualquer decisão de investimento. O Alpha Spark Scan não se responsabiliza por perdas financeiras resultantes do uso desta ferramenta.
        </p>
        <div className="mt-10 pt-10 border-t border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-4">
             <button 
              onClick={onSimulate}
              className="px-8 py-4 rounded-2xl bg-primary text-white font-black uppercase tracking-widest text-xs hover:shadow-[0_0_30px_rgba(31,111,235,0.4)] transition-all active:scale-95 flex items-center gap-3"
             >
               <Play size={18} fill="currentColor" />
               Simular Operação Institucional
             </button>
             <button className="px-8 py-4 rounded-2xl bg-white/5 border border-white/10 text-white font-black uppercase tracking-widest text-xs hover:bg-white/10 transition-all active:scale-95">
               Adicionar Alerta
             </button>
          </div>
          
          <div className="text-right">
            <p className="text-[10px] text-white/40 uppercase font-black mb-1">ID da Análise</p>
            <p className="text-xs text-white/60 font-mono">#{Math.random().toString(36).substring(7).toUpperCase()}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function CollapsibleSection({ title, icon, isOpen, onToggle, children }: {
  title: string; icon: React.ReactNode; isOpen: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <div className="glass-card overflow-hidden">
      <button onClick={onToggle} className="w-full flex items-center justify-between p-4 hover:bg-secondary/30 transition-colors">
        <div className="flex items-center gap-2">
          {icon}
          <span className="font-semibold text-foreground text-sm">{title}</span>
        </div>
        {isOpen ? <ChevronUp size={16} className="text-muted-foreground" /> : <ChevronDown size={16} className="text-muted-foreground" />}
      </button>
      {isOpen && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}
