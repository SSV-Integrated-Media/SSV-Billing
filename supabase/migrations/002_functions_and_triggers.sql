-- =============================================================================
-- SSV – GST Billing & Business Management Software
-- Migration 002: Secure Functions, Triggers, Immutability & Concurrency-Safe Logic
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper: Updated At trigger
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'company_settings','profiles','gst_rates','sac_codes','clients','client_addresses',
    'vendors','document_sequences','quotations','proforma_invoices','invoices',
    'advance_receipts','payments','expenses','credit_notes','debit_notes'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- Helper: Create profile & default role on new auth.users signup
-- First user becomes super_admin; subsequent users default to read_only_staff
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
  v_role app_role;
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;

  SELECT count(*) INTO v_count FROM public.user_roles;
  IF v_count = 0 THEN
    v_role := 'super_admin';
  ELSE
    v_role := 'read_only_staff';
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, v_role)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- -----------------------------------------------------------------------------
-- RBAC Helpers (SECURITY DEFINER to avoid recursive RLS lookups)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_roles WHERE user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_role(allowed_roles app_role[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND p.is_active = true
      AND ur.role = ANY(allowed_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = true
  );
$$;

-- -----------------------------------------------------------------------------
-- Audit log helper
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_entity_number text DEFAULT NULL,
  p_before jsonb DEFAULT NULL,
  p_after jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
BEGIN
  SELECT email INTO v_email FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, entity_number, before_state, after_state)
  VALUES (auth.uid(), COALESCE(v_email, 'system'), p_action, p_entity_type, p_entity_id, p_entity_number, p_before, p_after);
END;
$$;

-- -----------------------------------------------------------------------------
-- Concurrency-safe Document Numbering (never reuses numbers across/within FY)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.next_document_number(
  p_doc_type document_type,
  p_financial_year text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefix text;
  v_seq integer;
  v_padding integer;
  v_cs record;
BEGIN
  IF NOT public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]) THEN
    RAISE EXCEPTION 'Permission denied: cannot allocate document number';
  END IF;

  SELECT * INTO v_cs FROM public.company_settings LIMIT 1;

  v_prefix := CASE p_doc_type
    WHEN 'tax_invoice' THEN COALESCE(v_cs.prefix_invoice, 'SSV/INV')
    WHEN 'bill_of_supply' THEN COALESCE(v_cs.prefix_bill_of_supply, 'SSV/BOS')
    WHEN 'quotation' THEN COALESCE(v_cs.prefix_quotation, 'SSV/QTN')
    WHEN 'proforma_invoice' THEN COALESCE(v_cs.prefix_proforma, 'SSV/PRO')
    WHEN 'advance_receipt' THEN COALESCE(v_cs.prefix_advance, 'SSV/ADV')
    WHEN 'payment_receipt' THEN COALESCE(v_cs.prefix_receipt, 'SSV/REC')
    WHEN 'credit_note' THEN COALESCE(v_cs.prefix_credit_note, 'SSV/CN')
    WHEN 'debit_note' THEN COALESCE(v_cs.prefix_debit_note, 'SSV/DN')
  END;

  -- Upsert & lock row atomically
  INSERT INTO public.document_sequences (doc_type, financial_year, prefix, next_number, padding)
  VALUES (p_doc_type, p_financial_year, v_prefix, 1, 3)
  ON CONFLICT (doc_type, financial_year) DO NOTHING;

  UPDATE public.document_sequences
  SET next_number = next_number + 1,
      prefix = v_prefix
  WHERE doc_type = p_doc_type AND financial_year = p_financial_year
  RETURNING next_number - 1, padding INTO v_seq, v_padding;

  RETURN format('%s/%s/%s', v_prefix, p_financial_year, lpad(v_seq::text, v_padding, '0'));
END;
$$;

