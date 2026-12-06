import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ExperimentalPlanDiagnostic } from './ExperimentalPlanDiagnostic';

describe('diagnostico experimental', () => {
  it('does not render an absent or operational diagnostic', () => {
    const { rerender, container } = render(<ExperimentalPlanDiagnostic value={null} />);
    expect(container.textContent).toBe('');
    rerender(<ExperimentalPlanDiagnostic value={{ experimental:true, operational:true, executionPermission:'NOT_EVALUATED' }} />);
    expect(container.textContent).toBe('');
  });
  it('shows no plan without suggesting execution', () => {
    render(<ExperimentalPlanDiagnostic value={{ experimental:true, operational:false, executionPermission:'NOT_EVALUATED',
      status:'NO_PLAN', geometryOriginal:'NOT_EVALUATED', geometryRounded:'NOT_EVALUATED' }} />);
    expect(screen.getByText('Sem plano direcional')).toBeTruthy();
    expect(screen.getByText(/Nao autoriza entrada/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
