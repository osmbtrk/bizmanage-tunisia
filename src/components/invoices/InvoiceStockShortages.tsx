import { useState } from 'react';
import { Button, Input } from '@heroui/react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useToast } from '@/hooks/use-toast';
import { productsApi } from '@/services/api';
import { stockService } from '@/services/business';
import type { Database } from '@/integrations/supabase/types';
export type StockProduct = Database['public']['Tables']['products']['Row'];
export interface StockShortage { product: StockProduct; requested: number }
export async function findInvoiceShortages(items: { product_id: string | null; quantity: number }[]) {
  const requested = new Map<string, number>();
  for (const item of items) if (item.product_id) requested.set(item.product_id, (requested.get(item.product_id) ?? 0) + item.quantity);
  const { data, error } = await productsApi.fetchProductsByIds([...requested.keys()]);
  if (error) throw new Error(error.message);
  if ((data?.length ?? 0) !== requested.size) throw new Error('Un produit est inaccessible. Actualisez les articles.');
  return (data ?? []).filter(p => p.product_type !== 'service' && p.stock < (requested.get(p.id) ?? 0)).map(product => ({ product, requested: requested.get(product.id) ?? 0 }));
}
export default function InvoiceStockShortages({ shortages, onUpdated }: { shortages: StockShortage[]; onUpdated: () => Promise<void> }) {
  const { companyId } = useAuth();
  const { refresh } = useData();
  const { toast } = useToast();
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const adjust = async (s: StockShortage) => {
    if (!companyId || busy) return;
    const quantity = Number(quantities[s.product.id] ?? s.requested - s.product.stock);
    if (!Number.isInteger(quantity) || quantity <= 0) { toast({ title: 'Quantité entière positive requise', variant: 'destructive' }); return; }
    setBusy(s.product.id);
    try {
      const input = { companyId, productId: s.product.id, productName: s.product.name, reason: 'Réapprovisionnement (création facture)' };
      const result = s.product.product_type === 'finished_product'
        ? await stockService.produceFinishedProduct({ ...input, quantity })
        : await stockService.adjustStockWithMovement({ ...input, delta: quantity });
      if (!result.success) throw new Error(result.error);
      refresh();
      await onUpdated();
      toast({ title: 'Stock mis à jour' });
    } catch (err) { toast({ title: 'Erreur ajustement stock', description: err instanceof Error ? err.message : 'Ajustement impossible', variant: 'destructive' }); }
    finally { setBusy(null); }
  };
  if (!shortages.length) return null;
  return <div className="border border-destructive/30 rounded-lg p-3 space-y-3" role="alert">
    <p className="font-medium text-sm">Stock insuffisant</p>
    {shortages.map(s => <div key={s.product.id} className="flex flex-wrap items-end gap-2">
      <div className="flex-1 min-w-0 text-sm"><p className="break-words">{s.product.name}</p><p className="text-muted-foreground">Dispo : {s.product.stock} · Demandé : {s.requested}</p></div>
      <Input label="À ajouter" aria-label={`Ajouter au stock ${s.product.name}`} type="number" min={1} step={1} size="sm" variant="bordered" className="w-28" value={quantities[s.product.id] ?? String(s.requested - s.product.stock)} onValueChange={v => setQuantities(prev => ({ ...prev, [s.product.id]: v }))} />
      <Button type="button" color="primary" size="sm" isLoading={busy === s.product.id} isDisabled={busy !== null} onPress={() => adjust(s)}>Ajuster le stock</Button>
    </div>)}
  </div>;
}
