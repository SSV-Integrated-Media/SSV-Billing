import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Edit2,
  Eye,
  Plus,
  Search,
  ShieldCheck,
  Upload,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { INDIAN_STATES } from '@/lib/constants';
import { extractPanFromGstin, extractStateCodeFromGstin, formatDateIN, formatINR, isValidGstin, isValidPan } from '@/lib/gst';
import type { AdvanceReceipt, AttachmentRecord, Client, ClientType, Invoice, Payment, Quotation } from '@/types';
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

type ProfileTab = 'overview' | 'quotations' | 'invoices' | 'advances' | 'payments' | 'outstanding' | 'documents';

interface ClientFormState {
  client_type: ClientType;
  client_name: string;
  business_name: string;
  is_gst_registered: boolean;
  gstin: string;
  pan: string;
  phone: string;
  email: string;
  billing_address: string;
  city: string;
  state: string;
  state_code: string;
  place_of_supply: string;
  place_of_supply_code: string;
  pincode: string;
  notes: string;
}

const emptyForm: ClientFormState = {
  client_type: 'business',
  client_name: '',
  business_name: '',
  is_gst_registered: true,
  gstin: '',
  pan: '',
  phone: '',
  email: '',
  billing_address: '',
  city: '',
  state: 'Telangana',
  state_code: '36',
  place_of_supply: 'Telangana',
  place_of_supply_code: '36',
  pincode: '',
  notes: '',
};

