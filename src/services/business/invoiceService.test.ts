import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ confirmInvoice: vi.fn(), getUser: vi.fn() }));
vi.mock('@/services/api', () => ({ invoicesApi: { confirmInvoice: mocks.confirmInvoice }, authApi: { getUser: mocks.getUser }, productsApi: {}, stockMovementsApi: {}, archivesApi: {} }));
import { createInvoice } from './invoiceService';
const input = { companyId: 'company', company: null, requestId: 'retry-id', type: 'facture' as const, date: '2026-12-16', client_id: 'client', client_name: 'Client', items: [{ product_id: 'bags', product_name: 'Bags', quantity: 10, unit_price: 10, tva_rate: 19, total: 100 }], status: 'unpaid', paid_amount: 0 };
describe('invoice confirmation', () => {
  beforeEach(() => vi.clearAllMocks());
  it('rejects confirmation if articles or stock fail in the transaction', async () => {
    mocks.confirmInvoice.mockResolvedValue({ data: null, error: { message: 'Stock insuffisant: disponible 5, demandé 10' } });
    expect(await createInvoice(input)).toMatchObject({ success: false, error: 'Stock insuffisant: disponible 5, demandé 10' });
    expect(mocks.getUser).not.toHaveBeenCalled();
  });
  it('passes the same confirmation ID on retry and does not archive a replay', async () => {
    mocks.confirmInvoice.mockResolvedValue({ data: { invoice: { id: 'invoice', number: 'FAC-2026-0001' }, replayed: true }, error: null });
    await createInvoice(input); await createInvoice(input);
    expect(mocks.confirmInvoice.mock.calls.map(call => call[1])).toEqual(['retry-id', 'retry-id']);
    expect(mocks.getUser).not.toHaveBeenCalled();
  });
});
