import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { ROLE_PERMISSIONS } from '@/lib/constants';
import type { AppRole, UserProfile } from '@/types';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  role: AppRole;
  permissions: (typeof ROLE_PERMISSIONS)[AppRole];
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<AppRole>('read_only_staff');
  const [loading, setLoading] = useState(true);

  const loadProfileAndRole = async (userId: string, email: string) => {
    try {
      const [{ data: prof }, { data: roleRow }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
        supabase.from('user_roles').select('role').eq('user_id', userId).maybeSingle(),
      ]);

      const resolvedRole: AppRole = (roleRow?.role as AppRole) || 'read_only_staff';
      setRole(resolvedRole);
      setProfile(
        prof
          ? { ...(prof as UserProfile), role: resolvedRole }
          : {
              id: userId,
              email,
              full_name: email.split('@')[0],
              phone: '',
              avatar_url: '',
              designation: '',
              is_active: true,
              role: resolvedRole,
            },
      );
    } catch {
      setRole('read_only_staff');
    }
  };

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;
    let activeUserId: string | null = null;

    supabase.auth.getSession().then(async ({ data: { session: s } }) => {
      if (!mounted) return;
      activeUserId = s?.user?.id ?? null;
      setSession(s);
      if (s?.user) {
        await loadProfileAndRole(s.user.id, s.user.email || '');
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!mounted) return;
      const nextUserId = nextSession?.user?.id ?? null;

      // Ignore silent token refreshes / tab-focus re-emissions for the same user
      // so open forms and page state are never wiped or refetched unnecessarily.
      if (
        nextUserId &&
        nextUserId === activeUserId &&
        (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN' || event === 'INITIAL_SESSION')
      ) {
        return;
      }

      activeUserId = nextUserId;
      setSession(nextSession);
      if (nextSession?.user) {
        await loadProfileAndRole(nextSession.user.id, nextSession.user.email || '');
      } else {
        setProfile(null);
        setRole('read_only_staff');
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    if (!isSupabaseConfigured) return { error: 'Supabase environment variables are not configured.' };
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    if (!isSupabaseConfigured) return { error: 'Supabase environment variables are not configured.' };
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    return { error: error?.message ?? null };
  };

  const signOut = async () => {
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
  };

  const refreshProfile = async () => {
    if (session?.user) {
      await loadProfileAndRole(session.user.id, session.user.email || '');
    }
  };

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      role,
      permissions: ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.read_only_staff,
      loading,
      configured: isSupabaseConfigured,
      signIn,
      signUp,
      signOut,
      refreshProfile,
    }),
    [session, profile, role, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
