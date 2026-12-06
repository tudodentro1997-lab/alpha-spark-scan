import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { icoService } from '../services/analysis/icoService.js';
import { exchange } from '../services/exchange.js';
import axios from 'axios';
import { ICOProject } from '../models/ICOProject.js';

describe('ICO Scanner service updates', () => {
  it('nao reapresenta como seguro resultado antigo baseado em transferibilidade nao documentada', () => {
    const cached = { symbol: 'T', score: 8, verdict: 'POTENCIAL - VALIDAR', security: { rugPullRisk: 'BAIXO', goPlusData: { isScam: false, transferable: true } } };
    const result = icoService.withSecurityLifecycle(cached);
    assert.equal(result.security.goPlusData.isScam, null);
    assert.equal(result.security.goPlusData.transferable, null);
    assert.equal(result.verdict, 'AGUARDAR DADOS');
    const contradictory = icoService.withSecurityLifecycle({ ...cached, security: { ...cached.security, goPlusData: { isScam: false, isHoneypot: true } } });
    assert.equal(contradictory.security.goPlusData.isScam, true);
    assert.equal(contradictory.verdict, 'RISCO CRITICO');
    assert.equal(contradictory.score, 0);
  });
  it('ignora is_transferable nao documentado como prova de risco ou seguranca', async () => {
    const originalGet = axios.get;
    const address = `0x${'a'.repeat(40)}`;
    try {
      for (const flag of ['0', '1']) {
        axios.get = async () => ({ data: { result: { [address]: { is_honeypot: '0', cannot_sell_all: '0', is_transferable: flag, buy_tax: '0', sell_tax: '0' } } } });
        const single = await icoService.checkGoPlusSecurity('ethereum', address);
        const batch = await icoService.checkGoPlusSecurityBatch(1, [address]);
        assert.equal(single.transferable, null);
        assert.equal(single.isScam, null);
        assert.equal(batch[address].transferable, null);
        assert.equal(batch[address].isScam, null);
      }
    } finally { axios.get = originalGet; }
  });
  it('mantem GoPlus indisponivel em 429 e timeout nos dois coletores', async () => {
    const originalGet = axios.get;
    const address = `0x${'a'.repeat(40)}`;
    try {
      for (const error of [Object.assign(new Error('rate limit'), { response: { status: 429 } }), Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })]) {
        axios.get = async () => { throw error; };
        assert.equal(await icoService.checkGoPlusSecurity('ethereum', address), null);
        assert.deepEqual(await icoService.checkGoPlusSecurityBatch(1, [address]), {});
      }
    } finally { axios.get = originalGet; }
  });
  it('nao interpreta taxas GoPlus invalidas como risco conhecido nos dois coletores', async () => {
    const originalGet = axios.get;
    const address = `0x${'a'.repeat(40)}`;
    try {
      for (const invalid of [false, true, -0.2, 1.01, ' ', 'invalid']) {
        axios.get = async () => ({ data: { result: { [address]: { is_honeypot: '0', cannot_sell_all: '0', is_transferable: '1', buy_tax: invalid, sell_tax: '0' } } } });
        const single = await icoService.checkGoPlusSecurity('ethereum', address);
        const batch = await icoService.checkGoPlusSecurityBatch(1, [address]);
        assert.equal(single.buyTax, null);
        assert.equal(single.isScam, null);
        assert.equal(batch[address].buyTax, null);
        assert.equal(batch[address].isScam, null);
      }
    } finally { axios.get = originalGet; }
  });
  it('nao inventa score e preserva risco alto ao faltar historico', () => {
    const result = icoService.withUnavailableSecurityHistory({ symbol: 'T', score: null, verdict: 'EVITAR', security: { rugPullRisk: 'ALTO' } });
    assert.equal(result.score, null);
    assert.equal(result.security.rugPullRisk, 'ALTO');
    assert.equal(result.verdict, 'EVITAR');
  });
  it('consulta o alerta atual no Mongo antes de devolver cache local anterior', async () => {
    const originalCache = icoService.cache;
    const originalReady = icoService.isMongoReady;
    const originalFind = ICOProject.find;
    const contract = { chain: 'ethereum', address: '0xabc' };
    const risky = { projectKey: 'contract:1:0xabc', security: { goPlusData: { isScam: true } }, data: { symbol: 'T', contract, score: 0, verdict: 'RISCO CRITICO', security: { goPlusData: { isScam: true } } } };
    try {
      icoService.isMongoReady = () => true;
      icoService.cache = { timestamp: Date.now(), data: [{ symbol: 'T', contract, score: 8, verdict: 'POTENCIAL - VALIDAR', security: { goPlusData: { isScam: false } } }] };
      ICOProject.find = query => {
        assert.deepEqual(query.projectKey.$in, ['contract:1:0xabc']);
        return { lean: async () => [risky] };
      };
      const [result] = await icoService.getICOs();
      assert.equal(result.verdict, 'RISCO CRITICO');
      assert.equal(result.security.goPlusData.isScam, true);
    } finally { icoService.cache = originalCache; icoService.isMongoReady = originalReady; ICOProject.find = originalFind; }
  });

  it('degrada cache se leitura Mongo falhar ou a identidade persistida estiver ausente', async () => {
    const originalCache = icoService.cache;
    const originalReady = icoService.isMongoReady;
    const originalFind = ICOProject.find;
    try {
      icoService.isMongoReady = () => true;
      icoService.cache = { timestamp: Date.now(), data: [{ symbol: 'T', source: 'fixture', id: 't', score: 9, verdict: 'POTENCIAL - VALIDAR' }] };
      for (const result of [[], new Error('offline')]) {
        ICOProject.find = () => ({ lean: async () => { if (result instanceof Error) throw result; return result; } });
        const [item] = await icoService.getICOs();
        assert.equal(item.verdict, 'AGUARDAR DADOS');
        assert.equal(item.security.historyStatus, 'UNAVAILABLE');
      }
    } finally { icoService.cache = originalCache; icoService.isMongoReady = originalReady; ICOProject.find = originalFind; }
  });
  it('nao omite alerta da coluna de seguranca ao hidratar dados legados divergentes', () => {
    const item = icoService.hydrateGlobalProject({ security: { goPlusData: { isScam: true } }, data: { verdict: 'POTENCIAL - VALIDAR', score: 9, security: { goPlusData: { isScam: false } } } });
    assert.equal(item.verdict, 'RISCO CRITICO');
    assert.equal(item.score, 0);
    assert.equal(item.security.goPlusData.isScam, true);
  });
  it('nao promove resultados quando historico Mongo esta indisponivel', async () => {
    const originalReady = icoService.isMongoReady;
    try {
      icoService.isMongoReady = () => false;
      const [result, critical] = await icoService.persistGlobalResults([
        { symbol: 'T', score: 8, verdict: 'POTENCIAL - VALIDAR', security: { rugPullRisk: 'BAIXO' } },
        { symbol: 'H', score: 0, verdict: 'RISCO CRITICO', security: { goPlusData: { isScam: true } } },
      ]);
      assert.equal(result.verdict, 'AGUARDAR DADOS');
      assert.equal(result.security.rugPullRisk, 'DESCONHECIDO');
      assert.equal(result.security.historyStatus, 'UNAVAILABLE');
      assert.equal(result.score, 3.5);
      assert.equal(critical.verdict, 'RISCO CRITICO');
    } finally { icoService.isMongoReady = originalReady; }
  });
  it('nao substitui alerta critico persistido por coleta sem alerta', async () => {
    const originalReady = icoService.isMongoReady;
    const originalFind = ICOProject.findOne;
    const originalUpdate = ICOProject.findOneAndUpdate;
    const previous = { projectKey: 'contract:1:0xabc', security: { goPlusData: { isScam: true } }, data: { contract: { chain: 'ethereum', address: '0xabc' }, security: { goPlusData: { isScam: true } } } };
    try {
      icoService.isMongoReady = () => true;
      ICOProject.findOne = async () => ({ ...previous, toObject: () => previous });
      ICOProject.findOneAndUpdate = async () => { throw new Error('nao deveria atualizar'); };
      const [result] = await icoService.persistGlobalResults([{ symbol: 'T', contract: { chain: 'ethereum', address: '0xabc' }, security: { goPlusData: { isScam: false } } }]);
      assert.equal(result.security.goPlusData.isScam, true);
      assert.equal(result.security.alertLifecycle.blocksPromotion, true);
    } finally { icoService.isMongoReady = originalReady; ICOProject.findOne = originalFind; ICOProject.findOneAndUpdate = originalUpdate; }
  });

  it('mantem alerta quando uma atualizacao concorrente causa chave duplicada', async () => {
    const originalReady = icoService.isMongoReady;
    const originalFind = ICOProject.findOne;
    const originalUpdate = ICOProject.findOneAndUpdate;
    const previous = { projectKey: 'contract:1:0xabc', security: { goPlusData: { isScam: true } }, data: { contract: { chain: 'ethereum', address: '0xabc' }, security: { goPlusData: { isScam: true } } } };
    let reads = 0;
    try {
      icoService.isMongoReady = () => true;
      ICOProject.findOne = async () => ++reads === 1 ? null : ({ ...previous, toObject: () => previous });
      ICOProject.findOneAndUpdate = async filter => {
        assert.deepEqual(filter['security.goPlusData.isScam'], { $ne: true });
        throw Object.assign(new Error('duplicate'), { code: 11000 });
      };
      const [result] = await icoService.persistGlobalResults([{ symbol: 'T', contract: { chain: 'ethereum', address: '0xabc' }, security: { goPlusData: { isScam: false } } }]);
      assert.equal(result.security.goPlusData.isScam, true);
    } finally { icoService.isMongoReady = originalReady; ICOProject.findOne = originalFind; ICOProject.findOneAndUpdate = originalUpdate; }
  });
  it('exibe alerta antigo como expirado e mantem o bloqueio critico', () => {
    const item = { symbol: 'HNY', name: 'Honey', source: 'test', blockchain: 'ethereum', contract: { address: '0xabc', chain: 'ethereum' }, links: {}, metrics: {}, security: { goPlusData: { isScam: true, isHoneypot: true, riskAlert: { id: '1:0xabc:goplus-critical', source: 'GoPlus', confirmed: true, identity: { chainId: '1', contractAddress: '0xabc' }, observedAt: '2020-01-01T00:00:00.000Z' } } } };
    const [result] = icoService.scoreAndSort([item]);
    assert.equal(result.security.alertLifecycle.status, 'EXPIRED_UNRESOLVED');
    assert.equal(result.security.alertLifecycle.blocksPromotion, true);
    assert.equal(result.verdict, 'RISCO CRITICO');
  });
  it('nao confia no ciclo de alerta de outra rede', () => {
    const item = { symbol: 'HNY', name: 'Honey', source: 'test', contract: { address: '0xabc', chain: 'bsc' }, links: {}, metrics: {}, security: { goPlusData: { isScam: true, riskAlert: { id: 'other', source: 'GoPlus', confirmed: true, identity: { chainId: '1', contractAddress: '0xabc' }, observedAt: new Date().toISOString() } } } };
    const [result] = icoService.scoreAndSort([item]);
    assert.equal(result.security.alertLifecycle.status, 'UNKNOWN');
    assert.equal(result.verdict, 'RISCO CRITICO');
  });
  it('reavalia o estado temporal ao ler cache', async () => {
    const original = icoService.cache;
    try {
      icoService.cache = { timestamp: Date.now(), data: [{ symbol: 'HNY', contract: { address: '0xabc', chain: 'ethereum' }, security: { goPlusData: { isScam: true, riskAlert: { id: '1:0xabc:goplus-critical', source: 'GoPlus', confirmed: true, identity: { chainId: '1', contractAddress: '0xabc' }, observedAt: '2020-01-01T00:00:00.000Z' } }, alertLifecycle: { status: 'ACTIVE' } } }] };
      const [result] = await icoService.getICOs();
      assert.equal(result.security.alertLifecycle.status, 'EXPIRED_UNRESOLVED');
      assert.equal(result.security.goPlusData.isScam, true);
    } finally { icoService.cache = original; }
  });
  it('preserva enderecos sensiveis a maiusculas e separa contratos por rede', () => {
    const item = (chain, address, id) => ({ id, symbol: 'DUP', name: 'Duplicado', source: id, blockchain: chain, contract: { address, chain }, metrics: {}, security: {} });
    const result = icoService.deduplicate([item('solana', 'AbC', 'a'), item('solana', 'abc', 'b'), item('ethereum', '0xABC', 'c'), item('bsc', '0xabc', 'd')]);
    assert.equal(result.length, 4);
  });

  it('preserva alerta confirmado independentemente da ordem das fontes', () => {
    const make = (source, scam) => ({ id: source, symbol: 'TOK', name: 'Token', source, blockchain: 'ethereum', contract: { address: '0xabc', chain: 'ethereum' }, metrics: {}, links: {}, security: { goPlusData: scam === null ? null : { isScam: scam, isHoneypot: scam }, rugPullRisk: scam ? 'CRITICO' : 'DESCONHECIDO', anomaliesFound: [] }, risks: [] });
    for (const pair of [[make('a', null), make('b', true)], [make('b', true), make('a', null)], [make('a', false), make('b', true)], [make('b', true), make('a', false)], [make('a', null), make('a', true)]]) {
      const [merged] = icoService.deduplicate(pair);
      assert.equal(merged.security.goPlusData.isScam, true);
      assert.equal(merged.security.goPlusData.isHoneypot, true);
    }
  });

  it('preserva honeypot nas seis permutacoes de tres fontes', () => {
    const make = (source, data) => ({ id: source, symbol: 'TOK', name: 'Token', source, blockchain: 'ethereum', contract: { address: '0xabc', chain: 'ethereum' }, metrics: {}, links: {}, security: { goPlusData: data }, risks: [] });
    const entries = [make('a', null), make('b', { isScam: false, isHoneypot: false }), make('c', { isScam: true, isHoneypot: true })];
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const [merged] = icoService.deduplicate([structuredClone(entries[a]), structuredClone(entries[b]), structuredClone(entries[c])]);
      assert.equal(merged.security.goPlusData.isScam, true);
      assert.equal(merged.security.goPlusData.isHoneypot, true);
    }
  });

  it('mantem blocker critico depois da deduplicacao e pontuacao', () => {
    const base = { symbol: 'HNY', name: 'Honey', blockchain: 'ethereum', contract: { address: '0xabc', chain: 'ethereum' }, sourceType: 'DEX_NEW_LISTING', links: {}, metrics: {}, security: {}, marketData: {} };
    const merged = icoService.deduplicate([
      { ...structuredClone(base), source: 'a' },
      { ...structuredClone(base), source: 'b', security: { goPlusData: { isHoneypot: true } } },
    ]);
    const [scored] = icoService.scoreAndSort(merged);
    assert.equal(scored.verdict, 'RISCO CRITICO');
    assert.equal(scored.score, 0);
    assert.ok(scored.hardBlockers.some(blocker => blocker.code === 'HONEYPOT'));
  });

  it('nao combina risco entre contratos cuja rede e desconhecida', () => {
    const make = (source, isScam) => ({ id: source, symbol: 'T', name: 'Token', source, contract: { address: '0xabc' }, metrics: {}, security: { goPlusData: { isScam } } });
    const result = icoService.deduplicate([make('a', false), make('b', true)]);
    assert.equal(result.length, 2);
  });

  it('vincula GoPlus do GeckoTerminal a rede e contrato, inclusive enderecos iguais', async () => {
    const originalGet = axios.get;
    const originalBatch = icoService.checkGoPlusSecurityBatch;
    try {
      axios.get = async () => ({ data: { data: ['eth', 'bsc'].map((network) => ({ id: `${network}_pool`, relationships: { network: { data: { id: network } }, base_token: { data: { id: `${network}_0xabc` } } }, attributes: { name: 'TOK / USDT', base_token_address: '0xabc' } })) } });
      icoService.checkGoPlusSecurityBatch = async (chain) => ({ '0xabc': { isScam: chain === 1, isHoneypot: chain === 1 } });
      const rows = await icoService.fetchGeckoTerminalNewPools();
      assert.equal(rows.find(row => row.blockchain === 'eth').security.goPlusData.isScam, true);
      assert.equal(rows.find(row => row.blockchain === 'bsc').security.goPlusData.isScam, false);
    } finally { axios.get = originalGet; icoService.checkGoPlusSecurityBatch = originalBatch; }
  });

  it('preserva as redes e vincula GoPlus no DexScreener com enderecos iguais', async () => {
    const originalGet = axios.get;
    const originalBatch = icoService.checkGoPlusSecurityBatch;
    try {
      axios.get = async (url) => String(url).includes('token-profiles')
        ? { data: [{ chainId: 'ethereum', tokenAddress: '0xabc' }, { chainId: 'bsc', tokenAddress: '0xabc' }] }
        : { data: { pairs: ['ethereum', 'bsc'].map(chainId => ({ chainId, baseToken: { address: '0xabc', symbol: 'TOK', name: 'Token' }, liquidity: { usd: 100000 }, volume: { h24: 1 } })) } };
      icoService.checkGoPlusSecurityBatch = async chain => ({ '0xabc': { isScam: chain === 1, isHoneypot: chain === 1 } });
      const rows = await icoService.fetchDexScreener();
      assert.equal(rows.length, 2);
      assert.equal(rows.find(row => row.blockchain === 'ethereum').security.goPlusData.isScam, true);
      assert.equal(rows.find(row => row.blockchain === 'bsc').security.goPlusData.isScam, false);
    } finally { axios.get = originalGet; icoService.checkGoPlusSecurityBatch = originalBatch; }
  });
  it('nao funde identidades por simbolo, nome ou dominio sem contrato', () => {
    const mockItems = [
      {
        id: 'foundico-1',
        symbol: 'PEPE',
        name: 'PepeChain',
        source: 'Foundico',
        links: { website: 'pepechain.org' },
        metrics: { engagement: 5 }
      },
      {
        id: 'cr-2',
        symbol: 'PEPE',
        name: 'PepeChain',
        source: 'CryptoRank',
        links: { website: 'https://pepechain.org/' },
        metrics: { engagement: 8 }
      },
      {
        id: 'apify-3',
        symbol: 'PEPE',
        name: 'PepeChat',
        source: 'ICODrops',
        links: { website: 'pepechat.com' },
        metrics: { engagement: 4 }
      }
    ];

    const deduped = icoService.deduplicate(mockItems);

    assert.equal(deduped.length, 3);

    const pepeChainItem = deduped.find(i => i.name === 'PepeChain');
    const pepeChatItem = deduped.find(i => i.name === 'PepeChat');

    assert.ok(pepeChainItem);
    assert.ok(pepeChatItem);
    assert.equal(pepeChainItem._sourceCount, 1);
  });

  it('performs case-insensitive batch GoPlus check correctly', async () => {
    const originalGet = axios.get;
    try {
      axios.get = async (url) => {
        if (url.includes('gopluslabs.io')) {
          return {
            data: {
              result: {
                '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984': {
                  is_honeypot: '0',
                  buy_tax: '0.0',
                  sell_tax: '0.0',
                  cannot_sell_all: '0',
                  is_open_source: '1',
                  owner_address: '0x0000000000000000000000000000000000000000',
                  is_mintable: '0',
                  is_transferable: '1'
                }
              }
            }
          };
        }
        return originalGet(url);
      };

      // Consulta com endereço checksummed/mixed-case
      const addresses = ['0x1F9840a85d5af5bf1d1762F925BDADdC4201F984'];
      const results = await icoService.checkGoPlusSecurityBatch(1, addresses);

      // Deve mapear com sucesso o resultado mesmo com a diferença de case
      const key = addresses[0].toLowerCase();
      assert.ok(results[key]);
      assert.equal(results[key].isScam, null);
      assert.equal(results[key].transferable, null);
      assert.equal(results[key].isOpenSource, true);
      assert.equal(results[key].buyTax, 0);
    } finally {
      axios.get = originalGet;
    }
  });

  it('keeps missing GoPlus fields unknown instead of turning them into zero or safe', async () => {
    const originalGet = axios.get;
    try {
      axios.get = async () => ({ data: { result: { '0xabc': { is_honeypot: '0' } } } });
      const results = await icoService.checkGoPlusSecurityBatch(1, ['0xabc']);
      const result = results['0xabc'];

      assert.equal(result.isHoneypot, false);
      assert.equal(result.buyTax, null);
      assert.equal(result.sellTax, null);
      assert.equal(result.isOpenSource, null);
      assert.equal(result.ownershipRenounced, null);
      assert.equal(result.hasMint, null);
      assert.equal(result.transferable, null);
      assert.equal(result.isScam, null);
    } finally {
      axios.get = originalGet;
    }
  });

  it('does not derive social mentions, sentiment, or bot activity from the internal hype score', () => {
    const [result] = icoService.scoreAndSort([{
      id: 'social-data-check',
      name: 'Social Data Check',
      symbol: 'SDC',
      category: 'Token',
      blockchain: 'ethereum',
      status: 'AGUARDANDO_DADOS',
      description: 'Projeto de teste.',
      source: 'Test source',
      links: { website: null, twitter: null, telegram: null, whitepaper: null, cryptototem: null },
      metrics: { engagement: 9 },
      security: { audited: false, contractAvailable: false, rugPullRisk: 'DESCONHECIDO', anomaliesFound: [] },
      risks: [],
      institutionalData: { tokenomicsChart: null, unlockTimeline: [] },
    }]);

    assert.equal(result.institutionalData.socialHeatmap.twitterVolume, null);
    assert.equal(result.institutionalData.socialHeatmap.sentiment, 'Unavailable');
    assert.equal(result.institutionalData.socialHeatmap.botActivity, 'Unavailable');
  });

  it('serves stale cache on total source failures', async () => {
    // Preenche cache antigo
    icoService.cache = {
      data: [{ id: 'cached-1', symbol: 'BTC', name: 'Bitcoin', source: 'Cache' }],
      timestamp: Date.now()
    };

    const originalFetchCryptoRank = icoService.fetchCryptoRank;
    const originalFetchFoundico = icoService.fetchFoundico;
    const originalFetchApify = icoService.fetchApifyICODrops;
    const originalFetchDexScreener = icoService.fetchDexScreener;
    const originalFetchGeckoTerminal = icoService.fetchGeckoTerminalNewPools;
    const originalFetchCoinPaprika = icoService.fetchCoinPaprikaNewAssets;
    const originalFetchDefiLlama = icoService.fetchDefiLlamaRaises;
    const originalFetchCoinGecko = icoService.fetchCoinGeckoFallback;

    try {
      icoService.fetchCryptoRank = async () => { throw new Error('API down'); };
      icoService.fetchFoundico = async () => { throw new Error('API down'); };
      icoService.fetchApifyICODrops = async () => { throw new Error('API down'); };
      icoService.fetchDexScreener = async () => { throw new Error('API down'); };
      icoService.fetchGeckoTerminalNewPools = async () => { throw new Error('API down'); };
      icoService.fetchCoinPaprikaNewAssets = async () => { throw new Error('API down'); };
      icoService.fetchDefiLlamaRaises = async () => { throw new Error('API down'); };
      icoService.fetchCoinGeckoFallback = async () => { throw new Error('API down'); };

      // Expira cache para forçar tentativa de refresh
      icoService.cache.timestamp = Date.now() - icoService.CACHE_DURATION - 1000;

      const results = await icoService.getICOs();

      // Deve retornar os dados do cache em vez de array vazio
      assert.equal(results.length, 1);
      assert.equal(results[0].id, 'cached-1');
    } finally {
      icoService.fetchCryptoRank = originalFetchCryptoRank;
      icoService.fetchFoundico = originalFetchFoundico;
      icoService.fetchApifyICODrops = originalFetchApify;
      icoService.fetchDexScreener = originalFetchDexScreener;
      icoService.fetchGeckoTerminalNewPools = originalFetchGeckoTerminal;
      icoService.fetchCoinPaprikaNewAssets = originalFetchCoinPaprika;
      icoService.fetchDefiLlamaRaises = originalFetchDefiLlama;
      icoService.fetchCoinGeckoFallback = originalFetchCoinGecko;
    }
  });

  it('applies LP lock rules correctly to DEX listings', () => {
    // Caso 1: Liquidez trancada (lockedLP = true)
    const itemLocked = {
      symbol: 'LKP',
      name: 'LockProject',
      source: 'DexScreener Latest',
      links: {
        website: 'https://locked.io',
        twitter: 'https://x.com/locked',
        telegram: 'https://t.me/locked',
        whitepaper: 'https://locked.io/wp.pdf'
      },
      tokenomics: {
        supplyDistribution: {}
      },
      vesting: {},
      security: {
        audited: true,
        contractAvailable: true,
        goPlusData: {
          lpLocked: true
        }
      },
      metrics: {
        fundamentals: 8,
        tokenomics: 8,
        engagement: 8
      }
    };

    // Caso 2: Liquidez destrancada (lockedLP = false)
    const itemUnlocked = {
      symbol: 'UNL',
      name: 'UnlocProject',
      source: 'DexScreener Latest',
      links: {
        website: 'https://unlocked.io',
        twitter: 'https://x.com/unlocked',
        telegram: 'https://t.me/unlocked',
        whitepaper: 'https://unlocked.io/wp.pdf'
      },
      tokenomics: {
        supplyDistribution: {}
      },
      vesting: {},
      security: {
        audited: true,
        contractAvailable: true,
        goPlusData: {
          lpLocked: false
        }
      },
      metrics: {
        fundamentals: 8,
        tokenomics: 8,
        engagement: 8
      }
    };

    const results = icoService.scoreAndSort([itemLocked, itemUnlocked]);

    const resLocked = results.find(r => r.symbol === 'LKP');
    const resUnlocked = results.find(r => r.symbol === 'UNL');

    assert.ok(resLocked);
    assert.ok(resUnlocked);

    // Unlocked deve ser capado em 1.5
    assert.equal(resUnlocked.score, 1.5);
    assert.equal(resUnlocked.scoreCap, 1.5);
    assert.ok(resUnlocked.risks.includes('Liquidez DEX nao trancada (Risco de Rug Pull)'));

    // Locked não deve sofrer o cap de 1.5
    assert.ok(resLocked.score > 2.0);
  });

  it('caps score and adds risks for modifiable slippage and proxies', () => {
    const itemModifiable = {
      symbol: 'MOD',
      name: 'ModifiableProject',
      source: 'Foundico',
      links: {
        website: 'https://modifiable.io',
        twitter: 'https://x.com/modifiable',
        telegram: 'https://t.me/modifiable',
        whitepaper: 'https://modifiable.io/wp.pdf'
      },
      tokenomics: {
        supplyDistribution: {}
      },
      vesting: {},
      security: {
        audited: true,
        contractAvailable: true,
        goPlusData: {
          slippageModifiable: true,
          isProxy: true
        }
      },
      metrics: {
        fundamentals: 9,
        tokenomics: 9,
        engagement: 9
      }
    };

    const results = icoService.scoreAndSort([itemModifiable]);
    const res = results[0];

    assert.ok(res);
    assert.equal(res.score, 4.0); // Capado em 4.0
    assert.ok(res.risks.includes('Contrato modificavel (Proxy/Slippage modificado pelo proprietario)'));
    assert.ok(res.security.contractRisks.includes('Taxas do contrato podem ser modificadas pelo proprietario (Risco Honeypot)'));
    assert.ok(res.security.contractRisks.includes('Contrato upgradeable (Proxy), estrutura mutavel'));
  });

  it('filters out listed CEX coins using static fallback dictionary', async () => {
    const items = [
      { id: 'foundico-1', symbol: 'PEPE', name: 'Pepe', source: 'Foundico', metrics: { fundamentals: 5 } },
      { id: 'foundico-2', symbol: 'NEWTOKEN', name: 'NewToken', source: 'Foundico', metrics: { fundamentals: 5 } }
    ];

    const originalBinanceSpot = exchange.binanceSpot;
    const originalBybitSpot = exchange.bybitSpot;
    icoService.cache = { data: null, timestamp: 0 };

    const originalFetchCryptoRank = icoService.fetchCryptoRank;
    const originalFetchFoundico = icoService.fetchFoundico;
    const originalFetchApify = icoService.fetchApifyICODrops;
    const originalFetchDexScreener = icoService.fetchDexScreener;
    const originalFetchGeckoTerminal = icoService.fetchGeckoTerminalNewPools;
    const originalFetchCoinPaprika = icoService.fetchCoinPaprikaNewAssets;
    const originalFetchDefiLlama = icoService.fetchDefiLlamaRaises;
    const originalFetchCoinGecko = icoService.fetchCoinGeckoFallback;

    try {
      exchange.binanceSpot = { markets: null };
      exchange.bybitSpot = { markets: null };
      
      icoService.fetchCryptoRank = async () => [];
      icoService.fetchFoundico = async () => items;
      icoService.fetchApifyICODrops = async () => [];
      icoService.fetchDexScreener = async () => [];
      icoService.fetchGeckoTerminalNewPools = async () => [];
      icoService.fetchCoinPaprikaNewAssets = async () => [];
      icoService.fetchDefiLlamaRaises = async () => [];
      icoService.fetchCoinGeckoFallback = async () => [];

      const results = await icoService.getICOs();

      // PEPE está contido em cex_symbols_fallback.json, então deve ser filtrado.
      assert.equal(results.length, 1);
      assert.equal(results[0].symbol, 'NEWTOKEN');
    } finally {
      exchange.binanceSpot = originalBinanceSpot;
      exchange.bybitSpot = originalBybitSpot;
      icoService.fetchCryptoRank = originalFetchCryptoRank;
      icoService.fetchFoundico = originalFetchFoundico;
      icoService.fetchApifyICODrops = originalFetchApify;
      icoService.fetchDexScreener = originalFetchDexScreener;
      icoService.fetchGeckoTerminalNewPools = originalFetchGeckoTerminal;
      icoService.fetchCoinPaprikaNewAssets = originalFetchCoinPaprika;
      icoService.fetchDefiLlamaRaises = originalFetchDefiLlama;
      icoService.fetchCoinGeckoFallback = originalFetchCoinGecko;
    }
  });

  it('caps score to 3.0 when GoPlus indexing is pending on DEX listings', () => {
    const itemPending = {
      symbol: 'PND',
      name: 'PendingProject',
      source: 'DexScreener Latest',
      links: {
        website: 'https://pending.io',
        twitter: 'https://x.com/pending',
        telegram: 'https://t.me/pending',
        whitepaper: 'https://pending.io/wp.pdf'
      },
      tokenomics: { supplyDistribution: {} },
      vesting: {},
      security: {
        audited: true,
        contractAvailable: true,
        goPlusData: null
      },
      metrics: { fundamentals: 8, tokenomics: 8, engagement: 8 }
    };

    const results = icoService.scoreAndSort([itemPending]);
    const res = results[0];

    assert.ok(res);
    assert.equal(res.score, 3.0); // Capado em 3.0
    assert.ok(res.risks.includes('Indexacao de seguranca GoPlus pendente (Aguardar validacao)'));
  });

  it('produces due diligence evidence and blocks critical honeypot contracts', () => {
    const item = {
      symbol: 'HNY',
      name: 'Honey Trap',
      source: 'DexScreener Latest',
      sourceType: 'DEX_NEW_LISTING',
      links: {
        website: 'https://honeytrap.io',
        twitter: 'https://x.com/honeytrap',
        telegram: 'https://t.me/honeytrap',
        whitepaper: 'https://honeytrap.io/docs.pdf'
      },
      contract: { address: '0x0000000000000000000000000000000000000001', chain: 'ethereum', chainId: 1 },
      marketData: { liquidityUsd: 250000, volume24h: 50000, ageHours: 120 },
      tokenomics: { supplyDistribution: { community: 50 } },
      vesting: { cliff: '12m' },
      security: {
        audited: false,
        contractAvailable: true,
        goPlusData: {
          isScam: true,
          isHoneypot: true,
          cannotSellAll: false,
          transferable: true,
          buyTax: 0,
          sellTax: 0,
          lpLocked: true
        }
      },
      metrics: { fundamentals: 8, tokenomics: 8, engagement: 8 }
    };

    const [res] = icoService.scoreAndSort([item]);

    assert.equal(res.verdict, 'RISCO CRITICO');
    assert.equal(res.score, 0);
    assert.ok(res.dueDiligence);
    assert.ok(res.hardBlockers.some(b => b.code === 'HONEYPOT'));
    assert.ok(res.evidence.some(e => e.key === 'contract' && e.status === 'verified'));
  });

  it('separates apparent quality from confidence when critical data is missing', () => {
    const item = {
      symbol: 'PROM',
      name: 'Promising Protocol',
      source: 'Foundico',
      links: {
        website: 'https://promising.io',
        twitter: 'https://x.com/promising',
        telegram: null,
        whitepaper: null
      },
      security: {
        audited: false,
        contractAvailable: false
      },
      metrics: { fundamentals: 9, tokenomics: 9, engagement: 9 }
    };

    const [res] = icoService.scoreAndSort([item]);

    assert.equal(res.verdict, 'AGUARDAR DADOS');
    assert.ok(res.confidenceScore < 45);
    assert.ok(res.score <= 3.5);
    assert.ok(res.dataQuality.missingCriticalData.includes('Tokenomics'));
    assert.ok(res.dueDiligence.warnings.includes('Tokenomics nao verificado.'));
  });

  it('usa contrato por rede ou registro isolado de fonte, nao nome ou dominio', () => {
    const byContractA = icoService.buildProjectKey({
      symbol: 'ABC',
      contract: { address: '0xABCDEF0000000000000000000000000000000001', chainId: 1 }
    });
    const byContractB = icoService.buildProjectKey({
      symbol: 'ABC',
      contract: { address: '0xabcdef0000000000000000000000000000000001', chain: 'ethereum' }
    });
    const byWebsite = icoService.buildProjectKey({
      symbol: 'XYZ', source: 'Foundico', id: 'xyz-1',
      name: 'Xyz Protocol',
      links: { website: 'https://www.xyzprotocol.io/app' }
    });
    const byName = icoService.buildProjectKey({
      symbol: 'NOURL',
      name: 'No URL Token!'
    });

    assert.equal(byContractA, byContractB);
    assert.equal(byContractA, 'contract:1:0xabcdef0000000000000000000000000000000001');
    assert.equal(byWebsite, 'source:Foundico:xyz-1');
    assert.equal(byName, null);
    assert.notEqual(byWebsite, icoService.buildProjectKey({ source: 'Other', id: 'xyz-1', symbol: 'XYZ', links: { website: 'xyzprotocol.io' } }));
  });

  it('detects relevant global project changes for institutional history', () => {
    const previous = {
      verdict: 'MONITORAR',
      score: 7.2,
      confidenceScore: 75,
      riskScore: 25,
      marketData: { liquidityUsd: 100000 },
      hardBlockers: []
    };
    const next = {
      verdict: 'RISCO CRITICO',
      score: 2.0,
      confidenceScore: 42,
      riskScore: 88,
      marketData: { liquidityUsd: 60000 },
      hardBlockers: [{ code: 'HONEYPOT', severity: 'critical', message: 'GoPlus marcou o contrato como honeypot.' }]
    };

    const changes = icoService.buildGlobalChangeLog(previous, next, new Date('2026-06-27T12:00:00Z'));
    const types = changes.map(change => change.type);

    assert.ok(types.includes('VERDICT_CHANGED'));
    assert.ok(types.includes('SCORE_CHANGED'));
    assert.ok(types.includes('CONFIDENCE_CHANGED'));
    assert.ok(types.includes('RISK_CHANGED'));
    assert.ok(types.includes('LIQUIDITY_DROP'));
    assert.ok(types.includes('NEW_CRITICAL_BLOCKER'));
  });

  it('reuses fresh global cache before calling external ICO sources', async () => {
    icoService.cache = { data: null, timestamp: 0 };
    let sourceCalled = false;
    const globalItems = [{
      id: 'global-1',
      symbol: 'GLB',
      name: 'Global Cache Token',
      score: 6.1,
      globalCache: true
    }];

    const originalGetFreshGlobalICOs = icoService.getFreshGlobalICOs;
    const originalFetchCryptoRank = icoService.fetchCryptoRank;
    const originalFetchFoundico = icoService.fetchFoundico;
    const originalFetchApify = icoService.fetchApifyICODrops;
    const originalFetchDexScreener = icoService.fetchDexScreener;
    const originalFetchGeckoTerminal = icoService.fetchGeckoTerminalNewPools;
    const originalFetchCoinPaprika = icoService.fetchCoinPaprikaNewAssets;
    const originalFetchDefiLlama = icoService.fetchDefiLlamaRaises;
    const originalFetchCoinGecko = icoService.fetchCoinGeckoFallback;

    try {
      icoService.getFreshGlobalICOs = async () => globalItems;
      icoService.fetchCryptoRank = async () => { sourceCalled = true; return []; };
      icoService.fetchFoundico = async () => { sourceCalled = true; return []; };
      icoService.fetchApifyICODrops = async () => { sourceCalled = true; return []; };
      icoService.fetchDexScreener = async () => { sourceCalled = true; return []; };
      icoService.fetchGeckoTerminalNewPools = async () => { sourceCalled = true; return []; };
      icoService.fetchCoinPaprikaNewAssets = async () => { sourceCalled = true; return []; };
      icoService.fetchDefiLlamaRaises = async () => { sourceCalled = true; return []; };
      icoService.fetchCoinGeckoFallback = async () => { sourceCalled = true; return []; };

      const results = await icoService.getICOs();

      assert.equal(results.length, 1);
      assert.equal(results[0].symbol, 'GLB');
      assert.equal(results[0].globalCache, true);
      assert.equal(sourceCalled, false);
    } finally {
      icoService.getFreshGlobalICOs = originalGetFreshGlobalICOs;
      icoService.fetchCryptoRank = originalFetchCryptoRank;
      icoService.fetchFoundico = originalFetchFoundico;
      icoService.fetchApifyICODrops = originalFetchApify;
      icoService.fetchDexScreener = originalFetchDexScreener;
      icoService.fetchGeckoTerminalNewPools = originalFetchGeckoTerminal;
      icoService.fetchCoinPaprikaNewAssets = originalFetchCoinPaprika;
      icoService.fetchDefiLlamaRaises = originalFetchDefiLlama;
      icoService.fetchCoinGeckoFallback = originalFetchCoinGecko;
    }
  });

  it('groups concurrent requests into a single-flight fetch execution', async () => {
    icoService.cache = { data: null, timestamp: 0 };
    let callCount = 0;

    const originalFetchCryptoRank = icoService.fetchCryptoRank;
    const originalFetchFoundico = icoService.fetchFoundico;
    const originalFetchApify = icoService.fetchApifyICODrops;
    const originalFetchDexScreener = icoService.fetchDexScreener;
    const originalFetchGeckoTerminal = icoService.fetchGeckoTerminalNewPools;
    const originalFetchCoinPaprika = icoService.fetchCoinPaprikaNewAssets;
    const originalFetchDefiLlama = icoService.fetchDefiLlamaRaises;
    const originalFetchCoinGecko = icoService.fetchCoinGeckoFallback;

    try {
      icoService.fetchCryptoRank = async () => [];
      icoService.fetchFoundico = async () => {
        callCount++;
        await new Promise(r => setTimeout(r, 50));
        return [{ id: 'foundico-1', symbol: 'NEW', name: 'NewCoin', source: 'Foundico', metrics: { fundamentals: 5 } }];
      };
      icoService.fetchApifyICODrops = async () => [];
      icoService.fetchDexScreener = async () => [];
      icoService.fetchGeckoTerminalNewPools = async () => [];
      icoService.fetchCoinPaprikaNewAssets = async () => [];
      icoService.fetchDefiLlamaRaises = async () => [];
      icoService.fetchCoinGeckoFallback = async () => [];

      const [res1, res2] = await Promise.all([
        icoService.getICOs(),
        icoService.getICOs()
      ]);

      assert.equal(res1.length, 1);
      assert.equal(res2.length, 1);
      assert.equal(res1[0].symbol, 'NEW');
      assert.equal(res2[0].symbol, 'NEW');
      assert.equal(callCount, 1); // Apenas 1 chamada
    } finally {
      icoService.fetchCryptoRank = originalFetchCryptoRank;
      icoService.fetchFoundico = originalFetchFoundico;
      icoService.fetchApifyICODrops = originalFetchApify;
      icoService.fetchDexScreener = originalFetchDexScreener;
      icoService.fetchGeckoTerminalNewPools = originalFetchGeckoTerminal;
      icoService.fetchCoinPaprikaNewAssets = originalFetchCoinPaprika;
      icoService.fetchDefiLlamaRaises = originalFetchDefiLlama;
      icoService.fetchCoinGeckoFallback = originalFetchCoinGecko;
    }
  });

  it('normalizes GeckoTerminal new pools with GoPlus security evidence', async () => {
    const originalGet = axios.get;
    try {
      axios.get = async (url) => {
        if (String(url).includes('geckoterminal.com/api/v2/networks/new_pools')) {
          return {
            data: {
              data: [{
                id: 'base_0xpair123',
                attributes: {
                  name: 'SPARK / WETH',
                  address: '0xpair123',
                  base_token_price_usd: '0.0042',
                  reserve_in_usd: '125000',
                  fdv_usd: '420000',
                  market_cap_usd: '210000',
                  volume_usd: { h24: '55000' },
                  transactions: { h24: { buys: 240, sells: 90 } },
                  pool_created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
                },
                relationships: {
                  network: { data: { id: 'base' } },
                  dex: { data: { id: 'uniswap-v3-base' } },
                  base_token: { data: { id: 'base_0xAbC123' } }
                }
              }]
            }
          };
        }
        if (String(url).includes('gopluslabs.io')) {
          return {
            data: {
              result: {
                '0xAbC123': {
                  is_honeypot: '0',
                  is_blacklisted: '0',
                  cannot_sell_all: '0',
                  buy_tax: '0',
                  sell_tax: '0',
                  is_open_source: '1',
                  owner_address: '0x0000000000000000000000000000000000000000',
                  is_mintable: '0',
                  is_proxy: '0',
                  lp_holders: [{ address: '0x000000000000000000000000000000000000dead', percent: '0.8' }]
                }
              }
            }
          };
        }
        throw new Error(`unexpected url ${url}`);
      };

      const results = await icoService.fetchGeckoTerminalNewPools();

      assert.equal(results.length, 1);
      assert.equal(results[0].source, 'GeckoTerminal New Pools');
      assert.equal(results[0].sourceType, 'DEX_NEW_LISTING');
      assert.equal(results[0].symbol, 'SPARK');
      assert.equal(results[0].contract.chainId, 8453);
      assert.equal(results[0].contract.address, '0xabc123');
      assert.equal(results[0].marketData.liquidityUsd, 125000);
      assert.equal(results[0].security.contractVerified, true);
      assert.equal(results[0].security.goPlusData.isScam, null);
    } finally {
      axios.get = originalGet;
    }
  });

  it('includes CoinGecko fallback in getICOs when primary sources are empty', async () => {
    const originalBinanceSpot = exchange.binanceSpot;
    const originalBybitSpot = exchange.bybitSpot;
    const originalCexFallback = icoService.cexFallback;
    const originalFetchCryptoRank = icoService.fetchCryptoRank;
    const originalFetchFoundico = icoService.fetchFoundico;
    const originalFetchApify = icoService.fetchApifyICODrops;
    const originalFetchDexScreener = icoService.fetchDexScreener;
    const originalFetchGeckoTerminal = icoService.fetchGeckoTerminalNewPools;
    const originalFetchCoinPaprika = icoService.fetchCoinPaprikaNewAssets;
    const originalFetchDefiLlama = icoService.fetchDefiLlamaRaises;
    const originalFetchCoinGecko = icoService.fetchCoinGeckoFallback;

    icoService.cache = { data: null, timestamp: 0 };
    try {
      exchange.binanceSpot = { markets: null };
      exchange.bybitSpot = { markets: null };
      icoService.cexFallback = [];
      icoService.fetchCryptoRank = async () => [];
      icoService.fetchFoundico = async () => [];
      icoService.fetchApifyICODrops = async () => [];
      icoService.fetchDexScreener = async () => [];
      icoService.fetchGeckoTerminalNewPools = async () => [];
      icoService.fetchCoinPaprikaNewAssets = async () => [];
      icoService.fetchDefiLlamaRaises = async () => [];
      icoService.fetchCoinGeckoFallback = async () => [{
        id: 'cg-unique-test-token',
        symbol: 'UNIQUECGTEST',
        name: 'Unique CG Test',
        source: 'CoinGecko Trending',
        sourceType: 'MARKET_TRENDING',
        links: { website: 'https://www.coingecko.com/en/coins/unique-test-token' },
        security: { contractAvailable: false, rugPullRisk: 'MEDIO', anomaliesFound: [] },
        metrics: { fundamentals: 5, tokenomics: 5, team: 4, engagement: 6, securityAndAudit: 3 },
        risks: ['Fonte de suporte.']
      }];

      const results = await icoService.getICOs();

      assert.equal(results.length, 1);
      assert.equal(results[0].symbol, 'UNIQUECGTEST');
      assert.equal(results[0].sourceType, 'MARKET_TRENDING');
    } finally {
      exchange.binanceSpot = originalBinanceSpot;
      exchange.bybitSpot = originalBybitSpot;
      icoService.cexFallback = originalCexFallback;
      icoService.fetchCryptoRank = originalFetchCryptoRank;
      icoService.fetchFoundico = originalFetchFoundico;
      icoService.fetchApifyICODrops = originalFetchApify;
      icoService.fetchDexScreener = originalFetchDexScreener;
      icoService.fetchGeckoTerminalNewPools = originalFetchGeckoTerminal;
      icoService.fetchCoinPaprikaNewAssets = originalFetchCoinPaprika;
      icoService.fetchDefiLlamaRaises = originalFetchDefiLlama;
      icoService.fetchCoinGeckoFallback = originalFetchCoinGecko;
    }
  });

  it('normalizes CoinPaprika new assets as conservative market discovery', async () => {
    const originalGet = axios.get;
    try {
      axios.get = async (url) => {
        assert.ok(String(url).includes('coinpaprika.com/v1/coins'));
        return {
          data: [
            { id: 'old-token', name: 'Old Token', symbol: 'OLD', is_active: true, is_new: false, rank: 100 },
            { id: 'new-token', name: 'New Token', symbol: 'NWT', is_active: true, is_new: true, rank: 0, type: 'token' }
          ]
        };
      };

      const results = await icoService.fetchCoinPaprikaNewAssets();

      assert.equal(results.length, 1);
      assert.equal(results[0].source, 'CoinPaprika New Assets');
      assert.equal(results[0].sourceType, 'MARKET_DISCOVERY');
      assert.equal(results[0].symbol, 'NWT');
      assert.equal(results[0].security.contractAvailable, false);
      assert.match(results[0].risks[0], /Sem contrato/);
    } finally {
      axios.get = originalGet;
    }
  });

  it('normalizes DeFiLlama raises as funding discovery only', async () => {
    const originalGet = axios.get;
    try {
      axios.get = async (url) => {
        assert.ok(String(url).includes('api.llama.fi/raises'));
        return {
          data: {
            raises: [{
              name: 'Funding Lab',
              symbol: 'FLAB',
              amount: 2500000,
              round: 'Seed',
              date: new Date().toISOString(),
              chain: 'Ethereum',
              website: 'https://fundinglab.example',
              investors: ['Example Ventures']
            }]
          }
        };
      };

      const results = await icoService.fetchDefiLlamaRaises();

      assert.equal(results.length, 1);
      assert.equal(results[0].source, 'DeFiLlama Raises');
      assert.equal(results[0].sourceType, 'FUNDING_DISCOVERY');
      assert.equal(results[0].sale.amountUsd, 2500000);
      assert.equal(results[0].institutionalData.investors[0], 'Example Ventures');
      assert.equal(results[0].security.contractAvailable, false);
    } finally {
      axios.get = originalGet;
    }
  });

  it('builds public evidence profile without treating weak presence as validation', () => {
    const linkAudit = icoService.validateProjectLinks({
      links: {
        website: 'https://project.example',
        twitter: 'https://x.com/project',
        telegram: 'https://t.me/project'
      }
    });
    const profile = icoService.buildPublicEvidenceProfile({
      source: 'Unit Test',
      links: {
        website: 'https://project.example',
        twitter: 'https://x.com/project',
        telegram: 'https://t.me/project'
      }
    }, linkAudit);

    assert.equal(profile.dedicatedWebsite, true);
    assert.equal(profile.docsAvailable, false);
    assert.equal(profile.socialCount, 2);
    assert.ok(profile.score < 70);
  });
});
