import { expect, it } from 'vitest';
import { buildInvoiceHtml } from './generatePdfHtml';
it('prints original price, article discount, net line total and invoice-level discount without unsafe HTML', () => {
  const html = buildInvoiceHtml({ number: 'FAC-1', type: 'facture', date: '2026-12-16', clientName: '<script>unsafe</script>', items: [{ product_name: 'Bags', quantity: 10, original_unit_price: 20, unit_price: 18, discount_percent: 10, tva_rate: 19, total: 180 }], subtotal: 180, tvaTotal: 34.2, total: 209.2, discount_amount: 5 });
  expect(html).toContain('20.000 TND'); expect(html).toContain('<td>10%</td>'); expect(html).toContain('180.000 TND'); expect(html).toContain('Remise globale'); expect(html).toContain('209.200 TND'); expect(html).not.toContain('<script>unsafe');
});
