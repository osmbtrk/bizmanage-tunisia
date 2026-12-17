# Architecture rules
- Route every sales document creation through `invoiceService.createInvoice` and the company-scoped `confirm_invoice` RPC; invoice lines, stock and history must commit together.
- Preserve a stable request UUID for each invoice confirmation/retry; the database rejects changed payloads for an already committed request to avoid duplicate sales.
- Store net invoice unit prices for existing reports and returns, plus optional original price and percentage discount metadata for transparent PDFs.
- Use the shared `InvoiceForm` for full-page and quick-action documents; use shared shortage controls for invoice/POS replenishment to prevent divergent stock behavior.
- Paginate invoice and export reads in stable ID order with exact-count validation; never treat a failed page as missing data.
- Export company-scoped business data locally as JSON, with schema and limitations; never include authentication credentials or automatically send it elsewhere.
- Use `adjust_stock_with_history` for adjustments/production so stock and corresponding movements cannot partially commit.
