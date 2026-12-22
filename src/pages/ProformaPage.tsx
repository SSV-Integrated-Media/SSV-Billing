import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowRightLeft, Download, FileSpreadsheet, Plus, Printer } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { INDIAN_STATES, SUPPLY_NATURE_OPTIONS } from '@/lib/constants';
import { calculateDocumentTotals, formatDateIN, formatINR, suggestSupplyNature } from '@/lib/gst';
import { generateProformaPdf } from '@/lib/pdf';
import type { Client, LineItemInput, ProformaInvoice, ProformaStatus, SupplyNature } from '@/types';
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

export function ProformaPage() {
  const { financialYear, company, sacCodes, notify } = useApp();
  const { permissions } = useAuth();
  const [rows, setRows] = useState<ProformaInvoice[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [clientId, setClientId] = useState('');
  const [proformaDate, setProformaDate] = useState(new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = useState('');
  const [projectName, setProjectName] = useState('');
  const [posCode, setPosCode] = useState(company.state_code || '36');
  const [supplyNature, setSupplyNature] = useState<SupplyNature>('intra_state');
  const [paymentTerms, setPaymentTerms] = useState(company.default_payment_terms || '');
  const [notes, setNotes] = useState('');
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
      const [pRes, cRes] = await Promise.all([
        supabase
          .from('proforma_invoices')
          .select('*, items:proforma_invoice_items(*)')
          .eq('financial_year', financialYear)
          .order('created_at', { ascending: false }),
        supabase.from('clients').select('*').eq('is_archived', false).order('client_name'),
      ]);
      if (pRes.error) notify('error', 'Failed to load proforma invoices', pRes.error.message);
      setRows((pRes.data as ProformaInvoice[]) || []);
      setClients((cRes.data as Client[]) || []);
    } finally {
      setLoading(false);
    }
  }, [financialYear, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openNew = () => {
    const c = clients[0];
    setClientId(c?.id || '');
    const pCode = c?.place_of_supply_code || company.state_code || '36';
    setPosCode(pCode);
    setSupplyNature(suggestSupplyNature({ supplierStateCode: company.state_code || '36', placeOfSupplyCode: pCode }));
    setProjectName('');
    setProformaDate(new Date().toISOString().slice(0, 10));
    setValidUntil('');
    setPaymentTerms(company.default_payment_terms || '');
    setNotes('');
    setItems([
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
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items.filter((i) => i.service_name.trim());
    if (!clientId || !validItems.length) {
      notify('error', 'Select a client and add at least one line item');
      return;
    }
    setSaving(true);
    try {
      const client = clients.find((c) => c.id === clientId);
      const posName = INDIAN_STATES.find((s) => s.code === posCode)?.name || 'Telangana';
      const totals = calculateDocumentTotals(validItems, supplyNature, { enableRoundOff: company.enable_round_off });
      const { data: num, error: numErr } = await supabase.rpc('next_document_number', {
        p_doc_type: 'proforma_invoice',
        p_financial_year: financialYear,
      });
      if (numErr) throw numErr;

      const { data: inserted, error } = await supabase
        .from('proforma_invoices')
        .insert({
          proforma_number: num,
          financial_year: financialYear,
          proforma_date: proformaDate,
          valid_until: validUntil || null,
          client_id: clientId,
          client_snapshot: client || {},
          project_name: projectName,
          supply_nature: supplyNature,
          place_of_supply: posName,
          place_of_supply_code: posCode,
          subtotal: totals.subtotal,
          discount_total: totals.discount_total,
          taxable_total: totals.taxable_total,
          cgst_total: totals.cgst_total,
          sgst_total: totals.sgst_total,
          igst_total: totals.igst_total,
          round_off: totals.round_off,
          grand_total: totals.grand_total,
          payment_terms: paymentTerms,
          notes,
          status: 'draft',
        })
        .select()
        .single();
      if (error) throw error;

      const { error: iErr } = await supabase.from('proforma_invoice_items').insert(
        totals.items.map((item, idx) => ({
          proforma_id: inserted.id,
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

      notify('success', 'Proforma invoice created', num);
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify('error', 'Failed to save proforma', err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const convertToDraftTaxInvoice = async (p: ProformaInvoice) => {
    try {
      const { data: invNo, error: numErr } = await supabase.rpc('next_document_number', {
        p_doc_type: 'tax_invoice',
        p_financial_year: financialYear,
      });
      if (numErr) throw numErr;

      const { data: inv, error } = await supabase
        .from('invoices')
        .insert({
          invoice_number: invNo,
          doc_type: 'tax_invoice',
          financial_year: financialYear,
          invoice_date: new Date().toISOString().slice(0, 10),
          client_id: p.client_id,
          proforma_id: p.id,
          project_name: p.project_name,
          company_snapshot: company,
          client_snapshot: p.client_snapshot,
          supplier_state: company.state,
          supplier_state_code: company.state_code,
          place_of_supply: p.place_of_supply,
          place_of_supply_code: p.place_of_supply_code,
          supply_nature: p.supply_nature,
          subtotal: p.subtotal,
          discount_total: p.discount_total,
          taxable_total: p.taxable_total,
          cgst_total: p.cgst_total,
          sgst_total: p.sgst_total,
          igst_total: p.igst_total,
          round_off: p.round_off,
          grand_total: p.grand_total,
          outstanding_amount: p.grand_total,
          status: 'draft',
          payment_terms: p.payment_terms,
          notes: p.notes,
        })
        .select()
        .single();
      if (error) throw error;

      if (p.items?.length) {
        await supabase.from('invoice_items').insert(
          p.items.map((item, idx) => ({
            invoice_id: inv.id,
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
      }

      await supabase
        .from('proforma_invoices')
        .update({ status: 'converted' as ProformaStatus, converted_invoice_id: inv.id })
        .eq('id', p.id);

      notify('success', 'Converted to Draft Tax Invoice', invNo);
      loadData();
    } catch (err) {
      notify('error', 'Conversion failed', err instanceof Error ? err.message : 'Error');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Proforma Invoices"
        subtitle={`FY ${financialYear} • Non-statutory estimate documents — never posted to GST sales ledger.`}
        actions={
          permissions.canManageQuotations && (
            <Button variant="teal" onClick={openNew} disabled={clients.length === 0}>
              <Plus className="w-4 h-4" /> New Proforma Invoice
            </Button>
          )
        }
      />

      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <p>
          <strong>Statutory Notice:</strong> Every document here is clearly marked as{' '}
          <strong>PROFORMA INVOICE</strong>. Proforma invoices are NOT GST tax invoices and are excluded
          from GSTR-1 / GSTR-3B sales registers until converted and issued as a Tax Invoice.
        </p>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="w-6 h-6" />}
            title="No proforma invoices"
            description="Create a proforma invoice to request advance confirmation or client approval."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Proforma #</th>
                  <th className="px-4 py-3 text-left font-semibold">Client</th>
                  <th className="px-4 py-3 text-left font-semibold">Project</th>
                  <th className="px-4 py-3 text-left font-semibold">Date</th>
                  <th className="px-4 py-3 text-right font-semibold">Indicative Total</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[#0891B2]">{p.proforma_number}</span>
                      <span className="block text-[9px] font-bold text-amber-700 tracking-wide">PROFORMA INVOICE</span>
                    </td>
                    <td className="px-4 py-3 font-medium text-[#0B1F3A]">
                      {p.client_snapshot?.business_name || p.client_snapshot?.client_name || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{p.project_name || '—'}</td>
                    <td className="px-4 py-3 text-slate-500">{formatDateIN(p.proforma_date)}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">{formatINR(p.grand_total)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={statusBadgeTone(p.status)}>{p.status.toUpperCase()}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => generateProformaPdf(p, company, 'download')}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-[#1D4ED8] cursor-pointer"
                          title="Download PDF"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => generateProformaPdf(p, company, 'print')}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                          title="Print"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        {permissions.canIssueInvoices && p.status !== 'converted' && p.status !== 'cancelled' && (
                          <button
                            onClick={() => convertToDraftTaxInvoice(p)}
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                            title="Convert to Draft Tax Invoice"
                          >
                            <ArrowRightLeft className="w-4 h-4" />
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
        title="New PROFORMA INVOICE"
        subtitle="Indicative GST calculation only — excluded from statutory GST ledger"
        size="2xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Select
              label="Client"
              required
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                const c = clients.find((x) => x.id === e.target.value);
                if (c) {
                  setPosCode(c.place_of_supply_code);
                  setSupplyNature(suggestSupplyNature({ supplierStateCode: company.state_code || '36', placeOfSupplyCode: c.place_of_supply_code }));
                }
              }}
            >
              <option value="">Select client...</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.business_name || c.client_name}</option>
              ))}
            </Select>
            <Input label="Date" type="date" required value={proformaDate} onChange={(e) => setProformaDate(e.target.value)} />
            <Input label="Valid Until" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
            <Select label="Supply Nature" value={supplyNature} onChange={(e) => setSupplyNature(e.target.value as SupplyNature)}>
              {SUPPLY_NATURE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Project Name" value={projectName} onChange={(e) => setProjectName(e.target.value)} />
            <Select label="Place of Supply" value={posCode} onChange={(e) => setPosCode(e.target.value)}>
              {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
            </Select>
          </div>
          <LineItemsEditor
            items={items}
            onChange={setItems}
            supplyNature={supplyNature}
            sacCodes={sacCodes}
            defaultSac={company.default_sac_code}
            defaultGstRate={company.default_gst_rate}
            enableRoundOff={company.enable_round_off}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Textarea label="Payment Terms" rows={2} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} />
            <Textarea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="teal" loading={saving}>Save Proforma Invoice</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
