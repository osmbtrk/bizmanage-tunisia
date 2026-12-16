/**
 * Business-logic service for stock operations.
 */
import { productsApi, bomApi } from '@/services/api';

export interface StockAdjustmentInput {
  companyId: string;
  productId: string;
  productName: string;
  delta: number;
  reason: string;
}

/**
 * Adjust stock atomically and record a movement.
 */
export async function adjustStockWithMovement(input: StockAdjustmentInput): Promise<{ success: boolean; newStock?: number; error?: string }> {
  const { data, error } = await productsApi.adjustStockWithHistory(input.companyId, input.productId, input.delta, input.reason);
  if (error) return { success: false, error: error.message };
  return { success: true, newStock: data };
}

export interface BomRequirement {
  raw_material_id: string;
  name: string;
  required: number;
  available: number;
}

/**
 * Compute the raw-material quantities required to produce `qty` units of a finished product.
 */
export async function computeBomRequirements(
  finishedProductId: string,
  qty: number
): Promise<BomRequirement[]> {
  const { data: bomItems } = await bomApi.fetchBomItems(finishedProductId);
  if (bomItems === null) throw new Error('Nomenclature indisponible');
  if (!bomItems || bomItems.length === 0) return [];

  const ids = bomItems.map(b => b.raw_material_id);
  const { data: rawProducts } = await productsApi.fetchProductsByIds(ids);

  return bomItems.map(b => {
    const raw = rawProducts?.find(p => p.id === b.raw_material_id);
    const required = b.unit_type === 'percentage'
      ? Math.ceil((Number(b.quantity) / 100) * qty)
      : Number(b.quantity) * qty;
    return {
      raw_material_id: b.raw_material_id,
      name: raw?.name || 'Matière première',
      required,
      available: raw?.stock ?? 0,
    };
  });
}

/**
 * Production operation: increase a finished product's stock and deduct BOM raw materials.
 * Validates raw-material availability BEFORE touching any stock, so no partial update occurs.
 */
export async function produceFinishedProduct(input: {
  companyId: string;
  productId: string;
  productName: string;
  quantity: number;
  reason: string;
}): Promise<{ success: boolean; error?: string; requirements?: BomRequirement[] }> {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) return { success: false, error: 'Quantité entière positive requise' };
  const { error } = await productsApi.adjustStockWithHistory(input.companyId, input.productId, input.quantity, input.reason, true);
  return error ? { success: false, error: error.message } : { success: true };
}
