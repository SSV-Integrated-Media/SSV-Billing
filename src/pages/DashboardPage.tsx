import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  Clock,
  CreditCard,
  IndianRupee,
  ReceiptIndianRupee,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { formatDateIN, formatINR, getFyDateRange } from '@/lib/gst';
import type { AdvanceReceipt, AuditLog, Expense, Invoice, Payment } from '@/types';
import { Badge, Card, LoadingState, PageHeader, StatCard, statusBadgeTone } from '@/components/ui';

type FilterPreset = 'today' | 'week' | 'month' | 'quarter' | 'fy' | 'custom';

function getDateRange(preset: FilterPreset, fy: string, customStart: string, customEnd: string) {
  const now = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (preset === 'today') {
    const t = iso(now);
    return { start: t, end: t };
  }
  if (preset === 'week') {
    const start = new Date(now);
    start.setDate(now.getDate() - now.getDay());
    return { start: iso(start), end: iso(now) };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { start: iso(start), end: iso(end) };
  }
  if (preset === 'quarter') {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    const start = new Date(now.getFullYear(), qStartMonth, 1);
    const end = new Date(now.getFullYear(), qStartMonth + 3, 0);
    return { start: iso(start), end: iso(end) };
  }
  if (preset === 'custom' && customStart && customEnd) {
    return { start: customStart, end: customEnd };
  }
  return getFyDateRange(fy);
}

const FY_MONTHS = [
  { idx: 3, label: 'Apr' },
  { idx: 4, label: 'May' },
  { idx: 5, label: 'Jun' },
  { idx: 6, label: 'Jul' },
  { idx: 7, label: 'Aug' },
  { idx: 8, label: 'Sep' },
  { idx: 9, label: 'Oct' },
  { idx: 10, label: 'Nov' },
  { idx: 11, label: 'Dec' },
  { idx: 0, label: 'Jan' },
  { idx: 1, label: 'Feb' },
  { idx: 2, label: 'Mar' },
];

