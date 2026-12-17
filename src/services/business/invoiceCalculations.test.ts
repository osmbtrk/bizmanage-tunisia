import { describe, expect, it } from 'vitest';
import { calculateInvoiceLine } from './invoiceCalculations';
describe('saved invoice discounts', () => {
  it('calculates quantity 10, original price 20, 10% discount and 19% TVA', () => {
    expect(calculateInvoiceLine({ quantity: 10, unit_price: 18, original_unit_price: 20, discount_percent: 10, tva_rate: 19 })).toEqual({ netPrice: 18, total: 180, discount: 20, tva: 34.2 });
  });
  it('keeps historical net unit prices when original discount metadata is absent', () => {
    expect(calculateInvoiceLine({ quantity: 10, unit_price: 18, tva_rate: 19 }).total).toBe(180);
  });
  it('rounds monetary line values to three TND decimals', () => {
    expect(calculateInvoiceLine({ quantity: 3, unit_price: 1.234, discount_percent: 7, tva_rate: 19 })).toMatchObject({ total: 3.443, tva: 0.654 });
  });
});
