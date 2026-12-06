import React from 'react';
import { it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ChartScreenshotSignal } from './ChartScreenshotSignal';

vi.mock('@/context/AuthContext', () => ({ useAuth:() => ({ refreshProfile:vi.fn() }) }));
vi.mock('@/components/FeatureCostBadge', () => ({ FeatureCostBadge:() => null }));
vi.mock('@/lib/exchange-hub-api', () => ({ analyzeChartScreenshot:async () => ({
  available:true, decision:'AGUARDAR', bias:'NEUTRO', observations:[], needsConfirmation:[], warnings:[],
  experimentalPlanDiagnostic:{ experimental:true, operational:false, executionPermission:'NOT_EVALUATED', status:'INSUFFICIENT_DATA' }
}) }));

it('shows the non-operational diagnostic returned by the screenshot route', async () => {
  const { container } = render(<ChartScreenshotSignal />);
  const input = container.querySelector('input[type=file]') as HTMLInputElement;
  fireEvent.change(input, { target:{ files:[new File(['fixture'], 'chart.png', { type:'image/png' })] } });
  await screen.findByAltText('Captura do gráfico');
  fireEvent.click(screen.getByRole('button', { name:/analisar print/i }));
  expect(await screen.findByText('Dados insuficientes')).toBeInTheDocument();
  expect(screen.getByText(/Nao autoriza entrada/)).toBeInTheDocument();
});
