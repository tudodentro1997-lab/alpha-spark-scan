import React from "react";
import { type OverviewImportantNews } from "@/lib/exchange-hub-api";
import { 
  Clock, TrendingUp, TrendingDown, Minus, 
  ShieldAlert, Newspaper, ChevronRight, ExternalLink 
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface OverviewNewsBriefProps {
  items: OverviewImportantNews[];
  onOpenNews?: () => void;
}

function SentimentBadge({ sentiment }: { sentiment: OverviewImportantNews["sentiment"] }) {
  if (sentiment === "BULLISH") {
    return (
      <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-emerald-500/30 text-emerald-400 bg-emerald-500/5 gap-1">
        <TrendingUp size={9} />
        ALTA
      </Badge>
    );
  }
  if (sentiment === "BEARISH") {
    return (
      <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-rose-500/30 text-rose-400 bg-rose-500/5 gap-1">
        <TrendingDown size={9} />
        BAIXA
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-white/20 text-white/50 bg-white/5 gap-1">
      <Minus size={9} />
      NEUTRO
    </Badge>
  );
}

function getImpactClass(level?: string) {
  if (level === "CRITICAL") return "border-red-500/35 text-red-400 bg-red-500/5";
  if (level === "HIGH") return "border-amber-500/35 text-amber-400 bg-amber-500/5";
  if (level === "MEDIUM") return "border-cyan-500/35 text-cyan-400 bg-cyan-500/5";
  return "border-white/10 text-white/40 bg-white/5";
}

function getImpactLabel(level?: string, score?: number) {
  if (level === "CRITICAL" || (score ?? 0) >= 9) return "Crítico";
  if (level === "HIGH" || (score ?? 0) >= 7) return "Alto Impacto";
  if (level === "MEDIUM" || (score ?? 0) >= 4) return "Médio";
  return "Baixo";
}

function getTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "agora";
  if (mins < 60) return `há ${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `há ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `há ${days}d`;
}

export const OverviewNewsBrief: React.FC<OverviewNewsBriefProps> = ({ items, onOpenNews }) => {
  const displayItems = items.slice(0, 3);

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-black/40 p-4 space-y-4 shadow-[0_4px_30px_rgba(0,0,0,0.4)] backdrop-blur-md">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/5 pb-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <Newspaper size={12} className="text-amber-400" />
          </div>
          <div>
            <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-white">Alpha News Triagem</h3>
            <p className="text-[8px] text-white/40 font-medium">Radar de Alto Impacto</p>
          </div>
        </div>
        <Badge variant="outline" className="text-[8px] border-amber-500/30 text-amber-400 font-mono">
          EXECUTIVE SUMMARY
        </Badge>
      </div>

      {/* List */}
      <div className="space-y-3">
        {displayItems.map((item) => {
          const title = item.titlePtBr || item.title;
          const timeAgo = getTimeAgo(item.publishedAt);
          const isCritical = item.impactLevel === "CRITICAL";

          return (
            <div 
              key={item.id} 
              className={`rounded-xl border p-3 transition-all duration-300 hover:border-white/15 flex flex-col gap-2 bg-[#080b0f]/80 ${
                isCritical 
                  ? "border-red-500/20 shadow-[0_0_8px_rgba(239,68,68,0.05)]" 
                  : "border-white/5"
              }`}
            >
              {/* Badges */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <SentimentBadge sentiment={item.sentiment} />
                <Badge variant="outline" className={`text-[8px] px-1 py-0 ${getImpactClass(item.impactLevel)}`}>
                  {getImpactLabel(item.impactLevel, item.impactScore)}
                </Badge>
                {item.eventTypeLabel && (
                  <Badge variant="outline" className="text-[8px] px-1 py-0 border-blue-500/20 text-blue-400 bg-blue-500/5 font-mono">
                    {item.eventTypeLabel}
                  </Badge>
                )}
                {item.confidenceScore && (
                  <Badge variant="outline" className="text-[8px] px-1 py-0 border-white/10 text-white/60 font-mono">
                    {item.confidenceScore}% conf.
                  </Badge>
                )}
                {item.duplicateGroupSize && item.duplicateGroupSize > 1 && (
                  <Badge variant="outline" className="text-[8px] px-1 py-0 border-indigo-500/20 text-indigo-400 bg-indigo-500/5 font-mono">
                    +{item.duplicateGroupSize} fontes
                  </Badge>
                )}
                <Badge variant="outline" className="text-[8px] px-1 py-0 border-white/10 text-[#C7A85F] font-mono">
                  {item.overviewImportanceScore} MMS
                </Badge>
              </div>

              {/* Title */}
              <h4 className="text-xs font-bold leading-snug text-white/90 line-clamp-2">
                {title}
              </h4>

              {/* Why it Matters (Executive explanation) */}
              <div className="rounded-lg bg-white/[0.02] border border-white/[0.04] p-2 text-[10px] text-white/60 leading-relaxed">
                <span className="font-bold text-[#D6B66C] block mb-0.5 text-[8.5px] uppercase tracking-wider">Por que Importa:</span>
                {item.whyItMatters}
              </div>

              {/* Risk Alert if critical or rumor */}
              {item.riskLabel && item.riskLabel !== "Normal. Sem alertas de risco críticos." && (
                <div className="flex items-center gap-1 text-[9px] text-amber-400 font-medium">
                  <ShieldAlert size={10} className="shrink-0 text-amber-500" />
                  <span className="line-clamp-1">{item.riskLabel}</span>
                </div>
              )}

              {/* Footer */}
              <div className="flex items-center justify-between mt-1 text-[9px] text-white/40">
                <div className="flex items-center gap-1">
                  <Clock size={8} />
                  <span>{timeAgo}</span>
                  <span>•</span>
                  <span className="font-semibold text-white/50">{item.sourceName}</span>
                </div>
                
                {item.url && (
                  <a 
                    href={item.url} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="flex items-center gap-0.5 text-[#D6B66C] hover:text-white transition-colors"
                  >
                    Abrir notícia
                    <ExternalLink size={9} />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* See all button */}
      {onOpenNews && (
        <Button 
          variant="outline" 
          onClick={onOpenNews}
          className="w-full h-11 sm:h-8 text-xs sm:text-[9px] font-black uppercase tracking-widest border-white/10 bg-white/5 hover:bg-white/10 hover:text-white rounded-xl gap-1 transition-all active:scale-95 duration-75"
        >
          Ver Alpha News Completo
          <ChevronRight size={12} className="text-white/60" />
        </Button>
      )}
    </div>
  );
};
