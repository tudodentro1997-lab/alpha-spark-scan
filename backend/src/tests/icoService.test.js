import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { icoService } from '../services/analysis/icoService.js';
import { exchange } from '../services/exchange.js';
import axios from 'axios';

describe('ICO Scanner service updates', () => {
  it('deduplicates correctly using website domains and clean names', () => {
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

    // Existem 2 itens únicos: pepechain e pepechat (sem colisão apesar do mesmo símbolo)
    assert.equal(deduped.length, 2);

    const pepeChainItem = deduped.find(i => i.name === 'PepeChain');
    const pepeChatItem = deduped.find(i => i.name === 'PepeChat');

    assert.ok(pepeChainItem);
    assert.ok(pepeChatItem);
    // PepeChain foi mesclado a partir de 2 fontes
    assert.equal(pepeChainItem._sourceCount, 2);
    assert.deepEqual(pepeChainItem._sources.sort(), ['CryptoRank', 'Foundico'].sort());
    assert.equal(pepeChainItem.metrics.engagement, 8); // Max engajamento mantido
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
                  is_mintable: '0'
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
      assert.equal(results[key].isScam, false);
      assert.equal(results[key].isOpenSource, true);
    } finally {
      axios.get = originalGet;
    }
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

    try {
      icoService.fetchCryptoRank = async () => { throw new Error('API down'); };
      icoService.fetchFoundico = async () => { throw new Error('API down'); };
      icoService.fetchApifyICODrops = async () => { throw new Error('API down'); };
      icoService.fetchDexScreener = async () => { throw new Error('API down'); };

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

    try {
      exchange.binanceSpot = { markets: null };
      exchange.bybitSpot = { markets: null };
      
      icoService.fetchCryptoRank = async () => [];
      icoService.fetchFoundico = async () => items;
      icoService.fetchApifyICODrops = async () => [];
      icoService.fetchDexScreener = async () => [];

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

  it('builds stable global project keys from contract, website and name fallback', () => {
    const byContractA = icoService.buildProjectKey({
      symbol: 'ABC',
      contract: { address: '0xABCDEF0000000000000000000000000000000001', chainId: 1 }
    });
    const byContractB = icoService.buildProjectKey({
      symbol: 'ABC',
      contract: { address: '0xabcdef0000000000000000000000000000000001', chain: 'ethereum' }
    });
    const byWebsite = icoService.buildProjectKey({
      symbol: 'XYZ',
      name: 'Xyz Protocol',
      links: { website: 'https://www.xyzprotocol.io/app' }
    });
    const byName = icoService.buildProjectKey({
      symbol: 'NOURL',
      name: 'No URL Token!'
    });

    assert.equal(byContractA, byContractB);
    assert.equal(byContractA, 'contract:1:0xabcdef0000000000000000000000000000000001');
    assert.equal(byWebsite, 'web:xyz:xyzprotocol.io');
    assert.equal(byName, 'name:nourl:nourltoken');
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

    try {
      icoService.getFreshGlobalICOs = async () => globalItems;
      icoService.fetchCryptoRank = async () => { sourceCalled = true; return []; };
      icoService.fetchFoundico = async () => { sourceCalled = true; return []; };
      icoService.fetchApifyICODrops = async () => { sourceCalled = true; return []; };
      icoService.fetchDexScreener = async () => { sourceCalled = true; return []; };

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
    }
  });

  it('groups concurrent requests into a single-flight fetch execution', async () => {
    icoService.cache = { data: null, timestamp: 0 };
    let callCount = 0;

    const originalFetchCryptoRank = icoService.fetchCryptoRank;
    const originalFetchFoundico = icoService.fetchFoundico;
    const originalFetchApify = icoService.fetchApifyICODrops;
    const originalFetchDexScreener = icoService.fetchDexScreener;

    try {
      icoService.fetchCryptoRank = async () => [];
      icoService.fetchFoundico = async () => {
        callCount++;
        await new Promise(r => setTimeout(r, 50));
        return [{ id: 'foundico-1', symbol: 'NEW', name: 'NewCoin', source: 'Foundico', metrics: { fundamentals: 5 } }];
      };
      icoService.fetchApifyICODrops = async () => [];
      icoService.fetchDexScreener = async () => [];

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
    }
  });
});
