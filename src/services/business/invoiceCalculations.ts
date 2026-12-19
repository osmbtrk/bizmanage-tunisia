export interface InvoiceLineInput {
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  tva_rate: number;
  total: number;
  original_unit_price?: number | null;
  discount_percent?: number;
}
export const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;
/** Invoice-wide controls, using the existing confirmation contract (global discount in TND). */
export function calculateInvoiceTotals(items: Pick<InvoiceLineInput, 'quantity' | 'unit_price'>[], tvaRate: number, discountAmount: number) {
  const subtotal = roundMoney(items.reduce((sum, item) => sum + roundMoney(item.quantity * item.unit_price), 0));
  // Match confirmation's three-decimal rounding so marked-as-paid invoices have no residual balance.
  const tvaTotal = roundMoney(items.reduce((sum, item) => sum + roundMoney(roundMoney(item.quantity * item.unit_price) * tvaRate / 100), 0));
  const discountTotal = roundMoney(discountAmount);
  return { subtotal, tvaTotal, discountTotal, total: roundMoney(subtotal + tvaTotal - discountTotal) };
}
export function calculateInvoiceLine(item: Pick<InvoiceLineInput, 'quantity' | 'unit_price' | 'tva_rate' | 'original_unit_price' | 'discount_percent'>) {
  const original = item.original_unit_price ?? item.unit_price;
  const netPrice = original * (1 - (item.discount_percent ?? 0) / 100);
  const total = roundMoney(item.quantity * netPrice);
  return { netPrice, total, discount: roundMoney(item.quantity * (original - netPrice)), tva: roundMoney(total * item.tva_rate / 100) };
}
