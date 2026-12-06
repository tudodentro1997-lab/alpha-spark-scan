import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { lazy, Suspense } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MacroEarthErrorBoundary } from './MacroEarthErrorBoundary';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('MacroEarthErrorBoundary', () => {
  it('keeps the rest of the home usable when the lazy module fails to download', async () => {
    const FailedMacro = lazy(() => Promise.reject(
      new TypeError('Failed to fetch dynamically imported module'),
    ) as Promise<{ default: () => null }>);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const { container } = render(
      <main>
        <MacroEarthErrorBoundary>
          <Suspense fallback={<div data-testid="macro-pending" />}>
            <FailedMacro />
          </Suspense>
        </MacroEarthErrorBoundary>
        <p>Conteúdo principal do Andros</p>
      </main>,
    );

    await waitFor(() => {
      expect(container.querySelector('.andros-macro-network--unavailable')).not.toBeNull();
    });
    expect(screen.getByText('Conteúdo principal do Andros')).toBeInTheDocument();
    expect(screen.queryByTestId('macro-pending')).not.toBeInTheDocument();
  });
});
