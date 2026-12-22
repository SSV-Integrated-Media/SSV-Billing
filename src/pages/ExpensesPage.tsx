import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileCheck2, Plus, Search, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { DEFAULT_GST_RATES, EXPENSE_CATEGORIES, ITC_OPTIONS, PAYMENT_METHOD_OPTIONS } from '@/lib/constants';
import { formatDateIN, formatINR, isValidGstin, round2 } from '@/lib/gst';
import type { Expense, ItcClassification, PaymentMethod } from '@/types';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Select,
  Textarea,
  statusBadgeTone,
} from '@/components/ui';

export function ExpensesPage() {
  const { financialYear, notify } = useApp();
  const { permissions } = useAuth();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [itcFilter, setItcFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);

  const [vendorName, setVendorName] = useState('');
  const [vendorGstin, setVendorGstin] = useState('');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [taxable, setTaxable] = useState(0);
  const [gstRate, setGstRate] = useState(18);
  const [taxMode, setTaxMode] = useState<'cgst_sgst' | 'igst' | 'none'>('cgst_sgst');
  const [itcClass, setItcClass] = useState<ItcClassification>('eligible');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'unpaid' | 'partial'>('paid');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [txRef, setTxRef] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('expenses')
        .select('*')
        .eq('financial_year', financialYear)
        .order('invoice_date', { ascending: false });
      if (error) notify('error', 'Failed to load expenses', error.message);
      setExpenses((data as Expense[]) || []);
    } finally {
      setLoading(false);
    }
  }, [financialYear, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const taxPreview = useMemo(() => {
    if (taxMode === 'none' || itcClass === 'non_gst' || gstRate === 0) {
      return { cgst: 0, sgst: 0, igst: 0, total: round2(taxable) };
    }
    const taxAmt = round2((taxable * gstRate) / 100);
    if (taxMode === 'igst') {
      return { cgst: 0, sgst: 0, igst: taxAmt, total: round2(taxable + taxAmt) };
    }
    const half = round2(taxAmt / 2);
    return { cgst: half, sgst: round2(taxAmt - half), igst: 0, total: round2(taxable + taxAmt) };
  }, [taxable, gstRate, taxMode, itcClass]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorName.trim()) {
      notify('error', 'Vendor name is required');
      return;
    }
    const cleanedGstin = vendorGstin.trim().toUpperCase();
    if (cleanedGstin && !isValidGstin(cleanedGstin)) {
      notify('error', 'Invalid Vendor GSTIN format');
      return;
    }

    setSaving(true);
    try {
      let attachmentPath = '';
      if (file) {
        const path = `expenses/${financialYear}/${Date.now()}-${file.name}`;
        const { error: upErr } = await supabase.storage.from('ssv-documents').upload(path, file);
        if (upErr) throw upErr;
        attachmentPath = path;
      }

      const { error } = await supabase.from('expenses').insert({
        financial_year: financialYear,
        vendor_name: vendorName.trim(),
        vendor_gstin: cleanedGstin || null,
        category,
        invoice_number: invoiceNumber.trim(),
        invoice_date: invoiceDate,
        description: description.trim(),
        taxable_amount: round2(taxable),
        gst_rate: taxMode === 'none' || itcClass === 'non_gst' ? 0 : gstRate,
        cgst_amount: taxPreview.cgst,
        sgst_amount: taxPreview.sgst,
        igst_amount: taxPreview.igst,
        total_amount: taxPreview.total,
        itc_classification: itcClass,
        payment_status: paymentStatus,
        payment_date: paymentDate || null,
        payment_method: method,
        transaction_ref: txRef.trim(),
        attachment_path: attachmentPath,
        notes: notes.trim(),
      });
      if (error) throw error;
      notify('success', 'Expense recorded', 'Input GST / ITC ledger updated automatically.');
      setModalOpen(false);
      setFile(null);
      await loadData();
    } catch (err) {
      notify('error', 'Failed to save expense', err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('expenses').delete().eq('id', deleteTarget.id);
    if (error) notify('error', 'Delete failed', error.message);
    else {
      notify('success', 'Expense deleted');
      setDeleteTarget(null);
      loadData();
    }
  };

  const filtered = expenses.filter((e) => {
    if (itcFilter !== 'all' && e.itc_classification !== itcFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [e.vendor_name, e.vendor_gstin, e.category, e.invoice_number, e.description]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, e) => {
        const tax = Number(e.cgst_amount) + Number(e.sgst_amount) + Number(e.igst_amount);
        acc.total += Number(e.total_amount);
        if (e.itc_classification === 'eligible') acc.eligibleItc += tax;
        if (e.itc_classification === 'ineligible') acc.ineligibleItc += tax;
        if (e.itc_classification === 'pending_reconciliation') acc.pendingItc += tax;
        return acc;
      },
      { total: 0, eligibleItc: 0, ineligibleItc: 0, pendingItc: 0 },
    );
  }, [filtered]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Expenses & Purchases"
        subtitle={`FY ${financialYear} • Track overheads, vendor GST bills & Input Tax Credit (ITC) eligibility.`}
        actions={
          permissions.canManageExpenses && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="w-4 h-4" /> Add Expense
            </Button>
          )
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5"><p className="text-[11px] text-slate-500">Total Expenses</p><p className="text-lg font-bold text-[#0B1F3A] tabular-nums">{formatINR(totals.total)}</p></Card>
        <Card className="p-3.5"><p className="text-[11px] text-emerald-700">Eligible ITC</p><p className="text-lg font-bold text-emerald-700 tabular-nums">{formatINR(totals.eligibleItc)}</p></Card>
        <Card className="p-3.5"><p className="text-[11px] text-amber-700">Pending Reconciliation</p><p className="text-lg font-bold text-amber-700 tabular-nums">{formatINR(totals.pendingItc)}</p></Card>
        <Card className="p-3.5"><p className="text-[11px] text-red-700">Ineligible ITC</p><p className="text-lg font-bold text-red-700 tabular-nums">{formatINR(totals.ineligibleItc)}</p></Card>
      </div>

      <Card className="p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor, GSTIN, bill #, category..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
          />
        </div>
        <select
          value={itcFilter}
          onChange={(e) => setItcFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">All ITC Classes</option>
          {ITC_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<FileCheck2 className="w-6 h-6" />} title="No expenses recorded" description="Record hosting, cloud, software, salary, and office expenses with vendor invoice PDFs." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Date</th>
                  <th className="px-4 py-3 text-left font-semibold">Vendor / GSTIN</th>
                  <th className="px-4 py-3 text-left font-semibold">Category</th>
                  <th className="px-4 py-3 text-left font-semibold">Bill #</th>
                  <th className="px-4 py-3 text-right font-semibold">Taxable</th>
                  <th className="px-4 py-3 text-right font-semibold">GST</th>
                  <th className="px-4 py-3 text-right font-semibold">Total</th>
                  <th className="px-4 py-3 text-left font-semibold">ITC Class</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((e) => {
                  const gst = Number(e.cgst_amount) + Number(e.sgst_amount) + Number(e.igst_amount);
                  return (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-500">{formatDateIN(e.invoice_date)}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0B1F3A]">{e.vendor_name}</p>
                        <p className="text-[10px] font-mono text-slate-400">{e.vendor_gstin || 'No GSTIN'}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{e.category}</td>
                      <td className="px-4 py-3 text-slate-500">{e.invoice_number || '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatINR(e.taxable_amount)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-cyan-700">{formatINR(gst)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold">{formatINR(e.total_amount)}</td>
                      <td className="px-4 py-3">
                        <Badge tone={statusBadgeTone(e.itc_classification)}>{e.itc_classification.replace(/_/g, ' ')}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {e.attachment_path && (
                            <button
                              onClick={async () => {
                                const { data } = await supabase.storage.from('ssv-documents').createSignedUrl(e.attachment_path, 300);
                                if (data?.signedUrl) window.open(data.signedUrl, '_blank');
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-[#1D4ED8] cursor-pointer"
                              title="Download Vendor Invoice PDF"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          )}
                          {permissions.canManageExpenses && (
                            <button
                              onClick={() => setDeleteTarget(e)}
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Expense / Purchase" size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Vendor Name" required value={vendorName} onChange={(e) => setVendorName(e.target.value)} />
            <Input label="Vendor GSTIN" value={vendorGstin} onChange={(e) => setVendorGstin(e.target.value.toUpperCase())} maxLength={15} placeholder="Optional 15-char GSTIN" />
            <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Input label="Vendor Invoice Number" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
            <Input label="Invoice Date" type="date" required value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
            <Select label="ITC Classification" value={itcClass} onChange={(e) => setItcClass(e.target.value as ItcClassification)}>
              {ITC_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </div>
          <Input label="Description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g., AWS Hosting March 2027" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input label="Taxable Amount (₹)" type="number" min="0" step="0.01" required value={taxable || ''} onChange={(e) => setTaxable(Number(e.target.value) || 0)} />
            <Select label="GST Rate (%)" disabled={itcClass === 'non_gst'} value={gstRate} onChange={(e) => setGstRate(Number(e.target.value))}>
              {DEFAULT_GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
            </Select>
            <Select label="Tax Split Mode" disabled={itcClass === 'non_gst'} value={taxMode} onChange={(e) => setTaxMode(e.target.value as typeof taxMode)}>
              <option value="cgst_sgst">Intra-State (CGST + SGST)</option>
              <option value="igst">Inter-State (IGST)</option>
              <option value="none">No GST</option>
            </Select>
          </div>
          <div className="p-3 rounded-xl bg-[#F4F7FB] grid grid-cols-4 gap-3 text-xs">
            <div><p className="text-slate-500">CGST</p><p className="font-bold tabular-nums">{formatINR(taxPreview.cgst)}</p></div>
            <div><p className="text-slate-500">SGST</p><p className="font-bold tabular-nums">{formatINR(taxPreview.sgst)}</p></div>
            <div><p className="text-slate-500">IGST</p><p className="font-bold tabular-nums">{formatINR(taxPreview.igst)}</p></div>
            <div><p className="text-slate-500">Total Amount</p><p className="font-extrabold text-[#0B1F3A] tabular-nums">{formatINR(taxPreview.total)}</p></div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Select label="Payment Status" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as typeof paymentStatus)}>
              <option value="paid">Paid</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partial</option>
            </Select>
            <Input label="Payment Date" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            <Select label="Payment Method" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <Input label="Transaction Reference" value={txRef} onChange={(e) => setTxRef(e.target.value)} />
            <label className="inline-flex items-center gap-2 px-3 py-2 mt-5 rounded-lg border border-dashed border-slate-300 text-xs font-medium text-slate-600 cursor-pointer hover:bg-slate-50 shrink-0">
              <Upload className="w-4 h-4 text-[#1D4ED8]" />
              <span>{file ? file.name : 'Attach Vendor PDF'}</span>
              <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
          </div>
          <Textarea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Save Expense</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        danger
        title="Delete Expense?"
        message={`Delete expense for ${deleteTarget?.vendor_name}? Its input GST entry will also be removed.`}
        confirmLabel="Delete"
      />
    </div>
  );
}
