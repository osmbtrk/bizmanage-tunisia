-- Additive metadata: historical net unit prices remain unchanged.
ALTER TABLE public.invoice_items ADD COLUMN IF NOT EXISTS original_unit_price numeric;
ALTER TABLE public.invoice_items ADD COLUMN IF NOT EXISTS discount_percent numeric NOT NULL DEFAULT 0;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS client_request_id uuid;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS creation_payload jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS invoices_company_request_key ON public.invoices(company_id, client_request_id) WHERE client_request_id IS NOT NULL;
ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
ALTER TABLE public.invoices ADD CONSTRAINT invoices_status_check CHECK (status IN ('paid','unpaid','partial','returned','brouillon','envoyé','accepté','refusé','expiré'));

CREATE OR REPLACE FUNCTION public.confirm_invoice(_company_id uuid, _request_id uuid, _payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  inv public.invoices; p public.products; it jsonb; req record; item_count integer := 0;
  price numeric; original numeric; discount numeric; qty integer; tax integer; line numeric;
  subtotal numeric := 0; tva numeric := 0; total numeric; global_discount numeric; paid numeric;
  doc_number text; doc_type text := _payload->>'type';
BEGIN
  IF auth.uid() IS NULL OR _company_id IS DISTINCT FROM public.get_user_company_id(auth.uid()) THEN RAISE EXCEPTION 'Accès entreprise refusé'; END IF;
  IF _request_id IS NULL THEN RAISE EXCEPTION 'Identifiant de confirmation requis'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_company_id::text || _request_id::text,0));
  SELECT * INTO inv FROM public.invoices WHERE company_id=_company_id AND client_request_id=_request_id;
  IF FOUND THEN
    IF inv.creation_payload IS DISTINCT FROM _payload THEN RAISE EXCEPTION 'Cette confirmation existe déjà avec des données différentes'; END IF;
    RETURN jsonb_build_object('invoice',to_jsonb(inv),'replayed',true);
  END IF;
  IF doc_type NOT IN ('facture','devis','bon_livraison','bon_commande') OR doc_type IS NULL THEN RAISE EXCEPTION 'Type de document invalide'; END IF;
  IF jsonb_typeof(_payload->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(_payload->'items')=0 THEN RAISE EXCEPTION 'Au moins un article est requis'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.clients WHERE id=(_payload->>'client_id')::uuid AND company_id=_company_id) THEN RAISE EXCEPTION 'Client inaccessible'; END IF;
  -- Lock in a deterministic order and aggregate repeated products before validation.
  FOR req IN SELECT (x->>'product_id')::uuid AS id, sum((x->>'quantity')::numeric) AS quantity FROM jsonb_array_elements(_payload->'items') x WHERE x->>'product_id' IS NOT NULL GROUP BY 1 ORDER BY 1 LOOP
    SELECT * INTO p FROM public.products WHERE id=req.id AND company_id=_company_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Produit inaccessible: %',req.id; END IF;
    IF doc_type IN ('facture','bon_livraison') AND p.product_type <> 'service' AND p.stock < req.quantity THEN RAISE EXCEPTION 'Stock insuffisant pour %: disponible %, demandé %',p.name,p.stock,req.quantity; END IF;
  END LOOP;
  FOR it IN SELECT * FROM jsonb_array_elements(_payload->'items') LOOP
    IF (it->>'quantity')::numeric <= 0 OR (it->>'quantity')::numeric <> trunc((it->>'quantity')::numeric) OR it->>'quantity' IS NULL THEN RAISE EXCEPTION 'Quantité entière positive requise'; END IF;
    qty := (it->>'quantity')::integer; tax := (it->>'tva_rate')::integer;
    discount := coalesce((it->>'discount_percent')::numeric,0);
    original := coalesce((it->>'original_unit_price')::numeric,(it->>'unit_price')::numeric);
    IF original IS NULL OR original < 0 OR original::text IN ('NaN','Infinity','-Infinity') OR discount NOT BETWEEN 0 AND 100 OR discount::text='NaN' OR tax IS NULL OR tax NOT IN (0,7,13,19) OR coalesce(trim(it->>'product_name'),'')='' THEN RAISE EXCEPTION 'Prix, remise, TVA ou désignation invalide'; END IF;
    price := original*(1-discount/100); line := round(qty*price,3);
    subtotal := subtotal+line; tva := tva+round(line*tax/100,3);
  END LOOP;
  global_discount := coalesce((_payload->>'discount_amount')::numeric,0);
  IF global_discount < 0 OR global_discount > subtotal+tva OR global_discount::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Remise globale invalide'; END IF;
  total := subtotal+tva-global_discount;
  paid := coalesce((_payload->>'paid_amount')::numeric,0);
  IF paid < 0 OR paid::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Paiement invalide'; END IF;
  paid := least(paid,total);
  doc_number := public.next_document_number(_company_id,doc_type);
  INSERT INTO public.invoices(company_id,number,type,date,due_date,client_id,client_name,subtotal,tva_total,total,status,paid_amount,payment_terms,notes,discount_amount,client_request_id,creation_payload)
  VALUES (_company_id,doc_number,doc_type,(_payload->>'date')::date,nullif(_payload->>'due_date','')::date,(_payload->>'client_id')::uuid,_payload->>'client_name',subtotal,tva,total,
    CASE WHEN doc_type='devis' THEN coalesce(_payload->>'status','brouillon') WHEN paid >= total THEN 'paid' WHEN paid>0 THEN 'partial' ELSE 'unpaid' END,paid,_payload->>'payment_terms',_payload->>'notes',global_discount,_request_id,_payload) RETURNING * INTO inv;
  FOR it IN SELECT * FROM jsonb_array_elements(_payload->'items') LOOP
    qty := (it->>'quantity')::integer; discount := coalesce((it->>'discount_percent')::numeric,0);
    original := coalesce((it->>'original_unit_price')::numeric,(it->>'unit_price')::numeric); price := original*(1-discount/100);
    INSERT INTO public.invoice_items(invoice_id,product_id,product_name,quantity,unit_price,tva_rate,total,sort_order,original_unit_price,discount_percent)
    VALUES(inv.id,(it->>'product_id')::uuid,it->>'product_name',qty,price,(it->>'tva_rate')::integer,round(qty*price,3),item_count,CASE WHEN it ? 'original_unit_price' THEN original ELSE NULL END,discount);
    item_count := item_count+1;
  END LOOP;
  IF doc_type IN ('facture','bon_livraison') THEN
    FOR req IN SELECT (x->>'product_id')::uuid AS id,sum((x->>'quantity')::integer)::integer AS quantity FROM jsonb_array_elements(_payload->'items') x WHERE x->>'product_id' IS NOT NULL GROUP BY 1 ORDER BY 1 LOOP
      SELECT * INTO p FROM public.products WHERE id=req.id AND company_id=_company_id;
      IF p.product_type <> 'service' THEN
        UPDATE public.products SET stock=stock-req.quantity WHERE id=p.id;
        INSERT INTO public.stock_movements(company_id,product_id,product_name,type,quantity,date,reason) VALUES(_company_id,p.id,p.name,'out',req.quantity,now(),CASE WHEN doc_type='facture' THEN 'Facture ' ELSE 'BL ' END || doc_number);
      END IF;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('invoice',to_jsonb(inv),'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.confirm_invoice(uuid,uuid,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.confirm_invoice(uuid,uuid,jsonb) TO authenticated,service_role;

-- Production, adjustments and their movement history commit or roll back together.
CREATE OR REPLACE FUNCTION public.adjust_stock_with_history(_company_id uuid,_product_id uuid,_delta integer,_reason text,_produce boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE p public.products; raw public.products; r record; new_stock integer;
BEGIN
  IF auth.uid() IS NULL OR _company_id IS DISTINCT FROM public.get_user_company_id(auth.uid()) THEN RAISE EXCEPTION 'Accès entreprise refusé'; END IF;
  IF _delta IS NULL OR _delta=0 THEN RAISE EXCEPTION 'Quantité invalide'; END IF;
  -- Lock finished product and all raw materials in the same stable order.
  PERFORM id FROM public.products WHERE company_id=_company_id AND (id=_product_id OR (_produce AND _delta>0 AND id IN (SELECT raw_material_id FROM public.bom_items WHERE finished_product_id=_product_id))) ORDER BY id FOR UPDATE;
  SELECT * INTO p FROM public.products WHERE id=_product_id AND company_id=_company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit inaccessible'; END IF;
  IF _produce AND _delta>0 AND p.product_type='finished_product' THEN
    FOR r IN SELECT raw_material_id,sum(CASE WHEN unit_type='percentage' THEN ceil(quantity/100*_delta) ELSE quantity*_delta END) AS needed FROM public.bom_items WHERE finished_product_id=_product_id GROUP BY raw_material_id ORDER BY raw_material_id LOOP
      SELECT * INTO raw FROM public.products WHERE id=r.raw_material_id AND company_id=_company_id;
      IF NOT FOUND OR raw.id=p.id THEN RAISE EXCEPTION 'Matière première inaccessible'; END IF;
      IF r.needed <= 0 OR r.needed <> trunc(r.needed) THEN RAISE EXCEPTION 'Quantité BOM incompatible avec le stock entier'; END IF;
      IF raw.stock < r.needed THEN RAISE EXCEPTION 'Matière première insuffisante pour %: disponible %, requis %',raw.name,raw.stock,r.needed; END IF;
      UPDATE public.products SET stock=stock-r.needed::integer WHERE id=raw.id;
      INSERT INTO public.stock_movements(company_id,product_id,product_name,type,quantity,reason) VALUES(_company_id,raw.id,raw.name,'out',r.needed::integer,'Production - '||p.name||' ('||_delta||' unités)');
    END LOOP;
  END IF;
  UPDATE public.products SET stock=stock+_delta WHERE id=p.id RETURNING stock INTO new_stock;
  INSERT INTO public.stock_movements(company_id,product_id,product_name,type,quantity,reason) VALUES(_company_id,p.id,p.name,CASE WHEN _delta>0 THEN 'in' ELSE 'out' END,abs(_delta),coalesce(nullif(_reason,''),'Ajustement manuel'));
  RETURN new_stock;
END $$;
REVOKE ALL ON FUNCTION public.adjust_stock_with_history(uuid,uuid,integer,text,boolean) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.adjust_stock_with_history(uuid,uuid,integer,text,boolean) TO authenticated,service_role;
