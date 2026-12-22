import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Lock, Mail, ShieldCheck, User as UserIcon } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button, Input } from '@/components/ui';

export function AuthPage() {
  const { signIn, signUp, configured } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      if (mode === 'signin') {
        const res = await signIn(email.trim(), password);
        if (res.error) setError(res.error);
        else navigate('/');
      } else {
        const res = await signUp(email.trim(), password, fullName.trim());
        if (res.error) setError(res.error);
        else setSuccess('Account created! If email confirmation is enabled, verify your email before signing in. The first user automatically becomes Super Admin.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#0B1F3A]">
      {/* Left branding panel */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-12 bg-gradient-to-br from-[#061224] via-[#0B1F3A] to-[#193B6B] text-white relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#2563EB]/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -left-24 w-96 h-96 rounded-full bg-[#0891B2]/20 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0891B2] flex items-center justify-center font-extrabold text-lg shadow-lg">
            SSV
          </div>
          <div>
            <p className="text-base font-bold leading-tight">Sai Shree Visionary Integrated Media</p>
            <p className="text-xs text-cyan-300">Internal GST Billing &amp; Business Management</p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="text-4xl font-extrabold tracking-tight leading-tight">
            Precision Indian GST Billing &amp; Financial Control
          </h1>
          <p className="text-sm text-blue-100/80 leading-relaxed">
            Built exclusively for SSV to manage clients, quotations, proforma &amp; GST tax invoices,
            advance receipt vouchers, payment allocations, vendor expenses, ITC reconciliation,
            credit/debit notes, and GSTR preparation reports.
          </p>
          <div className="grid grid-cols-2 gap-3 pt-2">
            {[
              'CGST / SGST / IGST Engine',
              'Immutable Issued Invoices',
              'FY-Scoped Atomic Numbering',
              'Supabase RLS & Audit Logs',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2 text-xs text-blue-100">
                <CheckCircle2 className="w-4 h-4 text-[#0891B2] shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-blue-200/70">
          <ShieldCheck className="w-4 h-4 text-cyan-400" />
          <span>Secured by Supabase Auth, PostgreSQL Row Level Security &amp; Audit Trails</span>
        </div>
      </div>

      {/* Right auth card */}
      <div className="flex-1 flex items-center justify-center p-6 bg-[#F4F7FB]">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-8">
          <div className="lg:hidden flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0891B2] flex items-center justify-center text-white font-extrabold">
              SSV
            </div>
            <div>
              <p className="text-sm font-bold text-[#0B1F3A]">SSV GST Billing</p>
              <p className="text-[11px] text-slate-500">Sai Shree Visionary Integrated Media</p>
            </div>
          </div>

          <h2 className="text-xl font-bold text-[#0B1F3A]">
            {mode === 'signin' ? 'Sign in to SSV Billing' : 'Create Staff Account'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {mode === 'signin'
              ? 'Access invoices, GST reports, clients and payments.'
              : 'The first registered user becomes Super Admin automatically.'}
          </p>

          {!configured && (
            <div className="mt-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1.5">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Supabase Configuration Required</span>
              </div>
              <p>
                Copy <code className="bg-amber-100 px-1 rounded">.env.example</code> to{' '}
                <code className="bg-amber-100 px-1 rounded">.env</code> and set{' '}
                <code className="bg-amber-100 px-1 rounded">VITE_SUPABASE_URL</code> and{' '}
                <code className="bg-amber-100 px-1 rounded">VITE_SUPABASE_ANON_KEY</code>.
              </p>
              <p>
                Then apply SQL migrations in{' '}
                <code className="bg-amber-100 px-1 rounded">supabase/migrations/</code>.
              </p>
            </div>
          )}

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}
          {success && (
            <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium">
              {success}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <div className="relative">
                <Input
                  label="Full Name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter full name"
                />
                <UserIcon className="w-4 h-4 text-slate-400 absolute right-3 top-8 pointer-events-none" />
              </div>
            )}
            <div className="relative">
              <Input
                label="Email Address"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@ssvmedia.in"
              />
              <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-8 pointer-events-none" />
            </div>
            <div className="relative">
              <Input
                label="Password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
              <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-8 pointer-events-none" />
            </div>
            <Button type="submit" className="w-full" size="lg" loading={loading} disabled={!configured}>
              {mode === 'signin' ? 'Sign In' : 'Create Account'}
            </Button>
          </form>

          <div className="mt-5 text-center text-xs text-slate-500">
            {mode === 'signin' ? (
              <>
                Need to register?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                  }}
                  className="text-[#1D4ED8] font-semibold hover:underline cursor-pointer"
                >
                  Create account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                  }}
                  className="text-[#1D4ED8] font-semibold hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
