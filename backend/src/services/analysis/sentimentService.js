import { newsService } from '../newsService.js';

/**
 * Sentiment Service
 * Analyzes real news data to provide social and market sentiment confluence.
 */

export const getSocialSentiment = async (symbol) => {
  const cleanSymbol = symbol.split('/')[0].toUpperCase();
  const allNews = await newsService.fetchAll();
  
  // Filter news related to the specific symbol
  const relevantNews = allNews.filter(n => {
    const title = (n.title || '').toUpperCase();
    const desc = (n.description || '').toUpperCase();
    const keywords = (n.keywords || []).map(k => (k || '').toUpperCase());
    
    return title.includes(cleanSymbol) || 
           desc.includes(cleanSymbol) ||
           keywords.includes(cleanSymbol);
  });

  let score = 50; // Neutral base
  let label = "Neutro";
  let bullishCount = 0;
  let bearishCount = 0;

  if (relevantNews.length > 0) {
    relevantNews.forEach(n => {
      if (n.sentiment === "BULLISH") bullishCount++;
      if (n.sentiment === "BEARISH") bearishCount++;
    });

    const total = bullishCount + bearishCount;
    if (total > 0) {
      const bullRatio = bullishCount / total;
      score = Math.round(bullRatio * 100);
    } else {
      score = 50;
    }
  } else {
    // Fallback: If no specific news, use general market sentiment
    const generalBullish = allNews.filter(n => n.sentiment === "BULLISH").length;
    const generalBearish = allNews.filter(n => n.sentiment === "BEARISH").length;
    score = Math.round((generalBullish / (generalBullish + generalBearish || 1)) * 100);
  }

  if (score >= 80) label = "Extremamente Otimista";
  else if (score >= 65) label = "Otimista";
  else if (score >= 45) label = "Neutro";
  else if (score >= 20) label = "Pessimista";
  else label = "Extremamente Pessimista";

  // Mocking only the volume/mentions part for now as we don't have X API
  // but the score and label are now derived from REAL news sentiment.
  return {
    score,
    label,
    mentions24h: 5000 + (relevantNews.length * 500) + Math.floor(Math.random() * 1000),
    sentimentTrend: score > 55 ? "Crescente" : score < 45 ? "Decrescente" : "Estável",
    topKeywords: relevantNews.length > 0 ? [...new Set(relevantNews.flatMap(n => n.keywords))].slice(0, 5) : ["Market", "Crypto", "Trading"],
    confluence: relevantNews.length > 2 ? "Alta" : "Média",
    sources: [
      { name: "Real News Analysis", sentiment: score / 100, volume: relevantNews.length > 5 ? "High" : "Medium" },
      { name: "Market Context", sentiment: 0.5, volume: "Stable" }
    ],
    realNewsCount: relevantNews.length
  };
};
