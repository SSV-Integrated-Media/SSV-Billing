import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { formatINR, toCsvAndDownload } from '@/lib/gst';
import { exportToExcel } from '@/lib/excel';
import { generateReportPdf } from '@/lib/pdf';
import type { AdvanceReceipt, CreditDebitNote, Expense, Invoice } from '@/types';
import { Badge, Button, Card, LoadingState, PageHeader, StatCard } from '@/components/ui';

type GstReportTab =
  | 'gstr1'
  | 'gstr3b'
  | 'sales'
  | 'purchase'
  | 'advances'
  | 'notes'
  | 'output_summary'
  | 'input_summary'
  | 'sac_summary'
  | 'monthly_summary';

const TABS: Array<{ id: GstReportTab; label: string }> = [
  { id: 'gstr1', label: 'GSTR-1 Prep' },
  { id: 'gstr3b', label: 'GSTR-3B Prep' },
  { id: 'sales', label: 'Sales Register' },
  { id: 'purchase', label: 'Purchase Register' },
  { id: 'advances', label: 'Advance Register' },
  { id: 'notes', label: 'CN/DN Register' },
  { id: 'output_summary', label: 'Output GST' },
  { id: 'input_summary', label: 'Input GST / ITC' },
  { id: 'sac_summary', label: 'SAC-wise Summary' },
  { id: 'monthly_summary', label: 'Monthly GST' },
];

