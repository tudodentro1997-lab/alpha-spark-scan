import React from 'react';
import { type CryptoAsset, formatCurrency } from "@/lib/crypto-data";
import { SignalBadge } from "./SignalBadge";
import { Sparkline } from "./Sparkline";
import { RiskIndicator } from "./RiskIndicator";
import { TrendingUp, TrendingDown, Zap, Rocket, AlertTriangle, ChevronRight, Lock } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { getUserFacingDecisionReason, getUserFacingStageLabel } from "@/lib/public-messages";

interface CryptoCardProps extends React.HTMLAttributes<HTMLDivElement> {
  asset: CryptoAsset;
  rank?: number;
}

export const CryptoCard = React.forwardRef<HTMLDivElement, CryptoCardProps>(
  ({ asset, onClick, className, rank, ...props }, ref) => {
  const isMobile = useIsMobile();
  const isPositive = asset.change24h >= 0;
  const isConfirmed = asset.scanClassification === "MOVIMENTO_CONFIRMADO";
  const isPre = asset.scanClassification === "PRE_MOVIMENTO";
  const stage = asset.signalStage || (asset.isExecutable ? "EXECUTABLE" : asset.signal !== "Aguardar" ? "ENTRY" : "WATCHING");
  const stageLabel = getUserFacingStageLabel(stage, "Em observação");
  const movementDirRaw = [
    ...(isConfirmed
      ? [asset.confirmedMovement?.direcao, asset.rawSignal, asset.preMovimento?.direcaoProvavel]
      : [asset.rawSignal, asset.preMovimento?.direcaoProvavel, asset.confirmedMovement?.direcao]),
    asset.signal,
  ].map(value => String(value || '').toUpperCase())
    .find(value => value.includes('LONG') || value.includes('BULL') || value.includes('SHORT') || value.includes('BEAR')) || '';
  const movementDir = movementDirRaw === "LONG"
    ? "LONG"
    : movementDirRaw === "SHORT" ? "SHORT" : null;
  const executionBlocked = asset.blockedByGuard || (asset.executionBlockers?.length ?? 0) > 0;
  const executionBlockReasonRaw = asset.guardReason || asset.executionBlockers?.[0] || "";
  const executionBlockReason = getUserFacingDecisionReason(executionBlockReasonRaw, "Um filtro de risco pede cautela nesta leitura.");
  const isActionable = stage === "EXECUTABLE" && !executionBlocked;
  const decisionVerdict = isActionable
    ? "Plano liberado para revisão"
    : movementDir
      ? `Direção provável: ${movementDir} · entrada não liberada`
      : executionBlocked
      ? "Aguardar revisão de risco"
      : stage === "ENTRY"
        ? "Aguardar gatilho"
        : "Em observacao";
  const decisionHint = isActionable
    ? "Confira entrada, stop, alvo, custos e limite de perda antes de qualquer decisão."
    : movementDir
      ? getUserFacingDecisionReason(executionBlockReasonRaw || asset.signalReason, "Tese direcional em observação. Abra a análise individual para ver o gatilho e os níveis condicionais disponíveis.")
    : executionBlocked
      ? executionBlockReason
      : stage === "ENTRY"
        ? "Aguarde confirmação do preço e do nível que invalida a leitura."
        : "Mantenha no radar; não antecipe uma operação.";
  const stageClass = stage === "EXECUTABLE"
    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
    : stage === "ENTRY"
      ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
      : stage === "SETUP"
        ? "bg-violet-500/15 text-violet-300 border-violet-500/30"
        : "bg-slate-500/15 text-slate-300 border-slate-500/30";
  const marketLabel = ({
    spot: "À vista",
    futures: "FUTUROS",
    forex: "CÂMBIO",
    stock: "AÇÕES",
    commodity: "COMMODITIES"
  } as const)[asset.marketType] || String(asset.marketType).toUpperCase();

  const { user } = useAuth();
  const isFree = user?.plano === 'free';
  
  const displaySymbol = isFree ? (
    asset.symbol.includes('/') 
      ? `${asset.symbol.split('/')[0].charAt(0)}***${asset.symbol.split('/')[0].slice(-1)}/${asset.symbol.split('/')[1]}` 
      : `${asset.symbol.charAt(0)}***${asset.symbol.slice(-1)}`
  ) : asset.symbol;

  if (isMobile) {
    return (
      <div
        ref={ref}
        onClick={onClick}
        onKeyDown={(event) => {
          if (onClick && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            event.currentTarget.click();
          }
        }}
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
        aria-label={onClick ? `Abrir análise individual de ${asset.symbol}` : undefined}
        className={cn(
          "glass-premium p-3 active:scale-[0.98] transition-all flex items-center justify-between gap-3 border",
          onClick && "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8BE78]",
          rank === 0 && (asset.signal === 'Long' || asset.signal === 'Short')
            ? 'border-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.15)] animate-pulse'
            : asset.signal === 'Long' || asset.signal === 'Short'
              ? (asset.signal === 'Long' ? 'border-primary/60 shadow-[0_0_15px_rgba(0,255,156,0.1)]' : 'border-destructive/60 shadow-[0_0_15px_rgba(255,77,79,0.1)]')
              : "border-white/5",
          isConfirmed && asset.signal === 'Aguardar' ? "border-l-4 border-l-success" : isPre && asset.signal === 'Aguardar' ? "border-l-4 border-l-warning" : "",
          className
        )}
        {...props}
      >
        <div className="flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-black text-white flex items-center gap-1">
              {displaySymbol}
              {isFree && <Lock size={10} className="text-amber-500" />}
            </h3>
            <span className={cn(
              "text-[8px] font-black px-1.5 py-0.5 rounded uppercase leading-none border tracking-tighter",
              asset.marketType === "futures" ? "bg-amber-500/10 text-amber-500 border-amber-500/20" : "bg-sky-500/10 text-sky-500 border-sky-500/20"
            )}>
              {marketLabel}
            </span>
            <SignalBadge signal={asset.signal} size="sm" />
            <span className={cn("text-[8px] font-black px-1.5 py-0.5 rounded uppercase leading-none border tracking-tighter", stageClass)}>
              {stageLabel}
            </span>
            {executionBlocked && (
              <span
                className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[8px] font-black uppercase leading-none text-amber-300"
                title={executionBlockReason}
              >
                <AlertTriangle size={9} />
                Em revisão
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
             <span className={cn("text-[10px] font-bold number-mono", isPositive ? "text-success" : "text-destructive")}>
               {isPositive ? "+" : ""}{asset.change24h.toFixed(2)}%
             </span>
             <div className="w-1 h-1 rounded-full bg-white/10" />
             <span className="text-[10px] text-white/40 font-bold uppercase tracking-wider">24h</span>
          </div>
          <p className={cn(
            "text-[9px] font-black uppercase tracking-wider",
            isActionable ? "text-emerald-300" : executionBlocked ? "text-amber-300" : "text-sky-300"
          )}>
            {decisionVerdict}
          </p>
        </div>

        <div className="flex flex-col items-end gap-1">
          <span className={cn("text-sm font-black number-mono tracking-tight", isFree ? "text-transparent bg-clip-text bg-gradient-to-r from-white/20 to-white/5 blur-[3px] select-none" : "text-white")}>
            {isFree ? "Não incluído" : formatCurrency(asset.price)}
          </span>
          <div className={cn(
            "px-2 py-0.5 rounded text-[9px] font-black uppercase text-black",
            isPositive ? "bg-success shadow-[0_0_10px_rgba(0,255,156,0.2)]" : "bg-destructive shadow-[0_0_10px_rgba(255,77,79,0.2)]"
          )}>
            {isPositive ? "ALTA" : "QUEDA"}
          </div>
        </div>

        <ChevronRight size={14} className="text-white/20" />
      </div>
    );
  }

  return (
    <div
      ref={ref}
      onClick={onClick}
      onKeyDown={(event) => {
        if (onClick && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          event.currentTarget.click();
        }
      }}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? `Abrir análise individual de ${asset.symbol}` : undefined}
      className={`glass-card-hover p-5 cursor-pointer group relative overflow-hidden ${
        rank === 0 && (asset.signal === 'Long' || asset.signal === 'Short')
          ? `ring-2 ring-amber-400 shadow-[0_0_30px_rgba(251,191,36,0.2)] animate-pulse`
          : asset.signal === 'Long' || asset.signal === 'Short' 
            ? `ring-2 ${asset.signal === 'Long' ? 'ring-primary shadow-[0_0_30px_rgba(0,255,156,0.15)]' : 'ring-destructive shadow-[0_0_30px_rgba(255,77,79,0.15)]'}`
            : isConfirmed ? "ring-1 ring-success/40" : isPre ? "ring-1 ring-warning/30" : ""
      } ${className || ""}`}
      {...props}
    >
      {/* Classification badge */}
      <div className="flex items-center gap-1.5 mb-3">
        {isConfirmed ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-success/20 text-success border border-success/30">
            <Rocket size={10} />
            Movimento Confirmado
          </span>
        ) : isPre ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-warning/20 text-warning border border-warning/30">
            <Zap size={10} />
            Pré-Movimento
          </span>
        ) : null}
        <span className={`text-[10px] font-black uppercase px-2 py-1 rounded flex items-center gap-1.5 ${
          asset.marketType === "futures" 
            ? "bg-amber-500/10 text-amber-400 border border-amber-500/20" 
            : "bg-sky-500/10 text-sky-400 border border-sky-500/20"
        }`}>
          {asset.fallbackActive && <AlertTriangle size={10} className="text-warning animate-pulse" />}
          <span className="opacity-60">{asset.exchangeSource || "BINANCE"}</span>
          <span className="w-1 h-1 rounded-full bg-current opacity-30" />
          <span>{marketLabel}</span>
        </span>
        {executionBlocked && (
          <span
            className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-1 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30"
            title={executionBlockReason}
          >
            <AlertTriangle size={10} />
            Sinal em espera
          </span>
        )}
        <span className={cn("inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-1 rounded border", stageClass)}>
          {stageLabel}
        </span>
      </div>

      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-lg font-bold text-foreground flex items-center gap-1.5">
              {displaySymbol}
              {isFree && <Lock size={14} className="text-amber-500" />}
            </h3>
            <SignalBadge 
              signal={asset.signal} 
              size="sm" 
              isUnconfirmedScalp={asset.isUnconfirmedScalp} 
            />
          </div>
          <p className="text-sm text-muted-foreground">{asset.name}</p>
        </div>
        <div className="text-right">
          <p className={cn("text-lg font-bold number-mono", isFree ? "text-transparent bg-clip-text bg-gradient-to-r from-foreground/20 to-foreground/5 blur-[4px] select-none" : "text-foreground")}>
            {isFree ? "Não incluído" : formatCurrency(asset.price)}
          </p>
          <div className={`flex items-center gap-1 text-sm number-mono justify-end ${isPositive ? "text-success" : "text-destructive"}`}>
            {isPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
            <span>{isPositive ? "+" : ""}{asset.change24h.toFixed(2)}%</span>
          </div>
        </div>
      </div>

      <div className="flex items-end justify-between mb-3">
        <Sparkline data={asset.sparklineData} width={140} height={36} />
        <div className="text-right">
          <p className="text-xs text-muted-foreground mb-1">Leitura</p>
          <p className="text-sm font-bold text-foreground">{stageLabel}</p>
        </div>
      </div>

      <div className={cn(
        "mb-3 rounded-lg border px-3 py-2",
        isActionable
          ? "border-emerald-400/20 bg-emerald-400/[0.06]"
          : executionBlocked
            ? "border-amber-400/20 bg-amber-400/[0.06]"
            : "border-sky-400/15 bg-sky-400/[0.045]"
      )}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[9px] font-black uppercase tracking-widest text-white/35">Veredito Andros</span>
          <span className={cn(
            "text-[9px] font-black uppercase",
            isActionable ? "text-emerald-300" : executionBlocked ? "text-amber-300" : "text-sky-300"
          )}>
            {decisionVerdict}
          </span>
        </div>
        <p className="mt-1 line-clamp-2 text-[10px] font-semibold leading-relaxed text-white/55">{decisionHint}</p>
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-border/50">
        <div className="flex items-center gap-2">
          <RiskIndicator level={asset.riskLevel} />
          {movementDir && <span className={`text-xs font-semibold ${movementDir === "LONG" ? "text-success" : "text-destructive"}`}>
            {isActionable ? `Direção: ${movementDir}` : `Direção provável: ${movementDir} · não liberada`}
          </span>}
        </div>
        <p className="text-xs text-muted-foreground max-w-[50%] truncate">
          {executionBlocked ? executionBlockReason : getUserFacingDecisionReason(asset.signalReason, "Leitura técnica em acompanhamento.")}
        </p>
      </div>
    </div>
  );
}
);

CryptoCard.displayName = "CryptoCard";
