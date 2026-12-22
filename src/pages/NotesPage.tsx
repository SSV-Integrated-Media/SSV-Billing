import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, Plus, RefreshCcw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { SUPPLY_NATURE_OPTIONS } from '@/lib/constants';
import { calculateDocumentTotals, formatDateIN, formatINR } from '@/lib/gst';
import { generateNotePdf } from '@/lib/pdf';
import type { Client, CreditDebitNote, Invoice, LineItemInput, NoteClassification, SupplyNature } from '@/types';
import { LineItemsEditor } from '@/components/billing/LineItemsEditor';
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
  statusBadgeTone,
} from '@/components/ui';

export function NotesPage() {
  const { financialYear, company, sacCodes, notify } = useApp();
  const { permissions } = useAuth();
  const [tab, setTab] = useState<'credit' | 'debit'>('credit');
  const [creditNotes, setCreditNotes] = useState<CreditDebitNote[]>([]);
  const [debitNotes, setDebitNotes] = useState<CreditDebitNote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [classification, setClassification] = useState<NoteClassification>('gst_statutory');
  const [originalInvoiceId, setOriginalInvoiceId] = useState('');
  const [clientId, setClientId] = useState('');
  const [noteDate, setNoteDate] = useState(new Date().toISOString().slice(0, 10));
  const [supplyNature, setSupplyNature] = useState<SupplyNature>('intra_state');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<LineItemInput[]>([
    {
      service_name: 'Adjustment',
      description: '',
      sac_code: company.default_sac_code || '998314',
      quantity: 1,
      unit: 'Nos',
      rate: 0,
      discount_percent: 0,
      gst_rate: 18,
    },
  ]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cnRes, dnRes, cRes, iRes] = await Promise.all([
        supabase.from('credit_notes').select('*, items:credit_note_items(*)').eq('financial_year', financialYear).order('created_at', { ascending: false }),
        supabase.from('debit_notes').select('*, items:debit_note_items(*)').eq('financial_year', financialYear).order('created_at', { ascending: false }),
        supabase.from('clients').select('*').eq('is_archived', false).order('client_name'),
        supabase.from('invoices').select('*').in('status', ['issued', 'partially_paid', 'paid', 'overdue']).order('invoice_date', { ascending: false }),
      ]);
      setCreditNotes((cnRes.data as CreditDebitNote[]) || []);
      setDebitNotes((dnRes.data as CreditDebitNote[]) || []);
      setClients((cRes.data as Client[]) || []);
      setInvoices((iRes.data as Invoice[]) || []);
    } finally {
      setLoading(false);
    }
  }, [financialYear]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectInvoice = (invId: string) => {
    setOriginalInvoiceId(invId);
    const inv = invoices.find((i) => i.id === invId);
    if (inv) {
      setClientId(inv.client_id);
      setSupplyNature(inv.supply_nature);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || !reason.trim()) {
      notify('error', 'Client and adjustment reason are required');
      return;
    }
    setSaving(true);
    try {
      const isCredit = tab === 'credit';
      const client = clients.find((c) => c.id === clientId);
      const origInv = invoices.find((i) => i.id === originalInvoiceId);
      const totals = calculateDocumentTotals(items, supplyNature, {
        enableRoundOff: company.enable_round_off,
        isBillOfSupply: classification === 'commercial',
      });

      const { data: noteNo, error: numErr } = await supabase.rpc('next_document_number', {
        p_doc_type: isCredit ? 'credit_note' : 'debit_note',
        p_financial_year: financialYear,
      });
      if (numErr) throw numErr;

      const table = isCredit ? 'credit_notes' : 'debit_notes';
      const itemTable = isCredit ? 'credit_note_items' : 'debit_note_items';
      const fk = isCredit ? 'credit_note_id' : 'debit_note_id';

      const { data: inserted, error } = await supabase
        .from(table)
        .insert({
          note_number: noteNo,
          financial_year: financialYear,
          note_date: noteDate,
          classification,
          original_invoice_id: origInv?.id || null,
          original_invoice_number: origInv?.invoice_number || '',
          client_id: clientId,
          client_snapshot: client || {},
          supply_nature: supplyNature,
          place_of_supply: origInv?.place_of_supply || client?.place_of_supply || company.state,
          place_of_supply_code: origInv?.place_of_supply_code || client?.place_of_supply_code || company.state_code,
          reason: reason.trim(),
          taxable_total: totals.taxable_total,
          cgst_total: totals.cgst_total,
          sgst_total: totals.sgst_total,
          igst_total: totals.igst_total,
          round_off: totals.round_off,
          grand_total: totals.grand_total,
          status: 'draft',
          notes: notes.trim(),
        })
        .select()
        .single();
      if (error) throw error;

      const { error: iErr } = await supabase.from(itemTable).insert(
        totals.items.map((item, idx) => ({
          [fk]: inserted.id,
          sort_order: idx,
          service_name: item.service_name,
          description: item.description,
          sac_code: item.sac_code,
          quantity: item.quantity,
          unit: item.unit,
          rate: item.rate,
          taxable_value: item.taxable_value,
          gst_rate: item.gst_rate,
          cgst_amount: item.cgst_amount,
          sgst_amount: item.sgst_amount,
          igst_amount: item.igst_amount,
          line_total: item.line_total,
        })),
      );
      if (iErr) throw iErr;

      notify('success', `${isCredit ? 'Credit' : 'Debit'} Note draft saved`, noteNo);
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify('error', 'Failed to create note', err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const issueNote = async (note: CreditDebitNote) => {
    const rpc = tab === 'credit' ? 'issue_credit_note' : 'issue_debit_note';
    const arg = tab === 'credit' ? { p_credit_note_id: note.id } : { p_debit_note_id: note.id };
    const { error } = await supabase.rpc(rpc, arg);
    if (error) notify('error', 'Failed to issue note', error.message);
    else {
      notify('success', `${note.note_number} issued`, 'Client balance and GST ledger updated.');
      loadData();
    }
  };

  const rows = tab === 'credit' ? creditNotes : debitNotes;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Credit Notes & Debit Notes"
        subtitle={`FY ${financialYear} • Distinguish statutory GST adjustments from commercial notes.`}
        actions={
          permissions.canManageNotes && (
            <Button onClick={() => {
              setOriginalInvoiceId('');
              setClientId(clients[0]?.id || '');
              setReason('');
              setNotes('');
              setModalOpen(true);
            }}>
              <Plus className="w-4 h-4" /> New {tab === 'credit' ? 'Credit' : 'Debit'} Note
            </Button>
          )
        }
      />

      <div className="flex gap-2">
        <button
          onClick={() => setTab('credit')}
          className={`px-4 py-2 text-xs font-bold rounded-lg cursor-pointer ${
            tab === 'credit' ? 'bg-[#0B1F3A] text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Credit Notes ({creditNotes.length})
        </button>
        <button
          onClick={() => setTab('debit')}
          className={`px-4 py-2 text-xs font-bold rounded-lg cursor-pointer ${
            tab === 'debit' ? 'bg-[#0B1F3A] text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Debit Notes ({debitNotes.length})
        </button>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<RefreshCcw className="w-6 h-6" />}
            title={`No ${tab} notes`}
            description={`Issue ${tab} notes linked to original invoices for post-issue GST or commercial adjustments.`}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Note #</th>
                  <th className="px-4 py-3 text-left font-semibold">Original Invoice</th>
                  <th className="px-4 py-3 text-left font-semibold">Client</th>
                  <th className="px-4 py-3 text-left font-semibold">Type</th>
                  <th className="px-4 py-3 text-left font-semibold">Date</th>
                  <th className="px-4 py-3 text-right font-semibold">Total</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((n) => (
                  <tr key={n.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-[#1D4ED8]">{n.note_number}</td>
                    <td className="px-4 py-3 text-slate-600">{n.original_invoice_number || '—'}</td>
                    <td className="px-4 py-3 font-medium text-[#0B1F3A]">
                      {n.client_snapshot?.business_name || n.client_snapshot?.client_name || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={n.classification === 'gst_statutory' ? 'cyan' : 'slate'}>
                        {n.classification === 'gst_statutory' ? 'GST Statutory' : 'Commercial'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDateIN(n.note_date)}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">{formatINR(n.grand_total)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={statusBadgeTone(n.status)}>{n.status.toUpperCase()}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => generateNotePdf(n, tab, company)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-[#1D4ED8] cursor-pointer"
                          title="Download PDF"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {permissions.canManageNotes && n.status === 'draft' && (
                          <button
                            onClick={() => issueNote(n)}
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                            title="Issue Note"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`Create ${tab === 'credit' ? 'Credit' : 'Debit'} Note`}
        size="2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Select label="Classification" value={classification} onChange={(e) => setClassification(e.target.value as NoteClassification)}>
              <option value="gst_statutory">Statutory GST Document</option>
              <option value="commercial">Commercial Adjustment (No GST)</option>
            </Select>
            <Select label="Original Invoice" value={originalInvoiceId} onChange={(e) => handleSelectInvoice(e.target.value)}>
              <option value="">Select original invoice...</option>
              {invoices.map((i) => <option key={i.id} value={i.id}>{i.invoice_number} ({formatINR(i.grand_total)})</option>)}
            </Select>
            <Select label="Client" required value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Select client...</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.business_name || c.client_name}</option>)}
            </Select>
            <Input label="Note Date" type="date" required value={noteDate} onChange={(e) => setNoteDate(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Reason for Adjustment" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g., Post-invoice discount / Scope change / Error correction" />
            <Select label="Supply Nature" value={supplyNature} onChange={(e) => setSupplyNature(e.target.value as SupplyNature)}>
              {SUPPLY_NATURE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </div>
          <LineItemsEditor
            items={items}
            onChange={setItems}
            supplyNature={supplyNature}
            sacCodes={sacCodes}
            defaultSac={company.default_sac_code}
            defaultGstRate={company.default_gst_rate}
            isBillOfSupply={classification === 'commercial'}
          />
          <Textarea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Save Draft Note</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
