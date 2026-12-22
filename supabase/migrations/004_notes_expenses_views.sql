-- =============================================================================
-- SSV – GST Billing & Business Management Software
-- Migration 004: Credit/Debit Note RPCs, Advance/Expense GST Ledger Triggers
-- =============================================================================

-- -----------------------------------------------------------------------------
-- RPC: Issue Credit Note (immutable after issue, updates invoice & GST ledger)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.issue_credit_note(p_credit_note_id uuid)
RETURNS public.credit_notes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cn public.credit_notes%ROWTYPE;
  v_client record;
BEGIN
  IF NOT public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]) THEN
    RAISE EXCEPTION 'Permission denied: only admin or accountant can issue credit notes';
  END IF;

  SELECT * INTO v_cn FROM public.credit_notes WHERE id = p_credit_note_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Credit note not found'; END IF;
  IF v_cn.status <> 'draft' THEN RAISE EXCEPTION 'Only draft credit notes can be issued'; END IF;

  SELECT * INTO v_client FROM public.clients WHERE id = v_cn.client_id;

  UPDATE public.credit_notes
  SET status = 'issued',
      issued_at = now(),
      issued_by = auth.uid(),
      client_snapshot = to_jsonb(v_client)
  WHERE id = p_credit_note_id
  RETURNING * INTO v_cn;

  -- Only statutory GST credit notes impact GST statutory ledger
  IF v_cn.classification = 'gst_statutory' THEN
    INSERT INTO public.gst_transactions (
      financial_year, transaction_date, direction, source_table, source_id,
      document_number, party_name, party_gstin, place_of_supply_code, supply_nature,
      taxable_value, cgst_amount, sgst_amount, igst_amount, total_tax, gross_value,
      metadata
    ) VALUES (
      v_cn.financial_year, v_cn.note_date, 'credit_note', 'credit_notes', v_cn.id,
      v_cn.note_number, COALESCE(v_client.business_name, v_client.client_name), v_client.gstin,
      v_cn.place_of_supply_code, v_cn.supply_nature,
      -v_cn.taxable_total, -v_cn.cgst_total, -v_cn.sgst_total, -v_cn.igst_total,
      -(v_cn.cgst_total + v_cn.sgst_total + v_cn.igst_total), -v_cn.grand_total,
      jsonb_build_object('original_invoice_number', v_cn.original_invoice_number, 'reason', v_cn.reason)
    ) ON CONFLICT (source_table, source_id, direction) DO NOTHING;
  END IF;

  IF v_cn.original_invoice_id IS NOT NULL THEN
    PERFORM public.recalculate_invoice_balance(v_cn.original_invoice_id);
  END IF;

  PERFORM public.write_audit_log('ISSUE_CREDIT_NOTE', 'credit_notes', v_cn.id, v_cn.note_number, NULL, to_jsonb(v_cn));
  RETURN v_cn;
END;
$$;

-- -----------------------------------------------------------------------------
-- RPC: Issue Debit Note
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.issue_debit_note(p_debit_note_id uuid)
RETURNS public.debit_notes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dn public.debit_notes%ROWTYPE;
  v_client record;
