import { useState } from 'react';
import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  Button,
  Input,
  Select,
  SelectItem,
  Checkbox,
} from '@heroui/react';
import { useData, type DocumentType } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { Plus, Trash2, AlertTriangle } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { productsApi, stockMovementsApi } from '@/services/api';
import InvoiceForm from '@/components/invoices/InvoiceForm';
import { PurchaseInvoiceForm } from '@/pages/PurchaseInvoicesPage';

export type GlobalDialogType = 'facture' | 'devis' | 'client' | 'product' | 'purchase-invoice' | null;

interface GlobalCreateDialogsProps {
  openDialog: GlobalDialogType;
  onClose: () => void;
}

const GOVERNORATES = [
  'Tunis', 'Ariana', 'Ben Arous', 'Manouba', 'Nabeul', 'Zaghouan', 'Bizerte',
  'Béja', 'Jendouba', 'Le Kef', 'Siliana', 'Sousse', 'Monastir', 'Mahdia',
  'Sfax', 'Kairouan', 'Kasserine', 'Sidi Bouzid', 'Gabès', 'Médenine',
  'Tataouine', 'Gafsa', 'Tozeur', 'Kébili',
];

const LEGAL_FORMS = [
  { value: 'personne_physique', label: 'Personne physique' },
  { value: 'suarl', label: 'SUARL' },
  { value: 'sarl', label: 'SARL' },
  { value: 'sa', label: 'SA' },
  { value: 'sas', label: 'SAS' },
  { value: 'snc', label: 'SNC' },
  { value: 'autre', label: 'Autre' },
];

export default function GlobalCreateDialogs({ openDialog, onClose }: GlobalCreateDialogsProps) {
  const isInvoice = openDialog === 'facture' || openDialog === 'devis';

  return (
    <>
      <Modal isDismissable={false}
        isOpen={isInvoice}
        onClose={onClose}
        size="3xl"
        scrollBehavior="inside"
        backdrop="opaque"
      >
        <ModalContent>
          {(close) => (
            <>
              <ModalHeader>
                {openDialog === 'facture' ? 'Créer une facture' : 'Créer un devis'}
              </ModalHeader>
              <ModalBody className="pb-6">
                {isInvoice && (
                  <InvoiceFormGlobal
                    docType={openDialog === 'facture' ? 'facture' : 'devis'}
                    onClose={close}
                  />
                )}
              </ModalBody>
            </>
          )}
        </ModalContent>
      </Modal>

      <Modal isDismissable={false}
        isOpen={openDialog === 'client'}
        onClose={onClose}
        size="2xl"
        scrollBehavior="inside"
      >
        <ModalContent>
          {(close) => (
            <>
              <ModalHeader>Ajouter un client</ModalHeader>
              <ModalBody className="pb-6">
                <ClientFormGlobal onClose={close} />
              </ModalBody>
            </>
          )}
        </ModalContent>
      </Modal>

      <Modal isDismissable={false}
        isOpen={openDialog === 'product'}
        onClose={onClose}
        size="lg"
        scrollBehavior="inside"
      >
        <ModalContent>
          {(close) => (
            <>
              <ModalHeader>Ajouter un produit</ModalHeader>
              <ModalBody className="pb-6">
                <ProductFormGlobal onClose={close} />
              </ModalBody>
            </>
          )}
        </ModalContent>
      </Modal>

      <Modal isDismissable={false}
        isOpen={openDialog === 'purchase-invoice'}
        onClose={onClose}
        size="3xl"
        scrollBehavior="inside"
      >
        <ModalContent>
          {(close) => (
            <>
              <ModalHeader>Nouvelle facture fournisseur</ModalHeader>
              <ModalBody className="pb-6">
                <PurchaseInvoiceFormWrapper onClose={close} />
              </ModalBody>
            </>
          )}
        </ModalContent>
      </Modal>
    </>
  );
}

/* ── Purchase Invoice wrapper (reuses form from Achats page) ── */
function PurchaseInvoiceFormWrapper({ onClose }: { onClose: () => void }) {
  const { companyId, user } = useAuth();
  const { suppliers, products, company, refresh } = useData();
  return (
    <PurchaseInvoiceForm
      suppliers={suppliers}
      products={products}
      companyId={companyId}
      company={company}
      userId={user?.id || ''}
      editingInvoice={null}
      onDone={() => { refresh(); onClose(); }}
    />
  );
}

function InvoiceFormGlobal({ docType, onClose }: { docType: DocumentType; onClose: () => void }) {
  const { clients, products, company, addInvoice } = useData();
  return <InvoiceForm docType={docType} clients={clients} products={products} company={company} onSubmit={async data => { await addInvoice(data); onClose(); }} />;
}

