// Supabase Edge Function: consultar-sefaz-qr
// Busca o valor total e a data de emissão diretamente na URL pública da SEFAZ vinda do QR Code (BP-e / NFC-e).
// Suporta o fluxo de 2 etapas (GET + POST "Consulta Resumida") da SEFAZ-SP BP-e.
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
  const cleaned = raw.trim();
  const normalized =
    cleaned.includes(',') && cleaned.includes('.')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(',', '.');
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0 || num > 50000) return null;
  return Number(num.toFixed(2));
}

function temCaptcha(html: string): boolean {
  const lowerHtml = html.toLowerCase();
  return (
    lowerHtml.includes('g-recaptcha') ||
    lowerHtml.includes('recaptcha') ||
    lowerHtml.includes('hcaptcha') ||
    lowerHtml.includes('turnstile') ||
    lowerHtml.includes('captcha')
  );
}

function extrairCookiesHeader(headers: Headers): string {
  const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  const rawList =
    typeof withGetSetCookie.getSetCookie === 'function'
      ? withGetSetCookie.getSetCookie()
      : [headers.get('set-cookie') || ''];
  return rawList
    .map((c) => c.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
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
      return new Response(
        JSON.stringify({ ok: false, error: 'URL fora dos domínios oficiais da SEFAZ.' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const userAgent = 'Mozilla/5.0 (compatible; SEMEC-Capivari/1.0)';
    let html = '';

    const controller1 = new AbortController();
    const timer1 = setTimeout(() => controller1.abort(), 6000);
    let cookieHeader = '';
    try {
      const resp1 = await fetch(urlSegura.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: controller1.signal,
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      if (!resp1.ok) {
        return new Response(
          JSON.stringify({ ok: false, motivo: 'CAPTCHA_OU_INDISPONIVEL', status: resp1.status }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      cookieHeader = extrairCookiesHeader(resp1.headers);
      html = await resp1.text();
    } finally {
      clearTimeout(timer1);
    }

    if (temCaptcha(html)) {
      return new Response(JSON.stringify({ ok: false, motivo: 'CAPTCHA_OU_INDISPONIVEL' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Fluxo de 2 etapas da SEFAZ-SP BP-e: submete "Consulta Resumida" (TipoConsulta=1) usando o token CSRF
    if (html.includes('action="/BPe/Consulta/ExibirConsulta"') && html.includes('__RequestVerificationToken')) {
      const tokenMatch = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/i);
      const chaveMatch = html.match(/name="ChaveDFe"[^>]*value="([0-9]{44})"/i);
      const chaveDfe = chaveMatch?.[1] || urlSegura.searchParams.get('chBPe') || '';
      const token = tokenMatch?.[1] || '';

      if (chaveDfe && token) {
        const postBody = new URLSearchParams({
          TipoConsulta: '1',
          ChaveDFe: chaveDfe,
          __RequestVerificationToken: token,
        });

        const controller2 = new AbortController();
        const timer2 = setTimeout(() => controller2.abort(), 6000);
        try {
          const resp2 = await fetch(`${urlSegura.origin}/BPe/Consulta/ExibirConsulta`, {
            method: 'POST',
            redirect: 'follow',
            signal: controller2.signal,
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'User-Agent': userAgent,
              Accept: 'text/html,application/xhtml+xml',
              Referer: urlSegura.toString(),
              ...(cookieHeader ? { Cookie: cookieHeader } : {}),
            },
            body: postBody.toString(),
          });
          if (resp2.ok) {
            const html2 = await resp2.text();
            if (temCaptcha(html2)) {
              return new Response(
                JSON.stringify({ ok: false, motivo: 'CAPTCHA_OU_INDISPONIVEL' }),
                { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
              );
            }
            html = html2;
          }
        } finally {
          clearTimeout(timer2);
        }
      }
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
      /valor\s+do\s+bilhete(?:\s+de\s+passagem)?\s*:?\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})/i,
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
    const matchEmissao = texto.match(/data\/hora\s+da\s+emiss[aã]o\s*:?\s*(\d{2})\/(\d{2})\/(20\d{2})/i);
    const matchData = matchEmissao || texto.match(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/);
    if (matchData) {
      dataEmissao = `${matchData[3]}-${matchData[2]}-${matchData[1]}`;
    }

    let empresaEmissora: string | null = null;
    const matchEmpresaBpe = texto.match(
      /nome\/raz[aã]o\s+social\s*:?\s*([^*M][^M]{2,65}?)\s+munic[ií]pio/i
    );
    const matchEmpresaGen = texto.match(
      /(?:emitente|raz[aã]o\s+social)\s*:?\s*([A-Z0-9À-Ú][A-Z0-9À-Ú\s.&-]{3,70}?)(?:\s+CNPJ|\s+IE|\s+Endere)/i
    );
    const empRaw = (matchEmpresaBpe?.[1] || matchEmpresaGen?.[1] || '').trim();
    if (empRaw && !empRaw.includes('***')) {
      empresaEmissora = empRaw;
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
