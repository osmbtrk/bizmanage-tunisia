import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Plus, Minus, Hash, AlertTriangle } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { stockService } from '@/services/business';
import type { BomRequirement } from '@/services/business/stockService';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import type { Database } from '@/integrations/supabase/types';

type DbProduct = Database['public']['Tables']['products']['Row'];

interface StockAdjustDialogProps {
  product: DbProduct | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function StockAdjustDialog({ product, open, onOpenChange }: StockAdjustDialogProps) {
  const [tab, setTab] = useState<string>('increase');
  const [quantity, setQuantity] = useState(1);
  const [exactValue, setExactValue] = useState(0);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [requirements, setRequirements] = useState<BomRequirement[]>([]);
  const { refresh } = useData();
  const { companyId } = useAuth();
  const { toast } = useToast();

  // Live BOM requirement preview for production (stock increase of a finished product)
  useEffect(() => {
    let cancelled = false;
    const delta = tab === 'increase' ? quantity : tab === 'exact' && product ? exactValue - product.stock : 0;
    if (!open || !product || product.product_type !== 'finished_product' || delta <= 0) {
      setRequirements([]);
      return;
    }
    stockService.computeBomRequirements(product.id, delta).then(r => {
      if (!cancelled) setRequirements(r);
    }).catch(err => { if (!cancelled) toast({ title: 'Nomenclature indisponible', description: err instanceof Error ? err.message : 'Actualisez puis réessayez', variant: 'destructive' }); });
    return () => { cancelled = true; };
  }, [open, product, tab, quantity, exactValue]);

  const shortage = requirements.filter(r => r.available < r.required);

  const handleSubmit = async () => {
    if (!product || !companyId) return;
    setLoading(true);

    try {
      let delta: number;
      let movementReason: string;

      if (tab === 'increase') {
        delta = quantity;
        movementReason = reason || 'Ajustement manuel (entrée)';
      } else if (tab === 'decrease') {
        delta = -quantity;
        movementReason = reason || 'Ajustement manuel (sortie)';
      } else {
        delta = exactValue - product.stock;
        movementReason = reason || `Correction de stock (${product.stock} → ${exactValue})`;
      }

      if (delta === 0) {
        toast({ title: 'Aucun changement', description: 'La quantité est identique.' });
        setLoading(false);
        return;
      }

      // Production path: increasing a finished product consumes its BOM raw materials.
      if (delta > 0 && product.product_type === 'finished_product') {
        const res = await stockService.produceFinishedProduct({
          companyId,
          productId: product.id,
          productName: product.name,
          quantity: delta,
          reason: reason || `Production (${delta} unités)`,
        });
        if (!res.success) {
          toast({ title: 'Matière première insuffisante', description: res.error, variant: 'destructive' });
          setLoading(false);
          return;
        }
      } else {
        const res = await stockService.adjustStockWithMovement({
          companyId,
          productId: product.id,
          productName: product.name,
          delta,
          reason: movementReason,
        });
        if (!res.success) {
          toast({ title: 'Erreur', description: res.error, variant: 'destructive' });
          setLoading(false);
          return;
        }
      }

      toast({ title: 'Stock mis à jour', description: `${product.name}: ${product.stock} → ${product.stock + delta}` });
      refresh();
      onOpenChange(false);
      setQuantity(1);
      setExactValue(0);
      setReason('');
    } catch (err: any) {
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  if (!product) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Modifier le stock — {product.name}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Stock actuel: <span className="font-bold text-foreground">{product.stock} {product.unit}</span>
        </p>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="increase" className="gap-1"><Plus className="h-3 w-3" /> Entrée</TabsTrigger>
            <TabsTrigger value="decrease" className="gap-1"><Minus className="h-3 w-3" /> Sortie</TabsTrigger>
            <TabsTrigger value="exact" className="gap-1"><Hash className="h-3 w-3" /> Exact</TabsTrigger>
          </TabsList>

          <TabsContent value="increase" className="space-y-3 mt-3">
            <div>
              <Label>Quantité à ajouter</Label>
              <Input type="number" min={1} value={quantity} onChange={e => setQuantity(+e.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground">
              Nouveau stock: <span className="font-semibold text-success">{product.stock + quantity}</span>
            </p>
          </TabsContent>

          <TabsContent value="decrease" className="space-y-3 mt-3">
            <div>
              <Label>Quantité à retirer</Label>
              <Input type="number" min={1} max={product.stock} value={quantity} onChange={e => setQuantity(+e.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground">
              Nouveau stock: <span className={`font-semibold ${product.stock - quantity < 0 ? 'text-destructive' : 'text-foreground'}`}>
                {product.stock - quantity}
              </span>
            </p>
          </TabsContent>

          <TabsContent value="exact" className="space-y-3 mt-3">
            <div>
              <Label>Nouvelle valeur de stock</Label>
              <Input type="number" min={0} value={exactValue} onChange={e => setExactValue(+e.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground">
              Changement: <span className="font-semibold">{exactValue - product.stock > 0 ? '+' : ''}{exactValue - product.stock} {product.unit}</span>
            </p>
          </TabsContent>
        </Tabs>

        {requirements.length > 0 && (
          <div className={`rounded-lg border p-3 space-y-1.5 ${shortage.length > 0 ? 'border-destructive/30 bg-destructive/5' : 'border-border bg-muted/40'}`}>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              {shortage.length > 0 && <AlertTriangle className="h-3 w-3 text-destructive" />}
              Matières premières consommées
            </p>
            {requirements.map(r => (
              <div key={r.raw_material_id} className="flex justify-between text-xs">
                <span className="truncate pr-2">{r.name}</span>
                <span className={`tabular-nums font-medium ${r.available < r.required ? 'text-destructive' : 'text-foreground'}`}>
                  -{r.required} / {r.available} dispo
                </span>
              </div>
            ))}
            {shortage.length > 0 && (
              <p className="text-xs text-destructive font-medium pt-1">
                Stock de matière première insuffisant — opération bloquée.
              </p>
            )}
          </div>
        )}

        <div>
          <Label>Raison (optionnel)</Label>
          <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex: Inventaire, réception..." />
        </div>

        <Button onClick={handleSubmit} disabled={loading || shortage.length > 0} className="w-full">
          {loading ? 'Mise à jour...' : 'Confirmer'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
