import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ICODetailView } from './ICODetailView';
import type { ICOAnalysisResult } from '@/lib/ico-analyzer';

vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
afterEach(cleanup);

const fixture = {
  name: 'Fixture', symbol: 'FIX', category: 'MARKET_DISCOVERY', blockchain: 'ethereum',
  status: 'AGUARDANDO_DADOS', verdict: 'AGUARDAR DADOS', risks: [], missingLinks: [],
  links: {}, security: { historyStatus: 'UNAVAILABLE', rugPullRisk: 'DESCONHECIDO', anomaliesFound: [], auditorList: [], goPlusData: { isScam: false } },
} as unknown as ICOAnalysisResult;

describe('ICO security presentation', () => {
  it('informa historico indisponivel apesar da consulta atual sem alerta', () => {
    render(<ICODetailView ico={fixture} onBack={() => {}} />);
    expect(screen.getByRole('status').textContent).toContain('Histórico de alertas indisponível');
    const tab = screen.getByRole('tab', { name: /Contrato & Auditoria/i });
    fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
    fireEvent.click(tab);
    expect(screen.getByText('Histórico de alertas indisponível')).toBeTruthy();
    expect(screen.queryByText('Sem alerta nesta verificação')).toBeNull();
  });

  it('nao mostra aviso de indisponibilidade quando nao informado', () => {
    const ico = { ...fixture, security: { ...fixture.security, historyStatus: undefined } };
    render(<ICODetailView ico={ico} onBack={() => {}} />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
