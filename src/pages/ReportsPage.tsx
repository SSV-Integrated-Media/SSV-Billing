import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, FileSpreadsheet, FileText } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { formatINR, getFyDateRange } from '@/lib/gst';
import { exportToExcel } from '@/lib/excel';
import { generateReportPdf } from '@/lib/pdf';
import type { AdvanceReceipt, Expense, Invoice, Payment } from '@/types';
import { Button, Card, LoadingState, PageHeader } from '@/components/ui';

type ReportId =
  | 'daily_sales'
  | 'monthly_sales'
  | 'yearly_sales'
  | 'client_sales'
  | 'project_sales'
  | 'total_collection'
  | 'outstanding'
  | 'advance_balance'
  | 'expense_report'
  | 'vendor_report'
  | 'gst_report'
  | 'pnl'
  | 'payment_method';

const REPORTS: Array<{ id: ReportId; label: string }> = [
  { id: 'daily_sales', label: 'Daily Sales' },
  { id: 'monthly_sales', label: 'Monthly Sales' },
  { id: 'yearly_sales', label: 'Yearly Sales' },
  { id: 'client_sales', label: 'Client-wise Sales' },
  { id: 'project_sales', label: 'Project-wise Sales' },
  { id: 'total_collection', label: 'Total Collection' },
  { id: 'outstanding', label: 'Outstanding Payments' },
  { id: 'advance_balance', label: 'Advance Balance' },
  { id: 'expense_report', label: 'Expense Report' },
  { id: 'vendor_report', label: 'Vendor Report' },
  { id: 'gst_report', label: 'GST Report' },
  { id: 'pnl', label: 'Profit & Loss' },
  { id: 'payment_method', label: 'Payment Methods' },
];

