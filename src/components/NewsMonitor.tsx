import { useState, useEffect, useCallback } from "react";
import {
  startNewsMonitor,
  getActiveAlerts,
  getSourceStats,
  type NewsItem,
  type NewsAlert,
  type Sentiment,
} from "@/lib/news-api";
import {
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Minus,
  Newspaper,
  ExternalLink,
  Bell,
  RefreshCw,
  Filter,
  Globe,
  Shield,
  Zap,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";

// ---------- Sub-components ----------

function SentimentIcon({ sentiment }: { sentiment: Sentiment }) {
  if (sentiment === "BULLISH")
    return <TrendingUp size={14} className="text-success" />;
  if (sentiment === "BEARISH")
    return <TrendingDown size={14} className="text-destructive" />;
  return <Minus size={14} className="text-muted-foreground" />;
}

function ImpactBar({ score }: { score: number }) {
  const color =
    score >= 9
      ? "bg-destructive"
      : score >= 7
      ? "bg-warning"
      : score >= 5
      ? "bg-primary"
      : "bg-muted-foreground";
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 rounded-full bg-secondary overflow-hidden">
        <div
          className={`h-full rounded-full ${color} transition-all`}
          style={{ width: `${score * 10}%` }}
        />
      </div>
      <span className="text-[10px] font-mono text-muted-foreground">
        {score}/10
      </span>
    </div>
  );
}

