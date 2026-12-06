import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fundamentalService } from '../services/fundamentalService.js';
import axios from 'axios';

describe('fundamentalService safety policy', () => {
  it('nao transforma GoPlus 429 em seguranca confirmada', async () => {
    const original = axios.get;
    try {
      axios.get = async () => { throw Object.assign(new Error('rate limit'), { response: { status: 429 } }); };
      assert.equal(await fundamentalService.fetchGoPlusData(1, '0xabc'), null);
    } finally { axios.get = original; }
  });
  it('nao atribui significado a campo de transferibilidade nao documentado', async () => {
    const original = axios.get;
    const base = { is_honeypot: '0', cannot_sell_all: '0', buy_tax: '0', sell_tax: '0' };
    try {
      axios.get = async () => ({ data: { result: { '0xabc': base } } });
      assert.equal((await fundamentalService.fetchGoPlusData(1, '0xabc')).riskState, 'UNKNOWN');
      axios.get = async () => ({ data: { result: { '0xabc': { ...base, is_transferable: '0' } } } });
      const denied = await fundamentalService.fetchGoPlusData(1, '0xabc');
      assert.equal(denied.transferable, null);
      assert.equal(denied.riskState, 'UNKNOWN');
      axios.get = async () => ({ data: { result: { '0xabc': { ...base, is_transferable: '1' } } } });
      assert.equal((await fundamentalService.fetchGoPlusData(1, '0xabc')).riskState, 'UNKNOWN');
    } finally { axios.get = original; }
  });
  it('nao converte campos GoPlus malformados em taxa zero', async () => {
    const original = axios.get;
    try {
      for (const value of [[], {}, ' ', false, '0x0']) {
        axios.get = async () => ({ data: { result: { '0xabc': { is_honeypot: '0', cannot_sell_all: '0', buy_tax: value, sell_tax: '0' } } } });
        const result = await fundamentalService.fetchGoPlusData(1, '0xabc');
        assert.equal(result.buyTax, null);
        assert.equal(result.riskState, 'UNKNOWN');
      }
    } finally { axios.get = original; }
  });
  it('nao atribui protocolo curado sem ID CoinGecko da fonte ao ativo', () => {
    const protocols = [
      { slug: 'aave-v3', name: 'Aave', gecko_id: null, tvl: 1000 },
      { slug: 'aave', name: 'Aave', gecko_id: 'aave', tvl: 10 },
    ];
    assert.equal(fundamentalService.findDefiLlamaProtocol(protocols, { id: 'aave', symbol: 'AAVE' }, {}).slug, 'aave');
    assert.equal(fundamentalService.findDefiLlamaProtocol(protocols.slice(0, 1), { id: 'aave', symbol: 'AAVE' }, {}), null);
  });
  it('nao confirma protocolo somente por nome, simbolo ou dominio iguais', () => {
    const coin = { id: 'projeto-um', symbol: 'PRJ', name: 'Projeto' };
    const detail = { links: { homepage: ['https://projeto.example'] } };
    const protocols = [{ slug: 'outro', name: 'Projeto', symbol: 'PRJ', url: 'https://projeto.example', tvl: 100 }];
    assert.equal(fundamentalService.findDefiLlamaProtocol(protocols, coin, detail), null);
  });
  it('nao remove homonimo da watchlist apenas por compartilhar ticker', () => {
    const approved = [{ symbol: 'CAT', coinGeckoId: 'cat-one' }];
    const candidates = [{ symbol: 'CAT', coinGeckoId: 'cat-two', eligibility: 'OBSERVE', score: 60, riskScore: 30, dataConfidenceScore: 80 }];
    assert.equal(fundamentalService.rankResearchWatchlist(candidates, approved).length, 1);
  });
  it('nao melhora ranking quando o risco esta ausente', () => {
    const known = fundamentalService.calculateHoldRank({ score: 80, riskScore: 10, dataConfidenceScore: 80 });
    const unknown = fundamentalService.calculateHoldRank({ score: 80, riskScore: null, dataConfidenceScore: 80 });
    assert.ok(unknown < known);
  });
  it('nao associa protocolo curado ou nome vazio a outro ID de mesmo ticker', () => {
    const protocols = [{ slug: 'aave-v3', name: 'Aave', symbol: 'AAVE', gecko_id: 'aave', tvl: 1000 }];
    assert.equal(fundamentalService.findDefiLlamaProtocol(protocols, { id: 'fake-aave', symbol: 'AAVE', name: '' }, {}), null);
    assert.equal(fundamentalService.findDefiLlamaProtocol(protocols, { id: 'aave', symbol: 'AAVE', name: 'Aave' }, {}).slug, 'aave-v3');
  });

  it('nao associa protocolo por subdominio enganoso ou ID conflitante', () => {
    const protocols = [{ slug: 'fake', name: 'Outro', symbol: 'OTHER', gecko_id: 'other', url: 'https://project.example.evil.test', tvl: 100 }];
    const match = fundamentalService.findDefiLlamaProtocol(protocols, { id: 'project', symbol: 'PRJ', name: 'Project' }, { links: { homepage: ['https://project.example'] } });
    assert.equal(match, null);
  });

  it('distingue zero real de dados desconhecidos no V2', () => {
    const result = fundamentalService.buildFundamentalV2({ score: { riskScore: 0, dataConfidenceScore: 80 }, liquidity: { topHoldersConcentracao: 0 }, unlockData: { nextUnlockSupplyPercent: 0 }, tokenomics: { percentCirculating: 0 } });
    assert.equal(result.metrics.topHolderPct, 0);
    assert.equal(result.metrics.unlockPressure, 0);
    assert.equal(result.blocks.tokenomics.evidence.distributionScore, 90);
    assert.equal(result.blocks.tokenomics.evidence.unlockScore, 90);
  });

  it('nao permite descoberta com dados insuficientes mesmo com score alto', () => {
    const profile = fundamentalService.buildDiscoveryProfile({ marketCap: 100_000_000, riskScore: 10, dataConfidenceScore: 90, score: 90, identityStatus: 'confirmed', eligibility: 'INSUFFICIENT_DATA' });
    assert.equal(profile.eligible, false);
  });

  it('nao sugere acumulacao quando a tese nao e elegivel', () => {
    const timing = fundamentalService.buildHoldTiming({ score: { blockers: [] }, holdAssessment: { eligibility: 'NOT_ELIGIBLE' }, change30d: -30, change7d: 0 });
    assert.notEqual(timing.status, 'ACCUMULATION_WATCH');
  });

  it('preserva desconhecido no V2 sem confundir concentracao e unlock nulos com zero', () => {
    const base = { score: { riskScore: 30, dataConfidenceScore: 80 }, tokenomics: { percentCirculating: null }, liquidity: { topHoldersConcentracao: null }, unlockData: { nextUnlockMarketCapPercent: null, nextUnlockSupplyPercent: null } };
    const result = fundamentalService.buildFundamentalV2(base);
    assert.equal(result.metrics.topHolderPct, null);
    assert.equal(result.metrics.unlockPressure, null);
    assert.equal(result.blocks.tokenomics.evidence.distributionScore, 40);
    assert.equal(result.blocks.tokenomics.evidence.unlockScore, 35);
  });
  it('nao atribui equipe nem privilegios de L1 madura a clone com ticker conhecido', () => {
    const fake = { simbolo: 'BTC', canonicalIdentity: { status: 'confirmed', coinGeckoId: 'fake-bitcoin' }, missingData: ['goplus_contract_security_unavailable', 'holders_count_unavailable'], setor: [], tokenomics: {} };
    const audit = fundamentalService.getFreeHeuristicAudit('BTC', 'Fake Bitcoin', [], fake);
    assert.equal(audit.team.status, 'desconhecido');
    assert.equal(audit.vesting.risco, 'Desconhecido');
    const score = fundamentalService.calcFundamentalScore(fake);
    assert.ok(score.dataConfidenceScore < 100);
  });
  it('mantem equipe conhecida apenas quando o ID canonico corresponde', () => {
    const identity = fundamentalService.buildCanonicalIdentity({ id: 'bitcoin', symbol: 'btc', name: 'Bitcoin' }, { platforms: {} });
    assert.equal(identity.status, 'confirmed');
    const audit = fundamentalService.getFreeHeuristicAudit('BTC', 'Bitcoin', [], { canonicalIdentity: identity, tokenomics: {} });
    assert.deepEqual(audit.team.members, ['Satoshi Nakamoto']);
  });
  it('nao converte preco ausente em zero para a carteira', async () => {
    const original = fundamentalService.fetchJson;
    fundamentalService.simplePriceCache.clear();
    fundamentalService.fetchJson = async () => ({ bitcoin: { usd: null, usd_24h_change: null } });
    try {
      const prices = await fundamentalService.fetchSimplePrices(['bitcoin']);
      assert.equal(prices.bitcoin.price, null);
      assert.equal(prices.bitcoin.change24h, null);
    } finally { fundamentalService.fetchJson = original; fundamentalService.simplePriceCache.clear(); }
  });
  it('nao associa par de ativo nativo por simbolo sem contrato verificado', () => {
    const identity = { symbol: 'SOL', nativeChain: 'solana', contracts: [] };
    assert.equal(fundamentalService.isDexPairCanonical({ chainId: 'solana', baseToken: { symbol: 'SOL', address: 'FakeMint' } }, identity), false);
  });
  it('nao promove memecoin nem usa V2 nao validado para elegibilidade', () => {
    const base = { score: { total: 80, riskScore: 30, dataConfidenceScore: 90, blockers: [] }, dataQuality: { level: 'high' }, canonicalIdentity: { status: 'confirmed' } };
    const weakV2 = { calibrationStatus: 'shadow_unvalidated', verdict: { status: 'WEAK' }, overallScore: 0 };
    assert.deepEqual(fundamentalService.buildHoldAssessment({ ...base, fundamentalV2: weakV2 }).eligibility,
      fundamentalService.buildHoldAssessment(base).eligibility);
    const meme = { ...base, score: { ...base.score, blockers: ['MEMECOIN_HOLD_CAP'] }, fundamentalV2: { calibrationStatus: 'shadow_unvalidated', verdict: { status: 'STRONG_ATTRACTIVE' } } };
    assert.notEqual(fundamentalService.buildHoldAssessment(meme).eligibility, 'RESEARCH_CANDIDATE');
  });
  it('mantem risco GoPlus ausente como desconhecido', async () => {
    const original = axios.get;
    axios.get = async () => ({ data: { result: { '0xabc': {} } } });
    try {
      const security = await fundamentalService.fetchGoPlusData(1, '0xabc');
      assert.equal(security.isHoneypot, null);
      assert.equal(security.isScam, null);
      assert.equal(security.buyTax, null);
      assert.equal(security.ownershipRenounced, null);
      assert.equal(security.top10HolderPercent, null);
      assert.equal(security.riskState, 'UNKNOWN');
    } finally { axios.get = original; }
  });
  it('nao considera seguro um payload com taxa invalida e preserva alerta conhecido', async () => {
    const original = axios.get;
    try {
      axios.get = async () => ({ data: { result: { '0xabc': { is_honeypot: '0', cannot_sell_all: '0', buy_tax: '-1', sell_tax: '0' } } } });
      const invalid = await fundamentalService.fetchGoPlusData(1, '0xabc');
      assert.equal(invalid.buyTax, null);
      assert.equal(invalid.riskState, 'UNKNOWN');
      axios.get = async () => ({ data: { result: { '0xabc': { is_honeypot: '1' } } } });
      const critical = await fundamentalService.fetchGoPlusData(1, '0xabc');
      assert.equal(critical.isScam, true);
      assert.equal(critical.riskState, 'KNOWN_RISK');
    } finally { axios.get = original; }
  });
  it('trata GoPlus offline como indisponivel e nao promove contrato com seguranca incompleta', async () => {
    const original = axios.get;
    axios.get = async () => { throw Object.assign(new Error('offline'), { code: 'ETIMEDOUT' }); };
    try {
      assert.equal(await fundamentalService.fetchGoPlusData(1, '0xabc'), null);
      const assessment = fundamentalService.buildHoldAssessment({
        score: { total: 90, riskScore: 10, dataConfidenceScore: 90, blockers: [] },
        canonicalIdentity: { status: 'confirmed' }, dataQuality: { level: 'high' },
        missingData: ['goplus_contract_security_unavailable'],
      });
      assert.equal(assessment.eligibility, 'INSUFFICIENT_DATA');
    } finally { axios.get = original; }
  });
  it('preserva risco zero no V2 e no perfil de descoberta', () => {
    const v2 = fundamentalService.buildFundamentalV2({ score: { riskScore: 0, dataConfidenceScore: 100 } });
    assert.equal(v2.blocks.security.score, 100);
    assert.notEqual(v2.verdict.status, 'BLOCKED');
    const profile = fundamentalService.buildDiscoveryProfile({ marketCap: 100_000_000, riskScore: 0, dataConfidenceScore: 100, score: 90, identityStatus: 'confirmed', eligibility: 'OBSERVE' });
    assert.equal(profile.eligible, true);
  });
  it('recusa simbolo ambiguo em vez de escolher o primeiro resultado', async () => {
    const originalFetchJson = fundamentalService.fetchJson;
    fundamentalService.coinSearchCache.delete('cat');
    fundamentalService.fetchJson = async () => ({
      coins: [
        { id: 'cat-one', symbol: 'cat', name: 'Cat One' },
        { id: 'cat-two', symbol: 'cat', name: 'Cat Two' },
      ],
    });

    try {
      await assert.rejects(
        () => fundamentalService.findCoinId('CAT'),
        (error) => error?.code === 'AMBIGUOUS_ASSET' && error?.statusCode === 409,
      );
    } finally {
      fundamentalService.fetchJson = originalFetchJson;
      fundamentalService.coinSearchCache.delete('cat');
    }
  });

  it('aceita CoinGecko ID explicito para desambiguar o ativo', async () => {
    const originalFetchCoinDetail = fundamentalService.fetchCoinDetail;
    fundamentalService.coinSearchCache.delete('simon-s-cat');
    fundamentalService.fetchCoinDetail = async () => ({
      id: 'simon-s-cat',
      symbol: 'cat',
      name: "Simon's Cat",
      market_cap_rank: 1000,
    });

    try {
      const resolved = await fundamentalService.findCoinId('simon-s-cat');
      assert.equal(resolved.id, 'simon-s-cat');
      assert.equal(resolved.resolution, 'coingecko_explicit_id');
    } finally {
      fundamentalService.fetchCoinDetail = originalFetchCoinDetail;
      fundamentalService.coinSearchCache.delete('simon-s-cat');
    }
  });

  it('usa CoinPaprika quando a busca CoinGecko esta indisponivel', async () => {
    const originalFetchJson = fundamentalService.fetchJson;
    const originalResolve = fundamentalService.marketDataProvider.resolve;
    fundamentalService.coinSearchCache.delete('fallbackcoin');
    fundamentalService.fetchJson = async () => null;
    fundamentalService.marketDataProvider.resolve = async () => ({
      id: 'fallbackcoin-coin',
      symbol: 'fbc',
      name: 'Fallback Coin',
      provider: 'coinpaprika',
      fallbackUsed: true,
      isEstimated: true,
    });

    try {
      const resolved = await fundamentalService.findCoinId('FALLBACKCOIN');
      assert.equal(resolved.provider, 'coinpaprika');
      assert.equal(resolved.fallbackUsed, true);
    } finally {
      fundamentalService.fetchJson = originalFetchJson;
      fundamentalService.marketDataProvider.resolve = originalResolve;
      fundamentalService.coinSearchCache.delete('fallbackcoin');
    }
  });

  it('aceita par DEX apenas quando contrato e blockchain correspondem', () => {
    const identity = {
      symbol: 'CAT',
      contracts: [{
        platform: 'binance-smart-chain',
        normalizedAddress: '0xabcdef',
      }],
    };

    assert.equal(fundamentalService.isDexPairCanonical({
      chainId: 'bsc',
      baseToken: { symbol: 'CAT', address: '0xABCDEF' },
    }, identity), true);

    assert.equal(fundamentalService.isDexPairCanonical({
      chainId: 'solana',
      baseToken: { symbol: 'CAT', address: '0xABCDEF' },
    }, identity), false);

    assert.equal(fundamentalService.isDexPairCanonical({
      chainId: 'bsc',
      baseToken: { symbol: 'CAT', address: '0xother' },
    }, identity), false);

    assert.equal(fundamentalService.isDexPairCanonical({
      chainId: 'solana',
      baseToken: { symbol: 'SOLX', address: 'AbCdEf' },
    }, {
      symbol: 'SOLX',
      contracts: [{ platform: 'solana', normalizedAddress: 'AbCdEf' }],
    }), true);

    assert.equal(fundamentalService.isDexPairCanonical({
      chainId: 'solana',
      baseToken: { symbol: 'SOLX', address: 'abcdef' },
    }, {
      symbol: 'SOLX',
      contracts: [{ platform: 'solana', normalizedAddress: 'AbCdEf' }],
    }), false);
  });

  it('classifica confianca muito baixa como dados insuficientes', () => {
    const quality = fundamentalService.buildDataQuality(
      { analysisMode: 'free_heuristic', sourceConfidence: 'low' },
      ['whitepaper_unavailable', 'token_allocation_unavailable'],
      { dataConfidenceScore: 10 },
    );

    assert.equal(quality.level, 'insufficient');
    assert.equal(quality.label, 'Insuficiente');
  });

  it('bloqueia elegibilidade com risco muito elevado sem mensagem contraditoria', () => {
    const assessment = fundamentalService.buildHoldAssessment({
      canonicalIdentity: { status: 'confirmed' },
      score: {
        total: 90,
        riskScore: 99,
        dataConfidenceScore: 90,
        blockers: [],
      },
      dataQuality: { level: 'high' },
    });

    assert.equal(assessment.eligibility, 'AVOID');
    assert.match(assessment.recommendation, /riscos.*revis[aã]o/i);
    assert.doesNotMatch(assessment.recommendation, /nao elegivel|risco extremo/i);
    assert.equal(assessment.maxPortfolioPct, null);
  });

  it('impede elegibilidade quando os dados sao insuficientes', () => {
    const assessment = fundamentalService.buildHoldAssessment({
      canonicalIdentity: { status: 'confirmed' },
      score: {
        total: 90,
        riskScore: 10,
        dataConfidenceScore: 30,
        blockers: [],
      },
      dataQuality: { level: 'insufficient' },
    });

    assert.equal(assessment.eligibility, 'INSUFFICIENT_DATA');
    assert.match(assessment.recommendation, /dados insuficientes/i);
  });

  it('separa qualidade fundamental de momento de entrada esticado', () => {
    const timing = fundamentalService.buildHoldTiming({
      change24h: 4,
      change7d: 22,
      change30d: 45,
      score: { blockers: [] },
      holdAssessment: { eligibility: 'RESEARCH_CANDIDATE' },
    });

    assert.equal(timing.status, 'WAIT_PULLBACK');
    assert.match(timing.label, /correcao|reteste/i);
  });

  it('nao chama queda livre de oportunidade de compra', () => {
    const timing = fundamentalService.buildHoldTiming({
      change24h: -12,
      change7d: -28,
      change30d: -35,
      score: { blockers: [] },
      holdAssessment: { eligibility: 'OBSERVE' },
    });

    assert.equal(timing.status, 'WAIT_STABILIZATION');
    assert.match(timing.action, /estabilizacao/i);
  });

  it('marca correcao estabilizada apenas como observacao de acumulacao', () => {
    const timing = fundamentalService.buildHoldTiming({
      change24h: -2,
      change7d: -8,
      change30d: -25,
      score: { blockers: [] },
      holdAssessment: { eligibility: 'OBSERVE' },
    });

    assert.equal(timing.status, 'ACCUMULATION_WATCH');
    assert.match(timing.message, /nao confirma fundo/i);
  });

  it('nao oferece timing de compra quando a tese fundamental esta bloqueada', () => {
    const timing = fundamentalService.buildHoldTiming({
      change24h: -30,
      change7d: -40,
      change30d: -60,
      score: { blockers: ['CONTRACT_HIGH_RISK'] },
      holdAssessment: { eligibility: 'AVOID' },
    });

    assert.equal(timing.status, 'NOT_APPLICABLE');
    assert.match(timing.action, /nao planejar entrada/i);
  });

  it('limita a IA a explicacoes textuais sanitizadas', () => {
    const explanation = fundamentalService.validateAiExplanation({
      conclusion: {
        resumo: 'Resumo valido',
        riscos: ['Risco 1', 123, 'Risco 2'],
        oportunidades: ['Oportunidade 1'],
        porQueComprarAgora: 'Campo removido nao deve ser aceito',
        potencialUpside: 'Campo removido nao deve ser aceito',
        projecaoCenario: 'Campo removido nao deve ser aceito',
      },
      team: { status: 'publica' },
    });

    assert.deepEqual(explanation, {
      resumo: 'Resumo valido',
      riscos: ['Risco 1', 'Risco 2'],
      oportunidades: ['Oportunidade 1'],
      utilidadeAtivo: '',
    });
    for (const field of ['porQueComprarAgora', 'potencialUpside', 'projecaoCenario', 'team']) {
      assert.equal(Object.hasOwn(explanation, field), false);
    }
    assert.equal(fundamentalService.validateAiExplanation({ conclusion: {} }), null);
  });

  it('calcula idade do projeto considerando mes e dia', () => {
    const now = new Date();
    const oneMonthAgo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
    const age = fundamentalService.deriveProjectAge(oneMonthAgo.toISOString());
    assert.equal(age.ageMonths, 1);
    assert.equal(fundamentalService.deriveProjectAge('data-invalida').categoria, 'Desconhecido');
  });

  it('ranking exclui nao elegiveis e penaliza risco e falta de dados', () => {
    const ranked = fundamentalService.rankHoldCandidates([
      { symbol: 'RISKY', eligibility: 'AVOID', score: 99, riskScore: 99, dataConfidenceScore: 90, blockers: [] },
      { symbol: 'WEAK_DATA', eligibility: 'OBSERVE', score: 90, riskScore: 20, dataConfidenceScore: 50, blockers: [] },
      { symbol: 'BALANCED', eligibility: 'RESEARCH_CANDIDATE', score: 75, riskScore: 20, dataConfidenceScore: 90, blockers: [] },
    ], 10);

    assert.deepEqual(ranked.map((item) => item.symbol), ['BALANCED', 'WEAK_DATA']);
  });

  it('mantem projetos relevantes em watchlist de pesquisa sem promover risco extremo', () => {
    const approved = [
      { symbol: 'APPROVED', coinGeckoId: 'approved-coin', eligibility: 'OBSERVE', score: 70, riskScore: 30, dataConfidenceScore: 80, blockers: [] },
    ];
    const research = fundamentalService.rankResearchWatchlist([
      ...approved,
      { symbol: 'LINK', eligibility: 'INSUFFICIENT_DATA', score: 64, riskScore: 35, dataConfidenceScore: 45, blockers: [] },
      { symbol: 'GROWTH', eligibility: 'HIGH_RISK_OBSERVE', score: 72, riskScore: 55, dataConfidenceScore: 75, blockers: [] },
      { symbol: 'EXTREME', eligibility: 'AVOID', score: 90, riskScore: 90, dataConfidenceScore: 90, blockers: [] },
      { symbol: 'SCAM', eligibility: 'HIGH_RISK_OBSERVE', score: 95, riskScore: 60, dataConfidenceScore: 90, blockers: ['CONTRACT_HIGH_RISK'] },
      { symbol: 'WEAK', eligibility: 'NOT_ELIGIBLE', score: 30, riskScore: 30, dataConfidenceScore: 80, blockers: [] },
    ], approved, 10);

    assert.deepEqual(research.map((item) => item.symbol), ['GROWTH', 'LINK']);
    assert.equal(research[0].researchStatus, 'HIGH_RISK');
    assert.equal(research[1].researchStatus, 'NEEDS_DATA');
  });

  it('seleciona universo dinamico menor com liquidez e sem ativos esticados ou artificiais', () => {
    const selected = fundamentalService.selectDiscoveryMarketCandidates([
      { id: 'good-project', symbol: 'good', name: 'Good Project', market_cap: 250_000_000, total_volume: 20_000_000, market_cap_rank: 180, circulating_supply: 80, total_supply: 100, price_change_percentage_7d_in_currency: 5, price_change_percentage_30d_in_currency: 20 },
      { id: 'already-pumped', symbol: 'pump', name: 'Pumped Project', market_cap: 200_000_000, total_volume: 25_000_000, market_cap_rank: 190, circulating_supply: 80, total_supply: 100, price_change_percentage_7d_in_currency: 50, price_change_percentage_30d_in_currency: 120 },
      { id: 'usd-stable', symbol: 'usdx', name: 'USD Stable Token', market_cap: 300_000_000, total_volume: 20_000_000, market_cap_rank: 170, circulating_supply: 100, total_supply: 100, price_change_percentage_7d_in_currency: 0, price_change_percentage_30d_in_currency: 0 },
      { id: 'illiquid', symbol: 'ill', name: 'Illiquid Project', market_cap: 100_000_000, total_volume: 100_000, market_cap_rank: 220, circulating_supply: 80, total_supply: 100, price_change_percentage_7d_in_currency: 1, price_change_percentage_30d_in_currency: 2 },
    ], 10);

    assert.deepEqual(selected.map((item) => item.symbol), ['GOOD']);
    assert.equal(selected[0].prefilterScore > 0, true);
  });

  it('equilibra produto em tracao, microcaps, emergentes e projetos em crescimento', () => {
    const base = {
      total_volume: 8_000_000,
      circulating_supply: 80,
      total_supply: 100,
      price_change_percentage_7d_in_currency: 4,
      price_change_percentage_30d_in_currency: 12,
    };
    const selected = fundamentalService.selectDiscoveryMarketCandidates([
      { ...base, id: 'growth', symbol: 'grow', name: 'Growth Network', market_cap: 1_200_000_000, market_cap_rank: 70 },
      { ...base, id: 'emerging', symbol: 'emg', name: 'Emerging Network', market_cap: 300_000_000, market_cap_rank: 160 },
      { ...base, id: 'micro', symbol: 'mic', name: 'Micro Protocol', market_cap: 80_000_000, market_cap_rank: 360 },
      { ...base, id: 'traction', symbol: 'tvl', name: 'Traction Protocol', market_cap: 220_000_000, market_cap_rank: 190, discovery_tvl: 80_000_000 },
    ], 4);

    assert.deepEqual(selected.map((item) => item.discoveryLane), [
      'PROTOCOL_TRACTION',
      'MICRO_CAP',
      'EMERGING',
      'GROWTH',
    ]);
    assert.match(selected[0].selectionReasons[0], /TVL/i);
  });

  it('rotaciona a auditoria profunda sem reduzir os filtros de seguranca', () => {
    fundamentalService.discoveryAuditCursor = 0;
    const entries = Array.from({ length: 12 }, (_, index) => ({ id: `asset-${index + 1}` }));
    const first = fundamentalService.selectDiscoveryAuditEntries(entries, 6);
    const second = fundamentalService.selectDiscoveryAuditEntries(entries, 6);

    assert.deepEqual(first.map((item) => item.id), entries.slice(0, 6).map((item) => item.id));
    assert.deepEqual(second.map((item) => item.id), entries.slice(6).map((item) => item.id));
  });

  it('consulta tres paginas de mercado e inclui projetos encontrados alem do top 250', async () => {
    const originalFetchJson = fundamentalService.fetchJson;
    const originalFetchProtocols = fundamentalService.fetchDefiLlamaProtocols;
    const requestedPages = [];
    fundamentalService.discoveryMarketCache = null;
    fundamentalService.fetchDefiLlamaProtocols = async () => [];
    fundamentalService.fetchJson = async (url) => {
      const page = Number(new URL(url).searchParams.get('page'));
      requestedPages.push(page);
      if (page !== 3) return [];
      return [{
        id: 'deep-market-project',
        symbol: 'deep',
        name: 'Deep Market Project',
        market_cap: 90_000_000,
        total_volume: 5_000_000,
        market_cap_rank: 510,
        circulating_supply: 80,
        total_supply: 100,
        price_change_percentage_7d_in_currency: 3,
        price_change_percentage_30d_in_currency: 8,
      }];
    };

    try {
      const selected = await fundamentalService.fetchDiscoveryMarketUniverse(12);
      assert.deepEqual(requestedPages.sort(), [1, 2, 3]);
      assert.equal(selected[0].symbol, 'DEEP');
      assert.equal(selected[0].marketCapRank, 510);
    } finally {
      fundamentalService.fetchJson = originalFetchJson;
      fundamentalService.fetchDefiLlamaProtocols = originalFetchProtocols;
      fundamentalService.discoveryMarketCache = null;
    }
  });

  it('motor V2 separa qualidade, crescimento, valuation, tokenomics e liquidez', () => {
    const now = Date.now();
    const history = {
      days: 90,
      prices: Array.from({ length: 90 }, (_, index) => [now - (89 - index) * 86_400_000, 1 + index * 0.002]),
      volumes: Array.from({ length: 90 }, (_, index) => [now - (89 - index) * 86_400_000, index >= 83 ? 15_000_000 : 10_000_000]),
    };
    const analysis = fundamentalService.buildFundamentalV2({
      simbolo: 'GOOD',
      setor: ['DeFi'],
      team: { status: 'publica' },
      tokenomics: { marketCap: 100_000_000, fdv: 110_000_000, percentCirculating: 90 },
      protocolMetrics: { matched: true, tvl: 100_000_000, tvlChange7d: 20, revenue30d: 1_000_000 },
      liquidity: { liquidezTotal: 10_000_000, topHoldersConcentracao: 25 },
      exchangeListings: { topTier: true, dexOnly: false },
      devData: { commit_count_4_weeks: 40 },
      unlockData: { found: true, nextUnlockMarketCapPercent: 0.5 },
      score: { utilidade: 9, riskScore: 20, dataConfidenceScore: 90, blockers: [] },
    }, history, []);

    assert.equal(analysis.verdict.status, 'STRONG_ATTRACTIVE');
    assert.equal(analysis.blocks.quality.score >= 70, true);
    assert.equal(analysis.blocks.valuation.score >= 65, true);
    assert.equal(analysis.metrics.volumeTotal7d >= 90_000_000, true);
    assert.equal(analysis.metrics.mcapToTvl, 1);
  });

  it('motor V2 impede que qualidade esconda tokenomics critica', () => {
    const analysis = fundamentalService.buildFundamentalV2({
      simbolo: 'DILUTED',
      team: { status: 'publica' },
      tokenomics: { marketCap: 100_000_000, fdv: 500_000_000, percentCirculating: 20 },
      protocolMetrics: { matched: true, tvl: 100_000_000, tvlChange7d: 20, revenue30d: 1_000_000 },
      liquidity: { liquidezTotal: 10_000_000, topHoldersConcentracao: 85 },
      exchangeListings: { topTier: true, dexOnly: false },
      devData: { commit_count_4_weeks: 60 },
      unlockData: { found: true, nextUnlockMarketCapPercent: 10 },
      score: { utilidade: 10, riskScore: 30, dataConfidenceScore: 90, blockers: [] },
    }, null, []);

    assert.equal(analysis.blocks.tokenomics.score < 35, true);
    assert.equal(analysis.overallScore <= 54, true);
    assert.equal(analysis.blockers.includes('V2_TOKENOMICS_CRITICAL'), true);
    assert.notEqual(analysis.verdict.status, 'STRONG_ATTRACTIVE');
  });

  it('motor V2 bloqueia contrato critico independentemente das outras notas', () => {
    const analysis = fundamentalService.buildFundamentalV2({
      tokenomics: { marketCap: 100_000_000, fdv: 100_000_000, percentCirculating: 100 },
      protocolMetrics: { matched: true, tvl: 200_000_000, revenue30d: 2_000_000 },
      liquidity: { liquidezTotal: 20_000_000, topHoldersConcentracao: 20 },
      exchangeListings: { topTier: true },
      team: { status: 'publica' },
      devData: { commit_count_4_weeks: 80 },
      unlockData: { found: true, nextUnlockMarketCapPercent: 0 },
      score: { utilidade: 10, riskScore: 100, dataConfidenceScore: 95, blockers: ['CONTRACT_HIGH_RISK'] },
    }, null, []);

    assert.equal(analysis.verdict.status, 'BLOCKED');
    assert.equal(analysis.overallScore <= 20, true);
  });

  it('ranqueia descoberta menor por fundamento sem promover contrato critico', () => {
    const discoveries = fundamentalService.rankDiscoveryCandidates([
      {
        symbol: 'SMALL',
        marketCap: 250_000_000,
        score: 72,
        riskScore: 35,
        dataConfidenceScore: 80,
        identityStatus: 'confirmed',
        eligibility: 'OBSERVE',
        blockers: [],
        protocolMetrics: { tvl: 50_000_000, revenue30d: 100_000 },
        devCommits4w: 30,
        discoveryPrefilter: { change30d: 20, circulatingRatio: 0.8 },
        risks: [],
      },
      {
        symbol: 'SCAM',
        marketCap: 100_000_000,
        score: 90,
        riskScore: 40,
        dataConfidenceScore: 90,
        identityStatus: 'confirmed',
        eligibility: 'OBSERVE',
        blockers: ['CONTRACT_HIGH_RISK'],
      },
    ], 10);

    assert.deepEqual(discoveries.map((item) => item.symbol), ['SMALL']);
    assert.equal(discoveries[0].discovery.expansionStage, 'EMERGING');
    assert.equal(discoveries[0].discovery.discoveryScore >= 65, true);
  });

  it('usa universo dinamico de descoberta e retorna watchlist quando nao ha aprovados', async () => {
    const originalAnalyze = fundamentalService.analyze;
    const originalFetchDiscovery = fundamentalService.fetchDiscoveryMarketUniverse;
    const analyzedSymbols = [];
    fundamentalService.holdScanCache.clear();
    fundamentalService.discoveryAuditCursor = 0;
    fundamentalService.fetchDiscoveryMarketUniverse = async () => Array.from({ length: 12 }, (_, index) => ({
      id: `project-${index + 1}`,
      symbol: `P${index + 1}`,
      marketCapRank: 100 + index,
      turnover: 0.05,
      circulatingRatio: 0.8,
      change7d: 5,
      change30d: 10,
      prefilterScore: 80,
    }));
    fundamentalService.analyze = async (symbol) => {
      analyzedSymbols.push(symbol);
      return {
        simbolo: symbol.toUpperCase(),
        token: symbol,
        preco: 1,
        setor: [],
        website: 'https://example.com',
        logoUrl: '',
        canonicalIdentity: { status: 'confirmed', coinGeckoId: symbol },
        tokenomics: { marketCap: 1_000_000_000 },
        liquidity: {},
        score: {
          total: 65,
          riskScore: 55,
          dataConfidenceScore: 70,
          nivel: 'ALTO',
          blockers: [],
        },
        holdAssessment: {
          recommendation: 'Alto risco: apenas observar',
          eligibility: 'HIGH_RISK_OBSERVE',
          maxPortfolioPct: null,
          confidence: 'Media',
          reasons: ['Projeto relevante.'],
          risks: ['Risco elevado.'],
        },
        dataQuality: { level: 'medium', label: 'Media' },
        protocolMetrics: {},
        unlockData: {},
        missingData: [],
      };
    };

    try {
      const scan = await fundamentalService.scanHoldOpportunities({ limit: 12, discoveryPacingMs: 0 });
      assert.equal(scan.version, 'fundamental-hold-scan-v5-diversified-discovery');
      assert.equal(scan.scanMode, 'dynamic_discovery');
      assert.equal(scan.returned, 0);
      assert.equal(scan.preScreenedReturned, 12);
      assert.equal(scan.scanned, 6);
      assert.equal(scan.researchReturned, 6);
      assert.equal(scan.excluded.length, 0);
      assert.equal(scan.researchWatchlist[0].coinGeckoId, 'project-1');
      assert.deepEqual(analyzedSymbols.slice(0, 3), ['project-1', 'project-2', 'project-3']);
    } finally {
      fundamentalService.analyze = originalAnalyze;
      fundamentalService.fetchDiscoveryMarketUniverse = originalFetchDiscovery;
      fundamentalService.holdScanCache.clear();
    }
  });

  it('falha a varredura quando a cobertura das fontes e insuficiente', async () => {
    const originalAnalyze = fundamentalService.analyze;
    fundamentalService.holdScanCache.clear();
    fundamentalService.analyze = async () => {
      throw new Error('fonte indisponivel');
    };

    try {
      await assert.rejects(
        () => fundamentalService.scanHoldOpportunities({ symbols: ['AAA', 'BBB', 'CCC'], limit: 3 }),
        (error) => error?.code === 'FUNDAMENTAL_SCAN_INSUFFICIENT_COVERAGE' && error?.statusCode === 503,
      );
    } finally {
      fundamentalService.analyze = originalAnalyze;
      fundamentalService.holdScanCache.clear();
    }
  });
});
