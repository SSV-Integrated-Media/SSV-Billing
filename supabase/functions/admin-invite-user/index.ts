// Supabase Edge Function: admin-invite-user
// Securely invites a staff user and assigns an RBAC role using the service role key.
// Only callable by an authenticated user with role 'super_admin' or 'admin'.

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const VALID_ROLES = new Set(['super_admin', 'admin', 'accountant', 'billing_staff', 'read_only_staff']);

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: roleRow } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .single();

    if (!roleRow || !['super_admin', 'admin'].includes(roleRow.role)) {
      return new Response(JSON.stringify({ error: 'Forbidden: admin role required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { email, full_name, role, designation } = await req.json();
    if (!email || !VALID_ROLES.has(role)) {
      return new Response(JSON.stringify({ error: 'Valid email and role are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (role === 'super_admin' && roleRow.role !== 'super_admin') {
      return new Response(JSON.stringify({ error: 'Only Super Admin can assign Super Admin role' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: invited, error: inviteErr } = await adminClient.auth.admin.inviteUserByEmail(email, {
      data: { full_name: full_name ?? email.split('@')[0] },
    });
    if (inviteErr || !invited.user) {
      return new Response(JSON.stringify({ error: inviteErr?.message ?? 'Invite failed' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    await adminClient.from('profiles').upsert({
      id: invited.user.id,
      email,
      full_name: full_name ?? '',
      designation: designation ?? '',
      is_active: true,
    });

    await adminClient.from('user_roles').upsert({
      user_id: invited.user.id,
      role,
      granted_by: user.id,
    }, { onConflict: 'user_id' });

    await adminClient.from('audit_logs').insert({
      user_id: user.id,
      user_email: user.email,
      action: 'INVITE_USER',
      entity_type: 'profiles',
      entity_id: invited.user.id,
      after_state: { email, role, full_name },
    });

    return new Response(JSON.stringify({ success: true, user_id: invited.user.id }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
