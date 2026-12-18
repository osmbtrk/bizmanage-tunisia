import { supabase } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/types';
import { collectPages } from './pagination';

type DbInvoiceItem = Database['public']['Tables']['invoice_items']['Row'];

export async function fetchInvoices(companyId: string) {
  return collectPages((from, to) => supabase.from('invoices').select('*', { count: 'exact' }).eq('company_id', companyId).order('created_at', { ascending: false }).order('id').range(from, to));
}

export async function fetchInvoiceItems(companyId: string) {
  return collectPages((from, to) => supabase.from('invoice_items').select('*, invoices!inner(company_id)', { count: 'exact' }).eq('invoices.company_id', companyId).order('id').range(from, to));
}

export async function insertInvoice(data: {
  company_id: string;
  number: string;
  type: string;
  date: string;
  due_date: string | null;
  client_id: string;
  client_name: string;
  subtotal: number;
  tva_total: number;
  total: number;
  status: string;
  paid_amount: number;
  payment_terms: string | null;
  notes: string | null;
  discount_amount: number;
}) {
  return supabase.from('invoices').insert(data).select().single();
}

export async function insertInvoiceItems(items: Omit<DbInvoiceItem, 'id'>[]) {
  return supabase.from('invoice_items').insert(items);
}

export async function updateInvoiceItem(id: string, data: { quantity: number; total: number }) {
  return supabase.from('invoice_items').update(data).eq('id', id);
}

export async function deleteInvoiceItem(id: string) {
  return supabase.from('invoice_items').delete().eq('id', id);
}

export async function updateInvoiceTotals(id: string, data: {
  subtotal: number;
  tva_total: number;
  total: number;
  status?: string;
  paid_amount?: number;
}) {
  return supabase.from('invoices').update(data).eq('id', id);
}

export async function updateInvoiceStatus(id: string, status: string, paidAmount: number) {
  return supabase.from('invoices').update({ status, paid_amount: paidAmount }).eq('id', id);
}

export async function deleteInvoice(id: string) {
  return supabase.from('invoices').delete().eq('id', id);
}

export async function confirmInvoice(companyId: string, requestId: string, payload: Json) {
  return supabase.rpc('confirm_invoice', { _company_id: companyId, _request_id: requestId, _payload: payload });
}

export async function fetchItemsForInvoice(companyId: string, invoiceId: string) {
  return collectPages((from, to) => supabase.from('invoice_items').select('*, invoices!inner(company_id)', { count: 'exact' }).eq('invoices.company_id', companyId).eq('invoice_id', invoiceId).order('sort_order').order('id').range(from, to));
}
