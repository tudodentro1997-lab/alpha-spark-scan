import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import DesignGallery from './DesignGallery';

afterEach(cleanup);
describe('DesignGallery', () => {
  it('renders disabled actions and changes empty/error states without APIs', () => {
    render(<DesignGallery />);
    expect((screen.getByRole('button', { name: 'Indisponível' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Sem dados' }), { button: 0, ctrlKey: false });
    expect(screen.getByText('Nenhum registro disponível.')).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Erro' }), { button: 0, ctrlKey: false });
    expect(screen.getByText('Não foi possível carregar os dados.')).toBeTruthy();
  });
  it('keeps the sample input editable', () => {
    render(<DesignGallery />);
    const input = screen.getByLabelText('Ativo') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'ETH/USDT' } });
    expect(input.value).toBe('ETH/USDT');
  });
  it('opens a labelled dialog', () => {
    render(<DesignGallery />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir diálogo' }));
    expect(screen.getByRole('dialog', { name: 'Confirmação' })).toBeTruthy();
  });
});