-- -----------------------------------------------------------------------------
-- Immutability Guard: Issued / Cancelled Invoices cannot modify financial fields
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_invoice_immutability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.status IN ('issued','partially_paid','paid','overdue','cancelled') THEN
    IF NEW.invoice_number IS DISTINCT FROM OLD.invoice_number
      OR NEW.doc_type IS DISTINCT FROM OLD.doc_type
      OR NEW.financial_year IS DISTINCT FROM OLD.financial_year
      OR NEW.invoice_date IS DISTINCT FROM OLD.invoice_date
      OR NEW.client_id IS DISTINCT FROM OLD.client_id
      OR NEW.client_snapshot IS DISTINCT FROM OLD.client_snapshot
      OR NEW.company_snapshot IS DISTINCT FROM OLD.company_snapshot
      OR NEW.place_of_supply IS DISTINCT FROM OLD.place_of_supply
      OR NEW.place_of_supply_code IS DISTINCT FROM OLD.place_of_supply_code
      OR NEW.supply_nature IS DISTINCT FROM OLD.supply_nature
      OR NEW.is_reverse_charge IS DISTINCT FROM OLD.is_reverse_charge
      OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
      OR NEW.discount_total IS DISTINCT FROM OLD.discount_total
      OR NEW.taxable_total IS DISTINCT FROM OLD.taxable_total
      OR NEW.cgst_total IS DISTINCT FROM OLD.cgst_total
      OR NEW.sgst_total IS DISTINCT FROM OLD.sgst_total
      OR NEW.igst_total IS DISTINCT FROM OLD.igst_total
      OR NEW.round_off IS DISTINCT FROM OLD.round_off
      OR NEW.grand_total IS DISTINCT FROM OLD.grand_total
    THEN
      RAISE EXCEPTION 'Issued invoice % is immutable. Use cancellation or a Credit/Debit Note for adjustments.', OLD.invoice_number;
    END IF;
  END IF;
  IF OLD.status = 'cancelled' AND NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled invoice % cannot be reopened.', OLD.invoice_number;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_invoices_immutability ON public.invoices;
CREATE TRIGGER trg_invoices_immutability
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.enforce_invoice_immutability();

CREATE OR REPLACE FUNCTION public.prevent_issued_invoice_item_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_status invoice_status;
  v_iid uuid;
BEGIN
  v_iid := COALESCE(NEW.invoice_id, OLD.invoice_id);
  SELECT status INTO v_status FROM public.invoices WHERE id = v_iid;
  IF v_status IS NOT NULL AND v_status <> 'draft' THEN
    RAISE EXCEPTION 'Cannot modify line items of a non-draft invoice.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_invoice_items_immutable ON public.invoice_items;
CREATE TRIGGER trg_invoice_items_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_issued_invoice_item_mutation();

-- Prevent deleting issued/cancelled invoices
CREATE OR REPLACE FUNCTION public.prevent_issued_invoice_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.status <> 'draft' THEN
    RAISE EXCEPTION 'Issued/cancelled invoice % cannot be deleted. Maintain audit history.', OLD.invoice_number;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_invoices_no_delete ON public.invoices;
CREATE TRIGGER trg_invoices_no_delete
  BEFORE DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.prevent_issued_invoice_delete();

-- -----------------------------------------------------------------------------
-- Recalculate Invoice Balances & Status (called atomically after payment/adv/note)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recalculate_invoice_balance(p_invoice_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
  v_paid numeric(15,2);
  v_adv numeric(15,2);
  v_cn numeric(15,2);
  v_dn numeric(15,2);
  v_net_payable numeric(15,2);
  v_outstanding numeric(15,2);
  v_new_status invoice_status;
BEGIN
  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND OR v_inv.status = 'cancelled' THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(pa.amount), 0) INTO v_paid
  FROM public.payment_allocations pa
  JOIN public.payments p ON p.id = pa.payment_id
  WHERE pa.invoice_id = p_invoice_id AND NOT p.is_cancelled;

  SELECT COALESCE(SUM(aa.amount), 0) INTO v_adv
  FROM public.advance_allocations aa
  JOIN public.advance_receipts ar ON ar.id = aa.advance_receipt_id
  WHERE aa.invoice_id = p_invoice_id AND NOT ar.is_cancelled;

  SELECT COALESCE(SUM(grand_total), 0) INTO v_cn
  FROM public.credit_notes
  WHERE original_invoice_id = p_invoice_id AND status = 'issued';

  SELECT COALESCE(SUM(grand_total), 0) INTO v_dn
  FROM public.debit_notes
  WHERE original_invoice_id = p_invoice_id AND status = 'issued';

  v_net_payable := GREATEST(0, v_inv.grand_total + v_dn - v_cn);
  v_outstanding := GREATEST(0, v_net_payable - v_paid - v_adv);

  IF v_inv.status = 'draft' THEN
    v_new_status := 'draft';
  ELSIF v_outstanding <= 0.009 THEN
    v_new_status := 'paid';
  ELSIF (v_paid + v_adv) > 0 THEN
    v_new_status := 'partially_paid';
  ELSIF v_inv.due_date IS NOT NULL AND v_inv.due_date < CURRENT_DATE THEN
    v_new_status := 'overdue';
  ELSE
    v_new_status := 'issued';
  END IF;

  UPDATE public.invoices
  SET amount_paid = v_paid,
      advance_adjusted = v_adv,
      credit_note_total = v_cn,
      debit_note_total = v_dn,
      outstanding_amount = v_outstanding,
      status = v_new_status
  WHERE id = p_invoice_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- RPC: Issue Invoice (snapshot company + client, transition to issued, log GST)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.issue_invoice(p_invoice_id uuid)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
  v_client record;
  v_company record;
  v_item_count integer;
