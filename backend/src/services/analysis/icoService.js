import axios from 'axios';
import mongoose from 'mongoose';
import logger from '../../utils/logger.js';
import { config } from '../../config/env.js';
import { exchange } from '../exchange.js';
import fs from 'node:fs';
import { ICOProject } from '../../models/ICOProject.js';
import { ICOScanSnapshot } from '../../models/ICOScanSnapshot.js';
import { evaluateSecurityEvidence } from './securityEvidencePolicy.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) NexusScanner/2.0';
const TIMEOUT = 15000;
const EVM_CHAIN_IDS = {
  ethereum: 1,
  eth: 1,
  bsc: 56,
  binance: 56,
  arbitrum: 42161,
  polygon: 137,
  polygon_pos: 137,
  optimism: 10,
  avalanche: 43114,
  avax: 43114,
  fantom: 250,
  base: 8453
};
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

function parseGoPlusFlag(value) {
  if (value === '1' || value === 1 || value === true) return true;
  if (value === '0' || value === 0 || value === false) return false;
  return null;
}

function parseGoPlusNumber(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : null;
}

function parseGoPlusOwnershipRenounced(data) {
  if (!Object.prototype.hasOwnProperty.call(data, 'owner_address')) return null;
  const address = String(data.owner_address || '').trim().toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(address)) return null;
  return address === ZERO_ADDRESS;
}

function mergeSecurityEvidence(first = {}, second = {}, source = '') {
  const left = first.goPlusData;
  const right = second.goPlusData;
  const merged = { ...first };
  if (left || right) {
    const result = { ...(left || right) };
    if (left && right) {
      for (const key of ['isScam', 'isHoneypot', 'cannotSellAll', 'hasMint', 'isProxy', 'slippageModifiable']) {
        result[key] = left[key] === true || right[key] === true ? true : left[key] === false && right[key] === false ? false : null;
      }
      for (const key of ['transferable', 'lpLocked']) {
        result[key] = left[key] === false || right[key] === false ? false : left[key] === true && right[key] === true ? true : null;
      }
      for (const key of ['buyTax', 'sellTax']) {
        const values = [left[key], right[key]].filter(value => typeof value === 'number' && Number.isFinite(value));
        result[key] = values.length ? Math.max(...values) : null;
      }
      const alerts = [left.riskAlert, right.riskAlert].filter(Boolean);
      if (alerts.length) result.riskAlert = alerts.sort((a, b) => String(b.observedAt || '').localeCompare(String(a.observedAt || '')))[0];
    }
    if (result.isScam === true || result.isHoneypot === true || result.cannotSellAll === true || result.transferable === false) {
      result.isScam = true;
      merged.rugPullRisk = 'CRITICO';
    }
    merged.goPlusData = result;
    merged.evidenceSources = [...new Set([...(first.evidenceSources || []), ...(second.evidenceSources || []), ...(source ? [source] : [])])];
  }
  merged.anomaliesFound = [...new Set([...(first.anomaliesFound || []), ...(second.anomaliesFound || [])])];
  return merged;
}

function goPlusRiskAlert(chainId, address, data) {
  if (data.isScam !== true) return null;
  const contractAddress = String(address || '').toLowerCase();
  return { id: `${chainId}:${contractAddress}:goplus-critical`, source: 'GoPlus', confirmed: true, identity: { chainId: String(chainId), contractAddress }, observedAt: new Date().toISOString() };
}

function deriveGoPlusScamStatus({ isHoneypot, buyTax, sellTax, cannotSellAll, transferable }) {
  if (isHoneypot === true || cannotSellAll === true || transferable === false || buyTax >= 0.1 || sellTax >= 0.1) return true;
  if (isHoneypot === false && cannotSellAll === false && transferable === true && buyTax !== null && sellTax !== null) return false;
  return null;
}

/**
 * ============================================================
 * ICO AGGREGATION SERVICE — Stack Profissional
 * ============================================================
 * Fontes (em ordem de prioridade / qualidade):
 *  1. CryptoRank    → funding rounds institucionais (API KEY)
 *  2. Foundico      → ICO direto com score e filtros (API KEYS)
 *  3. Apify         → ICODrops scraper profissional (TOKEN)
 *  4. DexScreener   → validação pós-lançamento DEX (gratuito)
 *  5. GeckoTerminal → novos pools DEX por rede (gratuito)
 *  6. CoinPaprika   → novos ativos de mercado (gratuito)
 *  7. DeFiLlama     → raises/funding discovery (gratuito)
 *  8. CoinGecko     → fallback trending + low caps (gratuito)
 * ============================================================
 */
class ICOService {
  constructor() {
    this.cache = { data: null, timestamp: 0 };
    this.CACHE_DURATION = 12 * 60 * 60 * 1000; // 12h, fontes gratuitas e sem necessidade intraday
    this.activeRefresh = null;
    this.cexFallback = [];
    this._loadCexFallback();
  }

  _loadCexFallback() {
    try {
      if (fs.existsSync('backend/src/data/cex_symbols_fallback.json')) {
        this.cexFallback = JSON.parse(fs.readFileSync('backend/src/data/cex_symbols_fallback.json', 'utf8'));
        logger.info(`[ico] Carregados ${this.cexFallback.length} tickers fallback de CEX em memoria`);
      }
    } catch (e) {
      logger.warn(`[ico] Falha ao carregar cex_symbols_fallback.json: ${e.message}`);
    }
  }

  isMongoReady() {
    return mongoose.connection.readyState === 1;
  }

