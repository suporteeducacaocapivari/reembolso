// Supabase Edge Function: consultar-sefaz-qr
// Busca o valor total e a data de emissão diretamente na URL pública da SEFAZ vinda do QR Code (BP-e / NFC-e).
// Deploy: supabase functions deploy consultar-sefaz-qr

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function isSefazHostPermitido(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const matchEstadual = /(^|\.)(fazenda|sefaz|nfce|bpe|satsp)\.[a-z]{2}\.gov\.br$/i.test(host);
    const matchNacional = /(^|\.)fazenda\.gov\.br$/i.test(host);
    if (!matchEstadual && !matchNacional) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseValorBr(raw: string): number | null {
  const limpo = raw.replace(/\./g, '').replace(',', '.').trim();
  const num = Number(limpo);
  if (!Number.isFinite(num) || num <= 0 || num > 50000) return null;
  return Number(num.toFixed(2));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ ok: false, error: 'Não autenticado.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: authError } = await supabaseClient.auth.getUser();
    if (authError || !userData?.user) {
      return new Response(JSON.stringify({ ok: false, error: 'Sessão inválida.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const urlStr = typeof body?.url === 'string' ? body.url.trim() : '';
    const urlSegura = isSefazHostPermitido(urlStr);

    if (!urlSegura) {
      return new Response(JSON.stringify({ ok: false, error: 'URL fora dos domínios oficiais da SEFAZ.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);

    let html = '';
    try {
      const resp = await fetch(urlSegura.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; SEMEC-Capivari/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      if (!resp.ok) {
        return new Response(
          JSON.stringify({ ok: false, motivo: 'CAPTCHA_OU_INDISPONIVEL', status: resp.status }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      html = await resp.text();
    } finally {
      clearTimeout(timer);
    }

    const lowerHtml = html.toLowerCase();
    if (
      lowerHtml.includes('g-recaptcha') ||
      lowerHtml.includes('recaptcha') ||
      lowerHtml.includes('hcaptcha') ||
      lowerHtml.includes('turnstile') ||
      lowerHtml.includes('captcha')
    ) {
      return new Response(
        JSON.stringify({ ok: false, motivo: 'CAPTCHA_OU_INDISPONIVEL' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const texto = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    let valorTotal: number | null = null;
    const valorPatterns = [
      /valor\s+a\s+pagar\s*(?:r\$)?\s*:?\s*(?:r\$)?\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})/i,
      /valor\s+pago\s*(?:r\$)?\s*:?\s*(?:r\$)?\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})/i,
      /valor\s+total(?:\s+do\s+bilhete|\s+da\s+nota)?\s*(?:r\$)?\s*:?\s*(?:r\$)?\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})/i,
      /tarifa\s*(?:r\$)?\s*:?\s*(?:r\$)?\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})/i,
      /total\s*r\$\s*:?\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})/i,
    ];

    for (const rx of valorPatterns) {
      const m = texto.match(rx);
      if (m?.[1]) {
        const val = parseValorBr(m[1]);
        if (val !== null) {
          valorTotal = val;
          break;
        }
      }
    }

    let dataEmissao: string | null = null;
    const matchData = texto.match(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/);
    if (matchData) {
      dataEmissao = `${matchData[3]}-${matchData[2]}-${matchData[1]}`;
    }

    let empresaEmissora: string | null = null;
    const matchEmpresa = texto.match(
      /(?:emitente|raz[aã]o\s+social)\s*:?\s*([A-Z0-9À-Ú][A-Z0-9À-Ú\s.&-]{3,70}?)(?:\s+CNPJ|\s+IE|\s+Endere)/i
    );
    if (matchEmpresa?.[1]) {
      empresaEmissora = matchEmpresa[1].trim();
    }

    return new Response(
      JSON.stringify({
        ok: Boolean(valorTotal || dataEmissao),
        valor_total: valorTotal,
        data_emissao: dataEmissao,
        empresa_emissora: empresaEmissora,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro interno ao consultar SEFAZ.',
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