export function GstManagementPage() {
  const { financialYear, company, notify } = useApp();
  const [activeTab, setActiveTab] = useState<GstReportTab>('gstr1');
  const [monthFilter, setMonthFilter] = useState('all'); // 'all' | '01'..'12' | 'Q1'..'Q4'
  const [loading, setLoading] = useState(true);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [advances, setAdvances] = useState<AdvanceReceipt[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditDebitNote[]>([]);
  const [debitNotes, setDebitNotes] = useState<CreditDebitNote[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [iRes, eRes, aRes, cnRes, dnRes] = await Promise.all([
        supabase.from('invoices').select('*, items:invoice_items(*)').eq('financial_year', financialYear).not('status', 'in', '("draft","cancelled")'),
        supabase.from('expenses').select('*').eq('financial_year', financialYear),
        supabase.from('advance_receipts').select('*').eq('financial_year', financialYear).eq('is_cancelled', false),
        supabase.from('credit_notes').select('*').eq('financial_year', financialYear).eq('status', 'issued'),
        supabase.from('debit_notes').select('*').eq('financial_year', financialYear).eq('status', 'issued'),
      ]);
      if (iRes.error) notify('error', 'Failed to load GST records', iRes.error.message);
      setInvoices((iRes.data as Invoice[]) || []);
      setExpenses((eRes.data as Expense[]) || []);
      setAdvances((aRes.data as AdvanceReceipt[]) || []);
      setCreditNotes((cnRes.data as CreditDebitNote[]) || []);
      setDebitNotes((dnRes.data as CreditDebitNote[]) || []);
    } finally {
      setLoading(false);
    }
  }, [financialYear, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const inPeriod = useCallback(
    (dateStr: string) => {
      if (monthFilter === 'all') return true;
      const m = Number(dateStr.slice(5, 7));
      if (monthFilter === 'Q1') return m >= 4 && m <= 6;
      if (monthFilter === 'Q2') return m >= 7 && m <= 9;
      if (monthFilter === 'Q3') return m >= 10 && m <= 12;
      if (monthFilter === 'Q4') return m >= 1 && m <= 3;
      return String(m).padStart(2, '0') === monthFilter;
    },
    [monthFilter],
  );

  const fInv = useMemo(() => invoices.filter((i) => inPeriod(i.invoice_date)), [invoices, inPeriod]);
  const fExp = useMemo(() => expenses.filter((e) => inPeriod(e.invoice_date)), [expenses, inPeriod]);
  const fAdv = useMemo(() => advances.filter((a) => inPeriod(a.receipt_date)), [advances, inPeriod]);
  const fCn = useMemo(() => creditNotes.filter((c) => inPeriod(c.note_date) && c.classification === 'gst_statutory'), [creditNotes, inPeriod]);
  const fDn = useMemo(() => debitNotes.filter((d) => inPeriod(d.note_date) && d.classification === 'gst_statutory'), [debitNotes, inPeriod]);

  const summary = useMemo(() => {
    const outTaxable = fInv.reduce((s, i) => s + Number(i.taxable_total), 0);
    const outCgst = fInv.reduce((s, i) => s + Number(i.cgst_total), 0) + fDn.reduce((s, d) => s + Number(d.cgst_total), 0) - fCn.reduce((s, c) => s + Number(c.cgst_total), 0);
    const outSgst = fInv.reduce((s, i) => s + Number(i.sgst_total), 0) + fDn.reduce((s, d) => s + Number(d.sgst_total), 0) - fCn.reduce((s, c) => s + Number(c.sgst_total), 0);
    const outIgst = fInv.reduce((s, i) => s + Number(i.igst_total), 0) + fDn.reduce((s, d) => s + Number(d.igst_total), 0) - fCn.reduce((s, c) => s + Number(c.igst_total), 0);
    const advGst = fAdv.filter((a) => a.is_gst_applicable).reduce((s, a) => s + Number(a.cgst_amount) + Number(a.sgst_amount) + Number(a.igst_amount), 0);
    const eligItc = fExp.filter((e) => e.itc_classification === 'eligible').reduce((s, e) => s + Number(e.cgst_amount) + Number(e.sgst_amount) + Number(e.igst_amount), 0);
    const ineligItc = fExp.filter((e) => e.itc_classification === 'ineligible').reduce((s, e) => s + Number(e.cgst_amount) + Number(e.sgst_amount) + Number(e.igst_amount), 0);
    const pendingItc = fExp.filter((e) => e.itc_classification === 'pending_reconciliation').reduce((s, e) => s + Number(e.cgst_amount) + Number(e.sgst_amount) + Number(e.igst_amount), 0);
    const outTotal = outCgst + outSgst + outIgst;
    return { outTaxable, outCgst, outSgst, outIgst, outTotal, advGst, eligItc, ineligItc, pendingItc, netLiability: Math.max(0, outTotal - eligItc) };
  }, [fInv, fExp, fAdv, fCn, fDn]);

  const currentExportRows = useMemo((): Array<Record<string, unknown>> => {
    switch (activeTab) {
      case 'gstr1':
      case 'sales':
        return fInv.map((i) => ({
          Invoice_No: i.invoice_number,
          Date: i.invoice_date,
          Client: i.client_snapshot?.business_name || i.client_snapshot?.client_name || '',
          GSTIN: i.client_snapshot?.gstin || 'URP',
          POS_Code: i.place_of_supply_code,
          Supply_Nature: i.supply_nature,
          RCM: i.is_reverse_charge ? 'Y' : 'N',
          Taxable_Value: i.taxable_total,
          CGST: i.cgst_total,
          SGST: i.sgst_total,
          IGST: i.igst_total,
          Grand_Total: i.grand_total,
        }));
      case 'purchase':
      case 'input_summary':
        return fExp.map((e) => ({
          Date: e.invoice_date,
          Vendor: e.vendor_name,
          Vendor_GSTIN: e.vendor_gstin || '',
          Invoice_No: e.invoice_number,
          Category: e.category,
          ITC_Class: e.itc_classification,
          Taxable: e.taxable_amount,
          CGST: e.cgst_amount,
          SGST: e.sgst_amount,
          IGST: e.igst_amount,
          Total: e.total_amount,
        }));
      case 'advances':
        return fAdv.map((a) => ({
          Voucher_No: a.voucher_number,
          Date: a.receipt_date,
          Client: a.client_snapshot?.business_name || a.client_snapshot?.client_name || '',
          Treatment: a.gst_treatment,
          Taxable: a.taxable_value,
          CGST: a.cgst_amount,
          SGST: a.sgst_amount,
          IGST: a.igst_amount,
          Gross: a.gross_amount,
          Unadjusted: a.unadjusted_amount,
        }));
      case 'notes':
        return [
          ...fCn.map((c) => ({ Type: 'Credit Note', Number: c.note_number, Date: c.note_date, Orig_Invoice: c.original_invoice_number, Client: c.client_snapshot?.business_name || c.client_snapshot?.client_name || '', Taxable: -c.taxable_total, CGST: -c.cgst_total, SGST: -c.sgst_total, IGST: -c.igst_total, Total: -c.grand_total })),
          ...fDn.map((d) => ({ Type: 'Debit Note', Number: d.note_number, Date: d.note_date, Orig_Invoice: d.original_invoice_number, Client: d.client_snapshot?.business_name || d.client_snapshot?.client_name || '', Taxable: d.taxable_total, CGST: d.cgst_total, SGST: d.sgst_total, IGST: d.igst_total, Total: d.grand_total })),
        ];
      case 'sac_summary': {
        const map = new Map<string, { sac: string; qty: number; taxable: number; cgst: number; sgst: number; igst: number }>();
        fInv.forEach((inv) => {
          (inv.items || []).forEach((item) => {
            const cur = map.get(item.sac_code) || { sac: item.sac_code, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
            cur.qty += Number(item.quantity);
            cur.taxable += Number(item.taxable_value);
            cur.cgst += Number(item.cgst_amount);
            cur.sgst += Number(item.sgst_amount);
            cur.igst += Number(item.igst_amount);
            map.set(item.sac_code, cur);
          });
        });
        return Array.from(map.values()).map((r) => ({ SAC_Code: r.sac, Quantity: r.qty, Taxable: r.taxable, CGST: r.cgst, SGST: r.sgst, IGST: r.igst, Total_Tax: r.cgst + r.sgst + r.igst }));
      }
      case 'monthly_summary': {
        const map = new Map<string, { month: string; taxable: number; outGst: number; itc: number }>();
        fInv.forEach((i) => {
          const m = i.invoice_date.slice(0, 7);
          const cur = map.get(m) || { month: m, taxable: 0, outGst: 0, itc: 0 };
          cur.taxable += Number(i.taxable_total);
          cur.outGst += Number(i.cgst_total) + Number(i.sgst_total) + Number(i.igst_total);
          map.set(m, cur);
        });
        fExp.filter((e) => e.itc_classification === 'eligible').forEach((e) => {
          const m = e.invoice_date.slice(0, 7);
          const cur = map.get(m) || { month: m, taxable: 0, outGst: 0, itc: 0 };
          cur.itc += Number(e.cgst_amount) + Number(e.sgst_amount) + Number(e.igst_amount);
          map.set(m, cur);
        });
        return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month)).map((r) => ({
          Month: r.month, Taxable_Sales: r.taxable, Output_GST: r.outGst, Eligible_ITC: r.itc, Net_Payable: Math.max(0, r.outGst - r.itc),
        }));
      }
      default:
        return [
          { Line: 'Outward Taxable Supplies', Taxable: summary.outTaxable, CGST: summary.outCgst, SGST: summary.outSgst, IGST: summary.outIgst, Total_Tax: summary.outTotal },
          { Line: 'Advances Received (GST)', Taxable: '-', CGST: '-', SGST: '-', IGST: '-', Total_Tax: summary.advGst },
          { Line: 'Eligible Input Tax Credit (ITC)', Taxable: '-', CGST: '-', SGST: '-', IGST: '-', Total_Tax: summary.eligItc },
          { Line: 'Ineligible ITC', Taxable: '-', CGST: '-', SGST: '-', IGST: '-', Total_Tax: summary.ineligItc },
          { Line: 'Pending ITC Reconciliation', Taxable: '-', CGST: '-', SGST: '-', IGST: '-', Total_Tax: summary.pendingItc },
          { Line: 'Estimated Net GST Payable', Taxable: '-', CGST: '-', SGST: '-', IGST: '-', Total_Tax: summary.netLiability },
        ];
    }
  }, [activeTab, fInv, fExp, fAdv, fCn, fDn, summary]);

  const handleExportExcel = () => {
    exportToExcel(`SSV-${activeTab}-${financialYear}`, [{ name: activeTab, rows: currentExportRows }]);
    notify('success', 'Excel exported');
  };

  const handleExportCsv = () => {
    toCsvAndDownload(`SSV-${activeTab}-${financialYear}`, currentExportRows);
    notify('success', 'CSV exported');
  };

  const handleExportPdf = () => {
    if (!currentExportRows.length) return;
    const cols = Object.keys(currentExportRows[0]);
    const rows = currentExportRows.map((r) => cols.map((c) => String(r[c] ?? '')));
    generateReportPdf(`GST Report: ${activeTab.toUpperCase()}`, `FY ${financialYear} | Period: ${monthFilter}`, cols, rows, company, `SSV-${activeTab}-${financialYear}`);
    notify('success', 'PDF exported');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="GST Management & Preparation"
        subtitle={`FY ${financialYear} • Outward GST, Input ITC, GSTR-1 / GSTR-3B prep & registers.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Full FY {financialYear}</option>
              <option value="Q1">Q1 (Apr – Jun)</option>
              <option value="Q2">Q2 (Jul – Sep)</option>
              <option value="Q3">Q3 (Oct – Dec)</option>
              <option value="Q4">Q4 (Jan – Mar)</option>
              {['04', '05', '06', '07', '08', '09', '10', '11', '12', '01', '02', '03'].map((m) => (
                <option key={m} value={m}>Month {m}</option>
              ))}
            </select>
            <Button variant="outline" size="sm" onClick={handleExportExcel}>
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="w-3.5 h-3.5" /> CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={handleExportPdf}>
              <FileText className="w-3.5 h-3.5" /> PDF
            </Button>
          </div>
        }
      />

      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
        <AlertCircle className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
        <p>
          These are <strong>preparation reports</strong> calculated from issued SSV documents. They are{' '}
          <strong>NOT automatically filed</strong> on the GST portal. Reconcile with GSTR-2B and file via the
          authorised GST portal or your CA/GSP integration.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Output GST Liability" value={formatINR(summary.outTotal)} sub={`Taxable: ${formatINR(summary.outTaxable, false)}`} icon={<FileText className="w-5 h-5" />} accent="blue" />
        <StatCard label="Eligible ITC" value={formatINR(summary.eligItc)} sub={`Pending: ${formatINR(summary.pendingItc, false)}`} icon={<FileSpreadsheet className="w-5 h-5" />} accent="green" />
        <StatCard label="GST on Advances" value={formatINR(summary.advGst)} sub={`${fAdv.length} vouchers`} icon={<Badge tone="cyan">ADV</Badge>} accent="cyan" />
        <StatCard label="Est. Net Payable" value={formatINR(summary.netLiability)} sub="Outward GST minus Eligible ITC" icon={<AlertCircle className="w-5 h-5" />} accent="navy" />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              activeTab === t.id ? 'bg-[#0B1F3A] text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : currentExportRows.length === 0 ? (
          <p className="py-12 text-center text-xs text-slate-400">No records match the selected GST period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  {Object.keys(currentExportRows[0]).map((col) => (
                    <th key={col} className="px-3.5 py-2.5 text-left font-semibold whitespace-nowrap">
                      {col.replace(/_/g, ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currentExportRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {Object.values(row).map((val, cIdx) => (
                      <td key={cIdx} className="px-3.5 py-2.5 whitespace-nowrap tabular-nums text-slate-700">
                        {typeof val === 'number' ? formatINR(val) : String(val ?? '—')}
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
  );
}
