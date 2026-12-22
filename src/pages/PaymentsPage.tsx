import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CreditCard, Download, Plus, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { PAYMENT_METHOD_OPTIONS } from '@/lib/constants';
import { formatDateIN, formatINR } from '@/lib/gst';
import { generatePaymentReceiptPdf } from '@/lib/pdf';
import type { Client, Invoice, Payment, PaymentMethod } from '@/types';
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

export function PaymentsPage() {
  const { financialYear, company, notify } = useApp();
  const { permissions } = useAuth();
  const [searchParams] = useSearchParams();

  const [payments, setPayments] = useState<Payment[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [openInvoices, setOpenInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [clientId, setClientId] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [txId, setTxId] = useState('');
  const [bankDetails, setBankDetails] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [allocMap, setAllocMap] = useState<Record<string, number>>({});
  const [idemKey, setIdemKey] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, cRes, iRes] = await Promise.all([
        supabase
          .from('payments')
          .select('*, allocations:payment_allocations(*)')
          .eq('financial_year', financialYear)
          .order('payment_date', { ascending: false }),
        supabase.from('clients').select('*').eq('is_archived', false).order('client_name'),
        supabase.from('invoices').select('*').in('status', ['issued', 'partially_paid', 'overdue']).order('invoice_date', { ascending: true }),
      ]);
      if (pRes.error) notify('error', 'Failed to load payments', pRes.error.message);
      setPayments((pRes.data as Payment[]) || []);
      setClients((cRes.data as Client[]) || []);
      setOpenInvoices((iRes.data as Invoice[]) || []);
    } finally {
      setLoading(false);
    }
  }, [financialYear, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Open pre-filled modal when navigated from invoice "Record Payment" action
  useEffect(() => {
    const qClient = searchParams.get('client');
    const qInv = searchParams.get('invoice');
    if (qClient && openInvoices.length > 0 && !modalOpen) {
      setClientId(qClient);
      setIdemKey(crypto.randomUUID());
      if (qInv) {
        const inv = openInvoices.find((i) => i.id === qInv);
        if (inv) {
          setAmount(Number(inv.outstanding_amount));
          setAllocMap({ [inv.id]: Number(inv.outstanding_amount) });
        }
      }
      setModalOpen(true);
    }
  }, [searchParams, openInvoices, modalOpen]);

  const clientInvoices = useMemo(
    () => openInvoices.filter((i) => i.client_id === clientId && Number(i.outstanding_amount) > 0),
    [openInvoices, clientId],
  );

  const totalAllocated = Object.values(allocMap).reduce((s, v) => s + Number(v || 0), 0);

  const openNew = () => {
    setClientId(clients[0]?.id || '');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setAmount(0);
    setMethod('upi');
    setTxId('');
    setBankDetails('');
    setReference('');
    setNotes('');
    setAllocMap({});
    setIdemKey(crypto.randomUUID());
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || amount <= 0) {
      notify('error', 'Select a client and enter a positive payment amount');
      return;
    }
    if (totalAllocated > amount + 0.01) {
      notify('error', 'Allocated total cannot exceed payment amount');
      return;
    }

    setSaving(true);
    try {
      const allocations = Object.entries(allocMap)
        .filter(([, amt]) => amt > 0)
        .map(([invoice_id, amt]) => ({ invoice_id, amount: amt }));

      const { data, error } = await supabase.rpc('record_payment_tx', {
        p_financial_year: financialYear,
        p_payment_date: paymentDate,
        p_client_id: clientId,
        p_amount: amount,
        p_payment_method: method,
        p_transaction_id: txId,
        p_bank_details: bankDetails,
        p_reference: reference,
        p_notes: notes,
        p_idempotency_key: idemKey || crypto.randomUUID(),
        p_allocations: allocations,
      });
      if (error) throw error;
      notify('success', 'Payment recorded atomically', data?.receipt_number);
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify('error', 'Payment recording failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const filtered = payments.filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [p.receipt_number, p.transaction_id, p.reference, p.client_snapshot?.business_name, p.client_snapshot?.client_name]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payment Management"
        subtitle={`FY ${financialYear} • Transaction-safe multi-invoice allocations with duplicate protection.`}
        actions={
          permissions.canRecordPayments && (
            <Button onClick={openNew} disabled={clients.length === 0}>
              <Plus className="w-4 h-4" /> Record Payment
            </Button>
          )
        }
      />

      <Card className="p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt #, UTR/txn ID, client..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="w-6 h-6" />}
            title="No payments recorded"
            description="Record UPI, NEFT, RTGS, IMPS, Bank Transfer, Cheque, or Cash collections."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Receipt #</th>
                  <th className="px-4 py-3 text-left font-semibold">Client</th>
                  <th className="px-4 py-3 text-left font-semibold">Date</th>
                  <th className="px-4 py-3 text-left font-semibold">Method / Ref</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount</th>
                  <th className="px-4 py-3 text-right font-semibold">Allocated</th>
                  <th className="px-4 py-3 text-right font-semibold">Unallocated</th>
                  <th className="px-4 py-3 text-right font-semibold">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-emerald-700">{p.receipt_number}</td>
                    <td className="px-4 py-3 font-medium text-[#0B1F3A]">
                      {p.client_snapshot?.business_name || p.client_snapshot?.client_name || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDateIN(p.payment_date)}</td>
                    <td className="px-4 py-3">
                      <Badge tone="cyan">{p.payment_method.replace('_', ' ').toUpperCase()}</Badge>
                      {p.transaction_id && <span className="block text-[10px] text-slate-400 mt-0.5 font-mono">{p.transaction_id}</span>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold text-[#0B1F3A]">{formatINR(p.amount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{formatINR(p.allocated_amount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-amber-700">{formatINR(p.unallocated_amount)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => generatePaymentReceiptPdf(p, company)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-[#1D4ED8] cursor-pointer"
                        title="Download Payment Receipt PDF"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Client Payment" subtitle="Idempotent & atomic allocation against issued invoices" size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Select label="Client" required value={clientId} onChange={(e) => { setClientId(e.target.value); setAllocMap({}); }}>
              <option value="">Select client...</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.business_name || c.client_name}</option>)}
            </Select>
            <Input label="Payment Date" type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            <Input label="Amount Received (₹)" type="number" min="0.01" step="0.01" required value={amount || ''} onChange={(e) => setAmount(Number(e.target.value) || 0)} />
            <Select label="Payment Method" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
            <Input label="Transaction ID / UTR (deduplicated)" value={txId} onChange={(e) => setTxId(e.target.value)} placeholder="e.g., UTR123456789" />
            <Input label="Reference" value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>

          <Input label="Bank Details" value={bankDetails} onChange={(e) => setBankDetails(e.target.value)} />

          {/* Invoice allocations */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F4F7FB] flex items-center justify-between text-xs">
              <span className="font-bold text-[#0B1F3A]">Allocate Against Open Invoices (Optional)</span>
              <span className="tabular-nums text-slate-600">
                Allocated: <strong>{formatINR(totalAllocated)}</strong> / {formatINR(amount)}
              </span>
            </div>
            {clientInvoices.length === 0 ? (
              <p className="p-4 text-xs text-slate-400 text-center">No open invoices for this client. Payment will be saved as unallocated.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Invoice #</th>
                    <th className="px-3 py-2 text-left">Due Date</th>
                    <th className="px-3 py-2 text-right">Outstanding</th>
                    <th className="px-3 py-2 text-right w-40">Allocate (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {clientInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="px-3 py-2 font-semibold text-[#1D4ED8]">{inv.invoice_number}</td>
                      <td className="px-3 py-2 text-slate-500">{formatDateIN(inv.due_date)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-amber-700">{formatINR(inv.outstanding_amount)}</td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min="0"
                          max={Number(inv.outstanding_amount)}
                          step="0.01"
                          value={allocMap[inv.id] ?? ''}
                          onChange={(e) => setAllocMap((m) => ({ ...m, [inv.id]: Number(e.target.value) || 0 }))}
                          className="w-32 px-2 py-1 text-right border border-slate-200 rounded-md tabular-nums"
                          placeholder="0.00"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <Textarea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Record Payment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
