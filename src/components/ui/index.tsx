import React from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, X, AlertTriangle } from 'lucide-react';
import type { ToastMessage } from '@/context/AppContext';

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost' | 'teal';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}) {
  const variants: Record<string, string> = {
    primary: 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF] focus:ring-[#3B82F6]/30 shadow-sm',
    secondary: 'bg-[#0B1F3A] text-white hover:bg-[#112B4F] focus:ring-[#0B1F3A]/30 shadow-sm',
    teal: 'bg-[#0891B2] text-white hover:bg-[#0E7490] focus:ring-[#0891B2]/30 shadow-sm',
    outline: 'bg-white text-[#1E293B] border border-slate-200 hover:bg-slate-50 focus:ring-blue-500/20',
    danger: 'bg-red-600 text-white hover:bg-red-700 focus:ring-red-500/30 shadow-sm',
    ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A]',
  };
  const sizes: Record<string, string> = {
    sm: 'px-2.5 py-1.5 text-xs gap-1.5',
    md: 'px-3.5 py-2 text-sm gap-2',
    lg: 'px-5 py-2.5 text-sm gap-2',
  };
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium rounded-lg transition-colors focus:outline-none focus:ring-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({
  className = '',
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(11,31,58,0.04)] ${className}`}>
      {children}
    </div>
  );
}

export function Badge({
  tone = 'slate',
  children,
  className = '',
}: {
  tone?: 'navy' | 'blue' | 'cyan' | 'green' | 'amber' | 'red' | 'slate' | 'purple';
  children: React.ReactNode;
  className?: string;
}) {
  const tones: Record<string, string> = {
    navy: 'bg-[#0B1F3A]/10 text-[#0B1F3A] border-[#0B1F3A]/15',
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    cyan: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    red: 'bg-red-50 text-red-700 border-red-200',
    slate: 'bg-slate-100 text-slate-600 border-slate-200',
    purple: 'bg-violet-50 text-violet-700 border-violet-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function statusBadgeTone(status: string): 'navy' | 'blue' | 'cyan' | 'green' | 'amber' | 'red' | 'slate' | 'purple' {
  switch (status?.toLowerCase()) {
    case 'paid':
    case 'accepted':
    case 'eligible':
    case 'active':
      return 'green';
    case 'issued':
    case 'sent':
    case 'converted':
      return 'blue';
    case 'partially_paid':
    case 'pending_reconciliation':
    case 'viewed':
    case 'partial':
      return 'amber';
    case 'overdue':
    case 'cancelled':
    case 'rejected':
    case 'ineligible':
    case 'expired':
    case 'unpaid':
      return 'red';
    case 'non_gst':
    case 'archived':
      return 'slate';
    default:
      return 'navy';
  }
}

export function Input({
  label,
  error,
  hint,
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  hint?: string;
}) {
  return (
    <div className="w-full">
      {label && (
        <label className="block text-xs font-medium text-slate-700 mb-1">
          {label}
          {props.required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <input
        className={`w-full px-3 py-2 text-sm bg-white border rounded-lg text-[#1E293B] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#2563EB] disabled:bg-slate-50 disabled:text-slate-500 ${
          error ? 'border-red-400' : 'border-slate-200'
        } ${className}`}
        {...props}
      />
      {error ? (
        <p className="mt-1 text-xs text-red-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function Select({
  label,
  error,
  className = '',
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  error?: string;
}) {
  return (
    <div className="w-full">
      {label && (
        <label className="block text-xs font-medium text-slate-700 mb-1">
          {label}
          {props.required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <select
        className={`w-full px-3 py-2 text-sm bg-white border rounded-lg text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#2563EB] disabled:bg-slate-50 disabled:text-slate-500 ${
          error ? 'border-red-400' : 'border-slate-200'
        } ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function Textarea({
  label,
  error,
  className = '',
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  error?: string;
}) {
  return (
    <div className="w-full">
      {label && (
        <label className="block text-xs font-medium text-slate-700 mb-1">
          {label}
          {props.required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <textarea
        className={`w-full px-3 py-2 text-sm bg-white border rounded-lg text-[#1E293B] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#2563EB] disabled:bg-slate-50 ${
          error ? 'border-red-400' : 'border-slate-200'
        } ${className}`}
        {...props}
      />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = 'lg',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  children: React.ReactNode;
}) {
  if (!open) return null;
  const maxW: Record<string, string> = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
    '2xl': 'max-w-6xl',
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/50 backdrop-blur-[2px]">
      <div className={`w-full ${maxW[size]} bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh]`}>
        <div className="flex items-start justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-[#0B1F3A]">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5 flex-1">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  loading = false,
  requireReason = false,
  reasonLabel = 'Reason',
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason?: string) => void;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  requireReason?: boolean;
  reasonLabel?: string;
}) {
  const [reason, setReason] = React.useState('');
  if (!open) return null;
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <p className="text-sm text-slate-600 mb-4">{message}</p>
      {requireReason && (
        <div className="mb-4">
          <Textarea
            label={reasonLabel}
            required
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Enter mandatory reason for audit trail..."
          />
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button
          variant={danger ? 'danger' : 'primary'}
          loading={loading}
          disabled={requireReason && !reason.trim()}
          onClick={() => {
            onConfirm(reason.trim());
            setReason('');
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
      <div className="w-12 h-12 rounded-2xl bg-[#0B1F3A]/5 text-[#1D4ED8] flex items-center justify-center mb-3">
        {icon}
      </div>
      <h4 className="text-sm font-semibold text-[#0B1F3A]">{title}</h4>
      <p className="text-xs text-slate-500 mt-1 max-w-md">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = 'Loading records...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-16 text-sm text-slate-500">
      <Loader2 className="w-5 h-5 animate-spin text-[#1D4ED8]" />
      <span>{label}</span>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
      <div>
        <h1 className="text-xl font-bold text-[#0B1F3A] tracking-tight">{title}</h1>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  accent = 'blue',
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ReactNode;
  accent?: 'navy' | 'blue' | 'cyan' | 'green' | 'amber' | 'red';
}) {
  const accentBg: Record<string, string> = {
    navy: 'bg-[#0B1F3A]/10 text-[#0B1F3A]',
    blue: 'bg-blue-50 text-[#1D4ED8]',
    cyan: 'bg-cyan-50 text-[#0891B2]',
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
  };
  return (
    <Card className="p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
        <p className="text-lg sm:text-xl font-bold text-[#0B1F3A] mt-1 tabular-nums truncate">{value}</p>
        {sub && <p className="text-[11px] text-slate-400 mt-1 truncate">{sub}</p>}
      </div>
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${accentBg[accent]}`}>
        {icon}
      </div>
    </Card>
  );
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (!toasts.length) return null;
  const styles: Record<ToastMessage['type'], { bg: string; icon: React.ReactNode }> = {
    success: { bg: 'border-emerald-200 bg-emerald-50 text-emerald-900', icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" /> },
    error: { bg: 'border-red-200 bg-red-50 text-red-900', icon: <AlertCircle className="w-4 h-4 text-red-600" /> },
    warning: { bg: 'border-amber-200 bg-amber-50 text-amber-900', icon: <AlertTriangle className="w-4 h-4 text-amber-600" /> },
    info: { bg: 'border-blue-200 bg-blue-50 text-blue-900', icon: <Info className="w-4 h-4 text-blue-600" /> },
  };
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)]">
      {toasts.map((t) => (
        <div key={t.id} className={`flex items-start gap-2.5 p-3 rounded-xl border shadow-lg ${styles[t.type].bg}`}>
          <div className="mt-0.5 shrink-0">{styles[t.type].icon}</div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold">{t.title}</p>
            {t.description && <p className="text-[11px] opacity-80 mt-0.5">{t.description}</p>}
          </div>
          <button onClick={() => onDismiss(t.id)} className="opacity-60 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
