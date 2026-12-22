import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getFinancialYearForDate } from '@/lib/gst';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { CompanySettings, GstRateRecord, SacCodeRecord } from '@/types';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}

const DEFAULT_COMPANY: CompanySettings = {
  id: '',
  legal_name: 'Sai Shree Visionary Integrated Media',
  trade_name: 'SSV',
  business_type: 'Proprietorship',
  gstin: '',
  pan: '',
  address: '',
  city: '',
  state: 'Telangana',
  state_code: '36',
  pincode: '',
  phone: '',
  email: '',
  website: '',
  logo_url: '',
  signature_url: '',
  bank_name: '',
  account_holder: 'Sai Shree Visionary Integrated Media',
  account_number: '',
  ifsc_code: '',
  branch: '',
  upi_id: '',
  default_fy: import.meta.env.VITE_DEFAULT_FINANCIAL_YEAR || getFinancialYearForDate(new Date()),
  default_payment_terms: 'Payment due within 15 days of invoice date.',
  default_terms_conditions: '1. Subject to local jurisdiction.\n2. This is a computer-generated invoice.',
  invoice_footer: 'Thank you for your business!',
  default_sac_code: '998314',
  default_gst_rate: 18,
  composition_scheme: false,
  enable_round_off: true,
  prefix_invoice: 'SSV/INV',
  prefix_bill_of_supply: 'SSV/BOS',
  prefix_quotation: 'SSV/QTN',
  prefix_proforma: 'SSV/PRO',
  prefix_advance: 'SSV/ADV',
  prefix_receipt: 'SSV/REC',
  prefix_credit_note: 'SSV/CN',
  prefix_debit_note: 'SSV/DN',
};

interface AppContextValue {
  financialYear: string;
  setFinancialYear: (fy: string) => void;
  company: CompanySettings;
  gstRates: GstRateRecord[];
  sacCodes: SacCodeRecord[];
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  refreshReferenceData: () => Promise<void>;
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], title: string, description?: string) => void;
  dismissToast: (id: string) => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const [financialYear, setFinancialYear] = useState<string>(
    () => localStorage.getItem('ssv_fy') || import.meta.env.VITE_DEFAULT_FINANCIAL_YEAR || getFinancialYearForDate(new Date()),
  );
  const [company, setCompany] = useState<CompanySettings>(DEFAULT_COMPANY);
  const [gstRates, setGstRates] = useState<GstRateRecord[]>([]);
  const [sacCodes, setSacCodes] = useState<SacCodeRecord[]>([]);
  const [globalSearch, setGlobalSearch] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleSetFy = (fy: string) => {
    setFinancialYear(fy);
    localStorage.setItem('ssv_fy', fy);
  };

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { id, type, title, description }]);
      setTimeout(() => dismissToast(id), 4500);
    },
    [dismissToast],
  );

  const userId = session?.user?.id ?? null;

  const resolveStorageImage = useCallback(async (pathOrUrl: string | undefined | null): Promise<string> => {
    if (!pathOrUrl) return '';
    if (pathOrUrl.startsWith('data:') || pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
      return pathOrUrl;
    }
    try {
      const { data: blob, error } = await supabase.storage.from('ssv-documents').download(pathOrUrl);
      if (error || !blob) return '';
      return await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(blob);
      });
    } catch {
      return '';
    }
  }, []);

  const refreshReferenceData = useCallback(async () => {
    if (!isSupabaseConfigured || !userId) return;
    try {
      const [csRes, ratesRes, sacRes] = await Promise.all([
        supabase.from('company_settings').select('*').limit(1).maybeSingle(),
        supabase.from('gst_rates').select('*').eq('is_active', true).order('rate', { ascending: false }),
        supabase.from('sac_codes').select('*').eq('is_active', true).order('code'),
      ]);
      if (csRes.data) {
        const merged: CompanySettings = { ...DEFAULT_COMPANY, ...(csRes.data as CompanySettings) };
        const [logoDataUrl, sigDataUrl] = await Promise.all([
          resolveStorageImage(merged.logo_url),
          resolveStorageImage(merged.signature_url),
        ]);
        merged.logo_data_url = logoDataUrl;
        merged.signature_data_url = sigDataUrl;
        setCompany(merged);
      }
      if (ratesRes.data) setGstRates(ratesRes.data as GstRateRecord[]);
      if (sacRes.data) setSacCodes(sacRes.data as SacCodeRecord[]);
    } catch {
      // Handled gracefully at module level
    }
  }, [userId, resolveStorageImage]);

  useEffect(() => {
    refreshReferenceData();
  }, [refreshReferenceData]);

  return (
    <AppContext.Provider
      value={{
        financialYear,
        setFinancialYear: handleSetFy,
        company,
        gstRates,
        sacCodes,
        globalSearch,
        setGlobalSearch,
        refreshReferenceData,
        toasts,
        notify,
        dismissToast,
        sidebarOpen,
        setSidebarOpen,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
