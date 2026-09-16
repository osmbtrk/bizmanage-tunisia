/**
 * Business-logic service for stock operations.
 */
import { productsApi, stockMovementsApi, bomApi } from '@/services/api';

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
  const { companyId, productId, productName, delta, reason } = input;
  const { data, error } = await productsApi.adjustStock(productId, delta);
  if (error) return { success: false, error: error.message };

  await stockMovementsApi.insertStockMovement({
    company_id: companyId,
    product_id: productId,
    product_name: productName,
    type: delta > 0 ? 'in' : 'out',
    quantity: Math.abs(delta),
    reason,
  });

  return { success: true, newStock: data as number };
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
  const { companyId, productId, productName, quantity, reason } = input;
  if (quantity <= 0) return { success: false, error: 'Quantité invalide' };

  const requirements = await computeBomRequirements(productId, quantity);

  // 1. Pre-validation — abort before any write when a raw material is short.
  const missing = requirements.filter(r => r.available < r.required);
  if (missing.length > 0) {
    return {
      success: false,
      requirements,
      error: missing
        .map(m => `${m.name}: ${m.available} dispo, ${m.required} requis`)
        .join(' • '),
    };
  }

  // 2. Deduct raw materials first (atomic RPC guards against negative stock).
  const deducted: BomRequirement[] = [];
  for (const r of requirements) {
    const { error } = await productsApi.adjustStock(r.raw_material_id, -r.required);
    if (error) {
      // Roll back the raw materials already deducted.
      for (const done of deducted) {
        await productsApi.adjustStock(done.raw_material_id, done.required);
      }
      return { success: false, requirements, error: `${r.name}: ${error.message}` };
    }
    deducted.push(r);
  }

  // 3. Increase the finished product.
  const { error: fpError } = await productsApi.adjustStock(productId, quantity);
  if (fpError) {
    for (const done of deducted) {
      await productsApi.adjustStock(done.raw_material_id, done.required);
    }
    return { success: false, requirements, error: fpError.message };
  }

  // 4. History for the finished product and each raw material.
  await stockMovementsApi.insertStockMovement({
    company_id: companyId,
    product_id: productId,
    product_name: productName,
    type: 'in',
    quantity,
    reason,
  });

  for (const r of deducted) {
    await stockMovementsApi.insertStockMovement({
      company_id: companyId,
      product_id: r.raw_material_id,
      product_name: r.name,
      type: 'out',
      quantity: r.required,
      reason: `Production - ${productName} (${quantity} unités)`,
    });
  }

  return { success: true, requirements };
}