export function ReportsPage() {
  const { financialYear, company, notify } = useApp();
  const [reportId, setReportId] = useState<ReportId>('monthly_sales');
  const fyRange = getFyDateRange(financialYear);
  const [startDate, setStartDate] = useState(fyRange.start);
  const [endDate, setEndDate] = useState(fyRange.end);
  const [loading, setLoading] = useState(true);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [advances, setAdvances] = useState<AdvanceReceipt[]>([]);

  useEffect(() => {
    const r = getFyDateRange(financialYear);
    setStartDate(r.start);
    setEndDate(r.end);
  }, [financialYear]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [iRes, pRes, eRes, aRes] = await Promise.all([
        supabase.from('invoices').select('*').not('status', 'in', '("draft","cancelled")').gte('invoice_date', startDate).lte('invoice_date', endDate),
        supabase.from('payments').select('*').eq('is_cancelled', false).gte('payment_date', startDate).lte('payment_date', endDate),
        supabase.from('expenses').select('*').gte('invoice_date', startDate).lte('invoice_date', endDate),
        supabase.from('advance_receipts').select('*').eq('is_cancelled', false).gte('receipt_date', startDate).lte('receipt_date', endDate),
      ]);
      setInvoices((iRes.data as Invoice[]) || []);
      setPayments((pRes.data as Payment[]) || []);
      setExpenses((eRes.data as Expense[]) || []);
      setAdvances((aRes.data as AdvanceReceipt[]) || []);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const tableRows = useMemo((): Array<Record<string, unknown>> => {
    switch (reportId) {
      case 'daily_sales':
        return invoices.map((i) => ({ Date: i.invoice_date, Invoice_No: i.invoice_number, Client: i.client_snapshot?.business_name || i.client_snapshot?.client_name || '', Taxable: i.taxable_total, GST: Number(i.cgst_total) + Number(i.sgst_total) + Number(i.igst_total), Total: i.grand_total }));
      case 'monthly_sales': {
        const m = new Map<string, { Month: string; Count: number; Taxable: number; GST: number; Total: number }>();
        invoices.forEach((i) => {
          const k = i.invoice_date.slice(0, 7);
          const cur = m.get(k) || { Month: k, Count: 0, Taxable: 0, GST: 0, Total: 0 };
          cur.Count += 1;
          cur.Taxable += Number(i.taxable_total);
          cur.GST += Number(i.cgst_total) + Number(i.sgst_total) + Number(i.igst_total);
          cur.Total += Number(i.grand_total);
          m.set(k, cur);
        });
        return Array.from(m.values()).sort((a, b) => a.Month.localeCompare(b.Month));
      }
      case 'yearly_sales': {
        const m = new Map<string, { FY: string; Invoices: number; Taxable: number; GST: number; Total: number }>();
        invoices.forEach((i) => {
          const cur = m.get(i.financial_year) || { FY: i.financial_year, Invoices: 0, Taxable: 0, GST: 0, Total: 0 };
          cur.Invoices += 1;
          cur.Taxable += Number(i.taxable_total);
          cur.GST += Number(i.cgst_total) + Number(i.sgst_total) + Number(i.igst_total);
          cur.Total += Number(i.grand_total);
          m.set(i.financial_year, cur);
        });
        return Array.from(m.values());
      }
      case 'client_sales': {
        const m = new Map<string, { Client: string; Invoices: number; Billed: number; Outstanding: number }>();
        invoices.forEach((i) => {
          const name = i.client_snapshot?.business_name || i.client_snapshot?.client_name || 'Unknown';
          const cur = m.get(name) || { Client: name, Invoices: 0, Billed: 0, Outstanding: 0 };
          cur.Invoices += 1;
          cur.Billed += Number(i.grand_total);
          cur.Outstanding += Number(i.outstanding_amount);
          m.set(name, cur);
        });
        return Array.from(m.values()).sort((a, b) => b.Billed - a.Billed);
      }
      case 'project_sales': {
        const m = new Map<string, { Project: string; Invoices: number; Taxable: number; Total: number }>();
        invoices.forEach((i) => {
          const p = i.project_name || 'General / Unassigned';
          const cur = m.get(p) || { Project: p, Invoices: 0, Taxable: 0, Total: 0 };
          cur.Invoices += 1;
          cur.Taxable += Number(i.taxable_total);
          cur.Total += Number(i.grand_total);
          m.set(p, cur);
        });
        return Array.from(m.values());
      }
      case 'total_collection':
        return payments.map((p) => ({ Date: p.payment_date, Receipt: p.receipt_number, Client: p.client_snapshot?.business_name || p.client_snapshot?.client_name || '', Method: p.payment_method.toUpperCase(), Amount: p.amount, Unallocated: p.unallocated_amount }));
      case 'outstanding':
        return invoices.filter((i) => Number(i.outstanding_amount) > 0).map((i) => ({ Invoice: i.invoice_number, Date: i.invoice_date, Due: i.due_date || '', Client: i.client_snapshot?.business_name || i.client_snapshot?.client_name || '', Total: i.grand_total, Paid: i.amount_paid, Outstanding: i.outstanding_amount }));
      case 'advance_balance':
        return advances.map((a) => ({ Voucher: a.voucher_number, Date: a.receipt_date, Client: a.client_snapshot?.business_name || a.client_snapshot?.client_name || '', Received: a.gross_amount, Adjusted: a.adjusted_amount, Balance: a.unadjusted_amount }));
      case 'expense_report':
        return expenses.map((e) => ({ Date: e.invoice_date, Vendor: e.vendor_name, Category: e.category, Taxable: e.taxable_amount, GST: Number(e.cgst_amount) + Number(e.sgst_amount) + Number(e.igst_amount), Total: e.total_amount }));
      case 'vendor_report': {
        const m = new Map<string, { Vendor: string; Bills: number; Taxable: number; GST: number; Total: number }>();
        expenses.forEach((e) => {
          const cur = m.get(e.vendor_name) || { Vendor: e.vendor_name, Bills: 0, Taxable: 0, GST: 0, Total: 0 };
          cur.Bills += 1;
          cur.Taxable += Number(e.taxable_amount);
          cur.GST += Number(e.cgst_amount) + Number(e.sgst_amount) + Number(e.igst_amount);
          cur.Total += Number(e.total_amount);
          m.set(e.vendor_name, cur);
        });
        return Array.from(m.values()).sort((a, b) => b.Total - a.Total);
      }
      case 'gst_report':
        return [
          { Metric: 'Output CGST', Amount: invoices.reduce((s, i) => s + Number(i.cgst_total), 0) },
          { Metric: 'Output SGST', Amount: invoices.reduce((s, i) => s + Number(i.sgst_total), 0) },
          { Metric: 'Output IGST', Amount: invoices.reduce((s, i) => s + Number(i.igst_total), 0) },
          { Metric: 'Eligible Input ITC', Amount: expenses.filter((e) => e.itc_classification === 'eligible').reduce((s, e) => s + Number(e.cgst_amount) + Number(e.sgst_amount) + Number(e.igst_amount), 0) },
        ];
      case 'pnl': {
        const income = invoices.reduce((s, i) => s + Number(i.taxable_total), 0);
        const exp = expenses.reduce((s, e) => s + Number(e.taxable_amount), 0);
        return [
          { Head: 'Total Operating Revenue (Taxable)', Amount: income },
          { Head: 'Total Operating Expenses (Excl. GST)', Amount: exp },
          { Head: 'Net Profit / (Loss)', Amount: income - exp },
        ];
      }
      case 'payment_method': {
        const m = new Map<string, { Method: string; Count: number; Total: number }>();
        payments.forEach((p) => {
          const k = p.payment_method.toUpperCase();
          const cur = m.get(k) || { Method: k, Count: 0, Total: 0 };
          cur.Count += 1;
          cur.Total += Number(p.amount);
          m.set(k, cur);
        });
        return Array.from(m.values());
      }
    }
  }, [reportId, invoices, payments, expenses, advances]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Filter by date range and export any report to Excel or PDF."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white" />
            <span className="text-xs text-slate-400">to</span>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white" />
            <Button variant="outline" size="sm" onClick={() => {
              exportToExcel(`SSV-${reportId}`, [{ name: reportId, rows: tableRows }]);
              notify('success', 'Excel report downloaded');
            }}>
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
            </Button>
            <Button variant="secondary" size="sm" onClick={() => {
              if (!tableRows.length) return;
              const cols = Object.keys(tableRows[0]);
              const rows = tableRows.map((r) => cols.map((c) => typeof r[c] === 'number' ? String(r[c]) : String(r[c] ?? '')));
              generateReportPdf(REPORTS.find((r) => r.id === reportId)?.label || reportId, `${startDate} to ${endDate}`, cols, rows, company, `SSV-${reportId}`);
              notify('success', 'PDF report downloaded');
            }}>
              <FileText className="w-3.5 h-3.5" /> PDF
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="p-2 lg:col-span-3 h-fit space-y-0.5">
          {REPORTS.map((r) => (
            <button
              key={r.id}
              onClick={() => setReportId(r.id)}
              className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg text-left cursor-pointer ${
                reportId === r.id ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span>{r.label}</span>
            </button>
          ))}
        </Card>

        <Card className="lg:col-span-9 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B1F3A]">{REPORTS.find((r) => r.id === reportId)?.label}</h3>
            <span className="text-xs text-slate-400">{tableRows.length} rows</span>
          </div>
          {loading ? (
            <LoadingState />
          ) : tableRows.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">No records in selected date range.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    {Object.keys(tableRows[0]).map((c) => (
                      <th key={c} className="px-4 py-2.5 text-left font-semibold whitespace-nowrap">{c.replace(/_/g, ' ')}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tableRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      {Object.entries(row).map(([k, v], ci) => (
                        <td key={ci} className="px-4 py-2.5 whitespace-nowrap tabular-nums">
                          {typeof v === 'number' && !['Count', 'Invoices', 'Bills'].includes(k) ? formatINR(v) : String(v ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
