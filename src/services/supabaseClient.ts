import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const FALLBACK_PROD_SUPABASE_URL = 'https://www.supabase.reembolso.portoedu.com.br';

function normalizarSupabaseUrl(raw: string): string {
  const limpo = raw.trim().replace(/\/+$/, '');
  if (!limpo) return FALLBACK_PROD_SUPABASE_URL;

  const comProtocolo = /^https?:\/\//i.test(limpo) ? limpo : `https://${limpo}`;

  // Corrige automaticamente URLs antigas sem o subdomínio "supabase."
  if (/^https?:\/\/(www\.)?reembolso\.portoedu\.com\.br$/i.test(comProtocolo)) {
    return FALLBACK_PROD_SUPABASE_URL;
  }

  return comProtocolo;
}

const supabaseUrl = normalizarSupabaseUrl(import.meta.env.VITE_SUPABASE_URL || '');
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;
