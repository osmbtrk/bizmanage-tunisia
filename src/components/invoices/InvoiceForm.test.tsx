import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import InvoiceForm from './InvoiceForm';

vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('./InvoiceStockShortages', () => ({ default: () => null, findInvoiceShortages: vi.fn(async () => []) }));
vi.mock('@heroui/react', () => ({
  Button: ({ children, onPress, isDisabled, type, 'aria-label': label }: any) => <button type={type} onClick={onPress} disabled={isDisabled} aria-label={label}>{children}</button>,
  Input: ({ label, 'aria-label': ariaLabel, onValueChange, value, type, min, max, step }: any) => <input aria-label={ariaLabel || label} type={type} value={value} min={min} max={max} step={step} onChange={e => onValueChange(e.target.value)} />,
  Select: ({ label, 'aria-label': ariaLabel, selectedKeys, onSelectionChange, children }: any) => <select aria-label={ariaLabel || label} value={Array.from(selectedKeys)[0] as string || ''} onChange={e => onSelectionChange(new Set([e.target.value]))}><option value="" />{children.map((child: any) => <option key={child.key} value={child.key}>{child.props.children}</option>)}</select>,
  SelectItem: () => null,
  Checkbox: ({ children, isSelected, onValueChange }: any) => <label><input type="checkbox" checked={isSelected} onChange={e => onValueChange(e.target.checked)} />{children}</label>,
}));

describe('new invoice global controls', () => {
  it('confirms with one global discount, the same tax on every row, and the calculated paid amount', async () => {
    const onSubmit = vi.fn(async (_data: any) => {});
    render(<InvoiceForm docType="facture" clients={[{ id: 'client', name: 'Client' }]} products={[
      { id: 'a', name: 'A', selling_price: 50, stock: 100, tva_rate: 19 },
      { id: 'b', name: 'B', selling_price: 25, stock: 100, tva_rate: 0 },
    ]} company={null} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText('Client'), { target: { value: 'client' } });
    fireEvent.change(screen.getByLabelText('Produit article 1'), { target: { value: 'a' } });
    fireEvent.change(screen.getByLabelText('Quantité article 1'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    fireEvent.change(screen.getByLabelText('Produit article 2'), { target: { value: 'b' } });
    fireEvent.change(screen.getByLabelText('Quantité article 2'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('TVA globale %'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Remise globale (TND)'), { target: { value: '20' } });
    fireEvent.click(screen.getByLabelText('Marquer comme payée'));
    fireEvent.click(screen.getByRole('button', { name: 'Créer le document' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ discount_amount: 20, paid_amount: 194, status: 'paid', items: [
      { product_id: 'a', unit_price: 50, quantity: 2, tva_rate: 7, discount_percent: 0, total: 100 },
      { product_id: 'b', unit_price: 25, quantity: 4, tva_rate: 7, discount_percent: 0, total: 100 },
    ] });
  });
});