/**
 * Business-logic service for invoice operations.
 * Orchestrates document numbering, invoice creation, stock deduction, BOM handling, and archiving.
 * Reusable across web and future mobile clients.
 */
import type { Database, Json } from '@/integrations/supabase/types';
import { invoicesApi, productsApi, stockMovementsApi, authApi } from '@/services/api';
import { archiveDocument } from '@/lib/archiveService';

import type { InvoiceLineInput } from './invoiceCalculations';
type DbCompany = Database['public']['Tables']['companies']['Row'];
export type DocumentType = 'facture' | 'devis' | 'bon_livraison' | 'bon_commande';

export interface CreateInvoiceInput {
  companyId: string;
  company: DbCompany | null;
  type: DocumentType;
  date: string;
  due_date?: string;
  client_id: string;
  client_name: string;
  items: InvoiceLineInput[];
  requestId?: string;
  status: string;
  paid_amount: number;
  payment_terms?: string;
  notes?: string;
  discount_amount?: number;
}

export interface CreateInvoiceResult {
  success: boolean;
  invoiceId?: string;
  invoiceNumber?: string;
  error?: string;
  archiveError?: string;
}

/** Confirmation is one database transaction; archiving follows only after a successful commit. */
export async function createInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult> {
  const { companyId, company, requestId, ...payload } = input;
  const { data, error } = await invoicesApi.confirmInvoice(companyId, requestId ?? crypto.randomUUID(), payload as unknown as Json);
  if (error) return { success: false, error: error.message };
  const result = data as unknown as { invoice?: Database['public']['Tables']['invoices']['Row']; replayed?: boolean };
  const invoice = result?.invoice;
  if (!invoice) return { success: false, error: 'Confirmation incomplète' };
  let archiveError: string | undefined;
  if (!result.replayed) {
    try {
      const { data: authData } = await authApi.getUser();
      if (authData?.user) {
        const lines = await invoicesApi.fetchInvoiceItems(companyId);
        const savedItems = lines.data.filter(i => i.invoice_id === invoice.id);
        const archived = await archiveDocument({
          number: invoice.number, type: invoice.type, date: invoice.date,
          clientName: invoice.client_name, items: savedItems,
          subtotal: Number(invoice.subtotal), tvaTotal: Number(invoice.tva_total), total: Number(invoice.total),
          discount_amount: Number(invoice.discount_amount), notes: invoice.notes,
          payment_terms: invoice.payment_terms, paidAmount: Number(invoice.paid_amount),
        }, company, { companyId, userId: authData.user.id, invoiceId: invoice.id,
          documentType: invoice.type, documentNumber: invoice.number,
          clientName: invoice.client_name, totalAmount: Number(invoice.total) });
        if (!archived.success) archiveError = archived.error;
      }
    } catch (err) { archiveError = err instanceof Error ? err.message : 'Archivage indisponible'; }
  }
  return { success: true, invoiceId: invoice.id, invoiceNumber: invoice.number, archiveError };
}

/**
 * Update invoice payment status.
 */
export async function updateInvoiceStatus(id: string, status: string, paidAmount: number) {
  return invoicesApi.updateInvoiceStatus(id, status, paidAmount);
}

/**
 * Delete invoice and restore stock if it was a facture/BL.
 */
export async function deleteInvoice(
  id: string,
  invoice: { type: string; number: string; items: { product_id: string | null; product_name: string; quantity: number }[] },
  companyId: string
) {
  if (invoice.type === 'facture' || invoice.type === 'bon_livraison') {
    await restoreStockForItems(companyId, invoice.items, invoice.type, invoice.number);
  }
  return invoicesApi.deleteInvoice(id);
}

// ── Internal helpers ──

async function restoreStockForItems(
  companyId: string,
  items: { product_id: string | null; product_name: string; quantity: number }[],
  docType: string,
  docNumber: string
) {
  const label = docType === 'facture' ? 'Facture' : 'BL';

  for (const item of items) {
    if (!item.product_id) continue;

    const { error: stockErr } = await productsApi.adjustStock(item.product_id, item.quantity);
    if (!stockErr) {
      await stockMovementsApi.insertStockMovement({
        company_id: companyId,
        product_id: item.product_id,
        product_name: item.product_name,
        type: 'in',
        quantity: item.quantity,
        reason: `Annulation ${label} ${docNumber}`,
      });
    }

  }
}
