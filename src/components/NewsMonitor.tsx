import { useEffect, useState } from "react";
import {
  getActiveAlerts,
  getSourceStats,
  startNewsMonitor,
  type NewsAlert,
  type NewsItem,
  type Sentiment,
} from "@/lib/news-api";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  Filter,
  Globe,
  Minus,
  Newspaper,
  RefreshCw,
  Shield,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";

type SentimentFilter = "ALL" | Sentiment;
type ImpactFilter = "ALL" | "HIGH" | "MEDIUM" | "LOW";

function SentimentIcon({ sentiment }: { sentiment: Sentiment }) {
  if (sentiment === "BULLISH") return <TrendingUp size={14} className="text-success" />;
  if (sentiment === "BEARISH") return <TrendingDown size={14} className="text-destructive" />;
  return <Minus size={14} className="text-muted-foreground" />;
}

function ImpactBar({ score }: { score: number }) {
  const color = score >= 9 ? "bg-destructive" : score >= 7 ? "bg-warning" : score >= 5 ? "bg-primary" : "bg-muted-foreground";
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 rounded-full bg-secondary overflow-hidden">
        <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${Math.max(0, Math.min(100, score * 10))}%` }} />
      </div>
      <span className="text-[10px] font-mono text-muted-foreground">{score}/10</span>
    </div>
  );
}

function getTimeAgo(dateStr: string, t: any): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return t("now");
  if (mins < 60) return `${mins}${t("minute_short")}`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}${t("hour_short")}`;
  const days = Math.floor(hrs / 24);
  return `${days}${t("day_short")}`;
}

function getConfirmationLabel(status?: NewsItem["confirmationStatus"]) {
  if (status === "primary_source") return "Fonte primaria";
  if (status === "multi_source_confirmed") return "Multi-fonte";
  if (status === "rumor") return "Rumor";
  if (status === "unconfirmed") return "Nao confirmado";
  return "Fonte unica";
}

function getConfirmationClass(status?: NewsItem["confirmationStatus"]) {
  if (status === "primary_source" || status === "multi_source_confirmed") {
    return "border-success/30 text-success bg-success/5";
  }
  if (status === "rumor" || status === "unconfirmed") {
    return "border-destructive/30 text-destructive bg-destructive/5";
  }
  return "border-warning/30 text-warning bg-warning/5";
}

function getImpactLabel(level?: NewsItem["impactLevel"], score?: number) {
  if (level === "CRITICAL" || (score ?? 0) >= 9) return "Critico";
  if (level === "HIGH" || (score ?? 0) >= 7) return "Alto impacto";
  if (level === "MEDIUM" || (score ?? 0) >= 4) return "Medio impacto";
  return "Baixo impacto";
}

