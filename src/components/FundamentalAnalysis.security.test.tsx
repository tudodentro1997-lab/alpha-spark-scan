import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FundamentalAnalysis } from './FundamentalAnalysis';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { SecurityAuditRaw } from '@/lib/fundamental-api';

const response = {
  token: 'Fixture', simbolo: 'FIX', setor: [], descricao: '', preco: null,
  change24h: null, blockchain: 'Ethereum', contrato: '0x1234567890123456789012345678901234567890',
  timestamp: 0, dataLancamento: '', conclusion: {}, score: {}, projectAge: { ageMonths: null },
  tokenomics: { marketCap: null, fdv: null, circulatingSupply: null, totalSupply: null, maxSupply: null, percentCirculating: null },
  liquidity: { volume24h: null }, team: { status: 'desconhecido', transparencia: 'Desconhecida', members: [] },
  community: { twitterFollowers: null, telegramMembers: null, redditSubscribers: null },
  devActivity: { commits4w: null, contributors: null, stars: null }, vesting: { risco: 'Desconhecido' },
  openInterest: { value: null }, fundingRate: { rate: null },
  securityAudit: { isScam: null, riskState: 'UNKNOWN', buyTax: null, sellTax: null } as SecurityAuditRaw,
};

vi.mock('@/lib/fundamental-api', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/fundamental-api')>(),
  analyzeFundamentals: vi.fn(async () => response),
  listPersonalHoldAssets: vi.fn(async () => []),
}));
vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: 'pt-BR' }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ refreshProfile: vi.fn() }) }));
vi.mock('@/components/FeatureCostBadge', () => ({ FeatureCostBadge: () => null }));

afterEach(cleanup);

describe('FundamentalAnalysis security presentation', () => {
  it('exibe dados desconhecidos apos pesquisar, sem declarar ausencia de risco', async () => {
    render(<TooltipProvider><FundamentalAnalysis /></TooltipProvider>);
    const input = screen.getByPlaceholderText('placeholder_any_crypto');
    fireEvent.change(input, { target: { value: 'FIX' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(await screen.findByText('Dados de segurança incompletos; risco desconhecido.')).toBeTruthy();
    expect(screen.queryByText(/a fonte consultada não detectou travas críticas/)).toBeNull();
  });

});
