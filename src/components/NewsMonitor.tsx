import { useEffect, useRef, useState } from "react";
import {
  getActiveAlerts,
  getSourceStats,
  startNewsMonitor,
  type NewsAlert,
  type NewsItem,
  type NewsStatus,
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
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { filterNews } from "@/lib/news-filters";
import { isSafeNewsUrl } from "@/lib/market-navigation";

type SentimentFilter = "ALL" | Sentiment;
type ImpactFilter = "ALL" | "HIGH" | "MEDIUM" | "LOW";

function SentimentIcon({ sentiment }: { sentiment: Sentiment }) {
  if (sentiment === "BULLISH") return <TrendingUp size={14} className="text-success" />;
  if (sentiment === "BEARISH") return <TrendingDown size={14} className="text-destructive" />;
  return <Minus size={14} className="text-muted-foreground" />;
}

function getTimeAgo(dateStr: string, t: ReturnType<typeof useI18n>['t']): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  if (!Number.isFinite(diff) || diff < 0) return "Data indisponível";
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
  if (status === "multi_source_confirmed") return "Múltiplas publicações";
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
  const timeAgo = item.publishedAtEstimated ? 'Data de publicação indisponível' : getTimeAgo(item.publishedAt, t);
  const title = item.titlePtBr || item.title;
  const summary = item.summaryPtBr || item.description;
  const confirmation = item.confirmationStatus || "single_source";
  const sourceCount = item.confirmedBy?.length || item._confirmedBy || 1;

  return (
    <a
      href={isSafeNewsUrl(item.url) ? item.url : undefined}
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
              {item.sentiment === "BULLISH" ? "Sentimento positivo" : item.sentiment === "BEARISH" ? "Sentimento negativo" : "Sentimento neutro"}
            </Badge>
            <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-warning/30 text-warning">
              {getImpactLabel(item.impactLevel, item.impactScore)}
            </Badge>
            <Badge variant="outline" className={`text-[9px] px-1.5 py-0 ${getConfirmationClass(confirmation)}`}>
              <CheckCircle2 size={9} className="mr-1" />
              {getConfirmationLabel(confirmation)}
            </Badge>
            {confirmation === 'multi_source_confirmed' && <span className="text-[10px] text-muted-foreground">Independência das fontes não verificada</span>}
            {typeof item.confidenceScore === 'number' && Number.isFinite(item.confidenceScore) && <span className="text-[10px] text-muted-foreground">Confiança: {item.confidenceScore}/100</span>}
          </div>

          <h4 className="text-sm font-semibold text-foreground line-clamp-2 group-hover:text-primary transition-colors">
            {title}
          </h4>
          {item.titleOriginal && item.titleOriginal !== title && <p className="mt-1 text-xs text-muted-foreground">Original: {item.titleOriginal}</p>}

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

export function NewsMonitor({ initialAsset, onClearAsset }: { initialAsset?: string | null; onClearAsset?: () => void } = {}) {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [sourceStatus, setSourceStatus] = useState<NewsStatus | null>(null);
  const [asset, setAsset] = useLocalStorage('andros_news_asset_v1', '');
  const [query, setQuery] = useLocalStorage('andros_news_query_v1', '');
  const [source, setSource] = useLocalStorage('andros_news_source_v1', 'ALL');
  const [sentimentFilter, setSentimentFilter] = useState<SentimentFilter>("ALL");
  const [impactFilter, setImpactFilter] = useState<ImpactFilter>("ALL");
  const [showAlertsOnly, setShowAlertsOnly] = useState(false);
  const { t, locale } = useI18n();
  const lastInitialAsset = useRef<string | null>(null);

  useEffect(() => { if (initialAsset && initialAsset !== lastInitialAsset.current) { lastInitialAsset.current = initialAsset; setAsset(initialAsset); } }, [initialAsset, setAsset]);

  useEffect(() => {
    setIsLoading(true);
    const stop = startNewsMonitor((items, status) => {
      setNews(Array.isArray(items) ? items : []);
      setSourceStatus(status);
      setRefreshFailed(false);
      setIsLoading(false);

      const criticals = (items || []).filter((n) => n.alert?.level === "CRITICAL");
      if (criticals.length > 0) {
        toast.error(`Alpha News: ${criticals.length} alertas criticos`, { duration: 8000 });
      }
    }, 60_000, () => { setRefreshFailed(true); setIsLoading(false); });

    return stop;
  }, []);

  const filteredNews = filterNews(news, { asset, query, source, sentiment: sentimentFilter, impact: impactFilter, alertsOnly: showAlertsOnly });
  const assets = [...new Set(news.flatMap(n => n.relatedAssets || []))].sort();
  const sources = [...new Set(news.map(n => n.sourceName).filter(Boolean))].sort();
  const latestFetched = Math.max(0, ...news.map(n => Date.parse(n.fetchedAt || '')).filter(Number.isFinite));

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
          {latestFetched > 0 && (
            <div className="flex max-w-[45%] items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
              <RefreshCw size={10} className={isLoading ? "animate-spin" : ""} />
              Coleta: {new Date(latestFetched).toLocaleString(locale === "pt" ? "pt-BR" : "en-US")}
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
            <span className="text-xs text-success font-semibold">{sentimentCounts.BULLISH} positivas</span>
          </div>
          <div className="flex items-center gap-1.5">
            <TrendingDown size={12} className="text-destructive" />
            <span className="text-xs text-destructive font-semibold">{sentimentCounts.BEARISH} negativas</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Minus size={12} className="text-muted-foreground" />
            <span className="text-xs text-muted-foreground font-semibold">{sentimentCounts.NEUTRAL} neutras</span>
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

      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-xs text-muted-foreground">Ativo <input list="news-assets" value={asset} onChange={e => setAsset(e.target.value.toUpperCase())} placeholder="Geral" className="mt-1 w-full rounded border border-white/15 bg-black/30 px-3 py-2 text-sm text-white" /></label>
        <datalist id="news-assets">{assets.map(a => <option key={a} value={a} />)}</datalist>
        <label className="text-xs text-muted-foreground">Pesquisar <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Palavra-chave" className="mt-1 w-full rounded border border-white/15 bg-black/30 px-3 py-2 text-sm text-white" /></label>
        <label className="text-xs text-muted-foreground">Fonte <select value={source} onChange={e => setSource(e.target.value)} className="mt-1 w-full rounded border border-white/15 bg-[#111820] px-3 py-2 text-sm text-white"><option value="ALL">Todas</option>{sources.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
        {asset && <button type="button" onClick={() => { setAsset(''); onClearAsset?.(); }} className="text-left text-xs text-primary">Ver notícias gerais</button>}
      </div>
      {refreshFailed && <p role="status" className="text-sm text-amber-400">Falha ao atualizar. {news.length ? 'Exibindo a última lista recebida.' : 'Tente novamente mais tarde.'}</p>}
      {sourceStatus?.status === 'partial' && <p role="status" className="text-sm text-amber-400">Algumas fontes não responderam. As demais notícias continuam disponíveis.</p>}
      {sourceStatus?.status === 'failed' && <p role="status" className="text-sm text-amber-400">Falha na coleta das fontes. {news.length ? 'Exibindo notícias anteriores.' : 'Nenhuma notícia disponível.'}</p>}
      <div className="flex items-center gap-2 flex-wrap">
        <Filter size={12} className="text-muted-foreground" />
        <Button variant={sentimentFilter === "ALL" ? "default" : "outline"} size="sm" className="h-6 text-[10px] px-2" onClick={() => setSentimentFilter("ALL")}>Todos</Button>
        <Button variant={sentimentFilter === "BULLISH" ? "default" : "outline"} size="sm" className="h-6 text-[10px] px-2" onClick={() => setSentimentFilter("BULLISH")}>Positivas</Button>
        <Button variant={sentimentFilter === "BEARISH" ? "default" : "outline"} size="sm" className="h-6 text-[10px] px-2" onClick={() => setSentimentFilter("BEARISH")}>Negativas</Button>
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