BEGIN
  IF NOT public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]) THEN
    RAISE EXCEPTION 'Permission denied: only admin or accountant can issue debit notes';
  END IF;

  SELECT * INTO v_dn FROM public.debit_notes WHERE id = p_debit_note_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Debit note not found'; END IF;
  IF v_dn.status <> 'draft' THEN RAISE EXCEPTION 'Only draft debit notes can be issued'; END IF;

  SELECT * INTO v_client FROM public.clients WHERE id = v_dn.client_id;

  UPDATE public.debit_notes
  SET status = 'issued',
      issued_at = now(),
      issued_by = auth.uid(),
      client_snapshot = to_jsonb(v_client)
  WHERE id = p_debit_note_id
  RETURNING * INTO v_dn;

  IF v_dn.classification = 'gst_statutory' THEN
    INSERT INTO public.gst_transactions (
      financial_year, transaction_date, direction, source_table, source_id,
      document_number, party_name, party_gstin, place_of_supply_code, supply_nature,
      taxable_value, cgst_amount, sgst_amount, igst_amount, total_tax, gross_value,
      metadata
    ) VALUES (
      v_dn.financial_year, v_dn.note_date, 'debit_note', 'debit_notes', v_dn.id,
      v_dn.note_number, COALESCE(v_client.business_name, v_client.client_name), v_client.gstin,
      v_dn.place_of_supply_code, v_dn.supply_nature,
      v_dn.taxable_total, v_dn.cgst_total, v_dn.sgst_total, v_dn.igst_total,
      (v_dn.cgst_total + v_dn.sgst_total + v_dn.igst_total), v_dn.grand_total,
      jsonb_build_object('original_invoice_number', v_dn.original_invoice_number, 'reason', v_dn.reason)
    ) ON CONFLICT (source_table, source_id, direction) DO NOTHING;
  END IF;

  IF v_dn.original_invoice_id IS NOT NULL THEN
    PERFORM public.recalculate_invoice_balance(v_dn.original_invoice_id);
  END IF;

  PERFORM public.write_audit_log('ISSUE_DEBIT_NOTE', 'debit_notes', v_dn.id, v_dn.note_number, NULL, to_jsonb(v_dn));
  RETURN v_dn;
END;
$$;

