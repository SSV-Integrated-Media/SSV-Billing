-- =============================================================================
-- SSV – GST Billing & Business Management Software
-- Migration 003: Row Level Security (RLS), Grants & Storage Bucket Policies
-- =============================================================================

-- Ensure schema/table access for authenticated users (all guarded by RLS)
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Revoke anon access to business tables
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

-- Enable RLS on ALL 28 tables
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proforma_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proforma_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advance_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advance_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_note_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debit_note_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sac_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- Company Settings, GST Rates, SAC Codes
-- -----------------------------------------------------------------------------
CREATE POLICY "company_settings_read" ON public.company_settings FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "company_settings_insert" ON public.company_settings FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin']::app_role[]));
CREATE POLICY "company_settings_update" ON public.company_settings FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin']::app_role[]));
CREATE POLICY "company_settings_delete" ON public.company_settings FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

CREATE POLICY "gst_rates_read" ON public.gst_rates FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "gst_rates_insert" ON public.gst_rates FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "gst_rates_update" ON public.gst_rates FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "gst_rates_delete" ON public.gst_rates FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

CREATE POLICY "sac_codes_read" ON public.sac_codes FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "sac_codes_insert" ON public.sac_codes FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "sac_codes_update" ON public.sac_codes FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "sac_codes_delete" ON public.sac_codes FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

-- -----------------------------------------------------------------------------
-- Profiles & User Roles
-- -----------------------------------------------------------------------------
CREATE POLICY "profiles_read" ON public.profiles FOR SELECT TO authenticated
  USING (public.is_active_member() OR id = (select auth.uid()));
CREATE POLICY "profiles_self_update" ON public.profiles FOR UPDATE TO authenticated
  USING (id = (select auth.uid()))
  WITH CHECK (id = (select auth.uid()));
CREATE POLICY "profiles_admin_insert" ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin']::app_role[]));
CREATE POLICY "profiles_admin_update" ON public.profiles FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin']::app_role[]));
CREATE POLICY "profiles_admin_delete" ON public.profiles FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

CREATE POLICY "user_roles_read" ON public.user_roles FOR SELECT TO authenticated
  USING (public.is_active_member() OR user_id = (select auth.uid()));
CREATE POLICY "user_roles_super_admin_insert" ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin']::app_role[]));
CREATE POLICY "user_roles_super_admin_update" ON public.user_roles FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin']::app_role[]));
CREATE POLICY "user_roles_super_admin_delete" ON public.user_roles FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin']::app_role[]));

-- -----------------------------------------------------------------------------
-- Clients & Addresses
-- -----------------------------------------------------------------------------
CREATE POLICY "clients_read" ON public.clients FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "clients_insert" ON public.clients FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "clients_update" ON public.clients FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "clients_delete" ON public.clients FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

CREATE POLICY "client_addresses_read" ON public.client_addresses FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "client_addresses_write" ON public.client_addresses FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "client_addresses_update" ON public.client_addresses FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "client_addresses_delete" ON public.client_addresses FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));

-- Vendors
CREATE POLICY "vendors_read" ON public.vendors FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "vendors_insert" ON public.vendors FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "vendors_update" ON public.vendors FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "vendors_delete" ON public.vendors FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

-- Quotations & Items
CREATE POLICY "quotations_read" ON public.quotations FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "quotations_insert" ON public.quotations FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "quotations_update" ON public.quotations FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "quotations_delete" ON public.quotations FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

CREATE POLICY "quotation_items_read" ON public.quotation_items FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "quotation_items_insert" ON public.quotation_items FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "quotation_items_update" ON public.quotation_items FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "quotation_items_delete" ON public.quotation_items FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));

-- Proforma Invoices & Items
CREATE POLICY "proforma_read" ON public.proforma_invoices FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "proforma_insert" ON public.proforma_invoices FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "proforma_update" ON public.proforma_invoices FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "proforma_delete" ON public.proforma_invoices FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

CREATE POLICY "proforma_items_read" ON public.proforma_invoice_items FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "proforma_items_insert" ON public.proforma_invoice_items FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "proforma_items_update" ON public.proforma_invoice_items FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "proforma_items_delete" ON public.proforma_invoice_items FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));

-- Invoices & Items (immutability additionally enforced by trigger)
CREATE POLICY "invoices_read" ON public.invoices FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "invoices_insert" ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "invoices_update" ON public.invoices FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "invoices_delete" ON public.invoices FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

CREATE POLICY "invoice_items_read" ON public.invoice_items FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "invoice_items_insert" ON public.invoice_items FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "invoice_items_update" ON public.invoice_items FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "invoice_items_delete" ON public.invoice_items FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));

-- Advances & Allocations
CREATE POLICY "advance_receipts_read" ON public.advance_receipts FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "advance_receipts_insert" ON public.advance_receipts FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "advance_receipts_update" ON public.advance_receipts FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "advance_receipts_delete" ON public.advance_receipts FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

