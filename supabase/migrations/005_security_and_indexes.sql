-- =============================================================================
-- Migration 005: Security Hardening, Single UPDATE Policy & FK Indexes
-- =============================================================================

-- 1. Revoke PUBLIC/anon EXECUTE on trigger & internal helper functions
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_expense_to_gst_ledger() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_advance_to_gst_ledger() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.recalculate_invoice_balance(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.write_audit_log(text, text, uuid, text, jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- RLS helpers needed by authenticated policy evaluation only
REVOKE EXECUTE ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_role(app_role[]) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_active_member() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(app_role[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_member() TO authenticated;

-- 2. Consolidate multiple permissive UPDATE policies on public.profiles
DROP POLICY IF EXISTS "profiles_self_update" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_update" ON public.profiles;
CREATE POLICY "profiles_update" ON public.profiles FOR UPDATE TO authenticated
  USING (id = (select auth.uid()) OR public.has_role(ARRAY['super_admin','admin']::app_role[]))
  WITH CHECK (id = (select auth.uid()) OR public.has_role(ARRAY['super_admin','admin']::app_role[]));

-- 3. Add covering indexes on frequently queried foreign keys
CREATE INDEX IF NOT EXISTS idx_credit_note_items_cn_id ON public.credit_note_items(credit_note_id);
CREATE INDEX IF NOT EXISTS idx_debit_note_items_dn_id ON public.debit_note_items(debit_note_id);
CREATE INDEX IF NOT EXISTS idx_expense_items_expense_id ON public.expense_items(expense_id);
CREATE INDEX IF NOT EXISTS idx_expenses_vendor_id ON public.expenses(vendor_id);
CREATE INDEX IF NOT EXISTS idx_invoices_quotation_id ON public.invoices(quotation_id);
CREATE INDEX IF NOT EXISTS idx_invoices_proforma_id ON public.invoices(proforma_id);
CREATE INDEX IF NOT EXISTS idx_proforma_quotation_id ON public.proforma_invoices(quotation_id);
CREATE INDEX IF NOT EXISTS idx_advance_quotation_id ON public.advance_receipts(quotation_id);