-- -----------------------------------------------------------------------------
-- Trigger: Sync Expenses into gst_transactions for Input GST / ITC tracking
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_expense_to_gst_ledger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.gst_transactions WHERE source_table = 'expenses' AND source_id = OLD.id;
    RETURN OLD;
  END IF;

  DELETE FROM public.gst_transactions WHERE source_table = 'expenses' AND source_id = NEW.id;
  IF NEW.itc_classification <> 'non_gst' THEN
    INSERT INTO public.gst_transactions (
      financial_year, transaction_date, direction, source_table, source_id,
      document_number, party_name, party_gstin, is_reverse_charge, itc_classification,
      taxable_value, cgst_amount, sgst_amount, igst_amount, total_tax, gross_value
    ) VALUES (
      NEW.financial_year, NEW.invoice_date, 'input', 'expenses', NEW.id,
      COALESCE(NULLIF(NEW.invoice_number, ''), 'EXP-' || left(NEW.id::text, 8)),
      NEW.vendor_name, NEW.vendor_gstin, NEW.is_reverse_charge, NEW.itc_classification,
      NEW.taxable_amount, NEW.cgst_amount, NEW.sgst_amount, NEW.igst_amount,
      (NEW.cgst_amount + NEW.sgst_amount + NEW.igst_amount), NEW.total_amount
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expenses_gst_sync ON public.expenses;
CREATE TRIGGER trg_expenses_gst_sync
  AFTER INSERT OR UPDATE OR DELETE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.sync_expense_to_gst_ledger();

-- -----------------------------------------------------------------------------
-- Trigger: Sync Advance Receipts into gst_transactions
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_advance_to_gst_ledger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.gst_transactions
  WHERE source_table = 'advance_receipts' AND source_id = NEW.id AND direction = 'advance';

  IF NOT NEW.is_cancelled AND NEW.is_gst_applicable THEN
    INSERT INTO public.gst_transactions (
      financial_year, transaction_date, direction, source_table, source_id,
      document_number, party_name, party_gstin, place_of_supply_code, supply_nature,
      taxable_value, cgst_amount, sgst_amount, igst_amount, total_tax, gross_value
    ) VALUES (
      NEW.financial_year, NEW.receipt_date, 'advance', 'advance_receipts', NEW.id,
      NEW.voucher_number,
      COALESCE(NEW.client_snapshot->>'business_name', NEW.client_snapshot->>'client_name', ''),
      NEW.client_snapshot->>'gstin',
      NEW.place_of_supply_code, NEW.supply_nature,
      NEW.taxable_value, NEW.cgst_amount, NEW.sgst_amount, NEW.igst_amount,
      (NEW.cgst_amount + NEW.sgst_amount + NEW.igst_amount), NEW.gross_amount
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_advance_gst_sync ON public.advance_receipts;
CREATE TRIGGER trg_advance_gst_sync
  AFTER INSERT OR UPDATE ON public.advance_receipts
  FOR EACH ROW EXECUTE FUNCTION public.sync_advance_to_gst_ledger();

-- -----------------------------------------------------------------------------
-- RPC: Convert Quotation -> Draft Invoice (preserves all line items & details)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.convert_quotation_to_invoice(
  p_quotation_id uuid,
  p_financial_year text,
  p_invoice_date date DEFAULT CURRENT_DATE,
  p_due_date date DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_q public.quotations%ROWTYPE;
  v_inv public.invoices%ROWTYPE;
  v_inv_no text;
  v_client record;
  v_company record;
  v_history jsonb;
BEGIN
  IF NOT public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quotation not found'; END IF;
  IF v_q.status = 'converted' AND v_q.converted_invoice_id IS NOT NULL THEN
    SELECT * INTO v_inv FROM public.invoices WHERE id = v_q.converted_invoice_id;
    RETURN v_inv;
  END IF;

  SELECT * INTO v_client FROM public.clients WHERE id = v_q.client_id;
  SELECT * INTO v_company FROM public.company_settings LIMIT 1;

  v_inv_no := public.next_document_number('tax_invoice', p_financial_year);

  INSERT INTO public.invoices (
    invoice_number, doc_type, financial_year, invoice_date, due_date,
    client_id, quotation_id, project_name, company_snapshot, client_snapshot,
    supplier_state, supplier_state_code, place_of_supply, place_of_supply_code,
    supply_nature, subtotal, discount_total, taxable_total,
    cgst_total, sgst_total, igst_total, round_off, grand_total, outstanding_amount,
    status, payment_terms, terms_conditions, notes, created_by
  ) VALUES (
    v_inv_no, 'tax_invoice', p_financial_year, p_invoice_date, COALESCE(p_due_date, p_invoice_date + 15),
    v_q.client_id, v_q.id, v_q.project_name, to_jsonb(v_company), to_jsonb(v_client),
    COALESCE(v_company.state, 'Telangana'), COALESCE(v_company.state_code, '36'),
    v_q.place_of_supply, v_q.place_of_supply_code, v_q.supply_nature,
    v_q.subtotal, v_q.discount_total, v_q.taxable_total,
    v_q.cgst_total, v_q.sgst_total, v_q.igst_total, v_q.round_off, v_q.grand_total,
    v_q.grand_total, 'draft',
    COALESCE(v_company.default_payment_terms, 'Net 15 days'),
    v_q.terms_conditions, v_q.notes, auth.uid()
  ) RETURNING * INTO v_inv;

  INSERT INTO public.invoice_items (
    invoice_id, sort_order, service_name, description, sac_code, quantity, unit, rate,
    discount_percent, discount_amount, taxable_value, gst_rate,
    cgst_rate, cgst_amount, sgst_rate, sgst_amount, igst_rate, igst_amount, line_total
  )
  SELECT
    v_inv.id, sort_order, service_name, description, sac_code, quantity, unit, rate,
    discount_percent, discount_amount, taxable_value, gst_rate,
    cgst_rate, cgst_amount, sgst_rate, sgst_amount, igst_rate, igst_amount, line_total
  FROM public.quotation_items
  WHERE quotation_id = v_q.id
  ORDER BY sort_order;

  v_history := COALESCE(v_q.status_history, '[]'::jsonb) || jsonb_build_object(
    'status', 'converted',
    'at', now(),
    'by', auth.uid(),
    'invoice_number', v_inv_no
  );

  UPDATE public.quotations
  SET status = 'converted',
      converted_invoice_id = v_inv.id,
      status_history = v_history
  WHERE id = v_q.id;

  PERFORM public.write_audit_log('CONVERT_QUOTATION', 'quotations', v_q.id, v_q.quotation_number, NULL, jsonb_build_object('invoice_number', v_inv_no));
  RETURN v_inv;
END;
$$;

-- Lock down EXECUTE permissions on privileged SECURITY DEFINER RPCs
REVOKE EXECUTE ON FUNCTION public.issue_credit_note(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.issue_debit_note(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.convert_quotation_to_invoice(uuid, text, date, date) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.issue_credit_note(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.issue_debit_note(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.convert_quotation_to_invoice(uuid, text, date, date) TO authenticated;
