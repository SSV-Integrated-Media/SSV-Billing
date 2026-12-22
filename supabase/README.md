# SSV – Supabase Database & Edge Functions Guide

## 1. Schema Overview (28 Tables)

| # | Table | Purpose |
|---|---|---|
| 1 | `company_settings` | Legal name, trade name, GSTIN, PAN, bank details, prefixes, default FY/SAC/GST |
| 2 | `profiles` | Extends `auth.users` with display name, designation, active status |
| 3 | `user_roles` | Separate RBAC table (`super_admin`, `admin`, `accountant`, `billing_staff`, `read_only_staff`) |
| 4 | `clients` | Client master with GSTIN/PAN regex checks, place of supply, archive flag |
| 5 | `client_addresses` | Additional billing/shipping branch addresses |
| 6 | `vendors` | Vendor master for expenses & ITC tracking |
| 7 | `quotations` | Quotations with status history, versioning, and conversion link |
| 8 | `quotation_items` | Quotation line items (SAC, qty, rate, discount, GST split) |
| 9 | `proforma_invoices` | Non-statutory proforma invoices (excluded from GST sales ledger) |
| 10 | `proforma_invoice_items` | Proforma invoice line items |
| 11 | `invoices` | GST Tax Invoices & Bills of Supply with **immutable issued snapshots** |
| 12 | `invoice_items` | Invoice line items (protected against edits once issued) |
| 13 | `advance_receipts` | GST Receipt Vouchers for advances received |
| 14 | `advance_allocations` | Traceable advance-to-invoice adjustments (with tax reversal) |
| 15 | `payments` | Collections with idempotency & duplicate-transaction guards |
| 16 | `payment_allocations` | Many-to-many allocations between payments and invoices |
| 17 | `expenses` | Purchases & expenses with ITC classification (`eligible`, `ineligible`, `pending_reconciliation`, `non_gst`) |
| 18 | `expense_items` | Optional line-item breakdown of vendor bills |
| 19 | `credit_notes` | Statutory GST & commercial credit notes |
| 20 | `credit_note_items` | Credit note line items |
| 21 | `debit_notes` | Statutory GST & commercial debit notes |
| 22 | `debit_note_items` | Debit note line items |
| 23 | `gst_transactions` | Unified GST ledger synced from invoices, advances, adjustments, notes, and expenses |
| 24 | `gst_rates` | Configurable GST rate slabs |
| 25 | `sac_codes` | Configurable SAC/HSN service codes |
| 26 | `document_sequences` | Atomic per-FY, per-document-type numbering counters |
| 27 | `audit_logs` | Append-only audit log of critical actions |
| 28 | `attachments` | File metadata for Supabase Storage (`ssv-documents` private bucket) |

## 2. Applying Migrations

Run in order in Supabase SQL Editor or via Supabase CLI:

```bash
supabase db push
```

Migration order:
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_functions_and_triggers.sql`
3. `supabase/migrations/003_rls_and_storage.sql`
4. `supabase/migrations/004_notes_expenses_views.sql`

## 3. Deploying Edge Functions

```bash
supabase functions deploy verify-gstin
supabase functions deploy admin-invite-user
```

Set secrets for optional live GSTIN verification (via an authorised GSP/ASP provider):
```bash
supabase secrets set GSTIN_API_URL=https://authorised-provider.example/verify
supabase secrets set GSTIN_API_KEY=your-secret-key
```

## 4. Security Highlights

- RLS enabled on all 28 tables.
- First registered user automatically receives `super_admin` role; subsequent users default to `read_only_staff`.
- Issued invoices and line items are protected at the **database trigger level** from financial/tax modification or deletion.
- Document numbers are allocated atomically via `public.next_document_number()` and never reused across financial years.
- Payments enforce idempotency keys and deduplicate active `(client_id, payment_method, transaction_id)`.
- Storage bucket `ssv-documents` is private and restricted to active authenticated members.

## 5. Backup & Recovery

- Enable daily automated backups / Point-in-Time Recovery (PITR) in Supabase Project Settings.
- Export logical schema & data snapshots periodically using `pg_dump` against the direct database connection string.
- Test restoration into a staging Supabase project before major schema changes.