  normalizeName(value = '') {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  normalizeContractAddress(value = '') {
    const address = String(value || '').trim();
    return /^0x[0-9a-f]+$/i.test(address) ? address.toLowerCase() : address;
  }

  normalizeChainKey(value = '') {
    const raw = String(value || '').trim().toLowerCase();
    if (!raw) return 'unknown';
    return String(EVM_CHAIN_IDS[raw] || raw);
  }

  withSecurityLifecycle(item) {
    const goPlus = item?.security?.goPlusData;
    if (goPlus?.isScam === false) {
      const buyTax = parseGoPlusNumber(goPlus.buyTax);
      const sellTax = parseGoPlusNumber(goPlus.sellTax);
      const knownRisk = goPlus.isHoneypot === true || goPlus.cannotSellAll === true || (buyTax !== null && buyTax >= 0.1) || (sellTax !== null && sellTax >= 0.1);
      const critical = knownRisk || item.verdict === 'RISCO CRITICO' || item.verdict === 'RISCO CRÍTICO';
      const verdict = critical ? 'RISCO CRITICO' : item.verdict === 'EVITAR' ? 'EVITAR' : 'AGUARDAR DADOS';
      const score = critical ? 0 : Number.isFinite(item.score) ? Math.min(item.score, 3.5) : null;
      const previousRisk = item.security.rugPullRisk;
      const risk = critical ? 'CRITICO' : ['ALTO', 'CRITICO', 'CRÍTICO'].includes(previousRisk) ? previousRisk : 'DESCONHECIDO';
      return this.withSecurityLifecycle({
        ...item, verdict, recommendation: verdict, score, qualityScore: score, confidenceScore: null, isGem: false,
        dataQuality: { ...item.dataQuality, confidenceScore: null }, dueDiligence: { ...item.dueDiligence, confidenceScore: null },
        security: { ...item.security, rugPullRisk: risk, legacySecurityStatus: 'UNVERIFIED', goPlusData: { ...goPlus, isScam: knownRisk ? true : null, transferable: null } },
        risks: [...new Set([...(item.risks || []), 'Dados antigos de seguranca exigem nova verificacao.'])],
      });
    }
    if (item?.security?.goPlusData?.isScam !== true) return item;
    const alert = item.security.goPlusData.riskAlert;
    const chain = this.normalizeChainKey(item.contract?.chainId || item.contract?.chain || item.blockchain || item.chain || 'unknown');
    const address = this.normalizeContractAddress(item.contract?.address || item.contractAddress || '');
    const matches = alert && chain !== 'unknown' && chain === this.normalizeChainKey(alert.identity?.chainId) && address && address === this.normalizeContractAddress(alert.identity?.contractAddress);
    const lifecycle = matches ? evaluateSecurityEvidence({ alert }) : { status: 'UNKNOWN', blocksPromotion: true, reason: 'IDENTITY_OR_TIMESTAMP_UNAVAILABLE' };
    return { ...item, security: { ...item.security, alertLifecycle: lifecycle } };
  }

  withUnavailableSecurityHistory(item) {
    const critical = item?.security?.goPlusData?.isScam === true || item.verdict === 'RISCO CRITICO';
    const verdict = critical ? 'RISCO CRITICO' : item.verdict === 'EVITAR' ? 'EVITAR' : 'AGUARDAR DADOS';
    const reason = 'Historico persistente de alertas nao verificado.';
    const score = critical ? 0 : Number.isFinite(item.score) ? Math.min(item.score, 3.5) : null;
    const priorRisk = item.security?.rugPullRisk;
    const risk = critical ? 'CRITICO' : ['ALTO', 'CRITICO', 'CRÍTICO'].includes(priorRisk) ? priorRisk : 'DESCONHECIDO';
    return this.withSecurityLifecycle({
      ...item,
      verdict,
      recommendation: verdict,
      score,
      qualityScore: score,
      confidenceScore: null,
      isGem: false,
      dataQuality: { ...item.dataQuality, confidenceScore: null },
      dueDiligence: { ...item.dueDiligence, confidenceScore: null },
      security: { ...item.security, rugPullRisk: risk, historyStatus: 'UNAVAILABLE' },
      risks: [...new Set([...(item.risks || []), reason])],
    });
  }

  async reconcileCachedSecurity(items = []) {
    if (!items.length) return [];
    if (!this.isMongoReady()) return items.map(item => this.withUnavailableSecurityHistory(item));
    const keyed = items.map(item => ({ item, key: this.buildProjectKey(item) }));
    const keys = [...new Set(keyed.map(entry => entry.key).filter(Boolean))];
    if (!keys.length) return items.map(item => this.withUnavailableSecurityHistory(item));
    try {
      const projects = await ICOProject.find({ projectKey: { $in: keys } }, { projectKey: 1, security: 1, data: 1, firstSeenAt: 1, lastSeenAt: 1, lastScanAt: 1, scanCount: 1, changeLog: 1 }, { maxTimeMS: 2500 }).lean();
      const byKey = new Map(projects.map(project => [project.projectKey, project]));
      return keyed.map(({ item, key }) => {
        const project = key && byKey.get(key);
        if (!project) return this.withUnavailableSecurityHistory(item);
        const persistedCritical = project.security?.goPlusData?.isScam === true || project.data?.security?.goPlusData?.isScam === true;
        if (persistedCritical) return this.hydrateGlobalProject(project);
        return this.withSecurityLifecycle(item);
      });
    } catch {
      logger.warn('[ico] Historico de seguranca indisponivel durante reconciliacao do cache');
      return items.map(item => this.withUnavailableSecurityHistory(item));
    }
  }

  extractWebsiteHost(item = {}) {
    const website = item.links?.website || item.website || '';
    if (!website) return '';
    try {
      const urlStr = String(website).trim();
      const parsed = new URL(urlStr.startsWith('http') ? urlStr : `https://${urlStr}`);
      return parsed.hostname.replace(/^www\./, '').toLowerCase();
    } catch {
      return '';
    }
  }

  buildProjectKey(item = {}) {
    const contractAddress = this.normalizeContractAddress(
      item.contract?.address || item.contractAddress || (String(item.id || '').startsWith('dex-') ? String(item.id).slice(4) : '')
    );
    const chain = this.normalizeChainKey(item.contract?.chainId || item.contract?.chain || item.blockchain || item.chain || 'unknown');
    if (contractAddress && chain !== 'unknown') return `contract:${chain}:${contractAddress}`;

    // A provider's record ID isolates its own observations; it is not proof that
    // similarly named records from different providers refer to the same asset.
    const source = String(item.source || '').trim();
    const sourceId = String(item.id || '').trim();
    return source && sourceId ? `source:${encodeURIComponent(source)}:${encodeURIComponent(sourceId)}` : null;
  }

  buildProjectPersistence(item = {}, nowDate = new Date()) {
    const projectKey = this.buildProjectKey(item);
    const contractAddress = this.normalizeContractAddress(item.contract?.address || item.contractAddress || '');
    const sourceType = item.sourceType || this.getSourceType(item);
    const dueDiligence = item.dueDiligence || {};
    const marketData = item.marketData || {};
    const security = item.security || {};
    return {
      projectKey,
      symbol: String(item.symbol || '').toUpperCase(),
      name: item.name || '',
      normalizedName: this.normalizeName(item.name || ''),
      websiteHost: this.extractWebsiteHost(item),
      sourceType,
      projectType: dueDiligence.projectType || this.inferProjectType(item),
      contractAddress,
      chain: item.contract?.chain || item.blockchain || '',
      chainId: item.contract?.chainId || null,
      pairAddress: item.contract?.pairAddress || marketData.pairAddress || '',
      sources: item._sources || [item.source].filter(Boolean),
      sourceCount: item._sourceCount || 1,
      consensusLevel: item._consensusLevel || 'BAIXA',
      score: item.score ?? null,
      qualityScore: item.qualityScore ?? item.score ?? null,
      confidenceScore: item.confidenceScore ?? dueDiligence.confidenceScore ?? null,
      riskScore: item.riskScore ?? dueDiligence.riskScore ?? null,
      evidenceScore: item.evidenceScore ?? dueDiligence.evidenceScore ?? null,
      verdict: item.verdict || item.recommendation || '',
      status: item.status || '',
      rugPullRisk: security.rugPullRisk || '',
      hardBlockers: item.hardBlockers || dueDiligence.hardBlockers || [],
      missingCriticalData: item.dataQuality?.missingCriticalData || [],
      links: item.links || {},
      contract: item.contract || null,
      marketData,
      security,
      dueDiligence,
      data: item,
      lastSeenAt: nowDate,
      lastScanAt: nowDate,
    };
  }

  buildGlobalChangeLog(existing = null, next = {}, nowDate = new Date()) {
    if (!existing) {
      return [{ at: nowDate, type: 'FIRST_SEEN', message: 'Projeto registrado no radar global de ICOs.' }];
    }

    const changes = [];
    const prev = existing.toObject ? existing.toObject() : existing;
    const add = (type, from, to, message) => changes.push({ at: nowDate, type, from, to, message });

    if ((prev.verdict || '') !== (next.verdict || '')) add('VERDICT_CHANGED', prev.verdict || null, next.verdict || null, 'Veredito do projeto mudou.');
    if (Math.abs(Number(prev.score || 0) - Number(next.score || 0)) >= 1.5) add('SCORE_CHANGED', prev.score ?? null, next.score ?? null, 'Score mudou de forma relevante.');
    if (Math.abs(Number(prev.confidenceScore || 0) - Number(next.confidenceScore || 0)) >= 15) add('CONFIDENCE_CHANGED', prev.confidenceScore ?? null, next.confidenceScore ?? null, 'Confianca da auditoria mudou de forma relevante.');
    if (Math.abs(Number(prev.riskScore || 0) - Number(next.riskScore || 0)) >= 15) add('RISK_CHANGED', prev.riskScore ?? null, next.riskScore ?? null, 'Risco agregado mudou de forma relevante.');

    const prevLiquidity = Number(prev.marketData?.liquidityUsd || 0);
    const nextLiquidity = Number(next.marketData?.liquidityUsd || 0);
    if (prevLiquidity > 0 && nextLiquidity > 0 && nextLiquidity <= prevLiquidity * 0.7) {
      add('LIQUIDITY_DROP', prevLiquidity, nextLiquidity, 'Liquidez caiu 30% ou mais desde a ultima auditoria.');
    }

    const prevBlockers = new Set((prev.hardBlockers || []).map(b => `${b.code}:${b.severity}`));
    for (const blocker of next.hardBlockers || []) {
      const key = `${blocker.code}:${blocker.severity}`;
      if (blocker.severity === 'critical' && !prevBlockers.has(key)) {
        add('NEW_CRITICAL_BLOCKER', null, blocker.code, blocker.message || 'Novo bloqueador critico encontrado.');
      }
    }

    return changes;
  }

  hydrateGlobalProject(project = {}) {
    const raw = project.data || {};
    const topCritical = project.security?.goPlusData?.isScam === true;
    const data = topCritical && raw.security?.goPlusData?.isScam !== true
      ? { ...raw, score: 0, qualityScore: 0, verdict: 'RISCO CRITICO', recommendation: 'RISCO CRITICO', security: project.security }
      : raw;
    return this.withSecurityLifecycle({
      ...data,
      globalProjectId: String(project._id || ''),
      projectKey: project.projectKey,
      firstSeenAt: project.firstSeenAt,
      lastSeenAt: project.lastSeenAt,
      lastScanAt: project.lastScanAt,
      scanCount: project.scanCount || 0,
      globalChangeLog: project.changeLog || [],
      globalCache: true,
    });
  }

  async getFreshGlobalICOs({ maxAgeMs = this.CACHE_DURATION, limit = 120 } = {}) {
    if (!this.isMongoReady()) return [];
    const cutoff = new Date(Date.now() - maxAgeMs);
    const projects = await ICOProject.find({ lastScanAt: { $gte: cutoff }, projectKey: { $not: /^(?:web:|name:|contract:unknown:)/ } })
      .sort({ score: -1, confidenceScore: -1, lastScanAt: -1 })
      .limit(limit)
      .lean();
    return projects.map(project => this.hydrateGlobalProject(project));
  }

  async getLatestGlobalICOs({ limit = 120 } = {}) {
    if (!this.isMongoReady()) return [];
    const projects = await ICOProject.find({ projectKey: { $not: /^(?:web:|name:|contract:unknown:)/ } })
      .sort({ lastScanAt: -1, score: -1 })
      .limit(limit)
      .lean();
    return projects.map(project => this.hydrateGlobalProject(project));
  }

  async persistGlobalResults(items = [], nowDate = new Date()) {
    if (!Array.isArray(items) || items.length === 0) return items;
    if (!this.isMongoReady()) return items.map(item => this.withUnavailableSecurityHistory(item));

    const persisted = [];
    for (const item of items) {
      const next = this.buildProjectPersistence(item, nowDate);
      if (!next.projectKey) {
        persisted.push(this.withUnavailableSecurityHistory(item));
        continue;
      }
      try {
        const existing = await ICOProject.findOne({ projectKey: next.projectKey });
        const incomingCritical = next.security?.goPlusData?.isScam === true;
        if (!incomingCritical && (existing?.security?.goPlusData?.isScam === true || existing?.data?.security?.goPlusData?.isScam === true)) {
          persisted.push(this.hydrateGlobalProject(existing.toObject()));
          continue;
        }
        const changes = this.buildGlobalChangeLog(existing, next, nowDate);
        const currentLog = existing?.changeLog || [];
        const changeLog = [...changes, ...currentLog].slice(0, 40);
        const project = await ICOProject.findOneAndUpdate(
          incomingCritical ? { projectKey: next.projectKey } : {
            projectKey: next.projectKey,
            'security.goPlusData.isScam': { $ne: true },
            'data.security.goPlusData.isScam': { $ne: true },
          },
          {
            $set: { ...next, changeLog },
            $setOnInsert: { firstSeenAt: nowDate },
            $inc: { scanCount: 1 }
          },
          { new: true, upsert: true, setDefaultsOnInsert: true }
        );

        await ICOScanSnapshot.create({
          project: project._id,
          projectKey: next.projectKey,
          symbol: next.symbol,
          name: next.name,
          sourceType: next.sourceType,
          score: next.score,
          qualityScore: next.qualityScore,
          confidenceScore: next.confidenceScore,
          riskScore: next.riskScore,
          evidenceScore: next.evidenceScore,
          verdict: next.verdict,
          status: next.status,
          rugPullRisk: next.rugPullRisk,
          sources: next.sources,
          sourceCount: next.sourceCount,
          links: next.links,
          contract: next.contract,
          marketData: next.marketData,
          security: next.security,
          dueDiligence: next.dueDiligence,
          evidence: item.evidence || next.dueDiligence?.evidence || [],
          hardBlockers: next.hardBlockers,
          data: item,
          capturedAt: nowDate,
        });

        persisted.push(this.hydrateGlobalProject(project.toObject()));
      } catch (error) {
        // A concurrent critical update can make the guarded upsert hit the
        // unique projectKey index. Return that observation instead of a clean
        // result. This still requires an actual unique index in MongoDB.
        if (error.code === 11000) {
          const current = await ICOProject.findOne({ projectKey: next.projectKey }).catch(() => null);
          if (current?.security?.goPlusData?.isScam === true || current?.data?.security?.goPlusData?.isScam === true) {
            persisted.push(this.hydrateGlobalProject(current.toObject()));
            continue;
          }
        }
        logger.warn(`[ico] Falha ao persistir projeto global ${next.projectKey}: ${error.message}`);
        persisted.push(this.withUnavailableSecurityHistory(item));
      }
    }

    return persisted;
  }

  async getICOs() {
    const now = Date.now();
    if (this.cache.data && (now - this.cache.timestamp < this.CACHE_DURATION)) {
      logger.info(`[ico] Cache válido — ${this.cache.data.length} projetos`);
      return this.reconcileCachedSecurity(this.cache.data);
    }

    if (this.activeRefresh) {
      logger.info('[ico] Refresh já em andamento. Retornando Promise ativa...');
      return this.activeRefresh;
    }

    this.activeRefresh = (async () => {
      try {
        const globalCached = await this.getFreshGlobalICOs().catch(error => {
          logger.warn(`[ico] Cache global indisponivel: ${error.message}`);
          return [];
        });
        if (globalCached.length > 0) {
          logger.info(`[ico] Cache global Mongo valido - ${globalCached.length} projetos`);
          this.cache = { data: globalCached, timestamp: Date.now() };
          return this.reconcileCachedSecurity(globalCached);
        }

        logger.info('[ico] Buscando dados frescos em todas as fontes...');
        const sources = await Promise.allSettled([
          this.fetchCryptoRank(),
          this.fetchFoundico(),
          this.fetchApifyICODrops(),
          this.fetchDexScreener(),
          this.fetchGeckoTerminalNewPools(),
          this.fetchCoinPaprikaNewAssets(),
          this.fetchDefiLlamaRaises(),
          this.fetchCoinGeckoFallback(),
        ]);

        const sourceNames = ['CryptoRank', 'Foundico', 'Apify/ICODrops', 'DexScreener', 'GeckoTerminal', 'CoinPaprika', 'DeFiLlama Raises', 'CoinGecko'];
        const allItems = [];

        sources.forEach((r, i) => {
          if (r.status === 'fulfilled' && Array.isArray(r.value)) {
            logger.info(`[ico] ✅ ${sourceNames[i]}: ${r.value.length} projetos`);
            allItems.push(...r.value);
          } else {
            logger.warn(`[ico] ⚠️  ${sourceNames[i]} falhou: ${r.reason?.message || 'Sem chave ou erro de rede'}`);
          }
        });

        const deduped = this.deduplicate(allItems);
        const scored  = this.scoreAndSort(deduped);

        // Filtrar moedas que já estão listadas nos mercados Spot da Binance ou Bybit
        await exchange.initExchange().catch(() => {});
        const cexFallbackSet = new Set(this.cexFallback.map(s => s.toUpperCase()));

        const filtered = scored.filter(item => {
          const sym = item.symbol?.toUpperCase();
          if (!sym) return false;
          const isBinance = exchange.binanceSpot.markets && (
            exchange.binanceSpot.markets[`${sym}/USDT`] ||
            exchange.binanceSpot.markets[`${sym}/USDC`]
          );
          const isBybit = exchange.bybitSpot.markets && (
            exchange.bybitSpot.markets[`${sym}/USDT`] ||
            exchange.bybitSpot.markets[`${sym}/USDC`]
          );
          const isFallback = cexFallbackSet.has(sym);
          return !isBinance && !isBybit && !isFallback;
        });

        if (filtered.length > 0) {
          const persisted = await this.persistGlobalResults(filtered).catch(error => {
            logger.warn(`[ico] Falha na persistencia global; retornando resultado em memoria: ${error.message}`);
            return filtered.map(item => this.withUnavailableSecurityHistory(item));
          });
          this.cache = { data: persisted, timestamp: Date.now() };
          return this.reconcileCachedSecurity(persisted);
        } else {
          logger.warn('[ico] Todas as fontes falharam, retornaram vazio ou foram filtradas por estarem na exchange. Tentando retornar cache anterior/global.');
          const latestGlobal = await this.getLatestGlobalICOs().catch(() => []);
          return this.reconcileCachedSecurity(this.cache.data || latestGlobal || []);
        }
      } finally {
        this.activeRefresh = null;
      }
    })();

    return this.activeRefresh;
  }

  // =========================================================
  // SECURTY CHECK — GoPlusSecurity
  // =========================================================
  async checkGoPlusSecurity(chainName, tokenAddress) {
    const CHAIN_MAP = {
      'ethereum': 1,
      'bsc': 56,
      'arbitrum': 42161,
      'polygon': 137,
      'optimism': 10,
      'avalanche': 43114,
      'fantom': 250,
      'base': 8453
    };
    
    const chainId = CHAIN_MAP[chainName?.toLowerCase()];
    if (!chainId) return null; // Chain não suportada pela API básica de EVM

    try {
      const res = await axios.get(`https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${tokenAddress}`, { timeout: 8000 });
      const data = res.data?.result?.[tokenAddress.toLowerCase()];
      if (!data) return null;

      const isHoneypot = parseGoPlusFlag(data.is_honeypot);
      const buyTax = parseGoPlusNumber(data.buy_tax);
      const sellTax = parseGoPlusNumber(data.sell_tax);
      const cannotSellAll = parseGoPlusFlag(data.cannot_sell_all);
      const isOpenSource = parseGoPlusFlag(data.is_open_source);
      const ownershipRenounced = parseGoPlusOwnershipRenounced(data);
      const hasMint = parseGoPlusFlag(data.is_mintable);
      const slippageModifiable = parseGoPlusFlag(data.slippage_modifiable);
      const isProxy = parseGoPlusFlag(data.is_proxy);
      // The public Token Security response does not document is_transferable.
      const transferable = null;

      const burnAddresses = new Set([
        '0x0000000000000000000000000000000000000000',
        '0x000000000000000000000000000000000000dead',
        '0x0000000000000000000000000000000000000001'
      ]);
      const lpHolders = Array.isArray(data.lp_holders) ? data.lp_holders : [];
      let lockedLpPct = 0;
      for (const holder of lpHolders) {
        const addrLower = holder.address?.toLowerCase();
        const isLocked = holder.is_locked === 1 || holder.is_locked === '1' || burnAddresses.has(addrLower);
        if (isLocked) {
          lockedLpPct += parseFloat(holder.percent || '0');
        }
      }

      const totalLpPercent = lpHolders.reduce((sum, h) => sum + parseFloat(h.percent || '0'), 0);
      if (totalLpPercent > 1.0) {
        lockedLpPct = lockedLpPct / 100;
      }

      const lpLocked = lpHolders.length > 0 ? (lockedLpPct >= 0.70) : null;

      const result = {
        isHoneypot,
        buyTax,
        sellTax,
        cannotSellAll,
        isOpenSource,
        ownershipRenounced,
        hasMint,
        slippageModifiable,
        isProxy,
        transferable,
        lpLocked,
        isScam: deriveGoPlusScamStatus({ isHoneypot, buyTax, sellTax, cannotSellAll, transferable })
      };
      result.riskAlert = goPlusRiskAlert(chainId, tokenAddress, result);
      return result;
    } catch (e) {
      logger.warn(`[ico] Falha ao consultar GoPlus para ${tokenAddress}: ${e.message}`);
      return null;
    }
  }

  async checkGoPlusSecurityBatch(chainId, tokenAddresses) {
    if (!chainId || !Array.isArray(tokenAddresses) || tokenAddresses.length === 0) return {};
    
    try {
      const addressesQuery = tokenAddresses.join(',');
      const res = await axios.get(`https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${addressesQuery}`, { timeout: 12000 });
      const results = res.data?.result || {};
      
      const parsedResults = {};
      for (const addr of tokenAddresses) {
        const resKey = Object.keys(results).find(k => k.toLowerCase() === addr.toLowerCase());
        const data = resKey ? results[resKey] : null;
        if (!data) {
          parsedResults[addr.toLowerCase()] = null;
          continue;
        }
        
        const isHoneypot = parseGoPlusFlag(data.is_honeypot);
        const buyTax = parseGoPlusNumber(data.buy_tax);
        const sellTax = parseGoPlusNumber(data.sell_tax);
        const cannotSellAll = parseGoPlusFlag(data.cannot_sell_all);
        const isOpenSource = parseGoPlusFlag(data.is_open_source);
        const ownershipRenounced = parseGoPlusOwnershipRenounced(data);
        const hasMint = parseGoPlusFlag(data.is_mintable);
        const slippageModifiable = parseGoPlusFlag(data.slippage_modifiable);
        const isProxy = parseGoPlusFlag(data.is_proxy);
        const transferable = null;

        const burnAddresses = new Set([
          '0x0000000000000000000000000000000000000000',
          '0x000000000000000000000000000000000000dead',
          '0x0000000000000000000000000000000000000001'
        ]);
        const lpHolders = Array.isArray(data.lp_holders) ? data.lp_holders : [];
        let lockedLpPct = 0;
        for (const holder of lpHolders) {
          const addrLower = holder.address?.toLowerCase();
          const isLocked = holder.is_locked === 1 || holder.is_locked === '1' || burnAddresses.has(addrLower);
          if (isLocked) {
            lockedLpPct += parseFloat(holder.percent || '0');
          }
        }

        const totalLpPercent = lpHolders.reduce((sum, h) => sum + parseFloat(h.percent || '0'), 0);
        if (totalLpPercent > 1.0) {
          lockedLpPct = lockedLpPct / 100;
        }

        const lpLocked = lpHolders.length > 0 ? (lockedLpPct >= 0.70) : null;

        const security = {
          isHoneypot,
          buyTax,
          sellTax,
          cannotSellAll,
          isOpenSource,
          ownershipRenounced,
          hasMint,
          slippageModifiable,
          isProxy,
          transferable,
          lpLocked,
          isScam: deriveGoPlusScamStatus({ isHoneypot, buyTax, sellTax, cannotSellAll, transferable })
        };
        security.riskAlert = goPlusRiskAlert(chainId, addr, security);
        parsedResults[addr.toLowerCase()] = security;
      }
      return parsedResults;
    } catch (e) {
      logger.warn(`[ico] Falha ao consultar GoPlus em lote para a rede ${chainId}: ${e.message}`);
      return {};
    }
  }

  // =========================================================
  // FONTE 1 — CryptoRank (Funding Rounds Institucionais)
  // =========================================================
  async fetchCryptoRank() {
    const key = config.ico.cryptorankApiKey;
    if (!key) throw new Error('CRYPTORANK_API_KEY não configurada');

    // Busca moedas com funding rounds recentes (ativo/pré-venda)
    const { data } = await axios.get('https://api.cryptorank.io/v1/currencies', {
      params: {
        api_key: key,
        limit: 50,
        status: 'active',
        type: 'token',
        sort: '-fundingRoundsCount',
      },
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    });

    return (data?.data || []).map(c => ({
      id: `cr-${c.id}`,
      name: c.name,
      symbol: c.symbol?.toUpperCase(),
      category: c.category || 'Token',
      blockchain: c.platform?.name || 'N/A',
      status: 'ICO ATIVO',
      sourceType: 'ICO_AGGREGATOR',
      description: `${c.name} — ${c.category || 'Token'}. Total de ${c.fundingRoundsCount || 0} rounds de financiamento documentados.`,
      source: 'CryptoRank',
      links: {
        website: c.links?.website?.[0] || null,
        twitter: c.links?.twitter?.[0] ? `https://twitter.com/${c.links.twitter[0]}` : null,
        telegram: c.links?.telegram?.[0] || null,
        whitepaper: c.links?.whitepaper?.[0] || null,
        cryptototem: `https://cryptorank.io/ico/${c.slug || c.id}`,
      },
      security: {
        audited: !!(c.links?.audit?.[0]),
        auditorList: c.links?.audit ? ['CryptoRank Verified'] : [],
        auditLinks: {},
        contractAvailable: !!(c.links?.github?.[0]),
        rugPullRisk: c.fundingRoundsCount > 2 ? 'BAIXO' : 'MÉDIO',
        anomaliesFound: [],
      },
      metrics: {
        fundamentals: Math.min(10, 5 + (c.fundingRoundsCount || 0)),
        tokenomics: 6,
        team: c.teamSize > 5 ? 8 : 5,
        engagement: 6,
        securityAndAudit: c.links?.audit?.[0] ? 8 : 3,
      },
      risks: [],
    }));
  }

  // =========================================================
  // FONTE 2 — Foundico (ICO direto, score embutido)
  // =========================================================
  async fetchFoundico() {
    const pub  = config.ico.foundicoPublicKey;
    const priv = config.ico.foundicoPrivateKey;
    if (!pub || !priv) throw new Error('FOUNDICO_PUBLIC_KEY / FOUNDICO_PRIVATE_KEY não configuradas');

    const res = await axios.post(
      'https://foundico.com/api/v1/icos/',
      { status: 'upcoming', ico_score: 6 },
      {
        headers: {
          'X-API-PUBLIC':  pub,
          'X-API-PRIVATE': priv,
          'Content-Type':  'application/json',
          'User-Agent':    UA,
        },
        timeout: TIMEOUT,
      }
    );

    const icos = res.data?.results || res.data?.data || res.data || [];
    return icos.slice(0, 30).map(i => ({
      id: `foundico-${i.id || i.slug}`,
      name: i.name,
      symbol: i.ticker?.toUpperCase() || i.name?.substring(0, 4).toUpperCase(),
      category: i.category || 'ICO',
      blockchain: i.platform || 'N/A',
      status: i.status === 'active' ? 'ICO ATIVO' : 'PRÉ-ICO',
      description: i.short_description || i.description || `${i.name} ICO via Foundico.`,
      source: 'Foundico',
      foundicoScore: i.ico_score,
      contract: i.contract_address ? {
        address: i.contract_address,
        chain: i.platform || null,
        chainId: EVM_CHAIN_IDS[String(i.platform || '').toLowerCase()] || null,
        pairAddress: null,
        dexId: null,
        explorerUrl: null
      } : null,
      links: {
        website:     i.website  || null,
        twitter:     i.twitter  || null,
        telegram:    i.telegram || null,
        whitepaper:  i.whitepaper || null,
        cryptototem: i.foundico_url || `https://foundico.com/ico/${i.slug}`,
      },
      security: {
        audited: !!(i.is_audited),
        auditorList: i.is_audited ? ['Foundico Verified'] : [],
        auditLinks: {},
        contractAvailable: !!(i.contract_address),
        rugPullRisk: i.ico_score >= 8 ? 'BAIXO' : i.ico_score >= 6 ? 'MÉDIO' : 'ALTO',
        anomaliesFound: [],
      },
      metrics: {
        fundamentals:     this._scale(i.ico_score, 10),
        tokenomics:       this._scale(i.tokenomics_score || i.ico_score * 0.9, 10),
        team:             this._scale(i.team_score || i.ico_score * 0.8, 10),
        engagement:       this._scale(i.community_score || 5, 10),
        securityAndAudit: i.is_audited ? 8 : 3,
      },
      risks: i.risks || [],
    }));
  }

  // =========================================================
  // FONTE 3 — Apify / ICODrops Scrapper Pro
  // =========================================================
  async fetchApifyICODrops() {
    const token = config.ico.apifyToken;
    if (!token) throw new Error('APIFY_TOKEN não configurado');

    const { data } = await axios.get(
      `https://api.apify.com/v2/acts/pintxuki~icodrops-scrapper-pro-ico-projects-crypto/run-sync-get-dataset-items`,
      {
        params: { token },
        timeout: 30000, // Apify pode demorar mais
      }
    );

    const items = Array.isArray(data) ? data : [];
    return items.slice(0, 40).map(item => ({
      id: `apify-${item.id || item.slug || item.name?.replace(/\s/g, '-')}`,
      name: item.name,
      symbol: item.ticker?.toUpperCase() || item.symbol?.toUpperCase() || item.name?.substring(0, 4).toUpperCase(),
      category: item.category || item.type || 'ICO',
      blockchain: item.blockchain || item.platform || 'N/A',
      status: item.status === 'active' ? 'ICO ATIVO' : item.status === 'ended' ? 'FINALIZADO' : 'PRÉ-ICO',
      description: item.description || item.shortDescription || `${item.name} — via ICODrops.`,
      source: 'ICODrops (Apify)',
      icodropsInterest: item.interest,
      contract: item.contractAddress ? {
        address: item.contractAddress,
        chain: item.blockchain || item.platform || null,
        chainId: EVM_CHAIN_IDS[String(item.blockchain || item.platform || '').toLowerCase()] || null,
        pairAddress: null,
        dexId: null,
        explorerUrl: null
      } : null,
      links: {
        website:     item.website    || null,
        twitter:     item.twitter    || null,
        telegram:    item.telegram   || null,
        whitepaper:  item.whitepaper || null,
        cryptototem: item.url        || `https://icodrops.com/${item.slug || ''}`,
      },
      security: {
        audited: !!(item.kyc || item.audit),
        auditorList: item.audit ? ['ICODrops Verified'] : [],
        auditLinks: {},
        contractAvailable: !!(item.contractAddress),
        rugPullRisk: item.interest === 'High' ? 'BAIXO' : item.interest === 'Medium' ? 'MÉDIO' : 'ALTO',
        anomaliesFound: [],
      },
      metrics: {
        fundamentals:     item.interest === 'High' ? 8 : item.interest === 'Medium' ? 6 : 3,
        tokenomics:       6,
        team:             5,
        engagement:       item.interest === 'High' ? 9 : 5,
        securityAndAudit: item.audit ? 7 : 3,
      },
      risks: !item.audit ? ['Sem auditoria documentada no ICODrops.'] : [],
    }));
  }

  // =========================================================
  // FONTE 4 — DexScreener (REAL DATA: Latest Token Profiles)
  // =========================================================
  async fetchDexScreener() {
    try {
      // 1. Fetch latest token profiles
      const { data } = await axios.get('https://api.dexscreener.com/token-profiles/latest/v1', {
        headers: { 'User-Agent': UA },
        timeout: TIMEOUT,
      });

      if (!Array.isArray(data) || data.length === 0) return [];
      
      // Limitar a 30 para usar em uma única requisição na API de pares
      const latestTokens = data.slice(0, 30);
      const addressString = latestTokens.map(t => t.tokenAddress).join(',');
      
      // 2. Fetch metadata/prices para preencher name, symbol e liquidity
      const metaRes = await axios.get(`https://api.dexscreener.com/latest/dex/tokens/${addressString}`, {
        headers: { 'User-Agent': UA },
        timeout: TIMEOUT,
      });

      const pairs = metaRes.data?.pairs || [];
      const uniquePairs = [];
      const seenAddresses = new Set();

      for (const pair of pairs) {
        if (!pair.baseToken?.address) continue;
        const addressKey = `${this.normalizeChainKey(pair.chainId)}:${this.normalizeContractAddress(pair.baseToken.address)}`;
        if (seenAddresses.has(addressKey)) continue;
        seenAddresses.add(addressKey);
        uniquePairs.push(pair);
      }

      // Group addresses by chainId to perform batch requests to GoPlus
      const groups = {};
      for (const pair of uniquePairs) {
        const chainKey = pair.chainId?.toLowerCase();
        const chainId = EVM_CHAIN_IDS[chainKey];
        if (!chainId) continue;
        if (!groups[chainId]) groups[chainId] = [];
        groups[chainId].push(pair.baseToken.address);
      }

      // Query GoPlus in batch for each chainId in parallel
      const batchPromises = Object.entries(groups).map(async ([cId, addresses]) =>
        [cId, await this.checkGoPlusSecurityBatch(Number(cId), addresses)]
      );
      
      const batchResultsArray = await Promise.all(batchPromises);
      
      // Merge all batch results into a single map (address -> securityCheck)
      const securityMap = {};
      for (const [chainId, batchResult] of batchResultsArray) {
        for (const [address, evidence] of Object.entries(batchResult)) securityMap[`${chainId}:${address}`] = evidence;
      }

      const results = [];
      for (const pair of uniquePairs) {
        const addrLower = this.normalizeContractAddress(pair.baseToken.address);
        const chainId = EVM_CHAIN_IDS[String(pair.chainId || '').toLowerCase()];
        const securityCheck = chainId ? securityMap[`${chainId}:${addrLower}`] || null : null;
        const isVerified = securityCheck?.isOpenSource ?? false;
        
        let rugRisk = 'DESCONHECIDO';
        if (securityCheck) {
          if (securityCheck.isScam === true) rugRisk = 'CRÍTICO';
          else if (securityCheck.isScam === false && securityCheck.ownershipRenounced === true && securityCheck.hasMint === false) rugRisk = 'BAIXO';
          else if (securityCheck.isScam === false) rugRisk = 'MÉDIO';
        }

        // Achar o profile que tem a descrição e os links
        const profile = latestTokens.find(t => this.normalizeChainKey(t.chainId) === this.normalizeChainKey(pair.chainId) && this.normalizeContractAddress(t.tokenAddress) === addrLower) || {};

        results.push({
          id: `dex-${pair.baseToken.address}`,
          name: pair.baseToken.name || 'Unknown',
          symbol: pair.baseToken.symbol || 'UNK',
          category: 'DEX New Listing',
          blockchain: pair.chainId || 'N/A',
          status: 'DEX_NEW_LISTING',
          sourceType: 'DEX_NEW_LISTING',
          description: profile.description || `Novo token lançado na DEX ${pair.dexId}. Liquidez inicial reportada: $${this._fmt(pair.liquidity?.usd || 0)}`,
          source: 'DexScreener Latest',
          contract: {
            address: pair.baseToken.address,
            chain: pair.chainId || null,
            chainId: EVM_CHAIN_IDS[pair.chainId?.toLowerCase?.()] || null,
            pairAddress: pair.pairAddress || null,
            dexId: pair.dexId || null,
            explorerUrl: pair.url || null
          },
          marketData: {
            priceUsd: Number(pair.priceUsd || 0) || null,
            liquidityUsd: Number(pair.liquidity?.usd || 0) || 0,
            fdv: Number(pair.fdv || 0) || null,
            marketCap: Number(pair.marketCap || 0) || null,
            volume24h: Number(pair.volume?.h24 || 0) || 0,
            buys24h: Number(pair.txns?.h24?.buys || 0),
            sells24h: Number(pair.txns?.h24?.sells || 0),
            pairCreatedAt: pair.pairCreatedAt || null,
            ageHours: pair.pairCreatedAt ? Math.max(0, (Date.now() - Number(pair.pairCreatedAt)) / 36e5) : null
          },
          links: {
            website: profile.links?.find(l => l.label?.toLowerCase() === 'website' || !l.type)?.url || pair.info?.websites?.[0]?.url || null,
            twitter: profile.links?.find(l => l.type === 'twitter')?.url || pair.info?.socials?.find(s => s.type === 'twitter')?.url || null,
            telegram: profile.links?.find(l => l.type === 'telegram')?.url || pair.info?.socials?.find(s => s.type === 'telegram')?.url || null,
            whitepaper: null,
            cryptototem: pair.url,
          },
          security: {
            audited: false,
            auditorList: [],
            auditLinks: {},
            contractAvailable: true,
            contractVerified: isVerified,
            rugPullRisk: rugRisk,
            anomaliesFound: securityCheck?.isScam ? ['Código Malicioso / Altas Taxas Detetadas via GoPlus'] : [],
            goPlusData: securityCheck
          },
          metrics: {
            fundamentals: 2,
            tokenomics: 1,
            team: 2,
            engagement: pair.txns?.h24?.buys > 500 ? 8 : 4,
            securityAndAudit: securityCheck?.isScam ? 0 : (isVerified ? 4 : 1),
          },
          risks: securityCheck?.isScam 
            ? ['ALERTA CRÍTICO: Risco de Rug Pull ou Honeypot altíssimo. Contrato possui travas de venda ou taxas abusivas.'] 
            : ['Token ja lancado em DEX. Nao e pre-venda/ICO; usar apenas como radar de listagens novas.', 'Token listado muito recentemente em DEX. Extrema volatilidade e risco potencial de Rug Pull.'],
        });
      }
      
      return results;

    } catch (e) {
      logger.warn('[ico] DexScreener fetch falhou: ' + e.message);
      return [];
    }
  }

  // =========================================================
  // FONTE 5 - GeckoTerminal (new DEX pools gratuito)
  // =========================================================
  async fetchGeckoTerminalNewPools() {
    try {
      const { data } = await axios.get('https://api.geckoterminal.com/api/v2/networks/new_pools', {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        timeout: TIMEOUT,
      });

      const pools = Array.isArray(data?.data) ? data.data.slice(0, 30) : [];
      if (pools.length === 0) return [];

      const normalizedPools = pools.map(pool => {
        const attributes = pool.attributes || {};
        const relationships = pool.relationships || {};
        const networkId = relationships.network?.data?.id || attributes.network || String(pool.id || '').split('_')[0] || 'unknown';
        const baseTokenId = relationships.base_token?.data?.id || '';
        const baseTokenAddress = attributes.base_token_address || String(baseTokenId).split('_').pop() || '';
        const pairAddress = attributes.address || String(pool.id || '').split('_').pop() || '';
        const nameParts = String(attributes.name || '').split('/');
        const symbol = String(nameParts[0] || attributes.symbol || 'NEW').trim().split(' ')[0].toUpperCase();
        const name = String(nameParts[0] || attributes.name || symbol || 'New DEX Token').trim();
        const chainKey = String(networkId || '').toLowerCase();
        return {
          pool,
          attributes,
          networkId,
          chainId: EVM_CHAIN_IDS[chainKey] || null,
          tokenAddress: this.normalizeContractAddress(baseTokenAddress),
          pairAddress,
          symbol,
          name,
        };
      });

      const groups = {};
      for (const item of normalizedPools) {
        if (!item.chainId || !item.tokenAddress) continue;
        if (!groups[item.chainId]) groups[item.chainId] = [];
        groups[item.chainId].push(item.tokenAddress);
      }

      const securityMap = {};
      const batchResults = await Promise.all(
        Object.entries(groups).map(async ([chainId, addresses]) => [chainId, await this.checkGoPlusSecurityBatch(Number(chainId), addresses)])
      );
      for (const [chainId, batchResult] of batchResults) {
        for (const [address, evidence] of Object.entries(batchResult)) securityMap[`${chainId}:${address}`] = evidence;
      }

      return normalizedPools
        .filter(item => item.symbol && item.symbol !== 'NEW')
        .map(item => {
          const attrs = item.attributes;
          const tokenAddress = item.tokenAddress;
          const securityCheck = tokenAddress && item.chainId ? securityMap[`${item.chainId}:${tokenAddress}`] || null : null;
          const isVerified = securityCheck?.isOpenSource ?? false;
          const liquidityUsd = Number(attrs.reserve_in_usd || 0) || 0;
          const volume24h = Number(attrs.volume_usd?.h24 || 0) || 0;
          const buyCount = Number(attrs.transactions?.h24?.buys || 0) || 0;
          const sellCount = Number(attrs.transactions?.h24?.sells || 0) || 0;
          const createdAt = attrs.pool_created_at || null;
          const poolUrl = item.pairAddress ? `https://www.geckoterminal.com/${item.networkId}/pools/${item.pairAddress}` : null;

          let rugRisk = 'DESCONHECIDO';
          if (securityCheck) {
            if (securityCheck.isScam === true) rugRisk = 'CRITICO';
            else if (securityCheck.isScam === false && securityCheck.ownershipRenounced === true && securityCheck.hasMint === false && liquidityUsd >= 50000) rugRisk = 'MEDIO';
            else if (securityCheck.isScam === false) rugRisk = 'ALTO';
          }

          return {
            id: `gt-${item.networkId}-${item.pairAddress || tokenAddress || item.symbol}`,
            name: item.name || item.symbol,
            symbol: item.symbol,
            category: 'GeckoTerminal New Pool',
            blockchain: item.networkId,
            status: 'DEX_NEW_LISTING',
            sourceType: 'DEX_NEW_LISTING',
            description: `Novo pool detectado no GeckoTerminal em ${item.networkId}. Liquidez reportada: $${this._fmt(liquidityUsd)}.`,
            source: 'GeckoTerminal New Pools',
            contract: {
              address: tokenAddress || null,
              chain: item.networkId,
              chainId: item.chainId,
              pairAddress: item.pairAddress || null,
              dexId: item.pool.relationships?.dex?.data?.id || null,
              explorerUrl: poolUrl,
            },
            marketData: {
              priceUsd: Number(attrs.base_token_price_usd || attrs.token_price_usd || 0) || null,
              liquidityUsd,
              fdv: Number(attrs.fdv_usd || 0) || null,
              marketCap: Number(attrs.market_cap_usd || 0) || null,
              volume24h,
              buys24h: buyCount,
              sells24h: sellCount,
              pairCreatedAt: createdAt,
              ageHours: createdAt ? Math.max(0, (Date.now() - new Date(createdAt).getTime()) / 36e5) : null,
            },
            links: {
              website: null,
              twitter: null,
              telegram: null,
              whitepaper: null,
              cryptototem: poolUrl,
            },
            security: {
              audited: false,
              auditorList: [],
              auditLinks: {},
              contractAvailable: Boolean(tokenAddress),
              contractVerified: isVerified,
              rugPullRisk: rugRisk,
              anomaliesFound: securityCheck?.isScam ? ['Contrato marcado como scam/honeypot pela GoPlus.'] : [],
              goPlusData: securityCheck,
            },
            metrics: {
              fundamentals: 1,
              tokenomics: 1,
              team: 1,
              engagement: Math.min(8, Math.max(2, Math.round((buyCount + sellCount) / 50))),
              securityAndAudit: securityCheck?.isScam ? 0 : (isVerified ? 4 : 1),
            },
            risks: securityCheck?.isScam
              ? ['ALERTA CRITICO: GoPlus marcou risco forte de scam/honeypot.']
              : ['Pool DEX recem-criado. Use apenas como descoberta inicial; exige validacao de contrato, liquidez, site oficial e comunidade.'],
          };
        });
    } catch (e) {
      logger.warn('[ico] GeckoTerminal new pools fetch falhou: ' + e.message);
      return [];
    }
  }

  // =========================================================
  // =========================================================
  // FONTE 6 - CoinPaprika (new assets gratuito)
  // =========================================================
  async fetchCoinPaprikaNewAssets() {
    try {
      const { data } = await axios.get('https://api.coinpaprika.com/v1/coins', {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        timeout: Math.min(TIMEOUT, 8000),
      });

      const coins = Array.isArray(data) ? data : [];
      return coins
        .filter(c => c?.is_active !== false)
        .filter(c => c?.is_new === true || Number(c?.rank || 0) === 0)
        .slice(0, 30)
        .map(c => ({
          id: `cp-${c.id}`,
          name: c.name,
          symbol: String(c.symbol || '').toUpperCase(),
          category: c.type === 'token' ? 'New Token' : 'New Asset',
          blockchain: 'N/A',
          status: 'MARKET_DISCOVERY',
          sourceType: 'MARKET_DISCOVERY',
          description: `${c.name} aparece como ativo novo/sem rank consolidado no CoinPaprika. Use como descoberta inicial, nao como validacao de qualidade.`,
          source: 'CoinPaprika New Assets',
          links: {
            website: `https://coinpaprika.com/coin/${c.id}`,
            twitter: null,
            telegram: null,
            whitepaper: null,
            cryptototem: null,
          },
          security: {
            audited: false,
            auditorList: [],
            auditLinks: {},
            contractAvailable: false,
            rugPullRisk: 'MEDIO',
            anomaliesFound: [],
          },
          metrics: {
            fundamentals: 3,
            tokenomics: 2,
            team: 2,
            engagement: 4,
            securityAndAudit: 1,
          },
          risks: ['Fonte de descoberta de ativo novo. Sem contrato, tokenomics ou equipe confirmados nesta fonte.'],
        }));
    } catch (e) {
      logger.warn('[ico] CoinPaprika new assets fetch falhou: ' + e.message);
      return [];
    }
  }

  // =========================================================
  // FONTE 7 - DeFiLlama raises/funding discovery gratuito
  // =========================================================
  async fetchDefiLlamaRaises() {
    try {
      const { data } = await axios.get('https://api.llama.fi/raises', {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        timeout: Math.min(TIMEOUT, 8000),
      });

      const rows = Array.isArray(data?.raises) ? data.raises : Array.isArray(data) ? data : [];
      const cutoff = Date.now() - (120 * 24 * 60 * 60 * 1000);
      return rows
        .filter(item => item?.name || item?.project)
        .filter(item => {
          const rawDate = item.date || item.roundDate || item.timestamp;
          const time = rawDate ? new Date(rawDate).getTime() : Date.now();
          return !Number.isFinite(time) || time >= cutoff;
        })
        .slice(0, 30)
        .map(item => {
          const name = item.name || item.project;
          const symbol = String(item.symbol || name?.replace(/[^A-Za-z0-9]/g, '').slice(0, 6) || 'RAISE').toUpperCase();
          const amount = Number(item.amount || item.amountRaised || item.raiseAmount || 0) || null;
          const round = item.round || item.type || item.category || 'Funding';
          const date = item.date || item.roundDate || item.timestamp || null;
          const sourceUrl = item.source || item.url || item.article || null;
          return {
            id: `llama-raise-${this.normalizeName(name)}-${date || round}`,
            name,
            symbol,
            category: round,
            blockchain: item.chain || item.ecosystem || 'N/A',
            status: 'FUNDING_DISCOVERY',
            sourceType: 'FUNDING_DISCOVERY',
            description: `${name} teve round/funding reportado pela DeFiLlama${amount ? ` (~US$ ${this._fmt(amount)})` : ''}. Isso indica descoberta institucional, nao token aprovado.`,
            source: 'DeFiLlama Raises',
            sale: {
              round,
              amountUsd: amount,
              date,
              investors: Array.isArray(item.investors) ? item.investors : [],
            },
            links: {
              website: item.website || sourceUrl || null,
              twitter: item.twitter || null,
              telegram: null,
              whitepaper: null,
              cryptototem: sourceUrl,
            },
            institutionalData: {
              investors: Array.isArray(item.investors) ? item.investors : [],
              fundingSource: 'DeFiLlama Raises',
              round,
              amountUsd: amount,
            },
            security: {
              audited: false,
              auditorList: [],
              auditLinks: {},
              contractAvailable: false,
              rugPullRisk: 'MEDIO',
              anomaliesFound: [],
            },
            metrics: {
              fundamentals: amount && amount >= 1000000 ? 6 : 4,
              tokenomics: 1,
              team: Array.isArray(item.investors) && item.investors.length ? 5 : 3,
              engagement: 4,
              securityAndAudit: 1,
            },
            risks: ['Funding/raise nao confirma tokenomics, contrato, liquidez ou seguranca. Usar apenas como radar de pesquisa.'],
          };
        });
    } catch (e) {
      logger.warn('[ico] DeFiLlama raises fetch falhou: ' + e.message);
      return [];
    }
  }

  // =========================================================
  // FONTE 8 - CoinGecko (fallback gratuito)
  // =========================================================
  async fetchCoinGeckoFallback() {
    const { data } = await axios.get('https://api.coingecko.com/api/v3/search/trending', {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      timeout: TIMEOUT,
    });

    return (data.coins || []).slice(0, 15).map(c => ({
      id: `cg-${c.item.id}`,
      name: c.item.name,
      symbol: c.item.symbol?.toUpperCase(),
      category: c.item.category || 'Trending',
      blockchain: 'N/A',
      status: 'MARKET_TRENDING',
      sourceType: 'MARKET_TRENDING',
      description: `${c.item.name} está entre os mais buscados no CoinGecko. Rank: #${c.item.market_cap_rank || 'N/D'}.`,
      source: 'CoinGecko Trending',
      links: {
        website: `https://www.coingecko.com/en/coins/${c.item.id}`,
        twitter: null, telegram: null, whitepaper: null, cryptototem: null,
      },
      security: {
        audited: false,
        auditorList: [],
        auditLinks: {},
        contractAvailable: false,
        rugPullRisk: 'MÉDIO',
        anomaliesFound: [],
      },
      metrics: {
        fundamentals:     5,
        tokenomics:       5,
        team:             4,
        engagement:       c.item.market_cap_rank <= 100 ? 9 : 6,
        securityAndAudit: 3,
      },
      risks: ['Fonte de suporte — verificar fundamentos antes de entrar.'],
    }));
  }

  validateProjectLinks(item = {}) {
    const links = item.links || {};
    const missingLinks = [];
    const suspiciousLinks = [];
    const presentLinks = [];
    const shorteners = new Set(['bit.ly', 'tinyurl.com', 't.co', 'cutt.ly', 'rebrand.ly', 'shorturl.at']);
    const required = [
      ['website', 'Site Oficial'],
      ['twitter', 'Twitter (X)'],
      ['telegram', 'Telegram'],
      ['whitepaper', 'Whitepaper']
    ];

    for (const [key, label] of required) {
      const value = links[key];
      if (!value) {
        missingLinks.push(label);
        continue;
      }

      try {
        const parsed = new URL(value);
        const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
        presentLinks.push(label);

        if (shorteners.has(host)) {
          suspiciousLinks.push(`${label}: link encurtado`);
        }
        if (key === 'twitter' && (parsed.pathname.includes('/status/') || parsed.pathname.includes('/i/communities/'))) {
          suspiciousLinks.push(`${label}: parece post/comunidade, nao perfil oficial`);
        }
        if (key === 'website' && ['github.com', 'medium.com', 'x.com', 'twitter.com', 't.me', 'linktr.ee'].includes(host)) {
          suspiciousLinks.push(`${label}: nao parece site oficial dedicado`);
        }
      } catch {
        suspiciousLinks.push(`${label}: URL invalida`);
      }
    }

    return {
      missingLinks,
      suspiciousLinks,
      presentLinks,
      score: Math.max(0, 10 - (missingLinks.length * 1.75) - (suspiciousLinks.length * 1.25)),
      warnings: [...missingLinks.map(l => `Link ausente: ${l}`), ...suspiciousLinks],
    };
  }

  buildPublicEvidenceProfile(item = {}, linkAudit = {}) {
    const links = item.links || {};
    const present = new Set(linkAudit.presentLinks || []);
    const dedicatedWebsite = Boolean(links.website) && !(linkAudit.suspiciousLinks || []).some(reason => reason.startsWith('Site Oficial'));
    const docsAvailable = Boolean(links.whitepaper);
    const socialCount = Number(Boolean(links.twitter)) + Number(Boolean(links.telegram));
    const externalReference = Boolean(links.cryptototem || item.sourceUrl || item.url || item.marketData?.pairAddress || item.contract?.explorerUrl);
    const institutionalEvidence = Boolean(item.institutionalData?.investors?.length || item.sale?.amountUsd || item.foundicoScore || item.icodropsInterest);
    const score = Math.max(0, Math.min(100,
      (dedicatedWebsite ? 25 : 0) +
      (docsAvailable ? 20 : 0) +
      Math.min(20, socialCount * 10) +
      (externalReference ? 15 : 0) +
      (institutionalEvidence ? 20 : 0)
    ));

    return {
      score,
      dedicatedWebsite,
      docsAvailable,
      socialCount,
      externalReference,
      institutionalEvidence,
      presentLinks: [...present],
      missingLinks: linkAudit.missingLinks || [],
      suspiciousLinks: linkAudit.suspiciousLinks || [],
    };
  }

  hasRealTokenomics(item = {}) {
    return Boolean(
      item.tokenomics?.supplyDistribution ||
      item.tokenomics?.vesting ||
      item.institutionalData?.tokenomicsChart ||
      item.sale?.hardCap ||
      item.sale?.fdv
    );
  }

  hasRealVesting(item = {}) {
    return Boolean(
      item.tokenomics?.vesting ||
      item.vesting ||
      item.institutionalData?.unlockTimeline?.length
    );
  }

  getSourceType(item = {}) {
    if (item.sourceType) return item.sourceType;
    if (item.source === 'DexScreener Latest') return 'DEX_NEW_LISTING';
    if (item.source === 'GeckoTerminal New Pools') return 'DEX_NEW_LISTING';
    if (item.source === 'CoinPaprika New Assets') return 'MARKET_DISCOVERY';
    if (item.source === 'DeFiLlama Raises') return 'FUNDING_DISCOVERY';
    if (item.source === 'CoinGecko Trending') return 'MARKET_TRENDING';
    return 'ICO_AGGREGATOR';
  }

  evidence({ key, label, status, confidence = 0, source = 'system', value = null, risk = null, note = null }) {
    return {
      key,
      label,
      status,
      confidence: Math.max(0, Math.min(100, Math.round(confidence))),
      source,
      value,
      risk,
      note,
      checkedAt: new Date().toISOString()
    };
  }

  inferProjectType(item = {}) {
    const haystack = `${item.name || ''} ${item.symbol || ''} ${item.description || ''}`.toLowerCase();
    if (/\b(inu|dog|cat|pepe|meme|elon|shib|baby|wif|bonk|safu|moon|trump|harris|kabosu|floki|frog|bome|people|neiro|brett|popcat)\b/i.test(haystack)) return 'MEMECOIN';
    if (/\b(defi|dex|swap|finance|yield|lending|borrow|liquidity|staking)\b/i.test(haystack)) return 'DEFI';
    if (/\b(game|gamefi|play|metaverse|nft|arena|guild)\b/i.test(haystack)) return 'GAMEFI/NFT';
    if (/\b(ai|intelligence|gpt|bot|neural|agent|artificial)\b/i.test(haystack)) return 'IA';
    return 'TOKEN';
  }

  buildDueDiligence({ item, linkAudit, sourceType, sourceCount, hasTokenomics, hasVesting, hasContract, rugPullRisk }) {
    const goPlus = item.security?.goPlusData || null;
    const market = item.marketData || {};
    const contract = item.contract || {};
    const publicEvidence = this.buildPublicEvidenceProfile(item, linkAudit);
    const evidence = [];
    const hardBlockers = [];
    const warnings = [];
    const addBlocker = (code, severity, message) => hardBlockers.push({ code, severity, message });

    evidence.push(this.evidence({
      key: 'source_consensus',
      label: 'Consenso entre fontes',
      status: sourceCount >= 2 ? 'verified' : 'weak',
      confidence: Math.min(100, sourceCount * 35),
      source: (item._sources || [item.source]).join(', '),
      value: sourceCount,
      risk: sourceCount < 2 ? 'Projeto visto em fonte unica.' : null
    }));

    for (const [key, label] of [
      ['website', 'Site oficial'],
      ['whitepaper', 'Whitepaper/docs'],
      ['twitter', 'X/Twitter'],
      ['telegram', 'Telegram']
    ]) {
      const present = Boolean(item.links?.[key]);
      const suspicious = linkAudit.suspiciousLinks.some(reason => reason.toLowerCase().includes(label.toLowerCase().split('/')[0].toLowerCase()));
      evidence.push(this.evidence({
        key,
        label,
        status: !present ? 'missing' : suspicious ? 'suspicious' : 'present',
        confidence: !present ? 0 : suspicious ? 35 : 65,
        source: item.source,
        value: item.links?.[key] || null,
        risk: !present ? `${label} ausente.` : suspicious ? `${label} suspeito ou pouco confiavel.` : null
      }));
    }

    evidence.push(this.evidence({
      key: 'public_presence',
      label: 'Presenca publica',
      status: publicEvidence.score >= 70 ? 'verified' : publicEvidence.score >= 40 ? 'weak' : 'missing',
      confidence: publicEvidence.score,
      source: item.source,
      value: publicEvidence,
      risk: publicEvidence.score < 40 ? 'Pouca presenca publica verificavel: site/docs/comunidade/fonte externa insuficientes.' : null
    }));

    evidence.push(this.evidence({
      key: 'contract',
      label: 'Contrato',
      status: hasContract ? (goPlus ? 'verified' : 'present') : 'missing',
      confidence: goPlus ? 90 : hasContract ? 55 : 0,
      source: goPlus ? 'GoPlus/DexScreener' : item.source,
      value: contract.address || item.contractAddress || null,
      risk: !hasContract ? 'Contrato indisponivel para auditoria.' : !goPlus && sourceType === 'DEX_NEW_LISTING' ? 'Contrato presente, mas GoPlus ainda nao validou.' : null
    }));

    evidence.push(this.evidence({
      key: 'tokenomics',
      label: 'Tokenomics',
      status: hasTokenomics ? 'present' : 'missing',
      confidence: hasTokenomics ? 60 : 0,
      source: item.source,
      value: item.tokenomics || item.sale || null,
      risk: !hasTokenomics ? 'Sem distribuicao, FDV ou alocacao verificavel.' : null
    }));

    evidence.push(this.evidence({
      key: 'vesting',
      label: 'Vesting/unlocks',
      status: hasVesting ? 'present' : 'missing',
      confidence: hasVesting ? 60 : 0,
      source: item.source,
      value: item.vesting || item.tokenomics?.vesting || item.institutionalData?.unlockTimeline || null,
      risk: !hasVesting ? 'Sem calendario de desbloqueio; risco de dump nao mensurado.' : null
    }));

    if (sourceType === 'DEX_NEW_LISTING') {
      evidence.push(this.evidence({
        key: 'liquidity',
        label: 'Liquidez DEX',
        status: market.liquidityUsd >= 50000 ? 'present' : market.liquidityUsd > 0 ? 'weak' : 'missing',
        confidence: market.liquidityUsd >= 50000 ? 70 : market.liquidityUsd > 0 ? 35 : 0,
        source: 'DexScreener',
        value: market.liquidityUsd || 0,
        risk: market.liquidityUsd < 10000 ? 'Liquidez muito baixa; slippage e rug pull ficam mais provaveis.' : null
      }));
      evidence.push(this.evidence({
        key: 'pair_age',
        label: 'Idade do par',
        status: market.ageHours == null ? 'missing' : market.ageHours >= 72 ? 'present' : 'weak',
        confidence: market.ageHours == null ? 0 : Math.min(80, Math.round(market.ageHours)),
        source: 'DexScreener',
        value: market.ageHours == null ? null : Number(market.ageHours.toFixed(1)),
        risk: market.ageHours != null && market.ageHours < 24 ? 'Par extremamente novo; risco operacional elevado.' : null
      }));
    }

    if (goPlus?.isHoneypot) addBlocker('HONEYPOT', 'critical', 'GoPlus marcou o contrato como honeypot.');
    if (goPlus?.cannotSellAll) addBlocker('CANNOT_SELL_ALL', 'critical', 'Contrato pode impedir venda integral.');
    if (goPlus?.transferable === false) addBlocker('NON_TRANSFERABLE', 'critical', 'Contrato bloqueia transferencias.');
    if ((goPlus?.buyTax || 0) >= 0.1 || (goPlus?.sellTax || 0) >= 0.1) addBlocker('ABUSIVE_TAX', 'critical', 'Taxa de compra/venda igual ou acima de 10%.');
    if (goPlus?.lpLocked === false) addBlocker('LP_NOT_LOCKED', 'critical', 'Liquidez DEX nao esta trancada.');
    if (sourceType === 'DEX_NEW_LISTING' && !goPlus) addBlocker('GOPLUS_PENDING', 'high', 'Listagem DEX sem validacao GoPlus disponivel.');
    if (sourceType === 'DEX_NEW_LISTING' && market.liquidityUsd > 0 && market.liquidityUsd < 10000) addBlocker('LOW_LIQUIDITY', 'high', 'Liquidez DEX abaixo de US$ 10k.');
    if (!item.links?.website) addBlocker('NO_WEBSITE', 'high', 'Sem site oficial confirmado.');
    if (!hasContract && sourceType !== 'MARKET_TRENDING') addBlocker('NO_CONTRACT', 'high', 'Contrato nao disponivel para auditoria.');
    if (!hasTokenomics) warnings.push('Tokenomics nao verificado.');
    if (!hasVesting) warnings.push('Vesting/unlocks nao verificados.');
    if (linkAudit.suspiciousLinks.length) warnings.push(...linkAudit.suspiciousLinks);

    const evidenceScore = evidence.length
      ? Math.round(evidence.reduce((sum, item) => sum + item.confidence, 0) / evidence.length)
      : 0;
    const blockerPenalty = hardBlockers.reduce((sum, b) => sum + (b.severity === 'critical' ? 30 : 15), 0);
    const confidenceScore = Math.max(0, Math.min(100, evidenceScore - blockerPenalty + Math.min(20, sourceCount * 5)));
    const riskScore = Math.max(0, Math.min(100,
      (rugPullRisk === 'CRITICO' ? 95 : rugPullRisk === 'ALTO' ? 75 : rugPullRisk === 'MEDIO' || rugPullRisk === 'MÃ‰DIO' ? 50 : 25)
      + hardBlockers.length * 10
      + (!hasTokenomics ? 10 : 0)
      + (!hasVesting ? 10 : 0)
    ));

    return {
      version: 'ico-due-diligence-v2',
      projectType: this.inferProjectType(item),
      sourceType,
      evidence,
      evidenceScore,
      confidenceScore,
      riskScore,
      publicEvidenceScore: publicEvidence.score,
      publicEvidence,
      hardBlockers,
      warnings: [...new Set(warnings)],
      summary: hardBlockers.some(b => b.severity === 'critical')
        ? 'Bloqueadores criticos encontrados; nao tratar como oportunidade.'
        : confidenceScore < 45
          ? 'Dados insuficientes para recomendacao forte.'
          : 'Dossie basico consistente, ainda exige validacao manual.'
    };
  }

  applyConservativeCaps({ item, rawScore, linkAudit, rugPullRisk, hasTokenomics, hasVesting, hasContract, dueDiligence = null }) {
    const sourceCount = item._sourceCount || 1;
    const sourceType = this.getSourceType(item);
    const reasons = [];
    let cap = 10;

    const applyCap = (value, reason) => {
      if (cap > value) {
        cap = value;
        reasons.push(reason);
      }
    };

    if (sourceCount < 2) applyCap(5.5, 'Fonte unica sem confirmacao independente');
    if (linkAudit.missingLinks.includes('Site Oficial')) applyCap(4.0, 'Sem site oficial confirmado');
    if (linkAudit.missingLinks.includes('Whitepaper')) applyCap(5.0, 'Sem whitepaper/docs');
    if (!hasTokenomics) applyCap(5.5, 'Tokenomics/FDV/vesting nao confirmado');
    if (!hasVesting) applyCap(6.0, 'Calendario de vesting/unlock ausente');
    if (!hasContract || rugPullRisk === 'ALTO') applyCap(5.0, 'Contrato ausente, nao verificado ou alto risco');
    if (sourceType === 'DEX_NEW_LISTING') applyCap(5.5, 'DexScreener e listagem nova, nao pre-venda validada');
    if (sourceType === 'MARKET_TRENDING') applyCap(5.0, 'CoinGecko Trending mede atencao, nao fundamento de hold');
    if (sourceType === 'MARKET_DISCOVERY') applyCap(5.0, 'Ativo novo em agregador de mercado ainda nao prova contrato, liquidez ou seguranca');
    if (sourceType === 'FUNDING_DISCOVERY') applyCap(6.0, 'Funding/raise indica pesquisa, mas nao valida tokenomics, contrato ou liquidez');
    if (item.security?.goPlusData?.isScam || rugPullRisk === 'CRITICO' || rugPullRisk === 'CRÃ TICO') {
      applyCap(2.0, 'GoPlus/contrato indicou risco critico');
    }

    // Novas travas da Prioridade 2 e Mitigações de Atraso da GoPlus
    if (sourceType === 'DEX_NEW_LISTING') {
      const goPlusData = item.security?.goPlusData;
      if (!goPlusData || goPlusData.lpLocked === null || goPlusData.lpLocked === undefined) {
        applyCap(3.0, 'Indexacao de seguranca GoPlus pendente (Aguardar validacao)');
      } else if (goPlusData.lpLocked === false) {
        applyCap(1.5, 'Liquidez DEX nao trancada (Risco de Rug Pull)');
      }
    }
    if (item.security?.goPlusData?.slippageModifiable || item.security?.goPlusData?.isProxy) {
      applyCap(4.0, 'Contrato modificavel (Proxy/Slippage modificado pelo proprietario)');
    }
    if (dueDiligence?.hardBlockers?.some(b => b.severity === 'critical')) {
      applyCap(2.0, 'Bloqueador critico de due diligence');
    } else if (dueDiligence?.hardBlockers?.length > 0) {
      applyCap(4.0, 'Bloqueadores fortes de due diligence');
    }
    if (dueDiligence && dueDiligence.confidenceScore < 35) {
      applyCap(3.5, 'Confianca insuficiente nas evidencias');
    }
    return {
      score: parseFloat(Math.min(rawScore, cap).toFixed(1)),
      cap,
      reasons,
    };
  }

  resolveConservativeVerdict({ score, linkAudit, sourceCount, sourceType, hasTokenomics, hasVesting, rugPullRisk, securityCritical, item, dueDiligence = null }) {
    const nameLower = (item?.name || '').toLowerCase();
    const symbolLower = (item?.symbol || '').toLowerCase();
    const descLower = (item?.description || '').toLowerCase();

    // Detecção robusta de Memecoin
    const isMeme = /\b(inu|dog|cat|pepe|meme|elon|shib|baby|wif|bonk|safu|moon|trump|harris|kabosu|floki|frog|bome|people|simon|neiro|brett|popcat)\b/i.test(nameLower) ||
                   /^(inu|dog|cat|pepe|meme|elon|shib|baby|wif|bonk|safu|moon|trump|harris|kabosu|floki|frog|bome|people|simon|neiro|brett|popcat)$/i.test(symbolLower) ||
                   /\b(meme|memecoin|joke token|speculative meme)\b/i.test(descLower);

    let typeLabel = isMeme ? 'MEMECOIN' : 'TOKEN';

    if (!isMeme) {
      if (/\b(defi|dex|swap|finance|yield|lending|borrowing|liquidity)\b/i.test(nameLower + ' ' + descLower)) {
        typeLabel = 'DEFI';
      } else if (/\b(game|gamefi|play|metaverse|nft|arena|guild)\b/i.test(nameLower + ' ' + descLower)) {
        typeLabel = 'GAMEFI/NFT';
      } else if (/\b(ai|intelligence|gpt|bot|neural|agent|artificial)\b/i.test(nameLower + ' ' + descLower)) {
        typeLabel = 'IA';
      }
    }

    if (securityCritical || rugPullRisk === 'CRITICO' || rugPullRisk === 'CRÃ TICO') {
      return typeLabel;
    }
    if (score < 3.5) {
      return typeLabel;
    }
    if (rugPullRisk === 'ALTO' || linkAudit.suspiciousLinks.length >= 2) {
      return typeLabel;
    }
    if (linkAudit.missingLinks.length >= 3 || !hasTokenomics || !hasVesting || sourceCount < 2) {
      return 'AGUARDAR DADOS';
    }
    if (sourceType === 'DEX_NEW_LISTING' || sourceType === 'MARKET_TRENDING') {
      return 'MONITORAR';
    }
    if (score >= 7.0) {
      return 'POTENCIAL - VALIDAR';
    }
    if (score >= 5.5) {
      return 'MONITORAR';
    }
    return typeLabel;
  }

  // Nova versao sem hype falso. Como esta definida depois da antiga, esta e a implementacao usada.
  scoreAndSort(items) {
    return items
      .map(rawItem => {
        const item = this.withSecurityLifecycle(rawItem);
        const linkAudit = this.validateProjectLinks(item);
        const missingLinks = linkAudit.missingLinks;
        const sourceType = this.getSourceType(item);
        const sourceCount = item._sourceCount || 1;
        const isAudited = Boolean(item.security?.audited);
        const hasContract = Boolean(item.security?.contractAvailable || item.contract?.address || item.contractAddress);
        const hasTokenomics = this.hasRealTokenomics(item);
        const hasVesting = this.hasRealVesting(item);
        const securityCritical = Boolean(item.security?.goPlusData?.isScam);

        let rugPullRisk = item.security?.rugPullRisk || 'DESCONHECIDO';
        if (securityCritical) {
          rugPullRisk = 'CRITICO';
        } else if (sourceType === 'MARKET_TRENDING') {
          rugPullRisk = item.security?.rugPullRisk || 'MEDIO';
        } else if (!hasContract && !isAudited) {
          rugPullRisk = 'ALTO';
        } else if (hasContract && !isAudited && rugPullRisk === 'DESCONHECIDO') {
          rugPullRisk = 'MEDIO';
        } else if (isAudited) {
          rugPullRisk = 'BAIXO';
        }

        const hypeScore = Math.min(10, Math.max(0, item.metrics?.engagement ?? 4));
        const tokenomicsScore = hasTokenomics ? Math.min(10, Math.max(0, item.metrics?.tokenomics ?? 5)) : Math.min(2, item.metrics?.tokenomics ?? 1);
        const fundamentalsScore = sourceType === 'DEX_NEW_LISTING'
          ? Math.min(3, item.metrics?.fundamentals ?? 2)
          : Math.min(10, Math.max(0, item.metrics?.fundamentals ?? 4));

        let securityScore = isAudited ? 8 : (hasContract ? 4 : 1);
        if (item.security?.contractVerified) securityScore = Math.max(securityScore, 4);
        if (rugPullRisk === 'ALTO') securityScore = Math.min(securityScore, 2);
        if (securityCritical) securityScore = 0;
        securityScore = Math.max(0, securityScore - (missingLinks.length * 0.5) - (linkAudit.suspiciousLinks.length * 1.25));

        const rawScore = (
          (fundamentalsScore * 2) +
          (tokenomicsScore * 2) +
          (hypeScore * 1) +
          (securityScore * 4)
        ) / 9;
        const dueDiligence = this.buildDueDiligence({
          item,
          linkAudit,
          sourceType,
          sourceCount,
          hasTokenomics,
          hasVesting,
          hasContract,
          rugPullRisk
        });

        const capped = this.applyConservativeCaps({
          item,
          rawScore,
          linkAudit,
          rugPullRisk,
          hasTokenomics,
          hasVesting,
          hasContract,
          dueDiligence
        });
        const score = securityCritical ? 0 : capped.score;
        const legacyVerdict = this.resolveConservativeVerdict({
          score,
          linkAudit,
          sourceCount,
          sourceType,
          hasTokenomics,
          hasVesting,
          rugPullRisk,
          securityCritical,
          item,
          dueDiligence
        });
        const hasCriticalBlocker = dueDiligence.hardBlockers.some(b => b.severity === 'critical');
        const hasHighBlocker = dueDiligence.hardBlockers.some(b => b.severity === 'high');
        const verdict = hasCriticalBlocker || securityCritical
          ? 'RISCO CRITICO'
          : (hasHighBlocker || dueDiligence.confidenceScore < 45 || !hasTokenomics || !hasVesting || sourceCount < 2)
              ? 'AGUARDAR DADOS'
              : (score < 3.5 || rugPullRisk === 'ALTO' || linkAudit.suspiciousLinks.length >= 2)
                ? 'EVITAR'
                : (score >= 7.0 && dueDiligence.confidenceScore >= 70)
                  ? 'POTENCIAL - VALIDAR'
                  : legacyVerdict;
        const goPlusData = item.security?.goPlusData;
        const isScamSuspicion = securityCritical || rugPullRisk === 'ALTO' || linkAudit.suspiciousLinks.length >= 2 || goPlusData?.lpLocked === false || goPlusData?.slippageModifiable;
        const contractRisks = [
          ...(item.security?.contractRisks || []),
          ...(item.security?.audited ? [] : ['Auditoria independente nao confirmada']),
          ...(hasContract ? [] : ['Contrato indisponivel para analise']),
          ...(item.security?.contractVerified ? [] : ['Contrato open-source/verificado nao confirmado']),
          ...(goPlusData?.slippageModifiable ? ['Taxas do contrato podem ser modificadas pelo proprietario (Risco Honeypot)'] : []),
          ...(goPlusData?.isProxy ? ['Contrato upgradeable (Proxy), estrutura mutavel'] : []),
          ...(goPlusData?.transferable === false ? ['Contrato possui bloqueio de transferencia (Honeypot)'] : []),
          ...(goPlusData?.lpLocked === false ? ['Liquidez DEX nao trancada (Risco de Rug Pull)'] : []),
        ];

        return {
          ...item,
          status: item.status || (sourceType === 'DEX_NEW_LISTING' ? 'DEX_NEW_LISTING' : 'AGUARDANDO_DADOS'),
          sourceType,
          score,
          qualityScore: score,
          confidenceScore: dueDiligence.confidenceScore,
          riskScore: dueDiligence.riskScore,
          evidenceScore: dueDiligence.evidenceScore,
          scoreCap: capped.cap,
          scoreCapReasons: capped.reasons,
          scores: {
            hype: hypeScore,
            security: parseFloat(securityScore.toFixed(1)),
            tokenomics: tokenomicsScore,
            fundamentals: fundamentalsScore,
            linkQuality: parseFloat(linkAudit.score.toFixed(1))
          },
          verdict,
          recommendation: verdict,
          isGem: false,
          missingLinks,
          linkAudit,
          dueDiligence,
          evidence: dueDiligence.evidence,
          hardBlockers: dueDiligence.hardBlockers,
          isScamSuspicion,
          dataQuality: {
            sourceType,
            sourceCount,
            consensusLevel: item._consensusLevel || 'BAIXA',
            confidenceScore: dueDiligence.confidenceScore,
            evidenceScore: dueDiligence.evidenceScore,
            riskScore: dueDiligence.riskScore,
            publicEvidenceScore: dueDiligence.publicEvidenceScore,
            hasTokenomics,
            hasVesting,
            hasContract,
            contractVerified: Boolean(item.security?.contractVerified),
            audited: isAudited,
            missingCriticalData: [
              ...missingLinks,
              ...(!hasTokenomics ? ['Tokenomics'] : []),
              ...(!hasVesting ? ['Vesting/Unlocks'] : []),
              ...(!hasContract ? ['Contrato'] : []),
            ],
          },
          security: {
            ...item.security,
            rugPullRisk,
            contractRisks: [...new Set(contractRisks)],
          },
          risks: [...new Set([
            ...(item.risks || []),
            ...linkAudit.warnings,
            ...capped.reasons,
            ...dueDiligence.warnings,
            ...dueDiligence.hardBlockers.map(b => b.message),
          ])],
          institutionalData: {
            isSimulated: false,
            tokenomicsChart: item.institutionalData?.tokenomicsChart || null,
            unlockTimeline: item.institutionalData?.unlockTimeline || [],
            socialHeatmap: {
              twitterVolume: null,
              sentiment: 'Unavailable',
              botActivity: 'Unavailable'
            }
          },
          _sourceCount: sourceCount,
          _sources: item._sources || [item.source],
          _consensusLevel: item._consensusLevel || 'BAIXA',
        };
      })
      .sort((a, b) => b.score - a.score);
  }

  deduplicate(items) {
    const seen = new Map();
    let unknownIdentityIndex = 0;
    for (const item of items) {
      const sym = item.symbol?.toLowerCase() || '';
      if (!sym) continue;
      
      let contractAddr = this.normalizeContractAddress(item.contract?.address || item.contractAddress || '');
      if (!contractAddr && item.id && item.id.startsWith('dex-')) {
        contractAddr = this.normalizeContractAddress(item.id.substring(4));
      }
      const chainKey = this.normalizeChainKey(item.contract?.chainId || item.contract?.chain || item.blockchain || item.chain || 'unknown');
      
      const key = contractAddr
        ? (chainKey === 'unknown' ? `unknown-contract-${unknownIdentityIndex++}` : `contract-${chainKey}-${contractAddr}`)
        : `unverified-${unknownIdentityIndex++}`;
      
      if (!seen.has(key)) {
        seen.set(key, { 
          ...item, 
          _sources: [item.source], 
          _sourceCount: 1,
          _consensusLevel: 'BAIXA'
        });
      } else {
        const existing = seen.get(key);
        if (contractAddr && chainKey !== 'unknown') {
          existing.security = mergeSecurityEvidence({ ...existing.security, evidenceSources: existing.security?.evidenceSources || (existing.security?.goPlusData ? [existing.source] : []) }, item.security, item.source);
        }
        if (!existing._sources.includes(item.source)) {
          existing._sources.push(item.source);
          existing._sourceCount = existing._sources.length;
          existing._consensusLevel = existing._sourceCount >= 3 ? 'ALTA' : existing._sourceCount === 2 ? 'MÉDIA' : 'BAIXA';
          // Mescla score mantendo o mais seguro/validado
          existing.metrics.engagement = Math.max(existing.metrics.engagement || 0, item.metrics?.engagement || 0);
          existing.security ||= {};
          if (item.security?.audited) existing.security.audited = true;
          if (item.security?.contractAvailable) existing.security.contractAvailable = true;
          existing.links = { ...existing.links, ...item.links }; // Junta links encontrados
        }
      }
    }
    return Array.from(seen.values());
  }

  // Helpers
  _fmt(n) {
    if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(0)}K`;
    return String(n.toFixed(0));
  }

  _scale(val, max) {
    return Math.min(10, Math.max(0, (val / max) * 10));
  }
}

export const icoService = new ICOService();
