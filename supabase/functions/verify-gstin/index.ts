// Supabase Edge Function: verify-gstin
// Integrates with an authorised GSP / GSTIN Verification API provider.
// Configure secrets in Supabase Dashboard -> Edge Functions -> Secrets:
//   GSTIN_API_URL
//   GSTIN_API_KEY
//
// Does NOT invent or scrape GST portal data. Falls back cleanly with format
// validation metadata when an authorised external provider is not configured.

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: { user }, error: userErr } = await supabase.auth.getUser();
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { gstin } = await req.json();
    const cleaned = String(gstin ?? '').trim().toUpperCase();

    if (!GSTIN_REGEX.test(cleaned)) {
      return new Response(
        JSON.stringify({
          valid_format: false,
          verified: false,
          message: 'Invalid GSTIN format. Expected 15-character alphanumeric GSTIN.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const apiUrl = Deno.env.get('GSTIN_API_URL');
    const apiKey = Deno.env.get('GSTIN_API_KEY');

    if (!apiUrl || !apiKey) {
      return new Response(
        JSON.stringify({
          valid_format: true,
          verified: false,
          integration_configured: false,
          gstin: cleaned,
          state_code: cleaned.slice(0, 2),
          pan: cleaned.slice(2, 12),
          message:
            'GSTIN format is valid. Configure GSTIN_API_URL and GSTIN_API_KEY secrets with an authorised GSP/ASP provider for live registry verification.',
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Forward to configured authorised GSTIN verification endpoint
    const upstream = await fetch(`${apiUrl}?gstin=${encodeURIComponent(cleaned)}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });

    const payload = await upstream.json();
    return new Response(
      JSON.stringify({
        valid_format: true,
        verified: upstream.ok,
        integration_configured: true,
        gstin: cleaned,
        provider_response: payload,
      }),
      { status: upstream.ok ? 200 : 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Verification error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