export function ClientsPage() {
  const { notify, globalSearch } = useApp();
  const { permissions } = useAuth();
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [gstFilter, setGstFilter] = useState<'all' | 'registered' | 'unregistered'>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [form, setForm] = useState<ClientFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileData, setProfileData] = useState<{
    quotations: Quotation[];
    invoices: Invoice[];
    advances: AdvanceReceipt[];
    payments: Payment[];
    documents: AttachmentRecord[];
  }>({ quotations: [], invoices: [], advances: [], payments: [], documents: [] });

  const loadClients = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, iRes] = await Promise.all([
        supabase.from('clients').select('*').order('created_at', { ascending: false }),
        supabase.from('invoices').select('id,client_id,grand_total,outstanding_amount,status'),
      ]);
      if (cRes.error) notify('error', 'Failed to load clients', cRes.error.message);
      setClients((cRes.data as Client[]) || []);
      setInvoices((iRes.data as Invoice[]) || []);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  const billingByClient = useMemo(() => {
    const map = new Map<string, { billed: number; outstanding: number }>();
    invoices.forEach((inv) => {
      if (inv.status === 'draft' || inv.status === 'cancelled') return;
      const cur = map.get(inv.client_id) || { billed: 0, outstanding: 0 };
      cur.billed += Number(inv.grand_total || 0);
      cur.outstanding += Number(inv.outstanding_amount || 0);
      map.set(inv.client_id, cur);
    });
    return map;
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = (search || globalSearch).trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter === 'active' && c.is_archived) return false;
      if (statusFilter === 'archived' && !c.is_archived) return false;
      if (gstFilter === 'registered' && !c.is_gst_registered) return false;
      if (gstFilter === 'unregistered' && c.is_gst_registered) return false;
      if (!q) return true;
      return [c.client_code, c.client_name, c.business_name, c.gstin, c.phone, c.email, c.state]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [clients, search, globalSearch, statusFilter, gstFilter]);

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (c: Client) => {
    setEditing(c);
    setForm({
      client_type: c.client_type,
      client_name: c.client_name,
      business_name: c.business_name || '',
      is_gst_registered: c.is_gst_registered,
      gstin: c.gstin || '',
      pan: c.pan || '',
      phone: c.phone || '',
      email: c.email || '',
      billing_address: c.billing_address || '',
      city: c.city || '',
      state: c.state || 'Telangana',
      state_code: c.state_code || '36',
      place_of_supply: c.place_of_supply || c.state || 'Telangana',
      place_of_supply_code: c.place_of_supply_code || c.state_code || '36',
      pincode: c.pincode || '',
      notes: c.notes || '',
    });
    setFormOpen(true);
  };

  const handleStateChange = (stateCode: string, field: 'state' | 'pos') => {
    const found = INDIAN_STATES.find((s) => s.code === stateCode);
    if (!found) return;
    if (field === 'state') {
      setForm((f) => ({
        ...f,
        state: found.name,
        state_code: found.code,
        place_of_supply: found.name,
        place_of_supply_code: found.code,
      }));
    } else {
      setForm((f) => ({
        ...f,
        place_of_supply: found.name,
        place_of_supply_code: found.code,
      }));
    }
  };

  const verifyGstin = async () => {
    const gstin = form.gstin.trim().toUpperCase();
    if (!isValidGstin(gstin)) {
      notify('error', 'Invalid GSTIN format', 'Expected 15-character GSTIN (e.g., 36AABCU9603R1ZM)');
      return;
    }
    const sc = extractStateCodeFromGstin(gstin);
    const pan = extractPanFromGstin(gstin);
    if (sc) handleStateChange(sc, 'state');
    if (pan) setForm((f) => ({ ...f, gstin, pan }));

    setVerifying(true);
    try {
      const { data, error } = await supabase.functions.invoke('verify-gstin', { body: { gstin } });
      if (error) {
        notify('info', 'GSTIN format valid', 'Authorised live verification Edge Function is not deployed yet.');
      } else if (data?.verified) {
        notify('success', 'GSTIN verified via authorised service', gstin);
      } else {
        notify('info', 'GSTIN format validated', data?.message || 'Configure GSP API secrets for live verification.');
      }
    } catch {
      notify('info', 'GSTIN format validated locally', 'PAN and state code auto-filled.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.client_name.trim()) {
      notify('error', 'Client name is required');
      return;
    }
    const cleanedGstin = form.gstin.trim().toUpperCase();
    const cleanedPan = form.pan.trim().toUpperCase();
    if (form.is_gst_registered && cleanedGstin && !isValidGstin(cleanedGstin)) {
      notify('error', 'Invalid GSTIN format');
      return;
    }
    if (cleanedPan && !isValidPan(cleanedPan)) {
      notify('error', 'Invalid PAN format', 'Expected 10 characters (e.g., AABCU9603R)');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        client_type: form.client_type,
        client_name: form.client_name.trim(),
        business_name: form.business_name.trim(),
        is_gst_registered: form.is_gst_registered,
        gstin: form.is_gst_registered && cleanedGstin ? cleanedGstin : null,
        pan: cleanedPan || null,
        phone: form.phone.trim(),
        email: form.email.trim(),
        billing_address: form.billing_address.trim(),
        city: form.city.trim(),
        state: form.state,
        state_code: form.state_code,
        place_of_supply: form.place_of_supply,
        place_of_supply_code: form.place_of_supply_code,
        pincode: form.pincode.trim(),
        notes: form.notes.trim(),
      };

      if (editing) {
        const { error } = await supabase.from('clients').update(payload).eq('id', editing.id);
        if (error) throw error;
        notify('success', 'Client updated successfully');
      } else {
        const code = `SSV-CL-${String(clients.length + 1).padStart(4, '0')}-${Math.floor(Math.random() * 90 + 10)}`;
        const { error } = await supabase.from('clients').insert({ ...payload, client_code: code });
        if (error) throw error;
        notify('success', 'Client added successfully', code);
      }
      setFormOpen(false);
      await loadClients();
    } catch (err) {
      notify('error', 'Failed to save client', err instanceof Error ? err.message : 'Database error');
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (c: Client) => {
    const { error } = await supabase.from('clients').update({ is_archived: !c.is_archived }).eq('id', c.id);
    if (error) notify('error', 'Failed to update status', error.message);
    else {
      notify('success', c.is_archived ? 'Client restored' : 'Client archived');
      loadClients();
    }
  };

  const openProfile = async (c: Client) => {
    setSelectedClient(c);
    setActiveTab('overview');
    setProfileLoading(true);
    try {
      const [qRes, iRes, aRes, pRes, dRes] = await Promise.all([
        supabase.from('quotations').select('*').eq('client_id', c.id).order('quotation_date', { ascending: false }),
        supabase.from('invoices').select('*').eq('client_id', c.id).order('invoice_date', { ascending: false }),
        supabase.from('advance_receipts').select('*').eq('client_id', c.id).order('receipt_date', { ascending: false }),
        supabase.from('payments').select('*').eq('client_id', c.id).order('payment_date', { ascending: false }),
        supabase.from('attachments').select('*').eq('entity_type', 'client').eq('entity_id', c.id).order('created_at', { ascending: false }),
      ]);
      setProfileData({
        quotations: (qRes.data as Quotation[]) || [],
        invoices: (iRes.data as Invoice[]) || [],
        advances: (aRes.data as AdvanceReceipt[]) || [],
        payments: (pRes.data as Payment[]) || [],
        documents: (dRes.data as AttachmentRecord[]) || [],
      });
    } finally {
      setProfileLoading(false);
    }
  };

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedClient || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    const path = `clients/${selectedClient.id}/${Date.now()}-${file.name}`;
    const { error: upErr } = await supabase.storage.from('ssv-documents').upload(path, file);
    if (upErr) {
      notify('error', 'Upload failed', upErr.message);
      return;
    }
    const { error: metaErr } = await supabase.from('attachments').insert({
      entity_type: 'client',
      entity_id: selectedClient.id,
      file_name: file.name,
      storage_path: path,
      mime_type: file.type,
      file_size: file.size,
    });
    if (metaErr) notify('error', 'Metadata save failed', metaErr.message);
    else {
      notify('success', 'Document uploaded', file.name);
      openProfile(selectedClient);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Client Management"
        subtitle="Manage business & individual accounts, GSTINs, billing history and documents."
        actions={
          permissions.canManageClients && (
            <Button onClick={openNew}>
              <Plus className="w-4 h-4" /> Add Client
            </Button>
          )
        }
      />

      {/* Filters */}
      <Card className="p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, company, GSTIN, phone or email..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
          />
        </div>
        <select
          value={gstFilter}
          onChange={(e) => setGstFilter(e.target.value as 'all' | 'registered' | 'unregistered')}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">All GST Status</option>
          <option value="registered">GST Registered</option>
          <option value="unregistered">Unregistered</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'active' | 'archived' | 'all')}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All</option>
        </select>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No clients found"
            description="Add your first client to start creating quotations, proforma invoices, and GST tax invoices."
            action={permissions.canManageClients && <Button onClick={openNew}>Add First Client</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Client ID</th>
                  <th className="px-4 py-3 text-left font-semibold">Client / Company</th>
                  <th className="px-4 py-3 text-left font-semibold">GSTIN</th>
                  <th className="px-4 py-3 text-left font-semibold">Contact</th>
                  <th className="px-4 py-3 text-left font-semibold">State</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Billing</th>
                  <th className="px-4 py-3 text-right font-semibold">Outstanding</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => {
                  const totals = billingByClient.get(c.id) || { billed: 0, outstanding: 0 };
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{c.client_code}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0B1F3A]">{c.business_name || c.client_name}</p>
                        {c.business_name && <p className="text-[11px] text-slate-500">{c.client_name}</p>}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        {c.gstin ? (
                          <span className="inline-flex items-center gap-1 text-[#0B1F3A]">
                            {c.gstin}
                            {c.gstin_verified && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                          </span>
                        ) : (
                          <span className="text-slate-400">Unregistered</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{c.phone || '—'}</div>
                        <div className="text-[11px] text-slate-400">{c.email || ''}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {c.state} ({c.state_code})
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium">{formatINR(totals.billed)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-amber-700">
                        {formatINR(totals.outstanding)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={c.is_archived ? 'slate' : 'green'}>
                          {c.is_archived ? 'Archived' : 'Active'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openProfile(c)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-[#1D4ED8] cursor-pointer"
                            title="View Profile"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {permissions.canManageClients && (
                            <>
                              <button
                                onClick={() => openEdit(c)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                                title="Edit"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => toggleArchive(c)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
                                title={c.is_archived ? 'Restore' : 'Archive'}
                              >
                                <Archive className="w-4 h-4" />
                              </button>
                            </>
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

      {/* Add / Edit Client Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Client' : 'Add New Client'}
        subtitle="Validate GSTIN format or verify through an authorised GSP/ASP service."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Select
              label="Client Type"
              value={form.client_type}
              onChange={(e) => setForm((f) => ({ ...f, client_type: e.target.value as ClientType }))}
            >
              <option value="business">Business</option>
              <option value="individual">Individual</option>
            </Select>
            <Select
              label="GST Registered"
              value={form.is_gst_registered ? 'yes' : 'no'}
              onChange={(e) => setForm((f) => ({ ...f, is_gst_registered: e.target.value === 'yes' }))}
            >
              <option value="yes">Yes — GST Registered</option>
              <option value="no">No — Unregistered</option>
            </Select>
            <Input
              label="Client / Contact Name"
              required
              value={form.client_name}
              onChange={(e) => setForm((f) => ({ ...f, client_name: e.target.value }))}
              placeholder="e.g., Ramesh Kumar"
            />
            <Input
              label="Business / Legal Name"
              value={form.business_name}
              onChange={(e) => setForm((f) => ({ ...f, business_name: e.target.value }))}
              placeholder="e.g., Apex Technologies Pvt Ltd"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div className="md:col-span-2 flex gap-2 items-end">
              <Input
                label="GSTIN"
                disabled={!form.is_gst_registered}
                value={form.gstin}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase();
                  setForm((f) => ({ ...f, gstin: v }));
                }}
                placeholder="36AABCU9603R1ZM"
                maxLength={15}
              />
              {form.is_gst_registered && (
                <Button type="button" variant="teal" loading={verifying} onClick={verifyGstin} className="shrink-0 mb-[1px]">
                  <ShieldCheck className="w-4 h-4" /> Verify
                </Button>
              )}
            </div>
            <Input
              label="PAN"
              value={form.pan}
              onChange={(e) => setForm((f) => ({ ...f, pan: e.target.value.toUpperCase() }))}
              placeholder="AABCU9603R"
              maxLength={10}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="Phone Number"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="+91 98XXXXXXXX"
            />
            <Input
              label="Email Address"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="billing@client.com"
            />
          </div>

          <Textarea
            label="Billing Address"
            rows={2}
            value={form.billing_address}
            onChange={(e) => setForm((f) => ({ ...f, billing_address: e.target.value }))}
            placeholder="Building, Street, Area"
          />

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Input
              label="City"
              value={form.city}
              onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
            />
            <Select
              label="State"
              value={form.state_code}
              onChange={(e) => handleStateChange(e.target.value, 'state')}
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
            <Select
              label="Place of Supply"
              value={form.place_of_supply_code}
              onChange={(e) => handleStateChange(e.target.value, 'pos')}
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
            <Input
              label="Pincode"
              value={form.pincode}
              onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))}
              maxLength={6}
            />
          </div>

          <Textarea
            label="Additional Notes"
            rows={2}
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? 'Save Changes' : 'Create Client'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 7-Tab Client Profile Modal */}
      <Modal
        open={Boolean(selectedClient)}
        onClose={() => setSelectedClient(null)}
        title={selectedClient?.business_name || selectedClient?.client_name || 'Client Profile'}
        subtitle={selectedClient ? `${selectedClient.client_code} • ${selectedClient.gstin || 'Unregistered'} • ${selectedClient.state}` : ''}
        size="xl"
      >
        {selectedClient && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-2">
              {([
                ['overview', 'Overview'],
                ['quotations', 'Quotations'],
                ['invoices', 'Invoices'],
                ['advances', 'Advance Payments'],
                ['payments', 'Payment History'],
                ['outstanding', 'Outstanding Balance'],
                ['documents', 'Documents'],
              ] as Array<[ProfileTab, string]>).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                    activeTab === id ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {profileLoading ? (
              <LoadingState />
            ) : (
              <div className="text-xs">
                {activeTab === 'overview' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-[#F4F7FB] space-y-1.5">
                      <p className="font-bold text-[#0B1F3A]">Contact &amp; Address</p>
                      <p>Contact: {selectedClient.client_name}</p>
                      <p>Phone: {selectedClient.phone || '—'}</p>
                      <p>Email: {selectedClient.email || '—'}</p>
                      <p>Address: {[selectedClient.billing_address, selectedClient.city, selectedClient.state, selectedClient.pincode].filter(Boolean).join(', ')}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-[#F4F7FB] space-y-1.5">
                      <p className="font-bold text-[#0B1F3A]">Tax &amp; Account Summary</p>
                      <p>GSTIN: {selectedClient.gstin || 'Unregistered'}</p>
                      <p>PAN: {selectedClient.pan || '—'}</p>
                      <p>Place of Supply: {selectedClient.place_of_supply} ({selectedClient.place_of_supply_code})</p>
                      <p className="font-bold text-[#1D4ED8] pt-1">
                        Total Billed: {formatINR(billingByClient.get(selectedClient.id)?.billed || 0)}
                      </p>
                      <p className="font-bold text-amber-700">
                        Outstanding: {formatINR(billingByClient.get(selectedClient.id)?.outstanding || 0)}
                      </p>
                    </div>
                  </div>
                )}

                {activeTab === 'quotations' && (
                  <table className="w-full">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="p-2 text-left">Number</th>
                        <th className="p-2 text-left">Date</th>
                        <th className="p-2 text-left">Project</th>
                        <th className="p-2 text-right">Amount</th>
                        <th className="p-2 text-left">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profileData.quotations.map((q) => (
                        <tr key={q.id}>
                          <td className="p-2 font-semibold">{q.quotation_number}</td>
                          <td className="p-2">{formatDateIN(q.quotation_date)}</td>
                          <td className="p-2">{q.project_name || '—'}</td>
                          <td className="p-2 text-right tabular-nums">{formatINR(q.grand_total)}</td>
                          <td className="p-2"><Badge tone={statusBadgeTone(q.status)}>{q.status}</Badge></td>
                        </tr>
                      ))}
                      {!profileData.quotations.length && <tr><td colSpan={5} className="p-6 text-center text-slate-400">No quotations.</td></tr>}
                    </tbody>
                  </table>
                )}

                {activeTab === 'invoices' && (
                  <table className="w-full">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="p-2 text-left">Invoice #</th>
                        <th className="p-2 text-left">Date</th>
                        <th className="p-2 text-right">Total</th>
                        <th className="p-2 text-right">Outstanding</th>
                        <th className="p-2 text-left">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profileData.invoices.map((i) => (
                        <tr key={i.id}>
                          <td className="p-2 font-semibold">{i.invoice_number}</td>
                          <td className="p-2">{formatDateIN(i.invoice_date)}</td>
                          <td className="p-2 text-right tabular-nums">{formatINR(i.grand_total)}</td>
                          <td className="p-2 text-right tabular-nums text-amber-700">{formatINR(i.outstanding_amount)}</td>
                          <td className="p-2"><Badge tone={statusBadgeTone(i.status)}>{i.status}</Badge></td>
                        </tr>
                      ))}
                      {!profileData.invoices.length && <tr><td colSpan={5} className="p-6 text-center text-slate-400">No invoices.</td></tr>}
                    </tbody>
                  </table>
                )}

                {activeTab === 'advances' && (
                  <table className="w-full">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="p-2 text-left">Voucher #</th>
                        <th className="p-2 text-left">Date</th>
                        <th className="p-2 text-right">Received</th>
                        <th className="p-2 text-right">Unadjusted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profileData.advances.map((a) => (
                        <tr key={a.id}>
                          <td className="p-2 font-semibold">{a.voucher_number}</td>
                          <td className="p-2">{formatDateIN(a.receipt_date)}</td>
                          <td className="p-2 text-right tabular-nums">{formatINR(a.gross_amount)}</td>
                          <td className="p-2 text-right tabular-nums text-cyan-700">{formatINR(a.unadjusted_amount)}</td>
                        </tr>
                      ))}
                      {!profileData.advances.length && <tr><td colSpan={4} className="p-6 text-center text-slate-400">No advance receipts.</td></tr>}
                    </tbody>
                  </table>
                )}

                {activeTab === 'payments' && (
                  <table className="w-full">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="p-2 text-left">Receipt #</th>
                        <th className="p-2 text-left">Date</th>
                        <th className="p-2 text-left">Method</th>
                        <th className="p-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profileData.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="p-2 font-semibold">{p.receipt_number}</td>
                          <td className="p-2">{formatDateIN(p.payment_date)}</td>
                          <td className="p-2 uppercase">{p.payment_method.replace('_', ' ')}</td>
                          <td className="p-2 text-right tabular-nums text-emerald-700">{formatINR(p.amount)}</td>
                        </tr>
                      ))}
                      {!profileData.payments.length && <tr><td colSpan={4} className="p-6 text-center text-slate-400">No payments.</td></tr>}
                    </tbody>
                  </table>
                )}

                {activeTab === 'outstanding' && (
                  <div className="space-y-2">
                    {profileData.invoices
                      .filter((i) => i.status !== 'draft' && i.status !== 'cancelled' && Number(i.outstanding_amount) > 0)
                      .map((i) => (
                        <div key={i.id} className="flex justify-between p-3 rounded-lg bg-amber-50 border border-amber-100">
                          <div>
                            <p className="font-semibold text-[#0B1F3A]">{i.invoice_number}</p>
                            <p className="text-[11px] text-slate-500">Due: {formatDateIN(i.due_date)}</p>
                          </div>
                          <span className="font-bold text-amber-800 tabular-nums">{formatINR(i.outstanding_amount)}</span>
                        </div>
                      ))}
                    {profileData.invoices.filter((i) => Number(i.outstanding_amount) > 0 && i.status !== 'draft' && i.status !== 'cancelled').length === 0 && (
                      <p className="p-6 text-center text-slate-400">No outstanding balance for this client.</p>
                    )}
                  </div>
                )}

                {activeTab === 'documents' && (
                  <div className="space-y-3">
                    {permissions.canManageClients && (
                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium cursor-pointer hover:bg-[#1E40AF]">
                        <Upload className="w-3.5 h-3.5" /> Upload Client Document
                        <input type="file" className="hidden" onChange={handleDocumentUpload} />
                      </label>
                    )}
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                      {profileData.documents.map((doc) => (
                        <div key={doc.id} className="flex items-center justify-between p-3">
                          <div>
                            <p className="font-medium text-[#0B1F3A]">{doc.file_name}</p>
                            <p className="text-[11px] text-slate-400">{formatDateIN(doc.created_at)}</p>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              const { data } = await supabase.storage.from('ssv-documents').createSignedUrl(doc.storage_path, 300);
                              if (data?.signedUrl) window.open(data.signedUrl, '_blank');
                            }}
                          >
                            Download
                          </Button>
                        </div>
                      ))}
                      {!profileData.documents.length && (
                        <p className="p-6 text-center text-slate-400">No documents uploaded.</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