BEGIN
  IF NOT public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]) THEN
    RAISE EXCEPTION 'Permission denied: cannot issue invoices';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
  IF v_inv.status <> 'draft' THEN RAISE EXCEPTION 'Only draft invoices can be issued'; END IF;

  SELECT count(*) INTO v_item_count FROM public.invoice_items WHERE invoice_id = p_invoice_id;
  IF v_item_count = 0 THEN RAISE EXCEPTION 'Cannot issue invoice with no line items'; END IF;

  SELECT * INTO v_client FROM public.clients WHERE id = v_inv.client_id;
  SELECT * INTO v_company FROM public.company_settings LIMIT 1;

  UPDATE public.invoices
  SET status = 'issued',
      issued_at = now(),
      issued_by = auth.uid(),
      outstanding_amount = GREATEST(0, grand_total - amount_paid - advance_adjusted),
      company_snapshot = to_jsonb(v_company),
      client_snapshot = to_jsonb(v_client)
  WHERE id = p_invoice_id
  RETURNING * INTO v_inv;

  -- Post to unified GST ledger
  INSERT INTO public.gst_transactions (
    financial_year, transaction_date, direction, source_table, source_id,
    document_number, party_name, party_gstin, place_of_supply_code, supply_nature,
    is_reverse_charge, taxable_value, cgst_amount, sgst_amount, igst_amount, total_tax, gross_value
  ) VALUES (
    v_inv.financial_year, v_inv.invoice_date, 'outward', 'invoices', v_inv.id,
    v_inv.invoice_number, COALESCE(v_client.business_name, v_client.client_name), v_client.gstin,
    v_inv.place_of_supply_code, v_inv.supply_nature, v_inv.is_reverse_charge,
    v_inv.taxable_total, v_inv.cgst_total, v_inv.sgst_total, v_inv.igst_total,
    (v_inv.cgst_total + v_inv.sgst_total + v_inv.igst_total), v_inv.grand_total
  ) ON CONFLICT (source_table, source_id, direction) DO NOTHING;

  PERFORM public.recalculate_invoice_balance(p_invoice_id);
  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id;

  PERFORM public.write_audit_log('ISSUE_INVOICE', 'invoices', v_inv.id, v_inv.invoice_number, NULL, to_jsonb(v_inv));
  RETURN v_inv;
END;
$$;

-- -----------------------------------------------------------------------------
-- RPC: Cancel Invoice (retains record & removes GST ledger effect via reversal)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_invoice(p_invoice_id uuid, p_reason text)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
BEGIN
  IF NOT public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]) THEN
    RAISE EXCEPTION 'Permission denied: only admin or accountant can cancel invoices';
  END IF;
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Cancellation reason is mandatory';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
  IF v_inv.status = 'cancelled' THEN RAISE EXCEPTION 'Invoice already cancelled'; END IF;
  IF v_inv.amount_paid > 0 OR v_inv.advance_adjusted > 0 THEN
    RAISE EXCEPTION 'Cannot cancel invoice with active payments or advance adjustments. Issue a Credit Note instead.';
  END IF;

  UPDATE public.invoices
  SET status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = auth.uid(),
      cancellation_reason = btrim(p_reason),
      outstanding_amount = 0
  WHERE id = p_invoice_id
  RETURNING * INTO v_inv;

  DELETE FROM public.gst_transactions WHERE source_table = 'invoices' AND source_id = p_invoice_id;
  PERFORM public.write_audit_log('CANCEL_INVOICE', 'invoices', v_inv.id, v_inv.invoice_number, NULL, jsonb_build_object('reason', p_reason));
  RETURN v_inv;
