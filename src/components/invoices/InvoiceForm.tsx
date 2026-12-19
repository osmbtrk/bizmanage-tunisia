import { useRef, useState } from 'react';
import { Button, Input, Select, SelectItem, Checkbox } from '@heroui/react';
import { Plus, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { DocumentType } from '@/contexts/DataContext';
import { calculateInvoiceTotals, roundMoney } from '@/services/business/invoiceCalculations';
import InvoiceStockShortages, { findInvoiceShortages, type StockShortage } from './InvoiceStockShortages';
interface InvoiceFormProps {
  docType: DocumentType;
  clients: { id: string; name: string }[];
  products: { id: string; name: string; selling_price: number; tva_rate: number; stock: number }[];
  company: any;
  onSubmit: (data: any) => Promise<void>;
}
const emptyItem = () => ({ product_id: '', product_name: '', quantity: 1, unit_price: 0 });
type FormItem = ReturnType<typeof emptyItem>;
export default function InvoiceForm({ docType, clients, products, company, onSubmit }: InvoiceFormProps) {
  const { toast } = useToast();
  const [portalContainer, setPortalContainer] = useState<HTMLFormElement | null>(null);
  const popoverProps = portalContainer ? { portalContainer } : undefined;
  const [clientId, setClientId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState('');
  const [items, setItems] = useState<FormItem[]>([emptyItem()]);
  const [tvaRate, setTvaRate] = useState(19);
  const [discountAmount, setDiscountAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [paymentTerms, setPaymentTerms] = useState(company?.payment_terms || 'Paiement à 30 jours');
  const [submitting, setSubmitting] = useState(false);
  const busy = useRef(false);
  const requestId = useRef(crypto.randomUUID());
  const [markAsPaid, setMarkAsPaid] = useState(false);
  const [devisStatus, setDevisStatus] = useState('brouillon');
  const [shortages, setShortages] = useState<StockShortage[]>([]);
  const validItems = items.filter(i => i.product_id);
  const isInvoice = docType === 'facture';
  const invoiceSubtotal = roundMoney(validItems.reduce((sum, i) => sum + roundMoney(i.quantity * i.unit_price), 0));
  const { subtotal, tvaTotal, discountTotal, total } = isInvoice
    ? { subtotal: invoiceSubtotal, tvaTotal: 0, discountTotal: roundMoney(Number(discountAmount)), total: roundMoney(invoiceSubtotal - Number(discountAmount)) }
    : calculateInvoiceTotals(validItems, tvaRate, Number(discountAmount));
  const invalidDiscount = !Number.isFinite(discountTotal) || discountTotal < 0 || discountTotal > subtotal + tvaTotal;
  const updateItem = (idx: number, updates: Partial<FormItem>) => setItems(prev => prev.map((i, n) => n === idx ? { ...i, ...updates } : i));
  const checkStock = async () => { const found = await findInvoiceShortages(validItems); setShortages(found); return found; };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy.current || !clientId || !validItems.length) return;
    if (invalidDiscount) {
      toast({ title: 'Remise globale invalide', description: 'La remise doit être comprise entre zéro et le montant TTC.', variant: 'destructive' });
      return;
    }
    busy.current = true; setSubmitting(true);
    try {
      if (docType === 'facture' || docType === 'bon_livraison') { if ((await checkStock()).length) return; }
      await onSubmit({ requestId: requestId.current, type: docType, date, due_date: dueDate || undefined,
        client_id: clientId, client_name: clients.find(c => c.id === clientId)?.name || '',
        items: validItems.map(i => ({ ...i, tva_rate: isInvoice ? 0 : tvaRate, discount_percent: 0, total: roundMoney(i.quantity * i.unit_price) })),
        discount_amount: discountTotal,
        status: docType === 'devis' ? devisStatus : markAsPaid ? 'paid' : 'unpaid',
        paid_amount: docType === 'facture' && markAsPaid ? total : 0, payment_terms: paymentTerms, notes });
    } catch (err) {
      toast({ title: 'Document non confirmé', description: err instanceof Error ? err.message : 'Création impossible', variant: 'destructive' });
      if (docType === 'facture' || docType === 'bon_livraison') await checkStock().catch(() => {});
    } finally { busy.current = false; setSubmitting(false); }
  };
  const money = (n: number) => n.toFixed(3) + ' TND';
  return <form ref={setPortalContainer} onSubmit={submit} className="space-y-4 w-full min-w-0">
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Select popoverProps={popoverProps} label="Client" isRequired placeholder="Choisir un client" variant="bordered" selectedKeys={clientId ? [clientId] : []} onSelectionChange={keys => setClientId(String(Array.from(keys)[0] ?? ''))}>{clients.map(c => <SelectItem key={c.id}>{c.name}</SelectItem>)}</Select>
      <Input label="Date" type="date" isRequired variant="bordered" value={date} onValueChange={setDate} />
      <Input label="Date d'échéance" type="date" variant="bordered" value={dueDate} onValueChange={setDueDate} />
      <Input label="Conditions de paiement" variant="bordered" value={paymentTerms} onValueChange={setPaymentTerms} />
    </div>
    {docType === 'devis' && <Select popoverProps={popoverProps} label="Statut du devis" variant="bordered" selectedKeys={[devisStatus]} onSelectionChange={keys => setDevisStatus(String(Array.from(keys)[0] ?? 'brouillon'))}>{['brouillon','envoyé','accepté'].map(s => <SelectItem key={s}>{s === 'brouillon' ? 'Brouillon' : s === 'envoyé' ? 'Envoyé' : 'Accepté'}</SelectItem>)}</Select>}
    <div>
      <div className="flex items-center justify-between mb-2"><span className="font-medium">Articles</span><Button type="button" size="sm" variant="bordered" isDisabled={!products.length} startContent={<Plus className="h-3 w-3" />} onPress={() => setItems(prev => [...prev, emptyItem()])}>Ajouter</Button></div>
      {!products.length && <p className="text-sm text-muted-foreground">Ajoutez d'abord des produits</p>}
      <div className="hidden sm:grid grid-cols-12 gap-2 mb-1 text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
        <div className="col-span-5">Produit</div><div className="col-span-2">Qté</div><div className="col-span-2">Prix HT</div><div className="col-span-2 text-right">Total</div><div className="col-span-1" />
      </div>
      {items.map((i, idx) => <div key={idx} className="grid grid-cols-12 gap-2 mb-2 items-end" role="group" aria-label={`Article ${idx + 1}`}>
        <Select popoverProps={popoverProps} aria-label={`Produit article ${idx + 1}`} placeholder="Choisir un produit" variant="bordered" size="sm" className="col-span-12 sm:col-span-5" classNames={{ trigger: 'h-9 min-h-9', value: 'text-xs' }} selectedKeys={i.product_id ? [i.product_id] : []} onSelectionChange={keys => { const p = products.find(p => p.id === Array.from(keys)[0]); if (p) updateItem(idx, { product_id: p.id, product_name: p.name, unit_price: p.selling_price }); }}>{products.map(p => <SelectItem key={p.id}>{p.name}</SelectItem>)}</Select>
        <Input aria-label={`Quantité article ${idx + 1}`} type="number" min={1} step={1} variant="bordered" size="sm" className="col-span-3 sm:col-span-2" classNames={{ inputWrapper: 'h-9 min-h-9', input: 'text-xs' }} value={String(i.quantity)} onValueChange={v => updateItem(idx, { quantity: Number(v) })} />
        <Input aria-label={`Prix HT article ${idx + 1}`} type="number" min={0} step="0.001" variant="bordered" size="sm" className="col-span-4 sm:col-span-2" classNames={{ inputWrapper: 'h-9 min-h-9', input: 'text-xs' }} value={String(i.unit_price)} onValueChange={v => updateItem(idx, { unit_price: Number(v) })} />
        <div className="col-span-4 sm:col-span-2 text-xs text-right font-medium pb-2">{money(roundMoney(i.quantity * i.unit_price))}</div>
        <div className="col-span-1"><Button type="button" isIconOnly aria-label={`Supprimer article ${idx + 1}`} variant="light" size="sm" className="h-9 w-9 min-w-0" onPress={() => setItems(prev => { const next = prev.filter((_, n) => n !== idx); return next.length ? next : [emptyItem()]; })}><Trash2 className="h-3 w-3" /></Button></div>
      </div>)}
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {!isInvoice && <Select popoverProps={popoverProps} label="TVA globale %" variant="bordered" selectedKeys={[String(tvaRate)]} onSelectionChange={keys => { const key = Array.from(keys)[0]; if (key !== undefined) setTvaRate(Number(key)); }}>{[0,7,13,19].map(v => <SelectItem key={String(v)}>{v}%</SelectItem>)}</Select>}
      <Input label="Remise globale (TND)" type="number" min={0} max={subtotal + tvaTotal} step="0.001" variant="bordered" value={discountAmount} onValueChange={setDiscountAmount} isInvalid={invalidDiscount} errorMessage={invalidDiscount ? 'La remise doit être comprise entre zéro et le montant TTC.' : undefined} />
    </div>
    <div className="space-y-1 text-sm border-t border-border pt-3">
      <div className="flex justify-between"><span>Total HT</span><span>{money(subtotal)}</span></div>
      <div className="flex justify-between"><span>Remise globale</span><span>{money(discountTotal)}</span></div>
      {!isInvoice && <div className="flex justify-between"><span>TVA</span><span>{money(tvaTotal)}</span></div>}
      <div className="flex justify-between font-bold"><span>Total TTC</span><span>{money(total)}</span></div>
    </div>
    {docType === 'facture' && <Checkbox isSelected={markAsPaid} onValueChange={setMarkAsPaid}>Marquer comme payée</Checkbox>}
    <InvoiceStockShortages shortages={shortages} onUpdated={async () => { await checkStock(); }} />
    <Input label="Notes" variant="bordered" value={notes} onValueChange={setNotes} />
    <Button type="submit" color="primary" className="w-full" isDisabled={!clientId || !validItems.length || invalidDiscount || submitting} isLoading={submitting}>Créer le document</Button>
  </form>;
}
