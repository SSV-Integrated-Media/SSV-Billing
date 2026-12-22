import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Ban,
  CheckCircle2,
  CreditCard,
  Download,
  Edit2,
  Lock,
  Plus,
  Printer,
  ReceiptIndianRupee,
  Search,
  Share2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { INDIAN_STATES, SUPPLY_NATURE_OPTIONS } from '@/lib/constants';
import { calculateDocumentTotals, formatDateIN, formatINR, suggestSupplyNature } from '@/lib/gst';
import { generateInvoicePdf } from '@/lib/pdf';
import type { Client, Invoice, InvoiceDocType, LineItemInput, SupplyNature } from '@/types';
import { LineItemsEditor } from '@/components/billing/LineItemsEditor';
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

export function InvoicesPage() {
  const { financialYear, company, sacCodes, notify, globalSearch } = useApp();
  const { permissions } = useAuth();
  const navigate = useNavigate();

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [issueTarget, setIssueTarget] = useState<Invoice | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [docType, setDocType] = useState<InvoiceDocType>(company.composition_scheme ? 'bill_of_supply' : 'tax_invoice');
  const [clientId, setClientId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().slice(0, 10);
  });
  const [projectName, setProjectName] = useState('');
  const [posCode, setPosCode] = useState(company.state_code || '36');
  const [supplyNature, setSupplyNature] = useState<SupplyNature>('intra_state');
  const [reverseCharge, setReverseCharge] = useState(false);
  const [paymentTerms, setPaymentTerms] = useState(company.default_payment_terms || '');
  const [terms, setTerms] = useState(company.default_terms_conditions || '');
  const [notes, setNotes] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [items, setItems] = useState<LineItemInput[]>([
    {
      service_name: '',
      description: '',
      sac_code: company.default_sac_code || '998314',
      quantity: 1,
      unit: 'Nos',
      rate: 0,
      discount_percent: 0,
      gst_rate: company.default_gst_rate || 18,
    },
  ]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [iRes, cRes] = await Promise.all([
        supabase
          .from('invoices')
          .select('*, items:invoice_items(*)')
          .eq('financial_year', financialYear)
          .order('created_at', { ascending: false }),
        supabase.from('clients').select('*').eq('is_archived', false).order('client_name'),
      ]);
      if (iRes.error) notify('error', 'Failed to load invoices', iRes.error.message);
      setInvoices((iRes.data as Invoice[]) || []);
      setClients((cRes.data as Client[]) || []);
    } finally {
      setLoading(false);
    }
  }, [financialYear, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = (search || globalSearch).trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return [inv.invoice_number, inv.project_name, inv.client_snapshot?.business_name, inv.client_snapshot?.client_name, inv.client_snapshot?.gstin]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [invoices, search, globalSearch, statusFilter]);

  const openNew = () => {
    setEditing(null);
    const c = clients[0];
    setDocType(company.composition_scheme ? 'bill_of_supply' : 'tax_invoice');
    setClientId(c?.id || '');
    const pCode = c?.place_of_supply_code || company.state_code || '36';
    setPosCode(pCode);
    setSupplyNature(suggestSupplyNature({ supplierStateCode: company.state_code || '36', placeOfSupplyCode: pCode }));
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    const d = new Date();
    d.setDate(d.getDate() + 15);
    setDueDate(d.toISOString().slice(0, 10));
    setProjectName('');
    setReverseCharge(false);
    setPaymentTerms(company.default_payment_terms || '');
    setTerms(company.default_terms_conditions || '');
    setNotes('');
    setFollowUpDate('');
    setItems([
      {
        service_name: '',
        description: '',
        sac_code: company.default_sac_code || '998314',
        quantity: 1,
        unit: 'Nos',
        rate: 0,
        discount_percent: 0,
        gst_rate: company.composition_scheme ? 0 : company.default_gst_rate || 18,
      },
    ]);
    setModalOpen(true);
  };

  const openEdit = (inv: Invoice) => {
    if (inv.status !== 'draft') {
      notify('warning', 'Issued invoices are immutable', 'Use Credit/Debit Notes or cancellation for adjustments.');
      return;
    }
    setEditing(inv);
    setDocType(inv.doc_type);
    setClientId(inv.client_id);
    setInvoiceDate(inv.invoice_date);
    setDueDate(inv.due_date || '');
    setProjectName(inv.project_name || '');
    setPosCode(inv.place_of_supply_code);
    setSupplyNature(inv.supply_nature);
    setReverseCharge(inv.is_reverse_charge);
    setPaymentTerms(inv.payment_terms || '');
    setTerms(inv.terms_conditions || '');
    setNotes(inv.notes || '');
    setFollowUpDate(inv.follow_up_date || '');
    setItems(
      (inv.items || []).map((i) => ({
        service_name: i.service_name,
        description: i.description,
        sac_code: i.sac_code,
        quantity: Number(i.quantity),
        unit: i.unit,
        rate: Number(i.rate),
        discount_percent: Number(i.discount_percent),
        gst_rate: Number(i.gst_rate),
      })),
    );
    setModalOpen(true);
  };

  const handleSaveDraft = async (e: React.FormEvent, issueImmediately = false) => {
    e.preventDefault();
    const validItems = items.filter((i) => i.service_name.trim());
    if (!clientId || !validItems.length) {
      notify('error', 'Select a client and enter at least one line item');
      return;
    }

    setSaving(true);
    try {
      const client = clients.find((c) => c.id === clientId);
      const posName = INDIAN_STATES.find((s) => s.code === posCode)?.name || 'Telangana';
      const isBOS = docType === 'bill_of_supply';
      const totals = calculateDocumentTotals(validItems, supplyNature, {
        enableRoundOff: company.enable_round_off,
        isBillOfSupply: isBOS,
      });

      let invId = editing?.id;
      if (editing) {
        const { error } = await supabase
          .from('invoices')
          .update({
            doc_type: docType,
            invoice_date: invoiceDate,
            due_date: dueDate || null,
            client_id: clientId,
            project_name: projectName,
            company_snapshot: company,
            client_snapshot: client || {},
            supplier_state: company.state,
            supplier_state_code: company.state_code,
            place_of_supply: posName,
            place_of_supply_code: posCode,
            supply_nature: supplyNature,
            is_reverse_charge: reverseCharge,
            subtotal: totals.subtotal,
            discount_total: totals.discount_total,
            taxable_total: totals.taxable_total,
            cgst_total: totals.cgst_total,
            sgst_total: totals.sgst_total,
            igst_total: totals.igst_total,
            round_off: totals.round_off,
            grand_total: totals.grand_total,
            amount_in_words: totals.amount_in_words,
            outstanding_amount: totals.grand_total,
            payment_terms: paymentTerms,
            terms_conditions: terms,
            notes,
            follow_up_date: followUpDate || null,
          })
          .eq('id', editing.id);
        if (error) throw error;
        await supabase.from('invoice_items').delete().eq('invoice_id', editing.id);
      } else {
        const { data: invNo, error: numErr } = await supabase.rpc('next_document_number', {
          p_doc_type: docType,
          p_financial_year: financialYear,
        });
        if (numErr) throw numErr;

        const { data: inserted, error } = await supabase
          .from('invoices')
          .insert({
            invoice_number: invNo,
            doc_type: docType,
            financial_year: financialYear,
            invoice_date: invoiceDate,
            due_date: dueDate || null,
            client_id: clientId,
            project_name: projectName,
            company_snapshot: company,
            client_snapshot: client || {},
            supplier_state: company.state,
            supplier_state_code: company.state_code,
            place_of_supply: posName,
            place_of_supply_code: posCode,
            supply_nature: supplyNature,
            is_reverse_charge: reverseCharge,
            subtotal: totals.subtotal,
            discount_total: totals.discount_total,
            taxable_total: totals.taxable_total,
            cgst_total: totals.cgst_total,
            sgst_total: totals.sgst_total,
            igst_total: totals.igst_total,
            round_off: totals.round_off,
            grand_total: totals.grand_total,
            amount_in_words: totals.amount_in_words,
            outstanding_amount: totals.grand_total,
            status: 'draft',
            payment_terms: paymentTerms,
            terms_conditions: terms,
            notes,
            follow_up_date: followUpDate || null,
          })
          .select()
          .single();
        if (error) throw error;
        invId = inserted.id;
      }

      const { error: iErr } = await supabase.from('invoice_items').insert(
        totals.items.map((item, idx) => ({
          invoice_id: invId,
          sort_order: idx,
          service_name: item.service_name,
          description: item.description,
          sac_code: item.sac_code,
          quantity: item.quantity,
          unit: item.unit,
          rate: item.rate,
          discount_percent: item.discount_percent,
          discount_amount: item.discount_amount,
          taxable_value: item.taxable_value,
          gst_rate: item.gst_rate,
          cgst_rate: item.cgst_rate,
          cgst_amount: item.cgst_amount,
          sgst_rate: item.sgst_rate,
          sgst_amount: item.sgst_amount,
          igst_rate: item.igst_rate,
          igst_amount: item.igst_amount,
          line_total: item.line_total,
        })),
      );
      if (iErr) throw iErr;

      if (issueImmediately && invId) {
        const { error: issueErr } = await supabase.rpc('issue_invoice', { p_invoice_id: invId });
        if (issueErr) throw issueErr;
        notify('success', 'Invoice issued & locked', 'Posted to GST outward ledger.');
      } else {
        notify('success', editing ? 'Draft updated' : 'Draft invoice saved');
      }

      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify('error', 'Invoice save failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const confirmIssue = async () => {
    if (!issueTarget) return;
    setActionBusy(true);
    try {
      const { error } = await supabase.rpc('issue_invoice', { p_invoice_id: issueTarget.id });
      if (error) throw error;
      notify('success', `Invoice ${issueTarget.invoice_number} issued`, 'Financial & tax fields are now immutable.');
      setIssueTarget(null);
      await loadData();
    } catch (err) {
      notify('error', 'Failed to issue invoice', err instanceof Error ? err.message : 'Error');
    } finally {
      setActionBusy(false);
    }
  };

  const confirmCancel = async (reason?: string) => {
    if (!cancelTarget || !reason) return;
    setActionBusy(true);
    try {
      const { error } = await supabase.rpc('cancel_invoice', {
        p_invoice_id: cancelTarget.id,
        p_reason: reason,
      });
      if (error) throw error;
      notify('success', `Invoice ${cancelTarget.invoice_number} cancelled`, 'Retained in audit history.');
      setCancelTarget(null);
      await loadData();
    } catch (err) {
      notify('error', 'Cancellation failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setActionBusy(false);
    }
  };

  const shareInvoice = (inv: Invoice) => {
    const text = `${inv.doc_type === 'bill_of_supply' ? 'Bill of Supply' : 'GST Tax Invoice'} ${inv.invoice_number} from ${company.legal_name}. Amount: ${formatINR(inv.grand_total)}. Due: ${formatDateIN(inv.due_date)}. Outstanding: ${formatINR(inv.outstanding_amount)}.`;
    if (navigator.share) {
      navigator.share({ title: inv.invoice_number, text }).catch(() => {});
    } else {
      navigator.clipboard.writeText(text);
      notify('info', 'Invoice summary copied to clipboard');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales & GST Invoices"
        subtitle={`FY ${financialYear} • Tax Invoices & Bills of Supply. Issued invoices are immutable.`}
        actions={
          permissions.canIssueInvoices && (
            <Button onClick={openNew} disabled={clients.length === 0}>
              <Plus className="w-4 h-4" /> Create Invoice
            </Button>
          )
        }
      />

      <Card className="p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice #, client name, GSTIN, project..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="issued">Issued</option>
          <option value="partially_paid">Partially Paid</option>
          <option value="paid">Paid</option>
          <option value="overdue">Overdue</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ReceiptIndianRupee className="w-6 h-6" />}
            title="No invoices found"
            description="Create a GST Tax Invoice or Bill of Supply for your clients."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Invoice #</th>
                  <th className="px-4 py-3 text-left font-semibold">Client / PoS</th>
                  <th className="px-4 py-3 text-left font-semibold">Date / Due</th>
                  <th className="px-4 py-3 text-right font-semibold">Taxable</th>
                  <th className="px-4 py-3 text-right font-semibold">GST</th>
                  <th className="px-4 py-3 text-right font-semibold">Total</th>
                  <th className="px-4 py-3 text-right font-semibold">Outstanding</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => {
                  const totalGst = Number(inv.cgst_total) + Number(inv.sgst_total) + Number(inv.igst_total);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1 font-semibold text-[#1D4ED8]">
                          {inv.status !== 'draft' && <Lock className="w-3 h-3 text-slate-400" />}
                          {inv.invoice_number}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {inv.doc_type === 'bill_of_supply' ? 'Bill of Supply' : inv.supply_nature.replace(/_/g, ' ')}
                          {inv.is_reverse_charge ? ' • RCM' : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#0B1F3A]">
                          {inv.client_snapshot?.business_name || inv.client_snapshot?.client_name || '—'}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          PoS: {inv.place_of_supply} ({inv.place_of_supply_code})
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        <div>{formatDateIN(inv.invoice_date)}</div>
                        <div className="text-[10px]">Due: {formatDateIN(inv.due_date)}</div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatINR(inv.taxable_total)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-cyan-700">{formatINR(totalGst)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-[#0B1F3A]">
                        {formatINR(inv.grand_total)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-amber-700">
                        {formatINR(inv.outstanding_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={statusBadgeTone(inv.status)}>{inv.status.replace('_', ' ').toUpperCase()}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => generateInvoicePdf(inv, company, 'download')}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-[#1D4ED8] cursor-pointer"
                            title="Download A4 PDF"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => generateInvoicePdf(inv, company, 'print')}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                            title="Print"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => shareInvoice(inv)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-cyan-50 hover:text-[#0891B2] cursor-pointer"
                            title="Share"
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                          {inv.status === 'draft' && permissions.canIssueInvoices && (
                            <>
                              <button
                                onClick={() => openEdit(inv)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                                title="Edit Draft"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setIssueTarget(inv)}
                                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                                title="Issue Invoice"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {['issued', 'partially_paid', 'overdue'].includes(inv.status) && permissions.canRecordPayments && (
                            <button
                              onClick={() => navigate(`/payments?client=${inv.client_id}&invoice=${inv.id}`)}
                              className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              title="Record Payment"
                            >
                              <CreditCard className="w-4 h-4" />
                            </button>
                          )}
                          {inv.status !== 'draft' && inv.status !== 'cancelled' && permissions.canCancelInvoices && (
                            <button
                              onClick={() => setCancelTarget(inv)}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                              title="Cancel Invoice"
                            >
                              <Ban className="w-4 h-4" />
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

      {/* Invoice Form Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Draft ${editing.invoice_number}` : 'Create GST Tax Invoice / Bill of Supply'}
        subtitle={`Supplier State: ${company.state} (${company.state_code}) • FY ${financialYear}`}
        size="2xl"
      >
        <form onSubmit={(e) => handleSaveDraft(e, false)} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Select
              label="Document Type"
              value={docType}
              onChange={(e) => setDocType(e.target.value as InvoiceDocType)}
            >
              <option value="tax_invoice">GST Tax Invoice</option>
              <option value="bill_of_supply">Bill of Supply (Exempt / Composition)</option>
            </Select>
            <Select
              label="Client"
              required
              value={clientId}
              onChange={(e) => {
                const id = e.target.value;
                setClientId(id);
                const c = clients.find((x) => x.id === id);
                if (c) {
                  setPosCode(c.place_of_supply_code);
                  setSupplyNature(
                    suggestSupplyNature({
                      supplierStateCode: company.state_code || '36',
                      placeOfSupplyCode: c.place_of_supply_code,
                    }),
                  );
                }
              }}
            >
              <option value="">Select client...</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.business_name || c.client_name} {c.gstin ? `(${c.gstin})` : ''}
                </option>
              ))}
            </Select>
            <Input
              label="Invoice Date"
              type="date"
              required
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
            />
            <Input
              label="Due Date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <Select
              label="Place of Supply"
              value={posCode}
              onChange={(e) => {
                const code = e.target.value;
                setPosCode(code);
                setSupplyNature(
                  suggestSupplyNature({
                    supplierStateCode: company.state_code || '36',
                    placeOfSupplyCode: code,
                  }),
                );
              }}
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
            <Select
              label="Nature of Supply (Tax Rule)"
              value={supplyNature}
              onChange={(e) => setSupplyNature(e.target.value as SupplyNature)}
            >
              {SUPPLY_NATURE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
            <Input
              label="Project Name"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Optional project reference"
            />
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pb-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={reverseCharge}
                onChange={(e) => setReverseCharge(e.target.checked)}
                className="rounded border-slate-300 text-[#1D4ED8]"
              />
              Reverse Charge (RCM) Applicable
            </label>
          </div>

          <LineItemsEditor
            items={items}
            onChange={setItems}
            supplyNature={supplyNature}
            sacCodes={sacCodes}
            defaultSac={company.default_sac_code}
            defaultGstRate={company.default_gst_rate}
            enableRoundOff={company.enable_round_off}
            isBillOfSupply={docType === 'bill_of_supply'}
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Textarea label="Payment Terms" rows={2} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} />
            <Textarea label="Terms & Conditions" rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} />
            <div className="space-y-2">
              <Input label="Follow-up Date (optional)" type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
              <Input label="Internal Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="secondary" loading={saving}>Save Draft</Button>
            <Button
              type="button"
              loading={saving}
              onClick={(e) => handleSaveDraft(e as unknown as React.FormEvent, true)}
            >
              <CheckCircle2 className="w-4 h-4" /> Save &amp; Issue Invoice
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(issueTarget)}
        onClose={() => setIssueTarget(null)}
        onConfirm={confirmIssue}
        loading={actionBusy}
        title={`Issue Invoice ${issueTarget?.invoice_number}?`}
        message="Issuing locks all financial, customer snapshot, and GST fields permanently and posts the entry to the outward GST ledger. Corrections afterwards require a Credit/Debit Note."
        confirmLabel="Issue & Lock Invoice"
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={confirmCancel}
        loading={actionBusy}
        danger
        requireReason
        reasonLabel="Mandatory Cancellation Reason"
        title={`Cancel Invoice ${cancelTarget?.invoice_number}?`}
        message="Cancelled invoices remain permanently in the audit history. Invoices with active payments/advances cannot be cancelled directly—use a Credit Note."
        confirmLabel="Cancel Invoice"
      />
    </div>
  );
}
