import { describe, expect, it } from 'vitest';
import { filterNews, type NewsFilters } from './news-filters';
import type { NewsItem } from './news-api';

const item = (id: string, values: Partial<NewsItem>): NewsItem => ({ id, title: 'Bitcoin sobe', description: '', source: 'wire', sourceName: 'Wire', url: 'https://example.org', publishedAt: '2026-10-29T10:00:00Z', sentiment: 'BULLISH', impactScore: 8, impactCategory: '', keywords: [], alert: null, _confirmedBy: 1, relatedAssets: ['BTC'], ...values });
const defaults: NewsFilters = { asset: '', query: '', source: 'ALL', sentiment: 'ALL', impact: 'ALL', alertsOnly: false };
describe('filtros Alpha News', () => {
  it('combina ativo, fonte, palavras e sentimento', () => {
    const items = [item('ok',{}), item('other',{sourceName:'Other'}), item('eth',{relatedAssets:['ETH']}), item('down',{sentiment:'BEARISH'})];
    expect(filterNews(items, {...defaults, asset:'BTC', query:'bitcoin', source:'Wire', sentiment:'BULLISH', impact:'HIGH'}).map(n => n.id)).toEqual(['ok']);
  });
  it('ordena datas validas sem inventar data para valores invalidos', () => {
    const items = [item('invalid',{publishedAt:'invalid'}),item('old',{publishedAt:'2026-10-27T10:00:00Z'}),item('new',{})];
    expect(filterNews(items, defaults).map(n => n.id)).toEqual(['new','old','invalid']);
  });
  it('nao casa ativo por substring', () => {
    expect(filterNews([item('wbtc',{relatedAssets:['WBTC']})], {...defaults,asset:'BTC'})).toEqual([]);
  });
  it('nao ordena data de publicacao estimada como noticia confirmadamente recente', () => {
    const items = [item('estimated',{publishedAtEstimated:true,publishedAt:'2026-10-29T23:59:00Z'}),item('verified',{})];
    expect(filterNews(items, defaults).map(n => n.id)).toEqual(['verified','estimated']);
  });
});
