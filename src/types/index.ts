export type AppRole =
  | 'super_admin'
  | 'admin'
  | 'accountant'
  | 'billing_staff'
  | 'read_only_staff';

export type ClientType = 'individual' | 'business';

export type QuotationStatus =
  | 'draft'
  | 'sent'
  | 'viewed'
  | 'accepted'
  | 'rejected'
  | 'expired'
  | 'converted';

export type ProformaStatus =
  | 'draft'
  | 'sent'
  | 'accepted'
  | 'converted'
  | 'cancelled'
  | 'expired';

export type InvoiceDocType = 'tax_invoice' | 'bill_of_supply';

export type InvoiceStatus =
  | 'draft'
  | 'issued'
  | 'partially_paid'
  | 'paid'
  | 'overdue'
  | 'cancelled';

export type SupplyNature =
  | 'intra_state'
  | 'inter_state'
  | 'export_with_payment'
  | 'export_without_payment'
  | 'sez_with_payment'
  | 'sez_without_payment'
  | 'exempt'
  | 'nil_rated'
  | 'non_gst';

export type PaymentMethod =
  | 'upi'
  | 'bank_transfer'
  | 'neft'
  | 'rtgs'
  | 'imps'
  | 'cash'
  | 'cheque'
  | 'other';

export type ItcClassification =
  | 'eligible'
  | 'ineligible'
  | 'pending_reconciliation'
  | 'non_gst';

export type NoteClassification = 'gst_statutory' | 'commercial';

export type DocumentType =
  | 'tax_invoice'
  | 'bill_of_supply'
  | 'quotation'
  | 'proforma_invoice'
  | 'advance_receipt'
  | 'payment_receipt'
  | 'credit_note'
  | 'debit_note';

export interface CompanySettings {
  id: string;
  legal_name: string;
  trade_name: string;
  business_type: string;
  gstin: string | null;
  pan: string | null;
  address: string;
  city: string;
  state: string;
  state_code: string;
  pincode: string;
  phone: string;
  email: string;
  website: string;
  logo_url: string;
  signature_url: string;
  /** Client-only cached data URLs resolved from private Supabase Storage for PDF & UI rendering */
  logo_data_url?: string;
  signature_data_url?: string;
  bank_name: string;
  account_holder: string;
  account_number: string;
  ifsc_code: string;
  branch: string;
  upi_id: string;
  default_fy: string;
  default_payment_terms: string;
  default_terms_conditions: string;
  invoice_footer: string;
  default_sac_code: string;
  default_gst_rate: number;
  composition_scheme: boolean;
  enable_round_off: boolean;
  prefix_invoice: string;
  prefix_bill_of_supply: string;
  prefix_quotation: string;
  prefix_proforma: string;
  prefix_advance: string;
  prefix_receipt: string;
  prefix_credit_note: string;
  prefix_debit_note: string;
  created_at?: string;
  updated_at?: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  avatar_url: string;
  designation: string;
  is_active: boolean;
  role?: AppRole;
  created_at?: string;
}