END;
$$;

-- -----------------------------------------------------------------------------
-- RPC: Record Payment & Allocations Transaction-Safely
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_payment_tx(
  p_financial_year text,
  p_payment_date date,
  p_client_id uuid,
  p_amount numeric,
  p_payment_method payment_method,
  p_transaction_id text DEFAULT '',
  p_bank_details text DEFAULT '',
  p_reference text DEFAULT '',
  p_notes text DEFAULT '',
  p_idempotency_key text DEFAULT NULL,
  p_allocations jsonb DEFAULT '[]'::jsonb -- [{invoice_id, amount}]
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_receipt_no text;
  v_payment public.payments%ROWTYPE;
  v_client record;
  v_alloc jsonb;
  v_inv_id uuid;
  v_alloc_amt numeric(15,2);
  v_alloc_total numeric(15,2) := 0;
  v_inv public.invoices%ROWTYPE;
BEGIN
  IF NOT public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]) THEN
    RAISE EXCEPTION 'Permission denied: cannot record payments';
  END IF;

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) <> '' THEN
    SELECT * INTO v_payment FROM public.payments WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN RETURN v_payment; END IF;
  END IF;

  SELECT * INTO v_client FROM public.clients WHERE id = p_client_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Client not found'; END IF;

  -- Validate allocations total
  FOR v_alloc IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) LOOP
    v_alloc_amt := (v_alloc->>'amount')::numeric;
    IF v_alloc_amt <= 0 THEN
      RAISE EXCEPTION 'Allocation amount must be positive';
    END IF;
    v_alloc_total := v_alloc_total + v_alloc_amt;
  END LOOP;

  IF v_alloc_total > p_amount THEN
    RAISE EXCEPTION 'Total allocated amount (%) exceeds payment amount (%)', v_alloc_total, p_amount;
  END IF;

  v_receipt_no := public.next_document_number('payment_receipt', p_financial_year);

  INSERT INTO public.payments (
    receipt_number, financial_year, payment_date, client_id, client_snapshot,
    amount, allocated_amount, unallocated_amount, payment_method, transaction_id,
    bank_details, reference, notes, idempotency_key, created_by
  ) VALUES (
    v_receipt_no, p_financial_year, p_payment_date, p_client_id, to_jsonb(v_client),
    p_amount, v_alloc_total, (p_amount - v_alloc_total), p_payment_method, NULLIF(btrim(p_transaction_id), ''),
    p_bank_details, p_reference, p_notes, NULLIF(btrim(p_idempotency_key), ''), auth.uid()
  ) RETURNING * INTO v_payment;

  -- Apply allocations atomically
  FOR v_alloc IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) LOOP
    v_inv_id := (v_alloc->>'invoice_id')::uuid;
    v_alloc_amt := (v_alloc->>'amount')::numeric;
    SELECT * INTO v_inv FROM public.invoices WHERE id = v_inv_id FOR UPDATE;
    IF NOT FOUND OR v_inv.client_id <> p_client_id THEN
      RAISE EXCEPTION 'Invalid invoice % for this client', v_inv_id;
    END IF;
    IF v_inv.status IN ('draft','cancelled') THEN
      RAISE EXCEPTION 'Cannot allocate payment to draft or cancelled invoice %', v_inv.invoice_number;
    END IF;
    IF v_alloc_amt > v_inv.outstanding_amount + 0.01 THEN
      RAISE EXCEPTION 'Allocation (%) exceeds outstanding amount (%) for invoice %', v_alloc_amt, v_inv.outstanding_amount, v_inv.invoice_number;
    END IF;

    INSERT INTO public.payment_allocations (payment_id, invoice_id, amount)
    VALUES (v_payment.id, v_inv_id, v_alloc_amt);

    PERFORM public.recalculate_invoice_balance(v_inv_id);
  END LOOP;

  PERFORM public.write_audit_log('RECORD_PAYMENT', 'payments', v_payment.id, v_payment.receipt_number, NULL, to_jsonb(v_payment));
  RETURN v_payment;
END;
$$;

