# Invoice integrity and AI export
- [x] Load every invoice article and report query failures.
- [x] Confirm invoices, articles and stock movements in one transaction with retry protection.
- [x] Reuse one invoice form with default empty row, persisted discounts and inline stock adjustment.
- [x] Add complete paginated company-only JSON export in Analytics.
- [x] Investigate recent historical details without fabricating data.
- [x] Test invoice workflows, stock and exported counts against saved records.

## Verification
- Audit: all 862 documents had saved lines; 1,122 invoice items exceeded the app’s former 1,000-row read limit. All 65 documents in the investigated 21-day window had saved details. No historical reconstruction was needed.
- Browser: 5 bags available → inline add 5 → invoice 10 → stock 0; article discount/TVA saved, replay no duplicate, shortage no invoice.
- Browser: quick invoice, quote creation/conversion, POS, BOM production rollback/success, and mobile invoice selection exercised in isolated test companies.
- Actual company JSON downloaded; invoice (37), item (47), product (3), and stock-movement (110) counts matched exact database counts at verification time.
- Regression tests cover pagination, lower server caps, discounts, PDF output, export structure, credentials, and confirmation errors/retries.