export interface Client {
  id: string;
  client_code: string;
  client_type: ClientType;
  client_name: string;
  business_name: string;
  is_gst_registered: boolean;
  gstin: string | null;
  gstin_verified: boolean;
  gstin_verified_at: string | null;
  pan: string | null;
  phone: string;
  email: string;
  billing_address: string;
  city: string;
  state: string;
  state_code: string;
  place_of_supply: string;
  place_of_supply_code: string;
  pincode: string;
  notes: string;
  is_archived: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface Vendor {
  id: string;
  vendor_name: string;
  gstin: string | null;
  pan: string | null;
  phone: string;
  email: string;
  address: string;
  state: string;
  state_code: string;
  default_category: string;
  notes: string;
  is_active: boolean;
}

export interface LineItemInput {
  id?: string;
  sort_order?: number;
  service_name: string;
  description: string;
  sac_code: string;
  quantity: number;
  unit: string;
  rate: number;
  discount_percent: number;
  discount_amount?: number;
  gst_rate: number;
}

export interface CalculatedLineItem extends LineItemInput {
  discount_amount: number;
  taxable_value: number;
  cgst_rate: number;
  cgst_amount: number;
  sgst_rate: number;
  sgst_amount: number;
  igst_rate: number;
  igst_amount: number;
  line_total: number;
}

export interface DocumentTotals {
  subtotal: number;
  discount_total: number;
  taxable_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  total_tax: number;
  pre_round_total: number;
  round_off: number;
  grand_total: number;
  amount_in_words: string;
  items: CalculatedLineItem[];
}

export interface Quotation {
  id: string;
  quotation_number: string;
  financial_year: string;
  quotation_date: string;
  valid_until: string | null;
  client_id: string;
  client_snapshot: Partial<Client>;
  project_name: string;
  project_description: string;
  supply_nature: SupplyNature;
  place_of_supply: string;
  place_of_supply_code: string;
  subtotal: number;
  discount_total: number;
  taxable_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  round_off: number;
  grand_total: number;
  status: QuotationStatus;
  terms_conditions: string;
  notes: string;
  converted_invoice_id: string | null;
  version: number;
  parent_quotation_id: string | null;
  status_history: Array<{ status: string; at: string; note?: string; invoice_number?: string }>;
  created_at?: string;
  items?: CalculatedLineItem[];
}

export interface ProformaInvoice {
  id: string;
  proforma_number: string;
  financial_year: string;
  proforma_date: string;
  valid_until: string | null;
  client_id: string;
  client_snapshot: Partial<Client>;
  quotation_id: string | null;
  project_name: string;
  supply_nature: SupplyNature;
  place_of_supply: string;
  place_of_supply_code: string;
  subtotal: number;
  discount_total: number;
  taxable_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  round_off: number;
  grand_total: number;
  payment_terms: string;
  notes: string;
  status: ProformaStatus;
  converted_invoice_id: string | null;
  created_at?: string;
  items?: CalculatedLineItem[];
}

export interface Invoice {
  id: string;
  invoice_number: string;
  doc_type: InvoiceDocType;
  financial_year: string;
  invoice_date: string;
  due_date: string | null;
  client_id: string;
  quotation_id: string | null;
  proforma_id: string | null;
  project_name: string;
  company_snapshot: Partial<CompanySettings>;
  client_snapshot: Partial<Client>;
  supplier_state: string;
  supplier_state_code: string;
  place_of_supply: string;
  place_of_supply_code: string;
  supply_nature: SupplyNature;
  is_reverse_charge: boolean;
  subtotal: number;
  discount_total: number;
  taxable_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  round_off: number;
  grand_total: number;
  amount_in_words: string;
  amount_paid: number;
  advance_adjusted: number;
  credit_note_total: number;
  debit_note_total: number;
  outstanding_amount: number;
  status: InvoiceStatus;
  payment_terms: string;
  terms_conditions: string;
  notes: string;
  issued_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string;
  follow_up_date: string | null;
  follow_up_notes: string;
  created_at?: string;
  items?: CalculatedLineItem[];
}

export interface AdvanceReceipt {
  id: string;
  voucher_number: string;
  financial_year: string;
  receipt_date: string;
  client_id: string;
  client_snapshot: Partial<Client>;
  quotation_id: string | null;
  project_name: string;
  expected_project_amount: number;
  gross_amount: number;
  is_gst_applicable: boolean;
  gst_treatment: 'inclusive' | 'exclusive' | 'non_gst' | 'exempt';
  supply_nature: SupplyNature;
  place_of_supply: string;
  place_of_supply_code: string;
  sac_code: string;
  gst_rate: number;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  adjusted_amount: number;
  unadjusted_amount: number;
  payment_method: PaymentMethod;
  transaction_ref: string;
  bank_details: string;
  notes: string;
  is_cancelled: boolean;
  cancellation_reason: string;
  created_at?: string;
}

export interface AdvanceAllocation {
  id: string;
  advance_receipt_id: string;
  invoice_id: string;
  allocation_date: string;
  amount: number;
  taxable_adjusted: number;
  cgst_adjusted: number;
  sgst_adjusted: number;
  igst_adjusted: number;
  notes: string;
  created_at?: string;
}

export interface Payment {
  id: string;
  receipt_number: string;
  financial_year: string;
  payment_date: string;
  client_id: string;
  client_snapshot: Partial<Client>;
  amount: number;
  allocated_amount: number;
  unallocated_amount: number;
  payment_method: PaymentMethod;
  transaction_id: string | null;
  bank_details: string;
  reference: string;
  notes: string;
  idempotency_key: string | null;
  is_cancelled: boolean;
  cancellation_reason: string;
  created_at?: string;
  allocations?: PaymentAllocation[];
}

export interface PaymentAllocation {
  id: string;
  payment_id: string;
  invoice_id: string;
  amount: number;
  invoice_number?: string;
}

export interface Expense {
  id: string;
  financial_year: string;
  vendor_id: string | null;
  vendor_name: string;
  vendor_gstin: string | null;
  category: string;
  invoice_number: string;
  invoice_date: string;
  description: string;
  taxable_amount: number;
  gst_rate: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  itc_classification: ItcClassification;
  is_reverse_charge: boolean;
  payment_status: 'paid' | 'unpaid' | 'partial';
  payment_date: string | null;
  payment_method: PaymentMethod;
  transaction_ref: string;
  attachment_path: string;
  notes: string;
  created_at?: string;
}

export interface CreditDebitNote {
  id: string;
  note_number: string;
  financial_year: string;
  note_date: string;
  classification: NoteClassification;
  original_invoice_id: string | null;
  original_invoice_number: string;
  client_id: string;
  client_snapshot: Partial<Client>;
  supply_nature: SupplyNature;
  place_of_supply: string;
  place_of_supply_code: string;
  reason: string;
  taxable_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  round_off: number;
  grand_total: number;
  status: 'draft' | 'issued' | 'cancelled';
  notes: string;
  issued_at: string | null;
  created_at?: string;
  items?: CalculatedLineItem[];
}

export interface GstTransaction {
  id: string;
  financial_year: string;
  transaction_date: string;
  direction: 'outward' | 'input' | 'advance' | 'advance_adjustment' | 'credit_note' | 'debit_note';
  source_table: string;
  source_id: string;
  document_number: string;
  party_name: string;
  party_gstin: string | null;
  place_of_supply_code: string | null;
  supply_nature: SupplyNature | null;
  is_reverse_charge: boolean;
  itc_classification: ItcClassification | null;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_tax: number;
  gross_value: number;
}

export interface GstRateRecord {
  id: string;
  label: string;
  rate: number;
  cgst_rate: number;
  sgst_rate: number;
  igst_rate: number;
  is_exempt: boolean;
  is_nil_rated: boolean;
  is_non_gst: boolean;
  is_active: boolean;
  description: string;
}

export interface SacCodeRecord {
  id: string;
  code: string;
  description: string;
  default_gst_rate: number;
  category: string;
  is_active: boolean;
}

export interface DocumentSequence {
  id: string;
  doc_type: DocumentType;
  financial_year: string;
  prefix: string;
  next_number: number;
  padding: number;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  user_email: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  entity_number: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  created_at: string;
}

export interface AttachmentRecord {
  id: string;
  entity_type: string;
  entity_id: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
  created_at: string;
}