export function DashboardPage() {
  const { financialYear, notify } = useApp();
  const [preset, setPreset] = useState<FilterPreset>('fy');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [loading, setLoading] = useState(true);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [advances, setAdvances] = useState<AdvanceReceipt[]>([]);
  const [activities, setActivities] = useState<AuditLog[]>([]);

  const range = useMemo(
    () => getDateRange(preset, financialYear, customStart, customEnd),
    [preset, financialYear, customStart, customEnd],
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [invRes, payRes, expRes, advRes, actRes] = await Promise.all([
          supabase
            .from('invoices')
            .select('*')
            .gte('invoice_date', range.start)
            .lte('invoice_date', range.end)
            .order('invoice_date', { ascending: false }),
          supabase
            .from('payments')
            .select('*')
            .eq('is_cancelled', false)
            .gte('payment_date', range.start)
            .lte('payment_date', range.end)
            .order('payment_date', { ascending: false }),
          supabase
            .from('expenses')
            .select('*')
            .gte('invoice_date', range.start)
            .lte('invoice_date', range.end)
            .order('invoice_date', { ascending: false }),
          supabase
            .from('advance_receipts')
            .select('*')
            .eq('is_cancelled', false)
            .gte('receipt_date', range.start)
            .lte('receipt_date', range.end)
            .order('receipt_date', { ascending: false }),
          supabase
            .from('audit_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(8),
        ]);

        if (!active) return;
        if (invRes.error) notify('error', 'Failed to load invoices', invRes.error.message);
        setInvoices((invRes.data as Invoice[]) || []);
        setPayments((payRes.data as Payment[]) || []);
        setExpenses((expRes.data as Expense[]) || []);
        setAdvances((advRes.data as AdvanceReceipt[]) || []);
        setActivities((actRes.data as AuditLog[]) || []);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [range.start, range.end, notify]);

  const metrics = useMemo(() => {
    const activeInvoices = invoices.filter((i) => i.status !== 'draft' && i.status !== 'cancelled');
    const totalSales = activeInvoices.reduce((s, i) => s + Number(i.grand_total || 0), 0);
    const totalTaxable = activeInvoices.reduce((s, i) => s + Number(i.taxable_total || 0), 0);
    const totalCgst = activeInvoices.reduce((s, i) => s + Number(i.cgst_total || 0), 0);
    const totalSgst = activeInvoices.reduce((s, i) => s + Number(i.sgst_total || 0), 0);
    const totalIgst = activeInvoices.reduce((s, i) => s + Number(i.igst_total || 0), 0);
    const totalGstCollected = totalCgst + totalSgst + totalIgst;

    const totalExpenses = expenses.reduce((s, e) => s + Number(e.total_amount || 0), 0);
    const eligibleItc = expenses
      .filter((e) => e.itc_classification === 'eligible')
      .reduce((s, e) => s + Number(e.cgst_amount || 0) + Number(e.sgst_amount || 0) + Number(e.igst_amount || 0), 0);

    const totalPayments = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalOutstanding = activeInvoices.reduce((s, i) => s + Number(i.outstanding_amount || 0), 0);
    const totalAdvances = advances.reduce((s, a) => s + Number(a.unadjusted_amount || 0), 0);
    const netIncome = totalTaxable - expenses.reduce((s, e) => s + Number(e.taxable_amount || 0), 0);

    const monthlyData = FY_MONTHS.map((m) => {
      const mSales = activeInvoices
        .filter((i) => new Date(i.invoice_date).getMonth() === m.idx)
        .reduce((s, i) => s + Number(i.grand_total || 0), 0);
      const mExp = expenses
        .filter((e) => new Date(e.invoice_date).getMonth() === m.idx)
        .reduce((s, e) => s + Number(e.total_amount || 0), 0);
      return { month: m.label, sales: mSales, expenses: mExp, net: mSales - mExp };
    });

    const outstandingList = activeInvoices
      .filter((i) => Number(i.outstanding_amount) > 0)
      .sort((a, b) => Number(b.outstanding_amount) - Number(a.outstanding_amount))
      .slice(0, 6);

    const followUps = activeInvoices
      .filter((i) => Number(i.outstanding_amount) > 0 && (i.follow_up_date || i.due_date))
      .sort((a, b) => (a.follow_up_date || a.due_date || '').localeCompare(b.follow_up_date || b.due_date || ''))
      .slice(0, 6);

    return {
      totalSales,
      totalTaxable,
      totalCgst,
      totalSgst,
      totalIgst,
      totalGstCollected,
      totalExpenses,
      eligibleItc,
      totalPayments,
      totalOutstanding,
      totalAdvances,
      netIncome,
      monthlyData,
      outstandingList,
      followUps,
      activeInvoiceCount: activeInvoices.length,
    };
  }, [invoices, payments, expenses, advances]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Dashboard"
        subtitle={`Real-time business & GST snapshot • ${range.start} to ${range.end}`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
            {([
              ['today', 'Today'],
              ['week', 'This Week'],
              ['month', 'This Month'],
              ['quarter', 'This Quarter'],
              ['fy', `FY ${financialYear}`],
              ['custom', 'Custom'],
            ] as Array<[FilterPreset, string]>).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setPreset(id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  preset === id ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
            {preset === 'custom' && (
              <div className="flex items-center gap-1.5 pl-1">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="text-xs border border-slate-200 rounded-md px-2 py-1"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="text-xs border border-slate-200 rounded-md px-2 py-1"
                />
              </div>
            )}
          </div>
        }
      />

      {loading ? (
        <LoadingState label="Calculating dashboard metrics from live records..." />
      ) : (
        <>
          {/* 7 Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Total Sales"
              value={formatINR(metrics.totalSales)}
              sub={`${metrics.activeInvoiceCount} issued invoices`}
              icon={<ReceiptIndianRupee className="w-5 h-5" />}
              accent="blue"
            />
            <StatCard
              label="Total GST Collected"
              value={formatINR(metrics.totalGstCollected)}
              sub={`Taxable: ${formatINR(metrics.totalTaxable, false)}`}
              icon={<IndianRupee className="w-5 h-5" />}
              accent="cyan"
            />
            <StatCard
              label="Total Expenses"
              value={formatINR(metrics.totalExpenses)}
              sub={`${expenses.length} purchase records`}
              icon={<TrendingDown className="w-5 h-5" />}
              accent="red"
            />
            <StatCard
              label="Payments Received"
              value={formatINR(metrics.totalPayments)}
              sub={`${payments.length} collections`}
              icon={<CreditCard className="w-5 h-5" />}
              accent="green"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard
              label="Outstanding Payments"
              value={formatINR(metrics.totalOutstanding)}
              sub={`${metrics.outstandingList.length} pending invoices`}
              icon={<Clock className="w-5 h-5" />}
              accent="amber"
            />
            <StatCard
              label="Unadjusted Advances"
              value={formatINR(metrics.totalAdvances)}
              sub={`${advances.length} receipt vouchers`}
              icon={<Wallet className="w-5 h-5" />}
              accent="navy"
            />
            <StatCard
              label="Net Income (Excl. GST)"
              value={formatINR(metrics.netIncome)}
              sub="Taxable sales minus taxable expenses"
              icon={<TrendingUp className="w-5 h-5" />}
              accent={metrics.netIncome >= 0 ? 'green' : 'red'}
            />
          </div>

          {/* Charts row */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <Card className="p-5 xl:col-span-2">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold text-[#0B1F3A]">Monthly Income vs Expenses</h3>
                  <p className="text-xs text-slate-500">Sales invoices compared with recorded expenses</p>
                </div>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip formatter={(val: number) => formatINR(val)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="sales" name="Sales" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="#0891B2" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* GST Summary Card */}
            <Card className="p-5 flex flex-col">
              <h3 className="text-sm font-bold text-[#0B1F3A]">GST Summary</h3>
              <p className="text-xs text-slate-500 mb-4">Outward liability vs Eligible ITC</p>
              <div className="space-y-3 flex-1 text-xs">
                <div className="flex justify-between p-2.5 rounded-lg bg-[#F4F7FB]">
                  <span className="text-slate-600">Output CGST</span>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">{formatINR(metrics.totalCgst)}</span>
                </div>
                <div className="flex justify-between p-2.5 rounded-lg bg-[#F4F7FB]">
                  <span className="text-slate-600">Output SGST</span>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">{formatINR(metrics.totalSgst)}</span>
                </div>
                <div className="flex justify-between p-2.5 rounded-lg bg-[#F4F7FB]">
                  <span className="text-slate-600">Output IGST</span>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">{formatINR(metrics.totalIgst)}</span>
                </div>
                <div className="flex justify-between p-2.5 rounded-lg bg-emerald-50 text-emerald-800">
                  <span>Eligible Input ITC</span>
                  <span className="font-bold tabular-nums">{formatINR(metrics.eligibleItc)}</span>
                </div>
                <div className="flex justify-between p-3 rounded-lg bg-[#0B1F3A] text-white mt-2">
                  <span className="font-semibold">Est. Net GST Payable</span>
                  <span className="font-bold tabular-nums">
                    {formatINR(Math.max(0, metrics.totalGstCollected - metrics.eligibleItc))}
                  </span>
                </div>
              </div>
              <Link
                to="/gst"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Open GST Management <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Card>
          </div>

          {/* Monthly Trend Line Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="p-5">
              <h3 className="text-sm font-bold text-[#0B1F3A] mb-1">Monthly Sales Trend</h3>
              <p className="text-xs text-slate-500 mb-4">Issued GST &amp; Bill of Supply invoices</p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={metrics.monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip formatter={(val: number) => formatINR(val)} />
                    <Line type="monotone" dataKey="sales" stroke="#1D4ED8" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="p-5">
              <h3 className="text-sm font-bold text-[#0B1F3A] mb-1">Monthly Expense Trend</h3>
              <p className="text-xs text-slate-500 mb-4">All recorded purchases &amp; overheads</p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={metrics.monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip formatter={(val: number) => formatINR(val)} />
                    <Line type="monotone" dataKey="expenses" stroke="#0891B2" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Operational Tables Row */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {/* Recent Invoices */}
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1F3A]">Recent Invoices</h3>
                <Link to="/invoices" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
                  View all
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">Invoice #</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Client</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoices.slice(0, 6).map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-semibold text-[#1D4ED8]">{inv.invoice_number}</td>
                        <td className="px-4 py-2.5 text-slate-700 truncate max-w-[160px]">
                          {inv.client_snapshot?.business_name || inv.client_snapshot?.client_name || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">{formatDateIN(inv.invoice_date)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatINR(inv.grand_total)}</td>
                        <td className="px-4 py-2.5">
                          <Badge tone={statusBadgeTone(inv.status)}>{inv.status.replace('_', ' ')}</Badge>
                        </td>
                      </tr>
                    ))}
                    {invoices.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          No invoices recorded in this period.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Recent Payments */}
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1F3A]">Recent Payments</h3>
                <Link to="/payments" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
                  View all
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">Receipt #</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Client</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Method</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.slice(0, 6).map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-semibold text-emerald-700">{p.receipt_number}</td>
                        <td className="px-4 py-2.5 text-slate-700 truncate max-w-[160px]">
                          {p.client_snapshot?.business_name || p.client_snapshot?.client_name || '—'}
                        </td>
                        <td className="px-4 py-2.5 uppercase text-slate-500">{p.payment_method.replace('_', ' ')}</td>
                        <td className="px-4 py-2.5 text-slate-500">{formatDateIN(p.payment_date)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-emerald-700 tabular-nums">
                          {formatINR(p.amount)}
                        </td>
                      </tr>
                    ))}
                    {payments.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          No payments recorded in this period.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* Outstanding, Follow-ups, Activities */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <Card className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <Clock className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-[#0B1F3A]">Outstanding Client Payments</h3>
              </div>
              <div className="space-y-2.5 text-xs">
                {metrics.outstandingList.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between p-2.5 rounded-lg bg-amber-50/60 border border-amber-100">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0B1F3A] truncate">
                        {inv.client_snapshot?.business_name || inv.client_snapshot?.client_name}
                      </p>
                      <p className="text-[11px] text-slate-500">{inv.invoice_number}</p>
                    </div>
                    <span className="font-bold text-amber-800 tabular-nums shrink-0 ml-2">
                      {formatINR(inv.outstanding_amount)}
                    </span>
                  </div>
                ))}
                {metrics.outstandingList.length === 0 && (
                  <p className="text-slate-400 py-6 text-center">All issued invoices are settled!</p>
                )}
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <CalendarClock className="w-4 h-4 text-[#1D4ED8]" />
                <h3 className="text-sm font-bold text-[#0B1F3A]">Upcoming Payment Follow-ups</h3>
              </div>
              <div className="space-y-2.5 text-xs">
                {metrics.followUps.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between p-2.5 rounded-lg bg-[#F4F7FB] border border-slate-100">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0B1F3A] truncate">{inv.invoice_number}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Due: {formatDateIN(inv.follow_up_date || inv.due_date)}
                      </p>
                    </div>
                    <span className="font-bold text-[#1D4ED8] tabular-nums shrink-0 ml-2">
                      {formatINR(inv.outstanding_amount)}
                    </span>
                  </div>
                ))}
                {metrics.followUps.length === 0 && (
                  <p className="text-slate-400 py-6 text-center">No follow-ups scheduled.</p>
                )}
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <Activity className="w-4 h-4 text-[#0891B2]" />
                <h3 className="text-sm font-bold text-[#0B1F3A]">Recent Activities</h3>
              </div>
              <div className="space-y-2.5 text-xs">
                {activities.map((a) => (
                  <div key={a.id} className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100 last:border-0">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0B1F3A] truncate">
                        {a.action.replace(/_/g, ' ')} {a.entity_number ? `• ${a.entity_number}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">{a.user_email}</p>
                    </div>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">
                      {formatDateIN(a.created_at)}
                    </span>
                  </div>
                ))}
                {activities.length === 0 && (
                  <p className="text-slate-400 py-6 text-center">No audit activities yet.</p>
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
