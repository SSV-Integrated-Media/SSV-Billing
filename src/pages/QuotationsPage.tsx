import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Copy, Download, Edit2, FileText, Plus, Printer, Search, Share2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { INDIAN_STATES, SUPPLY_NATURE_OPTIONS } from '@/lib/constants';
import { calculateDocumentTotals, formatDateIN, formatINR, suggestSupplyNature } from '@/lib/gst';
import { generateQuotationPdf } from '@/lib/pdf';
import type { Client, LineItemInput, Quotation, QuotationStatus, SupplyNature } from '@/types';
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

const QUOTATION_STATUSES: QuotationStatus[] = [
  'draft',
  'sent',
  'viewed',
  'accepted',
  'rejected',
  'expired',
  'converted',
];

export function QuotationsPage() {
  const { financialYear, company, sacCodes, notify, globalSearch } = useApp();
  const { permissions } = useAuth();
  const [rows, setRows] = useState<Quotation[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Quotation | null>(null);
  const [saving, setSaving] = useState(false);

  const [clientId, setClientId] = useState('');
  const [quotationDate, setQuotationDate] = useState(new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [posCode, setPosCode] = useState(company.state_code || '36');
  const [supplyNature, setSupplyNature] = useState<SupplyNature>('intra_state');
  const [terms, setTerms] = useState(company.default_terms_conditions || '');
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
      const [qRes, cRes] = await Promise.all([
        supabase
          .from('quotations')
          .select('*, items:quotation_items(*)')
          .eq('financial_year', financialYear)
          .order('created_at', { ascending: false }),
        supabase.from('clients').select('*').eq('is_archived', false).order('client_name'),
      ]);
      if (qRes.error) notify('error', 'Failed to load quotations', qRes.error.message);
      setRows((qRes.data as Quotation[]) || []);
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
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return [r.quotation_number, r.project_name, r.client_snapshot?.business_name, r.client_snapshot?.client_name]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search, globalSearch, statusFilter]);

  const openNew = () => {
    setEditing(null);
    setClientId(clients[0]?.id || '');
    const c = clients[0];
    const pCode = c?.place_of_supply_code || company.state_code || '36';
    setPosCode(pCode);
    setSupplyNature(suggestSupplyNature({ supplierStateCode: company.state_code || '36', placeOfSupplyCode: pCode }));
    setQuotationDate(new Date().toISOString().slice(0, 10));
    const v = new Date();
    v.setDate(v.getDate() + 30);
    setValidUntil(v.toISOString().slice(0, 10));
    setProjectName('');
    setProjectDescription('');
    setTerms(company.default_terms_conditions || '');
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

  const openEdit = (q: Quotation, duplicate = false) => {
    setEditing(duplicate ? null : q);
    setClientId(q.client_id);
    setQuotationDate(duplicate ? new Date().toISOString().slice(0, 10) : q.quotation_date);
    setValidUntil(q.valid_until || '');
    setProjectName(duplicate ? `${q.project_name} (Copy)` : q.project_name);
    setProjectDescription(q.project_description || '');
    setPosCode(q.place_of_supply_code);
    setSupplyNature(q.supply_nature);
    setTerms(q.terms_conditions || '');
    setNotes(q.notes || '');
    setItems(
      (q.items || []).length
        ? q.items!.map((i) => ({
            service_name: i.service_name,
            description: i.description,
            sac_code: i.sac_code,
            quantity: Number(i.quantity),
            unit: i.unit,
            rate: Number(i.rate),
            discount_percent: Number(i.discount_percent),
            gst_rate: Number(i.gst_rate),
          }))
        : [
            {
              service_name: '',
              description: '',
              sac_code: '998314',
              quantity: 1,
              unit: 'Nos',
              rate: 0,
              discount_percent: 0,
              gst_rate: 18,
            },
          ],
    );
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) {
      notify('error', 'Please select a client');
      return;
    }
    const validItems = items.filter((i) => i.service_name.trim());
    if (!validItems.length) {
      notify('error', 'Add at least one service line item');
      return;
    }

    setSaving(true);
    try {
      const client = clients.find((c) => c.id === clientId);
      const posName = INDIAN_STATES.find((s) => s.code === posCode)?.name || 'Telangana';
      const totals = calculateDocumentTotals(validItems, supplyNature, { enableRoundOff: company.enable_round_off });

      let qId = editing?.id;
      if (editing) {
        const { error } = await supabase
          .from('quotations')
          .update({
            client_id: clientId,
            client_snapshot: client || {},
            quotation_date: quotationDate,
            valid_until: validUntil || null,
            project_name: projectName,
            project_description: projectDescription,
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
            terms_conditions: terms,
            notes,
          })
          .eq('id', editing.id);
        if (error) throw error;
        await supabase.from('quotation_items').delete().eq('quotation_id', editing.id);
      } else {
        const { data: qNum, error: numErr } = await supabase.rpc('next_document_number', {
          p_doc_type: 'quotation',
          p_financial_year: financialYear,
        });
        if (numErr) throw numErr;

        const { data: inserted, error } = await supabase
          .from('quotations')
          .insert({
            quotation_number: qNum,
            financial_year: financialYear,
            quotation_date: quotationDate,
            valid_until: validUntil || null,
            client_id: clientId,
            client_snapshot: client || {},
            project_name: projectName,
            project_description: projectDescription,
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
            status: 'draft',
            terms_conditions: terms,
            notes,
            status_history: [{ status: 'draft', at: new Date().toISOString() }],
          })
          .select()
          .single();
        if (error) throw error;
        qId = inserted.id;
      }

      const itemRows = totals.items.map((item, idx) => ({
        quotation_id: qId,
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
      }));
      const { error: iErr } = await supabase.from('quotation_items').insert(itemRows);
      if (iErr) throw iErr;

      notify('success', editing ? 'Quotation updated' : 'Quotation created');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify('error', 'Failed to save quotation', err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (q: Quotation, newStatus: QuotationStatus) => {
    const history = [...(q.status_history || []), { status: newStatus, at: new Date().toISOString() }];
    const { error } = await supabase
      .from('quotations')
      .update({ status: newStatus, status_history: history })
      .eq('id', q.id);
    if (error) notify('error', 'Status update failed', error.message);
    else {
      notify('success', `Quotation marked as ${newStatus}`);
      loadData();
    }
  };

  const convertToInvoice = async (q: Quotation) => {
    const { data, error } = await supabase.rpc('convert_quotation_to_invoice', {
      p_quotation_id: q.id,
      p_financial_year: financialYear,
    });
    if (error) notify('error', 'Conversion failed', error.message);
    else {
      notify('success', 'Converted to Draft Tax Invoice', data?.invoice_number);
      loadData();
    }
  };

  const handleShare = (q: Quotation) => {
    const text = `Quotation ${q.quotation_number} from ${company.legal_name} for ${q.project_name || 'services'} — Total: ${formatINR(q.grand_total)}. Valid until: ${formatDateIN(q.valid_until)}.`;
    if (navigator.share) {
      navigator.share({ title: q.quotation_number, text }).catch(() => {});
    } else {
      navigator.clipboard.writeText(text);
      notify('info', 'Quotation summary copied to clipboard');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Quotations & Estimates"
        subtitle={`FY ${financialYear} • Create, track, duplicate and convert accepted quotes to GST invoices.`}
        actions={
          permissions.canManageQuotations && (
            <Button onClick={openNew} disabled={clients.length === 0}>
              <Plus className="w-4 h-4" /> New Quotation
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
            placeholder="Search by quotation #, project, or client..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">All Statuses</option>
          {QUOTATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-6 h-6" />}
            title="No quotations found"
            description={clients.length === 0 ? 'Create a client first before issuing quotations.' : 'Create your first quotation to share with a prospective client.'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Quotation #</th>
                  <th className="px-4 py-3 text-left font-semibold">Client</th>
                  <th className="px-4 py-3 text-left font-semibold">Project</th>
                  <th className="px-4 py-3 text-left font-semibold">Date / Valid</th>
                  <th className="px-4 py-3 text-right font-semibold">Grand Total</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((q) => (
                  <tr key={q.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-[#1D4ED8]">{q.quotation_number}</td>
                    <td className="px-4 py-3 font-medium text-[#0B1F3A]">
                      {q.client_snapshot?.business_name || q.client_snapshot?.client_name || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{q.project_name || '—'}</td>
                    <td className="px-4 py-3 text-slate-500">
                      <div>{formatDateIN(q.quotation_date)}</div>
                      <div className="text-[10px]">Valid: {formatDateIN(q.valid_until)}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">{formatINR(q.grand_total)}</td>
                    <td className="px-4 py-3">
                      {permissions.canManageQuotations && q.status !== 'converted' ? (
                        <select
                          value={q.status}
                          onChange={(e) => updateStatus(q, e.target.value as QuotationStatus)}
                          className="text-[11px] font-semibold px-2 py-1 rounded-full border border-slate-200 bg-white cursor-pointer"
                        >
                          {QUOTATION_STATUSES.filter((s) => s !== 'converted').map((s) => (
                            <option key={s} value={s}>
                              {s.toUpperCase()}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge tone={statusBadgeTone(q.status)}>{q.status.toUpperCase()}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => generateQuotationPdf(q, company, 'download')}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-[#1D4ED8] cursor-pointer"
                          title="Download PDF"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => generateQuotationPdf(q, company, 'print')}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                          title="Print"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleShare(q)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-cyan-50 hover:text-[#0891B2] cursor-pointer"
                          title="Share"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        {permissions.canManageQuotations && (
                          <>
                            <button
                              onClick={() => openEdit(q, true)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                              title="Duplicate"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            {q.status === 'draft' && (
                              <button
                                onClick={() => openEdit(q, false)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                                title="Edit Draft"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                            )}
                            {q.status === 'accepted' && (
                              <button
                                onClick={() => convertToInvoice(q)}
                                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                                title="Convert to Tax Invoice"
                              >
                                <ArrowRightLeft className="w-4 h-4" />
                              </button>
                            )}
                          </>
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
        title={editing ? `Edit Quotation ${editing.quotation_number}` : 'Create New Quotation'}
        subtitle={`Financial Year ${financialYear} • Number allocated atomically on save`}
        size="2xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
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
                  {c.business_name || c.client_name}
                </option>
              ))}
            </Select>
            <Input
              label="Quotation Date"
              type="date"
              required
              value={quotationDate}
              onChange={(e) => setQuotationDate(e.target.value)}
            />
            <Input
              label="Valid Until"
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
            />
            <Select
              label="Nature of Supply"
              value={supplyNature}
              onChange={(e) => setSupplyNature(e.target.value as SupplyNature)}
            >
              {SUPPLY_NATURE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input
              label="Project Name"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="e.g., E-Commerce Platform Redesign"
            />
            <Select
              label="Place of Supply"
              value={posCode}
              onChange={(e) => {
                const code = e.target.value;
                setPosCode(code);
                setSupplyNature(suggestSupplyNature({ supplierStateCode: company.state_code || '36', placeOfSupplyCode: code }));
              }}
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
            <Input
              label="Project Description"
              value={projectDescription}
              onChange={(e) => setProjectDescription(e.target.value)}
              placeholder="Brief scope summary"
            />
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
            <Textarea
              label="Terms & Conditions"
              rows={3}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
            />
            <Textarea
              label="Notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? 'Update Quotation' : 'Save Quotation'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