-- -----------------------------------------------------------------------------
-- RPC: Allocate Advance Receipt against Invoice (GST Advance Adjustment)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.allocate_advance_to_invoice(
  p_advance_id uuid,
  p_invoice_id uuid,
  p_amount numeric,
  p_allocation_date date DEFAULT CURRENT_DATE,
  p_notes text DEFAULT ''
)
RETURNS public.advance_allocations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_adv public.advance_receipts%ROWTYPE;
  v_inv public.invoices%ROWTYPE;
  v_ratio numeric;
  v_taxable numeric(15,2);
  v_cgst numeric(15,2);
  v_sgst numeric(15,2);
  v_igst numeric(15,2);
  v_alloc public.advance_allocations%ROWTYPE;
BEGIN
  IF NOT public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]) THEN
    RAISE EXCEPTION 'Permission denied: cannot allocate advances';
  END IF;
  IF p_amount <= 0 THEN RAISE EXCEPTION 'Allocation amount must be positive'; END IF;

  SELECT * INTO v_adv FROM public.advance_receipts WHERE id = p_advance_id FOR UPDATE;
  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND OR v_adv.id IS NULL THEN RAISE EXCEPTION 'Advance receipt or invoice not found'; END IF;
  IF v_adv.is_cancelled THEN RAISE EXCEPTION 'Cannot allocate cancelled advance receipt'; END IF;
  IF v_adv.client_id <> v_inv.client_id THEN RAISE EXCEPTION 'Client mismatch between advance and invoice'; END IF;
  IF v_inv.status IN ('draft','cancelled') THEN RAISE EXCEPTION 'Cannot adjust advance against draft/cancelled invoice'; END IF;
  IF p_amount > v_adv.unadjusted_amount + 0.01 THEN
    RAISE EXCEPTION 'Amount exceeds unadjusted advance balance (%)', v_adv.unadjusted_amount;
  END IF;
  IF p_amount > v_inv.outstanding_amount + 0.01 THEN
    RAISE EXCEPTION 'Amount exceeds invoice outstanding amount (%)', v_inv.outstanding_amount;
  END IF;

  v_ratio := p_amount / v_adv.gross_amount;
  v_taxable := round(v_adv.taxable_value * v_ratio, 2);
  v_cgst := round(v_adv.cgst_amount * v_ratio, 2);
  v_sgst := round(v_adv.sgst_amount * v_ratio, 2);
  v_igst := round(v_adv.igst_amount * v_ratio, 2);

  INSERT INTO public.advance_allocations (
    advance_receipt_id, invoice_id, allocation_date, amount,
    taxable_adjusted, cgst_adjusted, sgst_adjusted, igst_adjusted, notes, created_by
  ) VALUES (
    p_advance_id, p_invoice_id, p_allocation_date, p_amount,
    v_taxable, v_cgst, v_sgst, v_igst, p_notes, auth.uid()
  ) RETURNING * INTO v_alloc;

  UPDATE public.advance_receipts
  SET adjusted_amount = adjusted_amount + p_amount,
      unadjusted_amount = GREATEST(0, unadjusted_amount - p_amount)
  WHERE id = p_advance_id;

  IF v_adv.is_gst_applicable THEN
    INSERT INTO public.gst_transactions (
      financial_year, transaction_date, direction, source_table, source_id,
      document_number, party_name, place_of_supply_code, supply_nature,
      taxable_value, cgst_amount, sgst_amount, igst_amount, total_tax, gross_value
    ) VALUES (
      v_inv.financial_year, p_allocation_date, 'advance_adjustment', 'advance_allocations', v_alloc.id,
      v_adv.voucher_number || ' → ' || v_inv.invoice_number,
      COALESCE(v_adv.client_snapshot->>'business_name', v_adv.client_snapshot->>'client_name', ''),
      v_adv.place_of_supply_code, v_adv.supply_nature,
      -v_taxable, -v_cgst, -v_sgst, -v_igst, -(v_cgst + v_sgst + v_igst), -p_amount
    );
  END IF;

  PERFORM public.recalculate_invoice_balance(p_invoice_id);
  PERFORM public.write_audit_log('ALLOCATE_ADVANCE', 'advance_allocations', v_alloc.id, v_adv.voucher_number, NULL, to_jsonb(v_alloc));
  RETURN v_alloc;
END;
$$;
