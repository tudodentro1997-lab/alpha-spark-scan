import type { NewsItem, Sentiment } from './news-api';

export interface NewsFilters { asset: string; query: string; source: string; sentiment: 'ALL' | Sentiment; impact: 'ALL' | 'HIGH' | 'MEDIUM' | 'LOW'; alertsOnly: boolean }
export function filterNews(items: NewsItem[], filters: NewsFilters): NewsItem[] {
  const query = filters.query.trim().toLocaleLowerCase();
  const asset = filters.asset.trim().toUpperCase();
  return items.filter(n => {
    if (asset && !(n.relatedAssets || []).some(a => a.toUpperCase() === asset)) return false;
    if (query && ![n.title, n.titleOriginal, n.titlePtBr, n.description, n.summaryPtBr].some(v => v?.toLocaleLowerCase().includes(query))) return false;
    if (filters.source !== 'ALL' && n.sourceName !== filters.source) return false;
    if (filters.sentiment !== 'ALL' && n.sentiment !== filters.sentiment) return false;
    if (filters.impact === 'HIGH' && n.impactScore < 7) return false;
    if (filters.impact === 'MEDIUM' && (n.impactScore < 4 || n.impactScore >= 7)) return false;
    if (filters.impact === 'LOW' && n.impactScore >= 4) return false;
    return !filters.alertsOnly || Boolean(n.alert);
  }).sort((a, b) => {
    const ta = a.publishedAtEstimated ? NaN : Date.parse(a.publishedAt), tb = b.publishedAtEstimated ? NaN : Date.parse(b.publishedAt);
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });
}
