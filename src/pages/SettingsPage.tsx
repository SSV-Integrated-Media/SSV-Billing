import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Hash, Plus, Save, Shield, Trash2, Upload, Users, History, Image as ImageIcon } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { FINANCIAL_YEARS, INDIAN_STATES, ROLE_LABELS } from '@/lib/constants';
import { formatDateIN } from '@/lib/gst';
import type { AppRole, AuditLog, CompanySettings, DocumentSequence, SacCodeRecord, UserProfile } from '@/types';
import {
  Badge,
  Button,
  Card,
  Input,
  LoadingState,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui';

type SettingsTab = 'company' | 'invoice' | 'sac' | 'users' | 'audit';

export function SettingsPage() {
  const { company, refreshReferenceData, financialYear, notify } = useApp();
  const { permissions, role } = useAuth();
  const [tab, setTab] = useState<SettingsTab>('company');
  const [form, setForm] = useState<CompanySettings>(company);
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'signature' | null>(null);
  const initializedRef = React.useRef(false);

  const [sequences, setSequences] = useState<DocumentSequence[]>([]);
  const [sacList, setSacList] = useState<SacCodeRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);

  const [newSac, setNewSac] = useState({ code: '', description: '', default_gst_rate: 18, category: 'IT & Digital Services' });
  const [inviteForm, setInviteForm] = useState({ email: '', full_name: '', role: 'billing_staff' as AppRole, designation: '' });

  // Sync from server only on initial load (when company id arrives), never wiping in-progress edits
  useEffect(() => {
    if (!initializedRef.current && company.id) {
      setForm(company);
      initializedRef.current = true;
    }
  }, [company]);

  const loadTabData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'invoice') {
        const { data } = await supabase.from('document_sequences').select('*').order('financial_year', { ascending: false });
        setSequences((data as DocumentSequence[]) || []);
      } else if (tab === 'sac') {
        const { data } = await supabase.from('sac_codes').select('*').order('code');
        setSacList((data as SacCodeRecord[]) || []);
      } else if (tab === 'users') {
        const [pRes, rRes] = await Promise.all([
          supabase.from('profiles').select('*').order('created_at'),
          supabase.from('user_roles').select('*'),
        ]);
        const roleMap = new Map<string, AppRole>();
        ((rRes.data as Array<{ user_id: string; role: AppRole }>) || []).forEach((r) => roleMap.set(r.user_id, r.role));
        setUsers(((pRes.data as UserProfile[]) || []).map((u) => ({ ...u, role: roleMap.get(u.id) || 'read_only_staff' })));
      } else if (tab === 'audit') {
        const { data } = await supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100);
        setAuditLogs((data as AuditLog[]) || []);
      }
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    if (tab !== 'company') loadTabData();
  }, [tab, loadTabData]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canManageSettings) {
      notify('error', 'Only Admin or Super Admin can update company settings');
      return;
    }
    setSaving(true);
    try {
      const payload = { ...form };
      delete payload.created_at;
      delete payload.updated_at;
      delete payload.logo_data_url;
      delete payload.signature_data_url;
      if (form.id) {
        const { error } = await supabase.from('company_settings').update(payload).eq('id', form.id);
        if (error) throw error;
      } else {
        const { id: _ignore, ...insertData } = payload;
        const { error } = await supabase.from('company_settings').insert(insertData);
        if (error) throw error;
      }
      initializedRef.current = false;
      await refreshReferenceData();
      notify('success', 'Settings saved successfully');
    } catch (err) {
      notify('error', 'Save failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const handleBrandingUpload = async (
    kind: 'logo' | 'signature',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!permissions.canManageSettings) {
      notify('error', 'Only Admin or Super Admin can update branding images');
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      notify('error', 'Unsupported format', 'Please upload a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      notify('error', 'File too large', 'Maximum image size is 2 MB.');
      return;
    }

    setUploadingAsset(kind);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
      const storagePath = `branding/${kind}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('ssv-documents')
        .upload(storagePath, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;

      // Read preview data URL immediately for instant UI feedback
      const previewUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });

      const column = kind === 'logo' ? 'logo_url' : 'signature_url';
      const dataField = kind === 'logo' ? 'logo_data_url' : 'signature_data_url';

      if (form.id) {
        const { error: dbErr } = await supabase
          .from('company_settings')
          .update({ [column]: storagePath })
          .eq('id', form.id);
        if (dbErr) throw dbErr;
      }

      setForm((f) => ({ ...f, [column]: storagePath, [dataField]: previewUrl }));
      await refreshReferenceData();
      notify('success', kind === 'logo' ? 'Company logo uploaded' : 'Signature uploaded', 'It will now appear on generated bills and PDFs.');
    } catch (err) {
      notify('error', 'Upload failed', err instanceof Error ? err.message : 'Storage error');
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleBrandingRemove = async (kind: 'logo' | 'signature') => {
    const column = kind === 'logo' ? 'logo_url' : 'signature_url';
    const dataField = kind === 'logo' ? 'logo_data_url' : 'signature_data_url';
    const currentPath = form[column];
    setUploadingAsset(kind);
    try {
      if (currentPath && !currentPath.startsWith('data:') && !currentPath.startsWith('http')) {
        await supabase.storage.from('ssv-documents').remove([currentPath]);
      }
      if (form.id) {
        const { error } = await supabase
          .from('company_settings')
          .update({ [column]: '' })
          .eq('id', form.id);
        if (error) throw error;
      }
      setForm((f) => ({ ...f, [column]: '', [dataField]: '' }));
      await refreshReferenceData();
      notify('success', kind === 'logo' ? 'Company logo removed' : 'Signature removed');
    } catch (err) {
      notify('error', 'Remove failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleAddSac = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSac.code.trim() || !newSac.description.trim()) return;
    const { error } = await supabase.from('sac_codes').insert(newSac);
    if (error) notify('error', 'Failed to add SAC code', error.message);
    else {
      notify('success', 'SAC code added');
      setNewSac({ code: '', description: '', default_gst_rate: 18, category: 'IT & Digital Services' });
      loadTabData();
      refreshReferenceData();
    }
  };

  const handleRoleChange = async (userId: string, nextRole: AppRole) => {
    const { error } = await supabase.from('user_roles').upsert({ user_id: userId, role: nextRole }, { onConflict: 'user_id' });
    if (error) notify('error', 'Role update failed', error.message);
    else {
      notify('success', 'User role updated');
      loadTabData();
    }
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { error } = await supabase.functions.invoke('admin-invite-user', { body: inviteForm });
      if (error) throw error;
      notify('success', 'Invitation sent', inviteForm.email);
      setInviteForm({ email: '', full_name: '', role: 'billing_staff', designation: '' });
      loadTabData();
    } catch (err) {
      notify('error', 'Invite failed', 'Deploy admin-invite-user Edge Function to enable email invites.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader title="System Settings" subtitle={`Company profile, document numbering, SAC codes, RBAC users & audit logs • FY ${financialYear}`} />

      <div className="flex flex-wrap gap-1.5">
        {([
          ['company', 'Company & Bank', Building2],
          ['invoice', 'Invoice & Numbering', Hash],
          ['sac', 'SAC Codes', Plus],
          ['users', 'Users & Roles', Users],
          ['audit', 'Audit Trail', History],
        ] as Array<[SettingsTab, string, React.ElementType]>).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === id ? 'bg-[#0B1F3A] text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'company' && (
        <Card className="p-6">
          <form onSubmit={handleSaveCompany} className="space-y-5">
            {/* Company Logo & Authorised Signature Upload */}
            <div className="pb-5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-[#0B1F3A] mb-1">Branding for Invoices &amp; Quotations</h3>
              <p className="text-xs text-slate-500 mb-3">
                Upload your company logo and authorised signature (PNG, JPG or WebP, max 2 MB). Stored securely in Supabase Storage and embedded on every PDF.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Logo uploader */}
                <div className="p-4 rounded-xl border border-slate-200 bg-[#F4F7FB] flex items-center gap-4">
                  <div className="w-20 h-20 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                    {form.logo_data_url ? (
                      <img src={form.logo_data_url} alt="Company Logo" className="w-full h-full object-contain p-1" />
                    ) : (
                      <ImageIcon className="w-7 h-7 text-slate-300" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div>
                      <p className="text-xs font-bold text-[#0B1F3A]">Company Logo</p>
                      <p className="text-[11px] text-slate-500">Appears top-left on bills &amp; sidebar</p>
                    </div>
                    {permissions.canManageSettings && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium cursor-pointer hover:bg-[#1E40AF]">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{uploadingAsset === 'logo' ? 'Uploading...' : form.logo_data_url ? 'Change Logo' : 'Upload Logo'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            disabled={uploadingAsset !== null}
                            onChange={(e) => handleBrandingUpload('logo', e)}
                          />
                        </label>
                        {form.logo_data_url && (
                          <button
                            type="button"
                            onClick={() => handleBrandingRemove('logo')}
                            disabled={uploadingAsset !== null}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-red-600 text-xs font-medium hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Signature uploader */}
                <div className="p-4 rounded-xl border border-slate-200 bg-[#F4F7FB] flex items-center gap-4">
                  <div className="w-28 h-20 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                    {form.signature_data_url ? (
                      <img src={form.signature_data_url} alt="Authorized Signature" className="w-full h-full object-contain p-1" />
                    ) : (
                      <span className="text-[10px] text-slate-400 text-center px-2">No signature</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div>
                      <p className="text-xs font-bold text-[#0B1F3A]">Authorized Signature</p>
                      <p className="text-[11px] text-slate-500">Transparent PNG looks best on PDFs</p>
                    </div>
                    {permissions.canManageSettings && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0891B2] text-white text-xs font-medium cursor-pointer hover:bg-[#0E7490]">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{uploadingAsset === 'signature' ? 'Uploading...' : form.signature_data_url ? 'Change Signature' : 'Upload Signature'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            disabled={uploadingAsset !== null}
                            onChange={(e) => handleBrandingUpload('signature', e)}
                          />
                        </label>
                        {form.signature_data_url && (
                          <button
                            type="button"
                            onClick={() => handleBrandingRemove('signature')}
                            disabled={uploadingAsset !== null}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-red-600 text-xs font-medium hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input label="Legal Company Name" required value={form.legal_name} onChange={(e) => setForm((f) => ({ ...f, legal_name: e.target.value }))} />
              <Input label="Trade Name" value={form.trade_name} onChange={(e) => setForm((f) => ({ ...f, trade_name: e.target.value }))} />
              <Input label="Business Type" value={form.business_type} onChange={(e) => setForm((f) => ({ ...f, business_type: e.target.value }))} />
              <Input label="GSTIN" value={form.gstin || ''} onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() }))} maxLength={15} />
              <Input label="PAN" value={form.pan || ''} onChange={(e) => setForm((f) => ({ ...f, pan: e.target.value.toUpperCase() }))} maxLength={10} />
              <Select label="Default Financial Year" value={form.default_fy} onChange={(e) => setForm((f) => ({ ...f, default_fy: e.target.value }))}>
                {FINANCIAL_YEARS.map((fy) => <option key={fy} value={fy}>FY {fy}</option>)}
              </Select>
            </div>
            <Textarea label="Registered Business Address" rows={2} value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} />
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <Input label="City" value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
              <Select
                label="State"
                value={form.state_code}
                onChange={(e) => {
                  const s = INDIAN_STATES.find((x) => x.code === e.target.value);
                  if (s) setForm((f) => ({ ...f, state: s.name, state_code: s.code }));
                }}
              >
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
              </Select>
              <Input label="Pincode" value={form.pincode} onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))} />
              <Input label="Phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
              <Input label="Email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
              <Input label="Website" value={form.website} onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))} />
            </div>

            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">Bank Details (Printed on Invoices)</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Input label="Bank Name" value={form.bank_name} onChange={(e) => setForm((f) => ({ ...f, bank_name: e.target.value }))} />
                <Input label="Account Holder" value={form.account_holder} onChange={(e) => setForm((f) => ({ ...f, account_holder: e.target.value }))} />
                <Input label="Account Number" value={form.account_number} onChange={(e) => setForm((f) => ({ ...f, account_number: e.target.value }))} />
                <Input label="IFSC Code" value={form.ifsc_code} onChange={(e) => setForm((f) => ({ ...f, ifsc_code: e.target.value.toUpperCase() }))} />
                <Input label="Branch" value={form.branch} onChange={(e) => setForm((f) => ({ ...f, branch: e.target.value }))} />
                <Input label="UPI ID" value={form.upi_id} onChange={(e) => setForm((f) => ({ ...f, upi_id: e.target.value }))} />
              </div>
            </div>

            {permissions.canManageSettings && (
              <div className="flex justify-end pt-2">
                <Button type="submit" loading={saving}><Save className="w-4 h-4" /> Save Company Settings</Button>
              </div>
            )}
          </form>
        </Card>
      )}

      {tab === 'invoice' && (
        <div className="space-y-5">
          <Card className="p-6">
            <form onSubmit={handleSaveCompany} className="space-y-4">
              <h3 className="text-sm font-bold text-[#0B1F3A]">Independent Document Prefixes</h3>
              <p className="text-xs text-slate-500">Format: PREFIX / FINANCIAL_YEAR / 001 (e.g., SSV/INV/2026-27/001)</p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Input label="Tax Invoice" value={form.prefix_invoice} onChange={(e) => setForm((f) => ({ ...f, prefix_invoice: e.target.value }))} />
                <Input label="Bill of Supply" value={form.prefix_bill_of_supply} onChange={(e) => setForm((f) => ({ ...f, prefix_bill_of_supply: e.target.value }))} />
                <Input label="Quotation" value={form.prefix_quotation} onChange={(e) => setForm((f) => ({ ...f, prefix_quotation: e.target.value }))} />
                <Input label="Proforma Invoice" value={form.prefix_proforma} onChange={(e) => setForm((f) => ({ ...f, prefix_proforma: e.target.value }))} />
                <Input label="Advance Receipt" value={form.prefix_advance} onChange={(e) => setForm((f) => ({ ...f, prefix_advance: e.target.value }))} />
                <Input label="Payment Receipt" value={form.prefix_receipt} onChange={(e) => setForm((f) => ({ ...f, prefix_receipt: e.target.value }))} />
                <Input label="Credit Note" value={form.prefix_credit_note} onChange={(e) => setForm((f) => ({ ...f, prefix_credit_note: e.target.value }))} />
                <Input label="Debit Note" value={form.prefix_debit_note} onChange={(e) => setForm((f) => ({ ...f, prefix_debit_note: e.target.value }))} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <Input label="Default SAC Code" value={form.default_sac_code} onChange={(e) => setForm((f) => ({ ...f, default_sac_code: e.target.value }))} />
                <Input label="Default GST Rate (%)" type="number" value={form.default_gst_rate} onChange={(e) => setForm((f) => ({ ...f, default_gst_rate: Number(e.target.value) || 0 }))} />
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-6">
                  <input type="checkbox" checked={form.enable_round_off} onChange={(e) => setForm((f) => ({ ...f, enable_round_off: e.target.checked }))} />
                  Enable Grand Total Round-Off
                </label>
              </div>
              <Textarea label="Default Payment Terms" rows={2} value={form.default_payment_terms} onChange={(e) => setForm((f) => ({ ...f, default_payment_terms: e.target.value }))} />
              <Textarea label="Default Terms & Conditions" rows={3} value={form.default_terms_conditions} onChange={(e) => setForm((f) => ({ ...f, default_terms_conditions: e.target.value }))} />
              <Input label="Invoice Footer" value={form.invoice_footer} onChange={(e) => setForm((f) => ({ ...f, invoice_footer: e.target.value }))} />
              {permissions.canManageSettings && (
                <div className="flex justify-end"><Button type="submit" loading={saving}><Save className="w-4 h-4" /> Save Prefixes & Defaults</Button></div>
              )}
            </form>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100"><h3 className="text-sm font-bold text-[#0B1F3A]">Active FY Sequence Counters</h3></div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50"><tr><th className="p-3 text-left">Doc Type</th><th className="p-3 text-left">FY</th><th className="p-3 text-left">Prefix</th><th className="p-3 text-right">Next Sequence</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {sequences.map((s) => (
                  <tr key={s.id}><td className="p-3 uppercase font-medium">{s.doc_type.replace(/_/g, ' ')}</td><td className="p-3">{s.financial_year}</td><td className="p-3 font-mono">{s.prefix}</td><td className="p-3 text-right font-bold tabular-nums">{String(s.next_number).padStart(s.padding, '0')}</td></tr>
                ))}
                {!sequences.length && <tr><td colSpan={4} className="p-6 text-center text-slate-400">No sequences generated yet.</td></tr>}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === 'sac' && (
        <div className="space-y-4">
          <Card className="p-5">
            <form onSubmit={handleAddSac} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
              <Input label="SAC Code" required value={newSac.code} onChange={(e) => setNewSac((s) => ({ ...s, code: e.target.value }))} placeholder="998314" />
              <Input label="Description" required value={newSac.description} onChange={(e) => setNewSac((s) => ({ ...s, description: e.target.value }))} />
              <Input label="Default GST %" type="number" value={newSac.default_gst_rate} onChange={(e) => setNewSac((s) => ({ ...s, default_gst_rate: Number(e.target.value) || 0 }))} />
              <Button type="submit" disabled={!permissions.canManageExpenses}><Plus className="w-4 h-4" /> Add SAC Code</Button>
            </form>
          </Card>
          <Card className="overflow-hidden">
            {loading ? <LoadingState /> : (
              <table className="w-full text-xs">
                <thead className="bg-[#0B1F3A] text-white"><tr><th className="p-3 text-left">SAC</th><th className="p-3 text-left">Description</th><th className="p-3 text-left">Category</th><th className="p-3 text-right">GST %</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {sacList.map((s) => (
                    <tr key={s.id}><td className="p-3 font-mono font-semibold">{s.code}</td><td className="p-3">{s.description}</td><td className="p-3 text-slate-500">{s.category}</td><td className="p-3 text-right">{s.default_gst_rate}%</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          {permissions.canManageUsers && (
            <Card className="p-5">
              <h3 className="text-sm font-bold text-[#0B1F3A] mb-3 flex items-center gap-2"><Shield className="w-4 h-4 text-[#1D4ED8]" /> Invite Staff User</h3>
              <form onSubmit={handleInviteUser} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                <Input label="Full Name" required value={inviteForm.full_name} onChange={(e) => setInviteForm((f) => ({ ...f, full_name: e.target.value }))} />
                <Input label="Email" type="email" required value={inviteForm.email} onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))} />
                <Select label="Role" value={inviteForm.role} onChange={(e) => setInviteForm((f) => ({ ...f, role: e.target.value as AppRole }))}>
                  {(Object.keys(ROLE_LABELS) as AppRole[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </Select>
                <Button type="submit" loading={saving}>Send Invite</Button>
              </form>
            </Card>
          )}
          <Card className="overflow-hidden">
            {loading ? <LoadingState /> : (
              <table className="w-full text-xs">
                <thead className="bg-[#0B1F3A] text-white"><tr><th className="p-3 text-left">User</th><th className="p-3 text-left">Email</th><th className="p-3 text-left">Role</th><th className="p-3 text-left">Status</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="p-3 font-semibold text-[#0B1F3A]">{u.full_name || '—'}</td>
                      <td className="p-3 text-slate-600">{u.email}</td>
                      <td className="p-3">
                        {role === 'super_admin' ? (
                          <select value={u.role || 'read_only_staff'} onChange={(e) => handleRoleChange(u.id, e.target.value as AppRole)} className="px-2 py-1 border border-slate-200 rounded-md text-xs">
                            {(Object.keys(ROLE_LABELS) as AppRole[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                          </select>
                        ) : (
                          <Badge tone="blue">{ROLE_LABELS[u.role || 'read_only_staff']}</Badge>
                        )}
                      </td>
                      <td className="p-3"><Badge tone={u.is_active ? 'green' : 'red'}>{u.is_active ? 'Active' : 'Disabled'}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}

      {tab === 'audit' && (
        <Card className="overflow-hidden">
          {loading ? <LoadingState /> : (
            <table className="w-full text-xs">
              <thead className="bg-[#0B1F3A] text-white"><tr><th className="p-3 text-left">Timestamp</th><th className="p-3 text-left">User</th><th className="p-3 text-left">Action</th><th className="p-3 text-left">Entity</th><th className="p-3 text-left">Doc #</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((a) => (
                  <tr key={a.id}><td className="p-3 text-slate-500">{formatDateIN(a.created_at)}</td><td className="p-3">{a.user_email}</td><td className="p-3 font-semibold text-[#0B1F3A]">{a.action}</td><td className="p-3">{a.entity_type}</td><td className="p-3 font-mono text-[#1D4ED8]">{a.entity_number || '—'}</td></tr>
                ))}
                {!auditLogs.length && <tr><td colSpan={5} className="p-8 text-center text-slate-400">No audit entries recorded (or insufficient role permissions).</td></tr>}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  );
}