function AlertCard({ alert }: { alert: NewsAlert }) {
  const borderColor = alert.level === "CRITICAL"
    ? "border-destructive/60 bg-destructive/10"
    : alert.level === "HIGH"
      ? "border-warning/60 bg-warning/10"
      : "border-primary/40 bg-primary/5";

  return (
    <div className={`rounded-lg border p-3 ${borderColor} transition-all animate-in fade-in slide-in-from-top-2`}>
      <div className="flex items-start gap-2">
        <AlertTriangle size={14} className={alert.level === "CRITICAL" ? "text-destructive shrink-0" : "text-warning shrink-0"} />
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {alert.level === "CRITICAL" ? "Alerta critico" : alert.level === "HIGH" ? "Alerta alto" : "Alerta medio"}
            </span>
            <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-warning/30 text-warning bg-warning/5">
              CAUTELA
            </Badge>
          </div>
          <p className="text-xs text-foreground mt-1 line-clamp-2">{alert.event}</p>
          <div className="flex items-center gap-2 mt-1">
            <SentimentIcon sentiment={alert.sentiment} />
            <span className="text-[10px] text-muted-foreground">{alert.impact}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function NewsCard({ item }: { item: NewsItem }) {
  const { t } = useI18n();
  const timeAgo = getTimeAgo(item.publishedAt, t);
  const title = item.titlePtBr || item.title;
  const summary = item.summaryPtBr || item.description;
  const confidence = item.confidenceScore ?? 0;
  const confirmation = item.confirmationStatus || "single_source";
  const sourceCount = item.confirmedBy?.length || item._confirmedBy || 1;

  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className="block glass-card p-4 hover:border-primary/30 transition-all group"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <SentimentIcon sentiment={item.sentiment} />
            <Badge
              variant="outline"
              className={`text-[9px] px-1.5 py-0 ${
                item.sentiment === "BULLISH"
                  ? "border-success/30 text-success"
                  : item.sentiment === "BEARISH"
                    ? "border-destructive/30 text-destructive"
                    : "border-border text-muted-foreground"
              }`}
            >
              {item.sentiment}
            </Badge>
            <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-warning/30 text-warning">
              {getImpactLabel(item.impactLevel, item.impactScore)}
            </Badge>
            <Badge variant="outline" className={`text-[9px] px-1.5 py-0 ${getConfirmationClass(confirmation)}`}>
              <CheckCircle2 size={9} className="mr-1" />
              {getConfirmationLabel(confirmation)}
            </Badge>
            <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-primary/25 text-primary">
              {confidence || "--"}% confianca
            </Badge>
          </div>

          <h4 className="text-sm font-semibold text-foreground line-clamp-2 group-hover:text-primary transition-colors">
            {title}
          </h4>

          {summary && (
            <p className="text-xs text-muted-foreground mt-2 line-clamp-3 leading-relaxed">
              {summary}
            </p>
          )}

          {item.relatedAssets && item.relatedAssets.length > 0 && (
            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
              {item.relatedAssets.slice(0, 5).map((asset) => (
                <Badge key={asset} variant="outline" className="text-[9px] px-1.5 py-0 border-accent/25 text-accent">
                  {asset}
                </Badge>
              ))}
            </div>
          )}

          <div className="flex items-center gap-3 mt-3 flex-wrap">
            <ImpactBar score={item.impactScore} />
            <span className="text-[10px] text-muted-foreground">{item.impactCategory}</span>
            <span className="text-[10px] text-muted-foreground flex items-center gap-1">
              <Clock size={9} />
              {timeAgo}
            </span>
            <span className="text-[10px] text-muted-foreground">
              {item.sourceName}{sourceCount > 1 ? ` +${sourceCount - 1}` : ""}
            </span>
            {item.isAiSummarized && (
              <span className="text-[10px] text-muted-foreground">resumo Alpha News</span>
            )}
          </div>
        </div>

        <ExternalLink size={14} className="text-muted-foreground shrink-0 opacity-0 group-hover:opacity-100 transition-opacity mt-1" />
      </div>
    </a>
  );
}

export function NewsMonitor() {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [sentimentFilter, setSentimentFilter] = useState<SentimentFilter>("ALL");
  const [impactFilter, setImpactFilter] = useState<ImpactFilter>("ALL");
  const [showAlertsOnly, setShowAlertsOnly] = useState(false);
  const { t, locale } = useI18n();

  useEffect(() => {
    setIsLoading(true);
    const stop = startNewsMonitor((items) => {
      setNews(Array.isArray(items) ? items : []);
      setLastUpdated(new Date());
      setIsLoading(false);

      const criticals = (items || []).filter((n) => n.alert?.level === "CRITICAL");
      if (criticals.length > 0) {
        toast.error(`Alpha News: ${criticals.length} alertas criticos`, { duration: 8000 });
      }
    }, 60_000);

    return stop;
  }, []);

  const filteredNews = news.filter((n) => {
    if (sentimentFilter !== "ALL" && n.sentiment !== sentimentFilter) return false;
    if (impactFilter === "HIGH" && n.impactScore < 7) return false;
    if (impactFilter === "MEDIUM" && (n.impactScore < 4 || n.impactScore >= 7)) return false;
    if (impactFilter === "LOW" && n.impactScore >= 4) return false;
    if (showAlertsOnly && !n.alert) return false;
    return true;
  });

  const alerts = getActiveAlerts(news);
  const sourceStats = getSourceStats(news);
  const sentimentCounts = {
    BULLISH: news.filter((n) => n.sentiment === "BULLISH").length,
    BEARISH: news.filter((n) => n.sentiment === "BEARISH").length,
    NEUTRAL: news.filter((n) => n.sentiment === "NEUTRAL").length,
  };

  return (
    <div className="space-y-6">
      <div className="glass-card p-4 md:p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Newspaper size={18} className="text-primary" />
              <h2 className="text-lg md:text-xl font-black text-foreground uppercase tracking-[0.16em]">
                Alpha News
              </h2>
            </div>
            <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
              Central de noticias cripto com fontes gratuitas, impacto, confianca, confirmacao e resumo em portugues.
            </p>
          </div>
          {lastUpdated && (
            <div className="hidden sm:flex items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
              <RefreshCw size={10} className={isLoading ? "animate-spin" : ""} />
              {lastUpdated.toLocaleTimeString(locale === "pt" ? "pt-BR" : "en-US")}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="glass-card p-3 text-center">
          <Newspaper size={16} className="text-primary mx-auto mb-1" />
          <div className="text-lg font-bold text-foreground">{news.length}</div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Alpha News</div>
        </div>
        <div className="glass-card p-3 text-center">
          <Bell size={16} className="text-warning mx-auto mb-1" />
          <div className="text-lg font-bold text-warning">{alerts.length}</div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Alertas</div>
        </div>
        <div className="glass-card p-3 text-center">
          <Globe size={16} className="text-accent mx-auto mb-1" />
          <div className="text-lg font-bold text-foreground">{Object.keys(sourceStats).length}</div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Fontes</div>
        </div>
        <div className="glass-card p-3 text-center">
          <Shield size={16} className="text-success mx-auto mb-1" />
          <div className="text-lg font-bold text-foreground">{news.filter((n) => n.impactScore >= 7).length}</div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Alto impacto</div>
        </div>
      </div>

      <div className="glass-card p-4">
        <div className="flex items-center gap-2 mb-3">
          <Zap size={14} className="text-primary" />
          <span className="text-xs font-semibold text-foreground uppercase tracking-wider">Sentimento geral</span>
        </div>
        <div className="flex gap-4 flex-wrap">
          <div className="flex items-center gap-1.5">
            <TrendingUp size={12} className="text-success" />
            <span className="text-xs text-success font-semibold">{sentimentCounts.BULLISH} Bullish</span>
          </div>
          <div className="flex items-center gap-1.5">
            <TrendingDown size={12} className="text-destructive" />
            <span className="text-xs text-destructive font-semibold">{sentimentCounts.BEARISH} Bearish</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Minus size={12} className="text-muted-foreground" />
            <span className="text-xs text-muted-foreground font-semibold">{sentimentCounts.NEUTRAL} Neutral</span>
          </div>
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <AlertTriangle size={14} className="text-warning" />
            <span className="text-xs font-semibold text-foreground uppercase tracking-wider">{alerts.length} alertas ativos</span>
          </div>
          <div className="space-y-2 max-h-[300px] overflow-y-auto">
            {alerts.slice(0, 5).map((alert, i) => (
              <AlertCard key={i} alert={alert} />
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <Filter size={12} className="text-muted-foreground" />
        <Button variant={sentimentFilter === "ALL" ? "default" : "outline"} size="sm" className="h-6 text-[10px] px-2" onClick={() => setSentimentFilter("ALL")}>Todos</Button>
        <Button variant={sentimentFilter === "BULLISH" ? "default" : "outline"} size="sm" className="h-6 text-[10px] px-2" onClick={() => setSentimentFilter("BULLISH")}>Bullish</Button>
        <Button variant={sentimentFilter === "BEARISH" ? "default" : "outline"} size="sm" className="h-6 text-[10px] px-2" onClick={() => setSentimentFilter("BEARISH")}>Bearish</Button>
        <span className="w-px h-4 bg-border mx-1" />
        <Button variant={impactFilter === "ALL" ? "default" : "outline"} size="sm" className="h-6 text-[10px] px-2" onClick={() => setImpactFilter("ALL")}>Todos impactos</Button>
        <Button variant={impactFilter === "HIGH" ? "default" : "outline"} size="sm" className="h-6 text-[10px] px-2" onClick={() => setImpactFilter("HIGH")}>Alto</Button>
        <Button variant={showAlertsOnly ? "default" : "outline"} size="sm" className="h-6 text-[10px] px-2" onClick={() => setShowAlertsOnly(!showAlertsOnly)}>So alertas</Button>
      </div>

      {isLoading && news.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <div className="w-8 h-8 border-2 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Buscando Alpha News...</p>
        </div>
      ) : filteredNews.length === 0 ? (
        <div className="glass-card p-8 text-center">
          <p className="text-sm text-muted-foreground">Nenhuma noticia encontrada com os filtros atuais.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">{filteredNews.length} noticias filtradas</span>
          </div>
          <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
            {filteredNews.map((item) => (
              <NewsCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      )}

      <div className="glass-card p-3">
        <div className="flex items-center gap-2 mb-2">
          <Globe size={12} className="text-muted-foreground" />
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Fontes ativas</span>
        </div>
        <div className="flex gap-2 flex-wrap">
          {Object.entries(sourceStats).map(([name, count]) => (
            <Badge key={name} variant="outline" className="text-[9px] px-1.5 py-0">
              {name}: {count}
            </Badge>
          ))}
        </div>
      </div>
    </div>
  );
}
