import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import MacroEarthLoader from './MacroEarthLoader';

let reducedMotion = false;

function setDevice(width: number, memory: number, cores: number, reduced = false) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: memory });
  Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: cores });
  reducedMotion = reduced;
}

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reducedMotion : query.includes('max-width: 480px') && window.innerWidth <= 480,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => cleanup());

describe('MacroEarth', () => {
  it.each([
    { label: 'small viewport', width: 390, memory: 8, cores: 8, reduced: false },
    { label: 'reduced motion', width: 1280, memory: 8, cores: 8, reduced: true },
    { label: 'low memory', width: 1280, memory: 4, cores: 8, reduced: false },
    { label: 'few CPU cores', width: 1280, memory: 8, cores: 4, reduced: false },
  ])('renders the decorative map for $label', ({ width, memory, cores, reduced }) => {
    setDevice(width, memory, cores, reduced);

    const { container } = render(<MacroEarthLoader />);
    const scene = container.querySelector('.andros-macro-network');

    expect(scene).toHaveAttribute('aria-hidden', 'true');
    expect(scene?.querySelectorAll('svg circle').length).toBeGreaterThan(100);
    expect(scene?.querySelector('animateMotion')).not.toBeNull();
    expect(scene?.querySelector('canvas')).toBeNull();
  });
});
