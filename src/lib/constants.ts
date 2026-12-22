import type { AppRole, ItcClassification, PaymentMethod, SupplyNature } from '@/types';

export interface IndianState {
  name: string;
  code: string;
}

export const INDIAN_STATES: IndianState[] = [
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman & Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
  { code: '96', name: 'Foreign Country (Export)' },
  { code: '97', name: 'Other Territory' },
];

export const FINANCIAL_YEARS = ['2024-25', '2025-26', '2026-27', '2027-28', '2028-29'];

export const SUPPLY_NATURE_OPTIONS: Array<{ value: SupplyNature; label: string; description: string }> = [
  { value: 'intra_state', label: 'Intra-State (CGST + SGST)', description: 'Supplier and Place of Supply in same state' },
  { value: 'inter_state', label: 'Inter-State (IGST)', description: 'Supplier and Place of Supply in different states' },
  { value: 'export_with_payment', label: 'Export (With Payment of IGST)', description: 'Taxable export supply with IGST' },
  { value: 'export_without_payment', label: 'Export (Under LUT / Bond)', description: 'Zero-rated export without IGST' },
  { value: 'sez_with_payment', label: 'SEZ Supply (With IGST)', description: 'Supply to SEZ unit/developer with IGST' },
  { value: 'sez_without_payment', label: 'SEZ Supply (Without IGST / LUT)', description: 'Zero-rated SEZ supply under LUT' },
  { value: 'exempt', label: 'Exempt Supply', description: 'Exempt under GST notification (0% tax)' },
  { value: 'nil_rated', label: 'Nil Rated Supply', description: 'Nil rated supply (0% tax)' },
  { value: 'non_gst', label: 'Non-GST Supply', description: 'Outside scope of GST' },
];

export const PAYMENT_METHOD_OPTIONS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'neft', label: 'NEFT' },
  { value: 'rtgs', label: 'RTGS' },
  { value: 'imps', label: 'IMPS' },
  { value: 'cash', label: 'Cash' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

export const EXPENSE_CATEGORIES = [
  'Hosting and VPS',
  'Cloud Services',
  'Domain and SSL',
  'Software Subscriptions',
  'Hardware',
  'Employee Salary',
  'Marketing',
  'Office Expenses',
  'Internet',
  'Electricity',
  'Travel',
  'Professional Services',
  'Other',
];

export const ITC_OPTIONS: Array<{ value: ItcClassification; label: string }> = [
  { value: 'eligible', label: 'Eligible ITC' },
  { value: 'ineligible', label: 'Ineligible ITC' },
  { value: 'pending_reconciliation', label: 'Pending ITC Reconciliation' },
  { value: 'non_gst', label: 'Non-GST Expense' },
];

export const UNITS = ['Nos', 'Hrs', 'Days', 'Months', 'Projects', 'Pages', 'Campaigns', 'Users', 'Set', 'Lot'];

export const DEFAULT_GST_RATES = [0, 5, 12, 18, 28];

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  accountant: 'Accountant',
  billing_staff: 'Billing Staff',
  read_only_staff: 'Read-Only Staff',
};

export const ROLE_PERMISSIONS: Record<AppRole, {
  canManageClients: boolean;
  canManageQuotations: boolean;
  canIssueInvoices: boolean;
  canCancelInvoices: boolean;
  canRecordPayments: boolean;
  canManageExpenses: boolean;
  canManageNotes: boolean;
  canManageSettings: boolean;
  canManageUsers: boolean;
  canViewAudit: boolean;
}> = {
  super_admin: {
    canManageClients: true,
    canManageQuotations: true,
    canIssueInvoices: true,
    canCancelInvoices: true,
    canRecordPayments: true,
    canManageExpenses: true,
    canManageNotes: true,
    canManageSettings: true,
    canManageUsers: true,
    canViewAudit: true,
  },
  admin: {
    canManageClients: true,
    canManageQuotations: true,
    canIssueInvoices: true,
    canCancelInvoices: true,
    canRecordPayments: true,
    canManageExpenses: true,
    canManageNotes: true,
    canManageSettings: true,
    canManageUsers: true,
    canViewAudit: true,
  },
  accountant: {
    canManageClients: true,
    canManageQuotations: true,
    canIssueInvoices: true,
    canCancelInvoices: true,
    canRecordPayments: true,
    canManageExpenses: true,
    canManageNotes: true,
    canManageSettings: false,
    canManageUsers: false,
    canViewAudit: true,
  },
  billing_staff: {
    canManageClients: true,
    canManageQuotations: true,
    canIssueInvoices: true,
    canCancelInvoices: false,
    canRecordPayments: true,
    canManageExpenses: false,
    canManageNotes: false,
    canManageSettings: false,
    canManageUsers: false,
    canViewAudit: false,
  },
  read_only_staff: {
    canManageClients: false,
    canManageQuotations: false,
    canIssueInvoices: false,
    canCancelInvoices: false,
    canRecordPayments: false,
    canManageExpenses: false,
    canManageNotes: false,
    canManageSettings: false,
    canManageUsers: false,
    canViewAudit: false,
  },
};
