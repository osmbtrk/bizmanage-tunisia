import { EXPORT_TABLES, readExportTable, type ExportRow } from '@/services/api/businessExport';
const blocked = /^(password|passwd|password_hash|access_token|refresh_token|api_key|secret|service_role_key|authorization|session_token)$/i;
export function sanitizeExport(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeExport);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => !blocked.test(key)).map(([key, val]) => [key, sanitizeExport(val)]));
  return value;
}
const fieldDefinitions: Record<string, string> = {
  id: 'Primary record identifier (UUID).', company_id: 'Owning company; all exported records belong to the current company.',
  product_id: 'Related products.id; null can indicate a deleted product or free-text line.', invoice_id: 'Related invoices.id.',
  purchase_invoice_id: 'Related purchase_invoices.id.', client_id: 'Related clients.id.', supplier_id: 'Related suppliers.id.',
  finished_product_id: 'BOM finished product: products.id.', raw_material_id: 'BOM raw material: products.id.',
  session_id: 'Related cash_sessions.id.', employee_id: 'Related employees.id.', category_id: 'Related product_categories.id.',
  unit_price: 'Net unit price excluding TVA after any per-line discount; historical discount metadata may be unavailable.',
  original_unit_price: 'Original unit price excluding TVA before per-line discount; null means not recorded historically.',
  discount_percent: 'Recorded per-line percentage discount; older lines default to zero and may already contain a net price.',
  discount_amount: 'Invoice-level discount in TND applied after HT and TVA, preserving existing POS calculations.',
  subtotal: 'Sum of net line totals excluding TVA (TND).', tva_rate: 'TVA percentage: 0, 7, 13 or 19.',
  tva_total: 'Invoice TVA total in TND.', paid_amount: 'Cumulative recorded paid amount in TND; not a separate payment event ledger.',
  total: 'Invoice total including TVA and global discount, or line total excluding TVA (according to table).',
  stock: 'Current stock quantity; not a historical stock snapshot.', quantity: 'Line/movement quantity; BOM may use a percentage when unit_type=percentage.',
  type: 'Document or movement type (stock: in/out); see original record.', date: 'Recorded business date or movement timestamp.',
  created_at: 'Record creation timestamp (UTC).', updated_at: 'Last update timestamp (UTC).',
  reason: 'Original movement reference/reason; invoice references are stored here.',
  purchase_price: 'Current unit purchase cost excluding TVA, not necessarily historical cost.', selling_price: 'Current unit selling price excluding TVA.',
  pdf_file_url: 'Private archive storage path, not a public link. File content is not embedded.',
};
const number = (v: unknown) => Number(v ?? 0);
export function assembleBusinessExport(data: Record<string, ExportRow[]>, exportedAt = new Date().toISOString()) {
  const invoices = data.invoices ?? []; const items = data.invoice_items ?? [];
  const itemIds = new Set(items.map(i => i.invoice_id));
  const invoiceIds = new Set(invoices.map(i => i.id));
  const missing = invoices.filter(i => !itemIds.has(i.id));
  const orphan = items.filter(i => !invoiceIds.has(i.invoice_id));
  const sales = invoices.filter(i => i.type === 'facture');
  const dates = Object.values(data).flat().flatMap(row => typeof row.date === 'string' ? [row.date] : typeof row.created_at === 'string' ? [row.created_at] : []).sort();
  const paymentBalances = invoices.map(i => ({ invoice_id: i.id, number: i.number, type: i.type, client_id: i.client_id, total: number(i.total), paid_amount: number(i.paid_amount), outstanding_balance: Math.max(0, number(i.total) - number(i.paid_amount)), status: i.status }));
  const supplierBalances = (data.purchase_invoices ?? []).map(i => ({ purchase_invoice_id: i.id, supplier_id: i.supplier_id, total: number(i.total), paid_amount: number(i.paid_amount), outstanding_balance: Math.max(0, number(i.total) - number(i.paid_amount)), status: i.status }));
  const counts = Object.fromEntries(Object.entries(data).map(([key, rows]) => [key, rows.length]));
  const schema = Object.fromEntries(Object.entries(data).map(([key, rows]) => [key, { record_count: rows.length, fields: Object.fromEntries([...new Set(rows.flatMap(row => Object.keys(row)))].sort().map(field => [field, fieldDefinitions[field] ?? `Original ${key}.${field} database field; null means not recorded.`])) }]));
  const salesTotal = sales.reduce((s, i) => s + number(i.total), 0);
  const expenseTotal = (data.expenses ?? []).reduce((s, e) => s + number(e.amount), 0);
  return sanitizeExport({
    metadata: { format: 'fatourty-business-analysis', schema_version: 1, exported_at: exportedAt, currency: 'TND', monetary_decimals: 3, date_range: { from: dates[0] ?? null, to: dates.at(-1) ?? null }, record_counts: counts,
      scope: 'All historical records accessible to the current signed-in user within the current company; fetched from the database, not UI pages.',
      consistency: 'Every table is paginated and exact-count checked. Separate tables are read sequentially, not as one database snapshot; avoid editing during export.',
      security: 'Downloaded locally only; authentication records and credentials excluded. No data is sent to an AI service.' },
    schema, data: { ...data, invoices: invoices.map(i => ({ ...i, items: items.filter(item => item.invoice_id === i.id) })), purchases: (data.purchase_invoices ?? []).map(i => ({ ...i, items: (data.purchase_invoice_items ?? []).filter(item => item.purchase_invoice_id === i.id) })) },
    payments: { customer_balances: paymentBalances, supplier_balances: supplierBalances, cash_ledger: data.cash_movements ?? [], limitation: 'No separate payment-event table exists. Paid amounts and cash movements are exported; payment dates/methods not recorded cannot be reconstructed.' },
    summary: { sales_documents: sales.length, sales_ht: sales.reduce((s, i) => s + number(i.subtotal), 0), sales_tva: sales.reduce((s, i) => s + number(i.tva_total), 0), sales_ttc: salesTotal, expenses_ttc: expenseTotal, sales_less_expenses: salesTotal - expenseTotal, customer_outstanding: paymentBalances.filter(i => i.type === 'facture').reduce((s, i) => s + i.outstanding_balance, 0), stock_purchase_value: (data.products ?? []).reduce((s, p) => s + number(p.stock) * number(p.purchase_price), 0) },
    integrity: { invoices_without_lines: missing.map(i => ({ id: i.id, number: i.number, status: i.status })), orphan_invoice_items: orphan.map(i => i.id), notes: ['Fully returned invoices may legitimately have no remaining lines; use product_returns for history.', 'Historical discount fields not recorded are not inferred.', 'Production history is represented by stock movements and BOM recipes; no separate production batch ledger exists.', 'Sales less expenses is not audited net profit; historical purchase costs and expense/purchase double counting require analysis.'] },
  });
}
export async function exportBusinessData(companyId: string, progress: (done: number, total: number, table: string) => void) {
  const data: Record<string, ExportRow[]> = {};
  for (const [index, table] of EXPORT_TABLES.entries()) {
    progress(index, EXPORT_TABLES.length, table);
    try { data[table] = await readExportTable(table, companyId); }
    catch (err) { throw new Error(`${table}: ${err instanceof Error ? err.message : 'Export impossible'}`); }
  }
  // Count validation is enforced in each paginated read; no partial file is downloaded.
  if (data.companies?.length !== 1) throw new Error('Entreprise inaccessible. Export annulé.');
  progress(EXPORT_TABLES.length, EXPORT_TABLES.length, 'complete');
  return assembleBusinessExport(data);
}