CREATE POLICY "advance_allocations_read" ON public.advance_allocations FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "advance_allocations_insert" ON public.advance_allocations FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "advance_allocations_update" ON public.advance_allocations FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "advance_allocations_delete" ON public.advance_allocations FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

-- Payments & Allocations
CREATE POLICY "payments_read" ON public.payments FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "payments_insert" ON public.payments FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "payments_update" ON public.payments FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "payments_delete" ON public.payments FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

CREATE POLICY "payment_allocations_read" ON public.payment_allocations FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "payment_allocations_insert" ON public.payment_allocations FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "payment_allocations_update" ON public.payment_allocations FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "payment_allocations_delete" ON public.payment_allocations FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

-- Expenses & Items
CREATE POLICY "expenses_read" ON public.expenses FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "expenses_insert" ON public.expenses FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "expenses_update" ON public.expenses FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "expenses_delete" ON public.expenses FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

CREATE POLICY "expense_items_read" ON public.expense_items FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "expense_items_insert" ON public.expense_items FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "expense_items_update" ON public.expense_items FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "expense_items_delete" ON public.expense_items FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

-- Credit Notes & Debit Notes
CREATE POLICY "credit_notes_read" ON public.credit_notes FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "credit_notes_insert" ON public.credit_notes FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "credit_notes_update" ON public.credit_notes FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "credit_notes_delete" ON public.credit_notes FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

CREATE POLICY "credit_note_items_read" ON public.credit_note_items FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "credit_note_items_insert" ON public.credit_note_items FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "credit_note_items_update" ON public.credit_note_items FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "credit_note_items_delete" ON public.credit_note_items FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

CREATE POLICY "debit_notes_read" ON public.debit_notes FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "debit_notes_insert" ON public.debit_notes FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "debit_notes_update" ON public.debit_notes FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "debit_notes_delete" ON public.debit_notes FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

CREATE POLICY "debit_note_items_read" ON public.debit_note_items FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "debit_note_items_insert" ON public.debit_note_items FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "debit_note_items_update" ON public.debit_note_items FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "debit_note_items_delete" ON public.debit_note_items FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

-- GST Transactions & Document Sequences
CREATE POLICY "gst_transactions_read" ON public.gst_transactions FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "gst_transactions_insert" ON public.gst_transactions FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "gst_transactions_update" ON public.gst_transactions FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));
CREATE POLICY "gst_transactions_delete" ON public.gst_transactions FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

CREATE POLICY "document_sequences_read" ON public.document_sequences FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "document_sequences_insert" ON public.document_sequences FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin']::app_role[]));
CREATE POLICY "document_sequences_update" ON public.document_sequences FOR UPDATE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]))
  WITH CHECK (public.has_role(ARRAY['super_admin','admin']::app_role[]));
CREATE POLICY "document_sequences_delete" ON public.document_sequences FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

-- Audit Logs (read only for admin/accountant; insert via SECURITY DEFINER function)
CREATE POLICY "audit_logs_read" ON public.audit_logs FOR SELECT TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin','accountant']::app_role[]));

-- Attachments
CREATE POLICY "attachments_read" ON public.attachments FOR SELECT TO authenticated
  USING (public.is_active_member());
CREATE POLICY "attachments_insert" ON public.attachments FOR INSERT TO authenticated
  WITH CHECK (public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[]));
CREATE POLICY "attachments_delete" ON public.attachments FOR DELETE TO authenticated
  USING (public.has_role(ARRAY['super_admin','admin']::app_role[]));

-- -----------------------------------------------------------------------------
-- Lock down EXECUTE permissions on privileged SECURITY DEFINER RPCs
-- -----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.next_document_number(document_type, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.issue_invoice(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cancel_invoice(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.record_payment_tx(text, date, uuid, numeric, payment_method, text, text, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.allocate_advance_to_invoice(uuid, uuid, numeric, date, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.recalculate_invoice_balance(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.write_audit_log(text, text, uuid, text, jsonb, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.next_document_number(document_type, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.issue_invoice(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_invoice(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_payment_tx(text, date, uuid, numeric, payment_method, text, text, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_advance_to_invoice(uuid, uuid, numeric, date, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- Storage Bucket (private bucket 'ssv-documents' for invoices, expenses, logos)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('ssv-documents', 'ssv-documents', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "ssv_docs_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'ssv-documents' AND public.is_active_member());

CREATE POLICY "ssv_docs_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'ssv-documents'
    AND public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[])
  );

CREATE POLICY "ssv_docs_update" ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'ssv-documents'
    AND public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[])
  )
  WITH CHECK (
    bucket_id = 'ssv-documents'
    AND public.has_role(ARRAY['super_admin','admin','accountant','billing_staff']::app_role[])
  );

CREATE POLICY "ssv_docs_delete" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'ssv-documents'
    AND public.has_role(ARRAY['super_admin','admin']::app_role[])
  );
