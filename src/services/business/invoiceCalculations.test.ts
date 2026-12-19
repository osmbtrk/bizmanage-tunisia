import { describe, expect, it } from 'vitest';
import { calculateInvoiceLine, calculateInvoiceTotals } from './invoiceCalculations';
describe('invoice-wide TVA and discount', () => {
  it('applies one tax rate to all articles and subtracts the global discount only once', () => {
    expect(calculateInvoiceTotals([{ quantity: 2, unit_price: 50 }, { quantity: 4, unit_price: 25 }], 19, 20)).toEqual({ subtotal: 200, tvaTotal: 38, discountTotal: 20, total: 218 });
  });
  it('recalculates when quantity, price, tax and global discount change', () => {
    expect(calculateInvoiceTotals([{ quantity: 3, unit_price: 20 }], 7, 5)).toEqual({ subtotal: 60, tvaTotal: 4.2, discountTotal: 5, total: 59.2 });
  });
  it('recalculates after adding or removing rows, including an empty invoice', () => {
    expect(calculateInvoiceTotals([], 19, 0).total).toBe(0);
    expect(calculateInvoiceTotals([{ quantity: 2, unit_price: 50 }], 0, 0).total).toBe(100);
  });
  it('matches saved tax rounding across small multi-article amounts', () => {
    expect(calculateInvoiceTotals([{ quantity: 1, unit_price: 0.004 }, { quantity: 1, unit_price: 0.004 }], 19, 0)).toEqual({ subtotal: 0.008, tvaTotal: 0.002, discountTotal: 0, total: 0.01 });
  });
});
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
