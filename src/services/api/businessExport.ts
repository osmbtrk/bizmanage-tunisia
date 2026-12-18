import { supabase } from '@/integrations/supabase/client';
import { collectPages } from './pagination';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
type TableName = keyof Database['public']['Tables'];
export const EXPORT_TABLES: TableName[] = ['companies','clients','suppliers','products','product_categories','product_attribute_schemas','invoices','invoice_items','stock_movements','purchase_invoices','purchase_invoice_items','expenses','product_returns','bom_items','cash_sessions','cash_movements','archives','document_counters','employees','employee_attendance','activity_logs'];
export type ExportRow = Record<string, unknown>;
export async function readExportTable(table: TableName, companyId: string): Promise<ExportRow[]> {
  let selection = '*';
  let filter = 'company_id';
  if (table === 'companies') filter = 'id';
  if (table === 'invoice_items') { selection = '*, invoices!inner(company_id)'; filter = 'invoices.company_id'; }
  if (table === 'purchase_invoice_items') { selection = '*, purchase_invoices!inner(company_id)'; filter = 'purchase_invoices.company_id'; }
  if (table === 'bom_items') { selection = '*, products!bom_items_finished_product_id_fkey!inner(company_id)'; filter = 'products.company_id'; }
  const result = await collectPages<ExportRow>((from, to) => (supabase as SupabaseClient).from(table).select(selection, { count: 'exact' }).eq(filter, companyId).order('id').range(from, to) as unknown as PromiseLike<{ data: ExportRow[] | null; error: { message: string } | null; count: number | null }>);
  return result.data.map(({ invoices, purchase_invoices, products, creation_payload, ...row }) => row);
}
