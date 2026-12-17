import { describe, expect, it } from 'vitest';
import { assembleBusinessExport, sanitizeExport } from './businessExportService';
describe('AI analysis export', () => {
  it('keeps relationships and exposes missing lines without inventing products', () => {
    const result = assembleBusinessExport({ invoices: [{ id: 'a', number: 'FAC-1', type: 'facture', total: 119, subtotal: 100, tva_total: 19, paid_amount: 50 }, { id: 'b', number: 'FAC-2', type: 'facture', total: 50 }], invoice_items: [{ id: 'line', invoice_id: 'a', quantity: 10, unit_price: 10 }], products: [] }, '2026-12-16T14:18:00Z') as any;
    expect(result.data.invoices[0].items[0].invoice_id).toBe('a');
    expect(result.data.invoices[1].items).toEqual([]);
    expect(result.integrity.invoices_without_lines).toEqual([{ id: 'b', number: 'FAC-2', status: undefined }]);
    expect(result.payments.customer_balances[0].outstanding_balance).toBe(69);
    expect(result.metadata.record_counts.invoice_items).toBe(1);
    expect(result.metadata.currency).toBe('TND');
  });
  it('removes credentials even from nested custom attributes', () => {
    expect(sanitizeExport({ password: 'secret', products: [{ id: 'a', custom_attributes: { access_token: 'secret', IMEI: '123' } }], api_key: 'secret' })).toEqual({ products: [{ id: 'a', custom_attributes: { IMEI: '123' } }] });
  });
});
