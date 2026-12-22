import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Calculator,
  Calendar,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptIndianRupee,
  RefreshCcw,
  Search,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/AppContext';
import { FINANCIAL_YEARS, ROLE_LABELS } from '@/lib/constants';
import { ToastContainer } from '@/components/ui';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/quotations', label: 'Quotations', icon: FileText },
  { to: '/proforma', label: 'Proforma Invoices', icon: FileSpreadsheet },
  { to: '/invoices', label: 'Sales & GST Invoices', icon: ReceiptIndianRupee },
  { to: '/advances', label: 'Advance Receipts', icon: Wallet },
  { to: '/payments', label: 'Payment Management', icon: CreditCard },
  { to: '/expenses', label: 'Expenses & Purchases', icon: FileCheck2 },
  { to: '/notes', label: 'Credit / Debit Notes', icon: RefreshCcw },
  { to: '/gst', label: 'GST Management', icon: Calculator },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile, role, signOut } = useAuth();
  const {
    company,
    financialYear,
    setFinancialYear,
    globalSearch,
    setGlobalSearch,
    toasts,
    dismissToast,
    sidebarOpen,
    setSidebarOpen,
  } = useApp();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-[#F4F7FB]">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#061224]/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Fixed Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0B1F3A] text-white flex flex-col transition-transform duration-200 ease-in-out lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {company.logo_data_url ? (
              <img
                src={company.logo_data_url}
                alt={company.trade_name || 'SSV'}
                className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shadow-md shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#0891B2] flex items-center justify-center font-extrabold text-sm tracking-tight shadow-md shrink-0">
                {company.trade_name?.slice(0, 3) || 'SSV'}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold leading-tight truncate">{company.trade_name || 'SSV'} Billing</p>
              <p className="text-[10px] text-blue-200/80 truncate">GST &amp; Business Suite</p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 rounded-md text-slate-300 hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav items */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${
                  isActive
                    ? 'bg-[#1D4ED8] text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Bottom company info */}
        <div className="p-3 border-t border-white/10 text-[11px] text-blue-200/70">
          <p className="font-semibold text-white/90 truncate">{company.legal_name}</p>
          <p className="truncate mt-0.5">{company.gstin ? `GSTIN: ${company.gstin}` : 'GSTIN not configured'}</p>
          <p className="text-[10px] text-cyan-300 mt-1">FY {financialYear} • INR (₹)</p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Top Navbar */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:block min-w-0">
              <p className="text-sm font-bold text-[#0B1F3A] truncate leading-tight">
                {company.legal_name}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {company.business_type} • Software &amp; Digital Services
              </p>
            </div>
          </div>

          {/* Search */}
          <div className="hidden md:flex items-center flex-1 max-w-md mx-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search invoices, clients, quotations..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#F4F7FB] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#2563EB] focus:bg-white"
            />
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Financial Year Selector */}
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4F7FB] border border-slate-200">
              <Calendar className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
              <select
                value={financialYear}
                onChange={(e) => setFinancialYear(e.target.value)}
                aria-label="Select Financial Year"
                className="text-xs font-semibold text-[#0B1F3A] bg-transparent focus:outline-none cursor-pointer"
              >
                {FINANCIAL_YEARS.map((fy) => (
                  <option key={fy} value={fy}>
                    FY {fy}
                  </option>
                ))}
              </select>
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 relative cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#0891B2]" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-50">
                  <p className="text-xs font-bold text-[#0B1F3A] mb-2">Notifications</p>
                  <div className="text-xs text-slate-500 space-y-2">
                    <div className="p-2 rounded-lg bg-[#F4F7FB]">
                      Viewing Financial Year <strong>{financialYear}</strong> (1 Apr – 31 Mar).
                    </div>
                    <div className="p-2 rounded-lg bg-cyan-50/70 text-cyan-900">
                      Check the Dashboard for overdue invoices &amp; upcoming payment follow-ups.
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* User Profile */}
            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-[#0B1F3A] text-white flex items-center justify-center text-xs font-bold">
                {(profile?.full_name || profile?.email || 'U').charAt(0).toUpperCase()}
              </div>
              <div className="leading-tight">
                <p className="text-xs font-semibold text-[#0B1F3A] max-w-[120px] truncate">
                  {profile?.full_name || profile?.email || 'User'}
                </p>
                <p className="text-[10px] text-[#0891B2] font-medium">{ROLE_LABELS[role]}</p>
              </div>
            </div>

            {/* Logout */}
            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
              title="Sign Out"
              aria-label="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Page body */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