/* ── Client Form ── */
function ClientFormGlobal({ onClose }: { onClose: () => void }) {
  const { addClient } = useData();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '', legal_form: 'personne_physique' as string, matricule_fiscal: '', code_tva: '', rne: '',
    address: '', governorate: '', phone: '', email: '', contact_person: '',
    payment_terms: 'Paiement à 30 jours', status: 'active' as string,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await addClient({
        name: form.name,
        legal_form: form.legal_form as any,
        matricule_fiscal: form.matricule_fiscal || null,
        code_tva: form.code_tva || null,
        rne: form.rne || null,
        address: form.address || null,
        governorate: form.governorate || null,
        phone: form.phone || null,
        email: form.email || null,
        contact_person: form.contact_person || null,
        payment_terms: form.payment_terms || null,
        status: form.status as any,
        is_archived: false,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <Input label="Raison sociale" isRequired variant="bordered" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
        </div>
        <Select
          label="Forme juridique"
          variant="bordered"
          selectedKeys={[form.legal_form]}
          onSelectionChange={(keys) => setForm(f => ({ ...f, legal_form: Array.from(keys)[0] as string }))}
        >
          {LEGAL_FORMS.map(lf => <SelectItem key={lf.value}>{lf.label}</SelectItem>)}
        </Select>
        <Select
          label="Statut"
          variant="bordered"
          selectedKeys={[form.status]}
          onSelectionChange={(keys) => setForm(f => ({ ...f, status: Array.from(keys)[0] as string }))}
        >
          <SelectItem key="active">Actif</SelectItem>
          <SelectItem key="inactive">Inactif</SelectItem>
        </Select>
        <Input label="Matricule fiscal" variant="bordered" value={form.matricule_fiscal} onChange={e => setForm(f => ({ ...f, matricule_fiscal: e.target.value }))} />
        <Input label="Code TVA" variant="bordered" value={form.code_tva} onChange={e => setForm(f => ({ ...f, code_tva: e.target.value }))} />
        <div className="sm:col-span-2">
          <Input label="RNE" variant="bordered" value={form.rne} onChange={e => setForm(f => ({ ...f, rne: e.target.value }))} />
        </div>
        <div className="sm:col-span-2">
          <Input label="Adresse" variant="bordered" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} />
        </div>
        <Select
          label="Gouvernorat"
          variant="bordered"
          selectedKeys={form.governorate ? [form.governorate] : []}
          onSelectionChange={(keys) => setForm(f => ({ ...f, governorate: Array.from(keys)[0] as string || '' }))}
          placeholder="Choisir..."
        >
          {GOVERNORATES.map(g => <SelectItem key={g}>{g}</SelectItem>)}
        </Select>
        <Input label="Téléphone" variant="bordered" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
        <Input label="Email" type="email" variant="bordered" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
        <Input label="Personne de contact" variant="bordered" value={form.contact_person} onChange={e => setForm(f => ({ ...f, contact_person: e.target.value }))} />
        <div className="sm:col-span-2">
          <Input label="Conditions de paiement" variant="bordered" value={form.payment_terms} onChange={e => setForm(f => ({ ...f, payment_terms: e.target.value }))} />
        </div>
      </div>
      <Button type="submit" color="primary" className="w-full" isLoading={submitting}>Enregistrer</Button>
    </form>
  );
}

/* ── Product Form ── */
function ProductFormGlobal({ onClose }: { onClose: () => void }) {
  const { addProduct, categories } = useData();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '', description: '', purchase_price: 0, selling_price: 0,
    tva_rate: 19, stock: 0, min_stock: 5, unit: 'pièce',
    product_type: 'finished_product' as string, category_type: 'normal' as string,
    supplier_id: null as string | null, category_id: null as string | null,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await addProduct({
        ...form,
        description: form.description || null,
        product_type: form.product_type as any,
        category_type: form.category_type as any,
      } as any);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Input label="Nom" isRequired variant="bordered" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
      <Input label="Description" variant="bordered" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
      {categories.length > 0 && (
        <Select
          label="Catégorie"
          variant="bordered"
          selectedKeys={form.category_id ? [form.category_id] : ['_none']}
          onSelectionChange={(keys) => {
            const v = Array.from(keys)[0] as string;
            setForm(f => ({ ...f, category_id: v === '_none' ? null : v }));
          }}
        >
          {[
            <SelectItem key="_none">Aucune</SelectItem>,
            ...categories.map(c => <SelectItem key={c.id}>{c.name}</SelectItem>),
          ]}
        </Select>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Input label="Prix d'achat (TND)" type="number" step="0.001" min={0} variant="bordered" value={String(form.purchase_price)} onChange={e => setForm(f => ({ ...f, purchase_price: +e.target.value }))} />
        <Input label="Prix de vente (TND)" type="number" step="0.001" min={0} variant="bordered" value={String(form.selling_price)} onChange={e => setForm(f => ({ ...f, selling_price: +e.target.value }))} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Select
          label="TVA %"
          variant="bordered"
          selectedKeys={[String(form.tva_rate)]}
          onSelectionChange={(keys) => setForm(f => ({ ...f, tva_rate: +(Array.from(keys)[0] as string) }))}
        >
          <SelectItem key="0">0%</SelectItem>
          <SelectItem key="7">7%</SelectItem>
          <SelectItem key="13">13%</SelectItem>
          <SelectItem key="19">19%</SelectItem>
        </Select>
        <Input label="Stock initial" type="number" min={0} variant="bordered" value={String(form.stock)} onChange={e => setForm(f => ({ ...f, stock: +e.target.value }))} />
        <Input label="Stock min" type="number" min={0} variant="bordered" value={String(form.min_stock)} onChange={e => setForm(f => ({ ...f, min_stock: +e.target.value }))} />
      </div>
      <Input label="Unité" variant="bordered" value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} />
      <Button type="submit" color="primary" className="w-full" isLoading={submitting}>Enregistrer</Button>
    </form>
  );
}