function AlertCard({ alert }: { alert: NewsAlert }) {
  const { t } = useI18n();
  const borderColor =
    alert.level === "CRITICAL"
      ? "border-destructive/60 bg-destructive/10"
      : alert.level === "HIGH"
      ? "border-warning/60 bg-warning/10"
      : "border-primary/40 bg-primary/5";

  const actionColor =
    alert.suggestedAction === "LONG"
      ? "bg-success/20 text-success border-success/30"
      : alert.suggestedAction === "SHORT"
      ? "bg-destructive/20 text-destructive border-destructive/30"
      : "bg-warning/20 text-warning border-warning/30";

  return (
    <div
      className={`rounded-lg border p-3 ${borderColor} transition-all animate-in fade-in slide-in-from-top-2`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <AlertTriangle
            size={14}
            className={
              alert.level === "CRITICAL"
                ? "text-destructive shrink-0"
                : "text-warning shrink-0"
            }
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {alert.level === "CRITICAL"
                  ? t("critical_alert")
                  : alert.level === "HIGH"
                  ? t("high_alert")
                  : t("medium_alert")}
              </span>
              <Badge
                variant="outline"
                className={`text-[9px] px-1.5 py-0 ${actionColor}`}
              >
                {alert.suggestedAction}
              </Badge>
            </div>
            <p className="text-xs text-foreground mt-1 line-clamp-2">
              {alert.event}
            </p>
            <div className="flex items-center gap-2 mt-1">
              <SentimentIcon sentiment={alert.sentiment} />
              <span className="text-[10px] text-muted-foreground">
                {alert.impact}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function NewsCard({ item }: { item: NewsItem }) {
  const { t, locale } = useI18n();
  const timeAgo = getTimeAgo(item.publishedAt, t);

  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className="block glass-card p-4 hover:border-primary/30 transition-all group"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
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
            {item.impactScore >= 7 && (
              <Badge
                variant="outline"
                className="text-[9px] px-1.5 py-0 border-warning/30 text-warning"
              >
                {t("high_impact")}
              </Badge>
            )}
            {item._confirmedBy > 1 && (
              <Badge
                variant="outline"
                className="text-[9px] px-1.5 py-0 border-primary/30 text-primary"
              >
                ✓ {t("sources_count", { count: item._confirmedBy.toString() })}
              </Badge>
            )}
          </div>

          <h4 className="text-sm font-medium text-foreground line-clamp-2 group-hover:text-primary transition-colors">
            {item.title}
          </h4>

          {item.description && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
              {item.description}
            </p>
          )}

          <div className="flex items-center gap-3 mt-2 flex-wrap">
            <ImpactBar score={item.impactScore} />
            <span className="text-[10px] text-muted-foreground">
              {item.impactCategory}
            </span>
            <span className="text-[10px] text-muted-foreground flex items-center gap-1">
              <Clock size={9} />
              {timeAgo}
            </span>
            <span className="text-[10px] text-muted-foreground">
              {item.sourceName}
            </span>
          </div>
        </div>

        <ExternalLink
          size={14}
          className="text-muted-foreground shrink-0 opacity-0 group-hover:opacity-100 transition-opacity mt-1"
        />
      </div>
    </a>
  );
}

// ---------- Helpers ----------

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

// ---------- Filter Types ----------

type SentimentFilter = "ALL" | Sentiment;
type ImpactFilter = "ALL" | "HIGH" | "MEDIUM" | "LOW";

// ---------- Main Component ----------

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
      setNews(items);
      setLastUpdated(new Date());
      setIsLoading(false);

      // Toast for critical alerts
      const criticals = items.filter(
        (n) => n.alert?.level === "CRITICAL"
      );
      if (criticals.length > 0) {
        toast.error(
          `🚨 ${t("alerts_count", { count: criticals.length.toString() })}`,
          { duration: 8000 }
        );
      }
    }, 30_000);

    return stop;
  }, [t]);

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
      {/* Header Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="glass-card p-3 text-center">
          <Newspaper size={16} className="text-primary mx-auto mb-1" />
          <div className="text-lg font-bold text-foreground">{news.length}</div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">
            {t("news")}
          </div>
        </div>
        <div className="glass-card p-3 text-center">
          <Bell size={16} className="text-warning mx-auto mb-1" />
          <div className="text-lg font-bold text-warning">{alerts.length}</div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">
            {t("alerts")}
          </div>
        </div>
        <div className="glass-card p-3 text-center">
          <Globe size={16} className="text-accent mx-auto mb-1" />
          <div className="text-lg font-bold text-foreground">
            {Object.keys(sourceStats).length}
          </div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">
            {t("sources")}
          </div>
        </div>
        <div className="glass-card p-3 text-center">
          <Shield size={16} className="text-success mx-auto mb-1" />
          <div className="text-lg font-bold text-foreground">
            {news.filter((n) => n.impactScore >= 7).length}
          </div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">
            {t("high_impact")}
          </div>
        </div>
      </div>

      {/* Sentiment Summary */}
      <div className="glass-card p-4">
        <div className="flex items-center gap-2 mb-3">
          <Zap size={14} className="text-primary" />
          <span className="text-xs font-semibold text-foreground uppercase tracking-wider">
            {t("general_sentiment")}
          </span>
          {lastUpdated && (
            <span className="text-[10px] text-muted-foreground ml-auto flex items-center gap-1">
              <RefreshCw size={9} className={isLoading ? "animate-spin" : ""} />
              {lastUpdated.toLocaleTimeString(locale === "pt" ? "pt-BR" : "en-US")}
            </span>
          )}
        </div>
        <div className="flex gap-4">
          <div className="flex items-center gap-1.5">
            <TrendingUp size={12} className="text-success" />
            <span className="text-xs text-success font-semibold">
              {sentimentCounts.BULLISH} Bullish
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <TrendingDown size={12} className="text-destructive" />
            <span className="text-xs text-destructive font-semibold">
              {sentimentCounts.BEARISH} Bearish
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Minus size={12} className="text-muted-foreground" />
            <span className="text-xs text-muted-foreground font-semibold">
              {sentimentCounts.NEUTRAL} Neutral
            </span>
          </div>
        </div>
      </div>

      {/* Active Alerts */}
      {alerts.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <AlertTriangle size={14} className="text-warning" />
            <span className="text-xs font-semibold text-foreground uppercase tracking-wider">
              {t("alerts_count", { count: alerts.length.toString() })}
            </span>
          </div>
          <div className="space-y-2 max-h-[300px] overflow-y-auto">
            {alerts.slice(0, 5).map((alert, i) => (
              <AlertCard key={i} alert={alert} />
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        <Filter size={12} className="text-muted-foreground" />
        <Button
          variant={sentimentFilter === "ALL" ? "default" : "outline"}
          size="sm"
          className="h-6 text-[10px] px-2"
          onClick={() => setSentimentFilter("ALL")}
        >
          {t("all")}
        </Button>
        <Button
          variant={sentimentFilter === "BULLISH" ? "default" : "outline"}
          size="sm"
          className="h-6 text-[10px] px-2"
          onClick={() => setSentimentFilter("BULLISH")}
        >
          🟢 Bullish
        </Button>
        <Button
          variant={sentimentFilter === "BEARISH" ? "default" : "outline"}
          size="sm"
          className="h-6 text-[10px] px-2"
          onClick={() => setSentimentFilter("BEARISH")}
        >
          🔴 Bearish
        </Button>

        <span className="w-px h-4 bg-border mx-1" />

        <Button
          variant={impactFilter === "ALL" ? "default" : "outline"}
          size="sm"
          className="h-6 text-[10px] px-2"
          onClick={() => setImpactFilter("ALL")}
        >
          {t("all")}
        </Button>
        <Button
          variant={impactFilter === "HIGH" ? "default" : "outline"}
          size="sm"
          className="h-6 text-[10px] px-2"
          onClick={() => setImpactFilter("HIGH")}
        >
          ⚡ {t("high")}
        </Button>
        <Button
          variant={showAlertsOnly ? "default" : "outline"}
          size="sm"
          className="h-6 text-[10px] px-2"
          onClick={() => setShowAlertsOnly(!showAlertsOnly)}
        >
          🔔 {t("only_alerts")}
        </Button>
      </div>

      {/* News List */}
      {isLoading && news.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <div className="w-8 h-8 border-2 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">
            {t("fetching_news")}
          </p>
        </div>
      ) : filteredNews.length === 0 ? (
        <div className="glass-card p-8 text-center">
          <p className="text-sm text-muted-foreground">
            {t("no_news_found")}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {t("news_count", { count: filteredNews.length.toString() })}
            </span>
          </div>
          <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
            {filteredNews.map((item) => (
              <NewsCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      )}

      {/* Source Stats Footer */}
      <div className="glass-card p-3">
        <div className="flex items-center gap-2 mb-2">
          <Globe size={12} className="text-muted-foreground" />
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">
            {t("active_sources")}
          </span>
        </div>
        <div className="flex gap-2 flex-wrap">
          {Object.entries(sourceStats).map(([name, count]) => (
            <Badge
              key={name}
              variant="outline"
              className="text-[9px] px-1.5 py-0"
            >
              {name}: {count}
            </Badge>
          ))}
        </div>
      </div>
    </div>
  );
}
