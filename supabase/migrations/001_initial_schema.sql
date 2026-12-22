-- =============================================================================
-- SSV – GST Billing & Business Management Software
-- Migration 001: Core Schema (All 28 tables + indexes + constraints)
-- Company: Sai Shree Visionary Integrated Media (SSV)
-- Currency: INR (NUMERIC(15,2) / NUMERIC(15,4) for safe decimal precision)
-- Financial Year: Indian FY (1 April – 31 March), e.g., '2026-27'
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- -----------------------------------------------------------------------------
-- ENUMS
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE app_role AS ENUM (
    'super_admin',
    'admin',
    'accountant',
    'billing_staff',
    'read_only_staff'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE client_type AS ENUM ('individual', 'business');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE quotation_status AS ENUM (
    'draft', 'sent', 'viewed', 'accepted', 'rejected', 'expired', 'converted'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE proforma_status AS ENUM (
    'draft', 'sent', 'accepted', 'converted', 'cancelled', 'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE invoice_doc_type AS ENUM ('tax_invoice', 'bill_of_supply');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE invoice_status AS ENUM (
    'draft', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE supply_nature AS ENUM (
    'intra_state',
    'inter_state',
    'export_with_payment',
    'export_without_payment',
    'sez_with_payment',
    'sez_without_payment',
    'exempt',
    'nil_rated',
    'non_gst'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payment_method AS ENUM (
    'upi', 'bank_transfer', 'neft', 'rtgs', 'imps', 'cash', 'cheque', 'other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE itc_classification AS ENUM (
    'eligible', 'ineligible', 'pending_reconciliation', 'non_gst'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE note_classification AS ENUM (
    'gst_statutory', 'commercial'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE document_type AS ENUM (
    'tax_invoice',
    'bill_of_supply',
    'quotation',
    'proforma_invoice',
    'advance_receipt',
    'payment_receipt',
    'credit_note',
    'debit_note'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------------------
-- 1. company_settings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.company_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL DEFAULT 'Sai Shree Visionary Integrated Media',
  trade_name text NOT NULL DEFAULT 'SSV',
  business_type text NOT NULL DEFAULT 'Proprietorship',
  gstin text,
  pan text,
  address text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'Telangana',
  state_code char(2) NOT NULL DEFAULT '36',
  pincode text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  website text DEFAULT '',
  logo_url text DEFAULT '',
  signature_url text DEFAULT '',
  bank_name text DEFAULT '',
  account_holder text DEFAULT 'Sai Shree Visionary Integrated Media',
  account_number text DEFAULT '',
  ifsc_code text DEFAULT '',
  branch text DEFAULT '',
  upi_id text DEFAULT '',
  default_fy text NOT NULL DEFAULT '2026-27',
  default_payment_terms text DEFAULT 'Payment due within 15 days of invoice date.',
  default_terms_conditions text DEFAULT '1. Subject to local jurisdiction.\n2. Interest @18% p.a. applicable on delayed payments.\n3. This is a computer-generated invoice.',
  invoice_footer text DEFAULT 'Thank you for your business!',
  default_sac_code text DEFAULT '998314',
  default_gst_rate numeric(5,2) NOT NULL DEFAULT 18.00,
  composition_scheme boolean NOT NULL DEFAULT false,
  enable_round_off boolean NOT NULL DEFAULT true,
  prefix_invoice text NOT NULL DEFAULT 'SSV/INV',
  prefix_bill_of_supply text NOT NULL DEFAULT 'SSV/BOS',
  prefix_quotation text NOT NULL DEFAULT 'SSV/QTN',
  prefix_proforma text NOT NULL DEFAULT 'SSV/PRO',
  prefix_advance text NOT NULL DEFAULT 'SSV/ADV',
  prefix_receipt text NOT NULL DEFAULT 'SSV/REC',
  prefix_credit_note text NOT NULL DEFAULT 'SSV/CN',
  prefix_debit_note text NOT NULL DEFAULT 'SSV/DN',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. profiles (extends auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL UNIQUE,
  phone text DEFAULT '',
  avatar_url text DEFAULT '',
  designation text DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. user_roles (separate table to prevent privilege escalation)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role app_role NOT NULL DEFAULT 'read_only_staff',
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);

-- -----------------------------------------------------------------------------
-- 24. gst_rates (configurable rates)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gst_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL UNIQUE,
  rate numeric(5,2) NOT NULL CHECK (rate >= 0 AND rate <= 100),
  cgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  sgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  igst_rate numeric(5,2) NOT NULL DEFAULT 0,
  is_exempt boolean NOT NULL DEFAULT false,
  is_nil_rated boolean NOT NULL DEFAULT false,
  is_non_gst boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  description text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 25. sac_codes (configurable SAC/HSN service codes)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sac_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  description text NOT NULL,
  default_gst_rate numeric(5,2) NOT NULL DEFAULT 18.00,
  category text DEFAULT 'IT & Digital Services',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 4. clients
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_code text NOT NULL UNIQUE,
  client_type client_type NOT NULL DEFAULT 'business',
  client_name text NOT NULL,
  business_name text DEFAULT '',
  is_gst_registered boolean NOT NULL DEFAULT false,
  gstin text,
  gstin_verified boolean NOT NULL DEFAULT false,
  gstin_verified_at timestamptz,
  pan text,
  phone text DEFAULT '',
  email text DEFAULT '',
  billing_address text NOT NULL DEFAULT '',
  city text DEFAULT '',
  state text NOT NULL DEFAULT 'Telangana',
  state_code char(2) NOT NULL DEFAULT '36',
  place_of_supply text NOT NULL DEFAULT 'Telangana',
  place_of_supply_code char(2) NOT NULL DEFAULT '36',
  pincode text DEFAULT '',
  notes text DEFAULT '',
  is_archived boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_client_gstin CHECK (
    gstin IS NULL OR gstin = '' OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$'
  ),
  CONSTRAINT chk_client_pan CHECK (
    pan IS NULL OR pan = '' OR pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]{1}$'
  )
);

CREATE INDEX IF NOT EXISTS idx_clients_name ON public.clients(client_name);
CREATE INDEX IF NOT EXISTS idx_clients_business ON public.clients(business_name);
CREATE INDEX IF NOT EXISTS idx_clients_gstin ON public.clients(gstin);
CREATE INDEX IF NOT EXISTS idx_clients_archived ON public.clients(is_archived);

-- -----------------------------------------------------------------------------
-- 5. client_addresses
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Branch',
  address_type text NOT NULL DEFAULT 'billing', -- billing | shipping
  address_line text NOT NULL,
  city text DEFAULT '',
  state text NOT NULL,
  state_code char(2) NOT NULL,
  pincode text DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_addresses_client_id ON public.client_addresses(client_id);

-- -----------------------------------------------------------------------------
-- 6. vendors
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_name text NOT NULL,
  gstin text,
  pan text,
  phone text DEFAULT '',
  email text DEFAULT '',
  address text DEFAULT '',
  state text DEFAULT 'Telangana',
  state_code char(2) DEFAULT '36',
  default_category text DEFAULT 'Other',
  notes text DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_vendor_gstin CHECK (
    gstin IS NULL OR gstin = '' OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$'
  )
);

-- -----------------------------------------------------------------------------
-- 26. document_sequences (concurrency-safe, per FY & document type)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.document_sequences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_type document_type NOT NULL,
  financial_year text NOT NULL,
  prefix text NOT NULL,
  next_number integer NOT NULL DEFAULT 1 CHECK (next_number >= 1),
  padding integer NOT NULL DEFAULT 3 CHECK (padding BETWEEN 2 AND 8),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (doc_type, financial_year)
);

-- -----------------------------------------------------------------------------
-- 7. quotations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  quotation_date date NOT NULL DEFAULT CURRENT_DATE,
  valid_until date,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  client_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  project_name text NOT NULL DEFAULT '',
  project_description text DEFAULT '',
  supply_nature supply_nature NOT NULL DEFAULT 'intra_state',
  place_of_supply text NOT NULL DEFAULT 'Telangana',
  place_of_supply_code char(2) NOT NULL DEFAULT '36',
  subtotal numeric(15,2) NOT NULL DEFAULT 0,
  discount_total numeric(15,2) NOT NULL DEFAULT 0,
  taxable_total numeric(15,2) NOT NULL DEFAULT 0,
  cgst_total numeric(15,2) NOT NULL DEFAULT 0,
  sgst_total numeric(15,2) NOT NULL DEFAULT 0,
  igst_total numeric(15,2) NOT NULL DEFAULT 0,
  round_off numeric(10,2) NOT NULL DEFAULT 0,
  grand_total numeric(15,2) NOT NULL DEFAULT 0,
  status quotation_status NOT NULL DEFAULT 'draft',
  terms_conditions text DEFAULT '',
  notes text DEFAULT '',
  converted_invoice_id uuid,
  version integer NOT NULL DEFAULT 1,
  parent_quotation_id uuid REFERENCES public.quotations(id) ON DELETE SET NULL,
  status_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quotations_client ON public.quotations(client_id);
CREATE INDEX IF NOT EXISTS idx_quotations_fy ON public.quotations(financial_year);
CREATE INDEX IF NOT EXISTS idx_quotations_status ON public.quotations(status);
CREATE INDEX IF NOT EXISTS idx_quotations_date ON public.quotations(quotation_date);

-- -----------------------------------------------------------------------------
-- 8. quotation_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quotation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id uuid NOT NULL REFERENCES public.quotations(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  service_name text NOT NULL,
  description text DEFAULT '',
  sac_code text NOT NULL DEFAULT '998314',
  quantity numeric(15,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'Nos',
  rate numeric(15,2) NOT NULL DEFAULT 0 CHECK (rate >= 0),
  discount_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
  discount_amount numeric(15,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  taxable_value numeric(15,2) NOT NULL DEFAULT 0,
  gst_rate numeric(5,2) NOT NULL DEFAULT 18.00,
  cgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  cgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  sgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  igst_rate numeric(5,2) NOT NULL DEFAULT 0,
  igst_amount numeric(15,2) NOT NULL DEFAULT 0,
  line_total numeric(15,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quotation_items_qid ON public.quotation_items(quotation_id);

-- -----------------------------------------------------------------------------
-- 9. proforma_invoices (NON-STATUTORY: never posted to GST sales ledger)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.proforma_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proforma_number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  proforma_date date NOT NULL DEFAULT CURRENT_DATE,
  valid_until date,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  client_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  quotation_id uuid REFERENCES public.quotations(id) ON DELETE SET NULL,
  project_name text NOT NULL DEFAULT '',
  supply_nature supply_nature NOT NULL DEFAULT 'intra_state',
  place_of_supply text NOT NULL DEFAULT 'Telangana',
  place_of_supply_code char(2) NOT NULL DEFAULT '36',
  subtotal numeric(15,2) NOT NULL DEFAULT 0,
  discount_total numeric(15,2) NOT NULL DEFAULT 0,
  taxable_total numeric(15,2) NOT NULL DEFAULT 0,
  cgst_total numeric(15,2) NOT NULL DEFAULT 0,
  sgst_total numeric(15,2) NOT NULL DEFAULT 0,
  igst_total numeric(15,2) NOT NULL DEFAULT 0,
  round_off numeric(10,2) NOT NULL DEFAULT 0,
  grand_total numeric(15,2) NOT NULL DEFAULT 0,
  payment_terms text DEFAULT '',
  notes text DEFAULT '',
  status proforma_status NOT NULL DEFAULT 'draft',
  converted_invoice_id uuid,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_proforma_client ON public.proforma_invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_proforma_fy ON public.proforma_invoices(financial_year);

-- -----------------------------------------------------------------------------
-- 10. proforma_invoice_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.proforma_invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proforma_id uuid NOT NULL REFERENCES public.proforma_invoices(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  service_name text NOT NULL,
  description text DEFAULT '',
  sac_code text NOT NULL DEFAULT '998314',
  quantity numeric(15,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'Nos',
  rate numeric(15,2) NOT NULL DEFAULT 0 CHECK (rate >= 0),
  discount_percent numeric(5,2) NOT NULL DEFAULT 0,
  discount_amount numeric(15,2) NOT NULL DEFAULT 0,
  taxable_value numeric(15,2) NOT NULL DEFAULT 0,
  gst_rate numeric(5,2) NOT NULL DEFAULT 18.00,
  cgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  cgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  sgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  igst_rate numeric(5,2) NOT NULL DEFAULT 0,
  igst_amount numeric(15,2) NOT NULL DEFAULT 0,
  line_total numeric(15,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_proforma_items_pid ON public.proforma_invoice_items(proforma_id);

-- -----------------------------------------------------------------------------
-- 11. invoices (GST Tax Invoices & Bills of Supply)
--     Issued documents are IMMUTABLE for financial/tax fields via trigger.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE,
  doc_type invoice_doc_type NOT NULL DEFAULT 'tax_invoice',
  financial_year text NOT NULL,
  invoice_date date NOT NULL DEFAULT CURRENT_DATE,
  due_date date,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  quotation_id uuid REFERENCES public.quotations(id) ON DELETE SET NULL,
  proforma_id uuid REFERENCES public.proforma_invoices(id) ON DELETE SET NULL,
  project_name text DEFAULT '',
  -- Immutable snapshots populated upon issue
  company_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  client_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  supplier_state text NOT NULL DEFAULT 'Telangana',
  supplier_state_code char(2) NOT NULL DEFAULT '36',
  place_of_supply text NOT NULL DEFAULT 'Telangana',
  place_of_supply_code char(2) NOT NULL DEFAULT '36',
  supply_nature supply_nature NOT NULL DEFAULT 'intra_state',
  is_reverse_charge boolean NOT NULL DEFAULT false,
  subtotal numeric(15,2) NOT NULL DEFAULT 0,
  discount_total numeric(15,2) NOT NULL DEFAULT 0,
  taxable_total numeric(15,2) NOT NULL DEFAULT 0,
  cgst_total numeric(15,2) NOT NULL DEFAULT 0,
  sgst_total numeric(15,2) NOT NULL DEFAULT 0,
  igst_total numeric(15,2) NOT NULL DEFAULT 0,
  round_off numeric(10,2) NOT NULL DEFAULT 0,
  grand_total numeric(15,2) NOT NULL DEFAULT 0,
  amount_in_words text DEFAULT '',
  -- Dynamic collection tracking (updated by secure triggers/RPCs)
  amount_paid numeric(15,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  advance_adjusted numeric(15,2) NOT NULL DEFAULT 0 CHECK (advance_adjusted >= 0),
  credit_note_total numeric(15,2) NOT NULL DEFAULT 0 CHECK (credit_note_total >= 0),
  debit_note_total numeric(15,2) NOT NULL DEFAULT 0 CHECK (debit_note_total >= 0),
  outstanding_amount numeric(15,2) NOT NULL DEFAULT 0,
  status invoice_status NOT NULL DEFAULT 'draft',
  payment_terms text DEFAULT '',
  terms_conditions text DEFAULT '',
  notes text DEFAULT '',
  issued_at timestamptz,
  issued_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  cancellation_reason text DEFAULT '',
  follow_up_date date,
  follow_up_notes text DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoices_client ON public.invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_fy ON public.invoices(financial_year);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON public.invoices(invoice_date);
CREATE INDEX IF NOT EXISTS idx_invoices_due_date ON public.invoices(due_date);

-- Add FK references back from quotations/proforma
ALTER TABLE public.quotations
  DROP CONSTRAINT IF EXISTS fk_quotations_converted_invoice;
ALTER TABLE public.quotations
  ADD CONSTRAINT fk_quotations_converted_invoice
  FOREIGN KEY (converted_invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;

ALTER TABLE public.proforma_invoices
  DROP CONSTRAINT IF EXISTS fk_proforma_converted_invoice;
ALTER TABLE public.proforma_invoices
  ADD CONSTRAINT fk_proforma_converted_invoice
  FOREIGN KEY (converted_invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 12. invoice_items (immutable once parent invoice is issued)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  service_name text NOT NULL,
  description text DEFAULT '',
  sac_code text NOT NULL DEFAULT '998314',
  quantity numeric(15,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'Nos',
  rate numeric(15,2) NOT NULL DEFAULT 0 CHECK (rate >= 0),
  discount_percent numeric(5,2) NOT NULL DEFAULT 0,
  discount_amount numeric(15,2) NOT NULL DEFAULT 0,
  taxable_value numeric(15,2) NOT NULL DEFAULT 0,
  gst_rate numeric(5,2) NOT NULL DEFAULT 18.00,
  cgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  cgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  sgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  igst_rate numeric(5,2) NOT NULL DEFAULT 0,
  igst_amount numeric(15,2) NOT NULL DEFAULT 0,
  line_total numeric(15,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_iid ON public.invoice_items(invoice_id);

-- -----------------------------------------------------------------------------
-- 13. advance_receipts (Receipt Vouchers under GST Time of Supply rules)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.advance_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  receipt_date date NOT NULL DEFAULT CURRENT_DATE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  client_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  quotation_id uuid REFERENCES public.quotations(id) ON DELETE SET NULL,
  project_name text DEFAULT '',
  expected_project_amount numeric(15,2) DEFAULT 0,
  gross_amount numeric(15,2) NOT NULL CHECK (gross_amount > 0),
  -- GST treatment for advances (configurable: taxable / exempt / non_gst)
  is_gst_applicable boolean NOT NULL DEFAULT true,
  gst_treatment text NOT NULL DEFAULT 'inclusive', -- inclusive | exclusive | non_gst | exempt
  supply_nature supply_nature NOT NULL DEFAULT 'intra_state',
  place_of_supply text NOT NULL DEFAULT 'Telangana',
  place_of_supply_code char(2) NOT NULL DEFAULT '36',
  sac_code text DEFAULT '998314',
  gst_rate numeric(5,2) NOT NULL DEFAULT 18.00,
  taxable_value numeric(15,2) NOT NULL DEFAULT 0,
  cgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  igst_amount numeric(15,2) NOT NULL DEFAULT 0,
  adjusted_amount numeric(15,2) NOT NULL DEFAULT 0 CHECK (adjusted_amount >= 0),
  unadjusted_amount numeric(15,2) NOT NULL DEFAULT 0 CHECK (unadjusted_amount >= 0),
  payment_method payment_method NOT NULL DEFAULT 'bank_transfer',
  transaction_ref text DEFAULT '',
  bank_details text DEFAULT '',
  notes text DEFAULT '',
  is_cancelled boolean NOT NULL DEFAULT false,
  cancellation_reason text DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_advance_client ON public.advance_receipts(client_id);
CREATE INDEX IF NOT EXISTS idx_advance_fy ON public.advance_receipts(financial_year);

-- -----------------------------------------------------------------------------
-- 14. advance_allocations (traceable adjustment of advance against invoice)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.advance_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advance_receipt_id uuid NOT NULL REFERENCES public.advance_receipts(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  allocation_date date NOT NULL DEFAULT CURRENT_DATE,
  amount numeric(15,2) NOT NULL CHECK (amount > 0),
  taxable_adjusted numeric(15,2) NOT NULL DEFAULT 0,
  cgst_adjusted numeric(15,2) NOT NULL DEFAULT 0,
  sgst_adjusted numeric(15,2) NOT NULL DEFAULT 0,
  igst_adjusted numeric(15,2) NOT NULL DEFAULT 0,
  notes text DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_adv_alloc_adv ON public.advance_allocations(advance_receipt_id);
CREATE INDEX IF NOT EXISTS idx_adv_alloc_inv ON public.advance_allocations(invoice_id);

-- -----------------------------------------------------------------------------
-- 15. payments (actual collections; duplicate txn protection)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  client_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  amount numeric(15,2) NOT NULL CHECK (amount > 0),
  allocated_amount numeric(15,2) NOT NULL DEFAULT 0 CHECK (allocated_amount >= 0),
  unallocated_amount numeric(15,2) NOT NULL DEFAULT 0 CHECK (unallocated_amount >= 0),
  payment_method payment_method NOT NULL DEFAULT 'bank_transfer',
  transaction_id text DEFAULT '',
  bank_details text DEFAULT '',
  reference text DEFAULT '',
  notes text DEFAULT '',
  idempotency_key text UNIQUE,
  is_cancelled boolean NOT NULL DEFAULT false,
  cancellation_reason text DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Prevent duplicate non-empty transaction IDs for the same client/method/amount
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_dedup
  ON public.payments(client_id, payment_method, transaction_id)
  WHERE transaction_id IS NOT NULL AND btrim(transaction_id) <> '' AND NOT is_cancelled;

CREATE INDEX IF NOT EXISTS idx_payments_client ON public.payments(client_id);
CREATE INDEX IF NOT EXISTS idx_payments_fy ON public.payments(financial_year);
CREATE INDEX IF NOT EXISTS idx_payments_date ON public.payments(payment_date);

-- -----------------------------------------------------------------------------
-- 16. payment_allocations (many-to-many between payments and invoices)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  amount numeric(15,2) NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pay_alloc_payment ON public.payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS idx_pay_alloc_invoice ON public.payment_allocations(invoice_id);

-- -----------------------------------------------------------------------------
-- 17. expenses
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  financial_year text NOT NULL,
  vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL,
  vendor_name text NOT NULL,
  vendor_gstin text,
  category text NOT NULL DEFAULT 'Other',
  invoice_number text DEFAULT '',
  invoice_date date NOT NULL DEFAULT CURRENT_DATE,
  description text NOT NULL DEFAULT '',
  taxable_amount numeric(15,2) NOT NULL DEFAULT 0 CHECK (taxable_amount >= 0),
  gst_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK (gst_rate >= 0),
  cgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  igst_amount numeric(15,2) NOT NULL DEFAULT 0,
  total_amount numeric(15,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  itc_classification itc_classification NOT NULL DEFAULT 'pending_reconciliation',
  is_reverse_charge boolean NOT NULL DEFAULT false,
  payment_status text NOT NULL DEFAULT 'paid', -- paid | unpaid | partial
  payment_date date,
  payment_method payment_method DEFAULT 'bank_transfer',
  transaction_ref text DEFAULT '',
  attachment_path text DEFAULT '',
  notes text DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_fy ON public.expenses(financial_year);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON public.expenses(invoice_date);
CREATE INDEX IF NOT EXISTS idx_expenses_itc ON public.expenses(itc_classification);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON public.expenses(category);

-- -----------------------------------------------------------------------------
-- 18. expense_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expense_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  description text NOT NULL,
  sac_hsn_code text DEFAULT '',
  quantity numeric(15,3) NOT NULL DEFAULT 1,
  rate numeric(15,2) NOT NULL DEFAULT 0,
  taxable_value numeric(15,2) NOT NULL DEFAULT 0,
  gst_rate numeric(5,2) NOT NULL DEFAULT 0,
  cgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  igst_amount numeric(15,2) NOT NULL DEFAULT 0,
  line_total numeric(15,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 19. credit_notes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.credit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  note_date date NOT NULL DEFAULT CURRENT_DATE,
  classification note_classification NOT NULL DEFAULT 'gst_statutory',
  original_invoice_id uuid REFERENCES public.invoices(id) ON DELETE RESTRICT,
  original_invoice_number text DEFAULT '',
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  client_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  supply_nature supply_nature NOT NULL DEFAULT 'intra_state',
  place_of_supply text NOT NULL DEFAULT 'Telangana',
  place_of_supply_code char(2) NOT NULL DEFAULT '36',
  reason text NOT NULL DEFAULT '',
  taxable_total numeric(15,2) NOT NULL DEFAULT 0,
  cgst_total numeric(15,2) NOT NULL DEFAULT 0,
  sgst_total numeric(15,2) NOT NULL DEFAULT 0,
  igst_total numeric(15,2) NOT NULL DEFAULT 0,
  round_off numeric(10,2) NOT NULL DEFAULT 0,
  grand_total numeric(15,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft', -- draft | issued | cancelled
  notes text DEFAULT '',
  issued_at timestamptz,
  issued_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cn_client ON public.credit_notes(client_id);
CREATE INDEX IF NOT EXISTS idx_cn_invoice ON public.credit_notes(original_invoice_id);
CREATE INDEX IF NOT EXISTS idx_cn_fy ON public.credit_notes(financial_year);

-- -----------------------------------------------------------------------------
-- 20. credit_note_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.credit_note_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_id uuid NOT NULL REFERENCES public.credit_notes(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  service_name text NOT NULL,
  description text DEFAULT '',
  sac_code text DEFAULT '998314',
  quantity numeric(15,3) NOT NULL DEFAULT 1,
  unit text DEFAULT 'Nos',
  rate numeric(15,2) NOT NULL DEFAULT 0,
  taxable_value numeric(15,2) NOT NULL DEFAULT 0,
  gst_rate numeric(5,2) NOT NULL DEFAULT 18.00,
  cgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  igst_amount numeric(15,2) NOT NULL DEFAULT 0,
  line_total numeric(15,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 21. debit_notes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.debit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  note_date date NOT NULL DEFAULT CURRENT_DATE,
  classification note_classification NOT NULL DEFAULT 'gst_statutory',
  original_invoice_id uuid REFERENCES public.invoices(id) ON DELETE RESTRICT,
  original_invoice_number text DEFAULT '',
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  client_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  supply_nature supply_nature NOT NULL DEFAULT 'intra_state',
  place_of_supply text NOT NULL DEFAULT 'Telangana',
  place_of_supply_code char(2) NOT NULL DEFAULT '36',
  reason text NOT NULL DEFAULT '',
  taxable_total numeric(15,2) NOT NULL DEFAULT 0,
  cgst_total numeric(15,2) NOT NULL DEFAULT 0,
  sgst_total numeric(15,2) NOT NULL DEFAULT 0,
  igst_total numeric(15,2) NOT NULL DEFAULT 0,
  round_off numeric(10,2) NOT NULL DEFAULT 0,
  grand_total numeric(15,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft', -- draft | issued | cancelled
  notes text DEFAULT '',
  issued_at timestamptz,
  issued_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dn_client ON public.debit_notes(client_id);
CREATE INDEX IF NOT EXISTS idx_dn_invoice ON public.debit_notes(original_invoice_id);
CREATE INDEX IF NOT EXISTS idx_dn_fy ON public.debit_notes(financial_year);

-- -----------------------------------------------------------------------------
-- 22. debit_note_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.debit_note_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  debit_note_id uuid NOT NULL REFERENCES public.debit_notes(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  service_name text NOT NULL,
  description text DEFAULT '',
  sac_code text DEFAULT '998314',
  quantity numeric(15,3) NOT NULL DEFAULT 1,
  unit text DEFAULT 'Nos',
  rate numeric(15,2) NOT NULL DEFAULT 0,
  taxable_value numeric(15,2) NOT NULL DEFAULT 0,
  gst_rate numeric(5,2) NOT NULL DEFAULT 18.00,
  cgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  igst_amount numeric(15,2) NOT NULL DEFAULT 0,
  line_total numeric(15,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 23. gst_transactions (Unified GST ledger for outward, advances, notes, ITC)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gst_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  financial_year text NOT NULL,
  transaction_date date NOT NULL,
  direction text NOT NULL CHECK (direction IN ('outward', 'input', 'advance', 'advance_adjustment', 'credit_note', 'debit_note')),
  source_table text NOT NULL,
  source_id uuid NOT NULL,
  document_number text NOT NULL,
  party_name text NOT NULL,
  party_gstin text,
  place_of_supply_code char(2),
  supply_nature supply_nature,
  is_reverse_charge boolean NOT NULL DEFAULT false,
  itc_classification itc_classification,
  taxable_value numeric(15,2) NOT NULL DEFAULT 0,
  cgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(15,2) NOT NULL DEFAULT 0,
  igst_amount numeric(15,2) NOT NULL DEFAULT 0,
  total_tax numeric(15,2) NOT NULL DEFAULT 0,
  gross_value numeric(15,2) NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_table, source_id, direction)
);

CREATE INDEX IF NOT EXISTS idx_gst_tx_fy ON public.gst_transactions(financial_year);
CREATE INDEX IF NOT EXISTS idx_gst_tx_date ON public.gst_transactions(transaction_date);
CREATE INDEX IF NOT EXISTS idx_gst_tx_dir ON public.gst_transactions(direction);

-- -----------------------------------------------------------------------------
-- 27. audit_logs (append-only critical action trail)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  user_email text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  entity_number text,
  before_state jsonb,
  after_state jsonb,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_logs(created_at DESC);

-- -----------------------------------------------------------------------------
-- 28. attachments (metadata for Supabase Storage objects)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL, -- client | expense | invoice | quotation | advance
  entity_id uuid NOT NULL,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  mime_type text DEFAULT '',
  file_size bigint DEFAULT 0,
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attachments_entity ON public.attachments(entity_type, entity_id);

-- -----------------------------------------------------------------------------
-- Seed Defaults (idempotent)
-- -----------------------------------------------------------------------------
INSERT INTO public.company_settings (
  legal_name, trade_name, business_type, state, state_code, default_fy, default_sac_code, default_gst_rate
)
SELECT
  'Sai Shree Visionary Integrated Media', 'SSV', 'Proprietorship', 'Telangana', '36', '2026-27', '998314', 18.00
WHERE NOT EXISTS (SELECT 1 FROM public.company_settings);

INSERT INTO public.gst_rates (label, rate, cgst_rate, sgst_rate, igst_rate, is_exempt, is_nil_rated, is_non_gst, description) VALUES
  ('GST 18%', 18.00, 9.00, 9.00, 18.00, false, false, false, 'Standard rate for IT & Digital Services'),
  ('GST 12%', 12.00, 6.00, 6.00, 12.00, false, false, false, 'Standard 12% slab'),
  ('GST 5%', 5.00, 2.50, 2.50, 5.00, false, false, false, 'Standard 5% slab'),
  ('GST 28%', 28.00, 14.00, 14.00, 28.00, false, false, false, 'Standard 28% slab'),
  ('Zero Rated (0%)', 0.00, 0.00, 0.00, 0.00, false, false, false, 'Exports / SEZ supplies'),
  ('Exempt', 0.00, 0.00, 0.00, 0.00, true, false, false, 'Exempted supply under GST'),
  ('Nil Rated', 0.00, 0.00, 0.00, 0.00, false, true, false, 'Nil rated supply'),
  ('Non-GST', 0.00, 0.00, 0.00, 0.00, false, false, true, 'Non-GST supply')
ON CONFLICT (label) DO NOTHING;

INSERT INTO public.sac_codes (code, description, default_gst_rate, category) VALUES
  ('998314', 'Information technology (IT) design and development services', 18.00, 'Software Development'),
  ('998313', 'Information technology (IT) consulting and support services', 18.00, 'IT Consulting'),
  ('998315', 'Hosting and information technology (IT) infrastructure provisioning services', 18.00, 'Cloud & Hosting'),
  ('998316', 'IT infrastructure and network management services', 18.00, 'IT Infrastructure'),
  ('998319', 'Other information technology services n.e.c.', 18.00, 'IT Services'),
  ('998361', 'Advertising services (Digital Marketing / Campaigns)', 18.00, 'Digital Marketing'),
  ('998363', 'Sale of internet advertising space (SEO / Media)', 18.00, 'Digital Marketing'),
  ('998391', 'Specialty design services (UI/UX, Graphic, Branding)', 18.00, 'Design & Media'),
  ('999612', 'Motion picture, videotape, television and radio program production', 18.00, 'Media Production'),
  ('998439', 'Other on-line content services (SaaS / Digital products)', 18.00, 'Digital Services'),
  ('998311', 'Management consulting and management services', 18.00, 'Consulting'),
  ('998312', 'Business consulting services', 18.00, 'Consulting')
ON CONFLICT (code) DO NOTHING;
