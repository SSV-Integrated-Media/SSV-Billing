import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Download, Plus, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { DEFAULT_GST_RATES, INDIAN_STATES, PAYMENT_METHOD_OPTIONS, SUPPLY_NATURE_OPTIONS } from '@/lib/constants';
import { calculateAdvanceGst, formatDateIN, formatINR, suggestSupplyNature } from '@/lib/gst';
import { generateAdvanceVoucherPdf } from '@/lib/pdf';
import type { AdvanceReceipt, Client, Invoice, PaymentMethod, Quotation, SupplyNature } from '@/types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui';

export function AdvancesPage() {
  const { financialYear, company, notify } = useApp();
  const { permissions } = useAuth();
  const [rows, setRows] = useState<AdvanceReceipt[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [clientId, setClientId] = useState('');
  const [quotationId, setQuotationId] = useState('');
  const [projectName, setProjectName] = useState('');
  const [customProjectMode, setCustomProjectMode] = useState(false);
  const [expectedAmt, setExpectedAmt] = useState(0);
  const [amount, setAmount] = useState(0);
  const [receiptDate, setReceiptDate] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [txRef, setTxRef] = useState('');
  const [bankDetails, setBankDetails] = useState('');
  const [treatment, setTreatment] = useState<'inclusive' | 'exclusive' | 'non_gst' | 'exempt'>('inclusive');
  const [gstRate, setGstRate] = useState(company.default_gst_rate || 18);
  const [posCode, setPosCode] = useState(company.state_code || '36');
  const [supplyNature, setSupplyNature] = useState<SupplyNature>('intra_state');
  const [sacCode, setSacCode] = useState(company.default_sac_code || '998314');
  const [notes, setNotes] = useState('');

  // Allocation modal
  const [allocTarget, setAllocTarget] = useState<AdvanceReceipt | null>(null);
  const [allocInvoiceId, setAllocInvoiceId] = useState('');
  const [allocAmount, setAllocAmount] = useState(0);
  const [allocNotes, setAllocNotes] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, cRes, qRes, iRes] = await Promise.all([
        supabase.from('advance_receipts').select('*').eq('financial_year', financialYear).order('receipt_date', { ascending: false }),
        supabase.from('clients').select('*').eq('is_archived', false).order('client_name'),
        supabase.from('quotations').select('*').eq('financial_year', financialYear).order('created_at', { ascending: false }),
        supabase.from('invoices').select('*').in('status', ['issued', 'partially_paid', 'overdue']).order('invoice_date', { ascending: false }),
      ]);
      if (aRes.error) notify('error', 'Failed to load advances', aRes.error.message);
      setRows((aRes.data as AdvanceReceipt[]) || []);
      setClients((cRes.data as Client[]) || []);
      setQuotations((qRes.data as Quotation[]) || []);
      setInvoices((iRes.data as Invoice[]) || []);
    } finally {
      setLoading(false);
    }
  }, [financialYear, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const preview = calculateAdvanceGst({ amount, gstRate, treatment, supplyNature });

  const projectOptions = useMemo(() => {
    const names = new Set<string>();
    quotations
      .filter((q) => !clientId || q.client_id === clientId)
      .forEach((q) => {
        if (q.project_name?.trim()) names.add(q.project_name.trim());
      });
    invoices
      .filter((i) => !clientId || i.client_id === clientId)
      .forEach((i) => {
        if (i.project_name?.trim()) names.add(i.project_name.trim());
      });
    rows
      .filter((a) => !clientId || a.client_id === clientId)
      .forEach((a) => {
        if (a.project_name?.trim()) names.add(a.project_name.trim());
      });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [quotations, invoices, rows, clientId]);

  const handleQuotationChange = (qId: string) => {
    setQuotationId(qId);
    const q = quotations.find((x) => x.id === qId);
    if (q) {
      if (q.project_name?.trim()) {
        setProjectName(q.project_name.trim());
        setCustomProjectMode(false);
      }
      if (Number(q.grand_total) > 0) {
        setExpectedAmt(Number(q.grand_total));
      }
      setPosCode(q.place_of_supply_code);
      setSupplyNature(q.supply_nature);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || amount <= 0) {
      notify('error', 'Select a client and enter a valid advance amount');
      return;
    }
    setSaving(true);
    try {
      const client = clients.find((c) => c.id === clientId);
      const posName = INDIAN_STATES.find((s) => s.code === posCode)?.name || 'Telangana';
      const { data: vNo, error: numErr } = await supabase.rpc('next_document_number', {
        p_doc_type: 'advance_receipt',
        p_financial_year: financialYear,
      });
      if (numErr) throw numErr;

      const { error } = await supabase.from('advance_receipts').insert({
        voucher_number: vNo,
        financial_year: financialYear,
        receipt_date: receiptDate,
        client_id: clientId,
        client_snapshot: client || {},
        quotation_id: quotationId || null,
        project_name: projectName,
        expected_project_amount: expectedAmt,
        gross_amount: preview.gross_amount,
        is_gst_applicable: treatment === 'inclusive' || treatment === 'exclusive',
        gst_treatment: treatment,
        supply_nature: supplyNature,
        place_of_supply: posName,
        place_of_supply_code: posCode,
        sac_code: sacCode,
        gst_rate: treatment === 'inclusive' || treatment === 'exclusive' ? gstRate : 0,
        taxable_value: preview.taxable_value,
        cgst_amount: preview.cgst_amount,
        sgst_amount: preview.sgst_amount,
        igst_amount: preview.igst_amount,
        adjusted_amount: 0,
        unadjusted_amount: preview.gross_amount,
        payment_method: method,
        transaction_ref: txRef,
        bank_details: bankDetails,
        notes,
      });
      if (error) throw error;
      notify('success', 'Advance Receipt Voucher created', vNo);
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify('error', 'Failed to record advance', err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocTarget || !allocInvoiceId || allocAmount <= 0) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('allocate_advance_to_invoice', {
        p_advance_id: allocTarget.id,
        p_invoice_id: allocInvoiceId,
        p_amount: allocAmount,
        p_notes: allocNotes,
      });
      if (error) throw error;
      notify('success', 'Advance adjusted against invoice', 'GST advance adjustment ledger updated.');
      setAllocTarget(null);
      await loadData();
    } catch (err) {
      notify('error', 'Adjustment failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const totalUnadjusted = rows.filter((r) => !r.is_cancelled).reduce((s, r) => s + Number(r.unadjusted_amount || 0), 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Advance Receipts & Vouchers"
        subtitle={`FY ${financialYear} • Unadjusted balance: ${formatINR(totalUnadjusted)} • GST Time-of-Supply compliant`}
        actions={
          permissions.canRecordPayments && (
            <Button onClick={() => {
              const c = clients[0];
              setClientId(c?.id || '');
              const pCode = c?.place_of_supply_code || company.state_code || '36';
              setPosCode(pCode);
              setSupplyNature(suggestSupplyNature({ supplierStateCode: company.state_code || '36', placeOfSupplyCode: pCode }));
              setAmount(0);
              setExpectedAmt(0);
              setProjectName('');
              setCustomProjectMode(false);
              setQuotationId('');
              setTxRef('');
              setModalOpen(true);
            }}>
              <Plus className="w-4 h-4" /> Record Advance
            </Button>
          )
        }
      />

      <Card className="overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No advance receipts"
            description="Record customer project advances here to generate GST Receipt Vouchers and adjust them against future invoices."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Voucher #</th>
                  <th className="px-4 py-3 text-left font-semibold">Client / Project</th>
                  <th className="px-4 py-3 text-left font-semibold">Date / Method</th>
                  <th className="px-4 py-3 text-right font-semibold">Taxable</th>
                  <th className="px-4 py-3 text-right font-semibold">GST</th>
                  <th className="px-4 py-3 text-right font-semibold">Gross</th>
                  <th className="px-4 py-3 text-right font-semibold">Unadjusted</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((a) => {
                  const gst = Number(a.cgst_amount) + Number(a.sgst_amount) + Number(a.igst_amount);
                  return (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-[#1D4ED8]">{a.voucher_number}</span>
                        <span className="block text-[10px] text-slate-400 uppercase">{a.gst_treatment}</span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0B1F3A]">
                          {a.client_snapshot?.business_name || a.client_snapshot?.client_name || '—'}
                        </p>
                        <p className="text-[10px] text-slate-400">{a.project_name || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        <div>{formatDateIN(a.receipt_date)}</div>
                        <div className="text-[10px] uppercase">{a.payment_method.replace('_', ' ')}</div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatINR(a.taxable_value)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-cyan-700">{formatINR(gst)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold">{formatINR(a.gross_amount)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <Badge tone={Number(a.unadjusted_amount) > 0 ? 'amber' : 'green'}>
                          {formatINR(a.unadjusted_amount)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => generateAdvanceVoucherPdf(a, company)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-[#1D4ED8] cursor-pointer"
                            title="Download Receipt Voucher PDF"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          {permissions.canRecordPayments && !a.is_cancelled && Number(a.unadjusted_amount) > 0 && (
                            <button
                              onClick={() => {
                                setAllocTarget(a);
                                setAllocInvoiceId('');
                                setAllocAmount(Number(a.unadjusted_amount));
                                setAllocNotes('');
                              }}
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                              title="Adjust Against Invoice"
                            >
                              <ArrowRightLeft className="w-4 h-4" />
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Advance Receipt Voucher" size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Select
              label="Client"
              required
              value={clientId}
              onChange={(e) => {
                const nextId = e.target.value;
                setClientId(nextId);
                setQuotationId('');
                setProjectName('');
                setCustomProjectMode(false);
                setExpectedAmt(0);
                const c = clients.find((x) => x.id === nextId);
                if (c) {
                  setPosCode(c.place_of_supply_code);
                  setSupplyNature(suggestSupplyNature({ supplierStateCode: company.state_code || '36', placeOfSupplyCode: c.place_of_supply_code }));
                }
              }}
            >
              <option value="">Select client...</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.business_name || c.client_name}</option>)}
            </Select>
            <Select label="Related Quotation (Optional)" value={quotationId} onChange={(e) => handleQuotationChange(e.target.value)}>
              <option value="">None</option>
              {quotations.filter((q) => !clientId || q.client_id === clientId).map((q) => (
                <option key={q.id} value={q.id}>
                  {q.quotation_number}{q.project_name ? ` — ${q.project_name}` : ''}
                </option>
              ))}
            </Select>
            <div className="space-y-1.5">
              <Select
                label="Project Name"
                value={customProjectMode ? '__custom__' : projectName}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__custom__') {
                    setCustomProjectMode(true);
                    setProjectName('');
                  } else {
                    setCustomProjectMode(false);
                    setProjectName(val);
                    // Also auto-fill Expected Project Value if matching a quotation
                    const matchingQ = quotations.find(
                      (q) => (!clientId || q.client_id === clientId) && q.project_name?.trim() === val,
                    );
                    if (matchingQ && Number(matchingQ.grand_total) > 0 && !expectedAmt) {
                      setExpectedAmt(Number(matchingQ.grand_total));
                    }
                  }
                }}
              >
                <option value="">Select project...</option>
                {projectOptions.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
                <option value="__custom__">+ Enter custom / new project name</option>
              </Select>
              {customProjectMode && (
                <Input
                  placeholder="Type new project name..."
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                />
              )}
            </div>
            <Input label="Expected Project Value (₹)" type="number" min="0" step="0.01" value={expectedAmt} onChange={(e) => setExpectedAmt(Number(e.target.value) || 0)} />
            <Input label="Advance Amount (₹)" type="number" min="0.01" step="0.01" required value={amount || ''} onChange={(e) => setAmount(Number(e.target.value) || 0)} />
            <Input label="Date Received" type="date" required value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} />
            <Select label="Payment Method" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
            <Input label="Transaction Reference / UTR" value={txRef} onChange={(e) => setTxRef(e.target.value)} />
            <Select label="GST Treatment" value={treatment} onChange={(e) => setTreatment(e.target.value as typeof treatment)}>
              <option value="inclusive">Tax Inclusive (Gross Advance)</option>
              <option value="exclusive">Tax Exclusive (Add GST on Top)</option>
              <option value="exempt">Exempt Advance</option>
              <option value="non_gst">Non-GST Advance</option>
            </Select>
            <Select label="GST Rate (%)" disabled={treatment === 'exempt' || treatment === 'non_gst'} value={gstRate} onChange={(e) => setGstRate(Number(e.target.value))}>
              {DEFAULT_GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
            </Select>
            <Select label="Nature of Supply" value={supplyNature} onChange={(e) => setSupplyNature(e.target.value as SupplyNature)}>
              {SUPPLY_NATURE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
            <Input label="SAC Code" value={sacCode} onChange={(e) => setSacCode(e.target.value)} />
          </div>

          <div className="p-3.5 rounded-xl bg-[#F4F7FB] border border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div><p className="text-slate-500">Taxable</p><p className="font-bold tabular-nums">{formatINR(preview.taxable_value)}</p></div>
            <div><p className="text-slate-500">CGST</p><p className="font-bold tabular-nums">{formatINR(preview.cgst_amount)}</p></div>
            <div><p className="text-slate-500">SGST</p><p className="font-bold tabular-nums">{formatINR(preview.sgst_amount)}</p></div>
            <div><p className="text-slate-500">IGST</p><p className="font-bold tabular-nums">{formatINR(preview.igst_amount)}</p></div>
            <div><p className="text-slate-500">Gross Receipt</p><p className="font-extrabold text-[#1D4ED8] tabular-nums">{formatINR(preview.gross_amount)}</p></div>
          </div>

          <Input label="Bank Details" value={bankDetails} onChange={(e) => setBankDetails(e.target.value)} />
          <Textarea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Save Receipt Voucher</Button>
          </div>
        </form>
      </Modal>

      {/* Allocate Advance Modal */}
      <Modal
        open={Boolean(allocTarget)}
        onClose={() => setAllocTarget(null)}
        title={`Adjust Advance ${allocTarget?.voucher_number || ''}`}
        subtitle={allocTarget ? `Unadjusted balance: ${formatINR(allocTarget.unadjusted_amount)}` : ''}
        size="sm"
      >
        {allocTarget && (
          <form onSubmit={handleAllocate} className="space-y-4">
            <Select label="Target Issued Invoice" required value={allocInvoiceId} onChange={(e) => {
              const id = e.target.value;
              setAllocInvoiceId(id);
              const inv = invoices.find((x) => x.id === id);
              if (inv) {
                setAllocAmount(Math.min(Number(allocTarget.unadjusted_amount), Number(inv.outstanding_amount)));
              }
            }}>
              <option value="">Select invoice...</option>
              {invoices
                .filter((i) => i.client_id === allocTarget.client_id && Number(i.outstanding_amount) > 0)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.invoice_number} — Outstanding: {formatINR(i.outstanding_amount)}
                  </option>
                ))}
            </Select>
            <Input
              label="Adjustment Amount (₹)"
              type="number"
              min="0.01"
              max={Number(allocTarget.unadjusted_amount)}
              step="0.01"
              required
              value={allocAmount}
              onChange={(e) => setAllocAmount(Number(e.target.value) || 0)}
            />
            <Textarea label="Notes" rows={2} value={allocNotes} onChange={(e) => setAllocNotes(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAllocTarget(null)}>Cancel</Button>
              <Button type="submit" loading={saving}>Adjust Against Invoice</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
