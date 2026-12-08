// Supabase Edge Function: consultar-sefaz-qr
// Busca o valor total e a data de emissão diretamente na URL pública da SEFAZ vinda do QR Code (BP-e / NFC-e).
// Suporta o fluxo de 2 etapas (GET + POST "Consulta Resumida") da SEFAZ-SP BP-e.
// Deploy: supabase functions deploy consultar-sefaz-qr

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Raízes oficiais ICP-Brasil (Raiz Brasileira v10 + AC SOLUTI SSL EV G4) para validar HTTPS dos portais SEFAZ (.gov.br)
const ICP_BRASIL_CA_CERTS: string[] = [
  `-----BEGIN CERTIFICATE-----
MIIHtDCCBZygAwIBAgIJANjGl6F55VD+MA0GCSqGSIb3DQEBDQUAMIGYMQswCQYDVQQGEwJCUjET
MBEGA1UECgwKSUNQLUJyYXNpbDE9MDsGA1UECww0SW5zdGl0dXRvIE5hY2lvbmFsIGRlIFRlY25v
bG9naWEgZGEgSW5mb3JtYWNhbyAtIElUSTE1MDMGA1UEAwwsQXV0b3JpZGFkZSBDZXJ0aWZpY2Fk
b3JhIFJhaXogQnJhc2lsZWlyYSB2MTAwHhcNMjMwMzIyMTgwOTExWhcNMzIwNzAxMTIwMDU5WjB3
MQswCQYDVQQGEwJCUjETMBEGA1UEChMKSUNQLUJyYXNpbDE1MDMGA1UECxMsQXV0b3JpZGFkZSBD
ZXJ0aWZpY2Fkb3JhIFJhaXogQnJhc2lsZWlyYSB2MTAxHDAaBgNVBAMTE0FDIFNPTFVUSSBTU0wg
RVYgRzQwggIiMA0GCSqGSIb3DQEBAQUAA4ICDwAwggIKAoICAQDHv3KvoEPrNrzImIPn17GI5vdo
Vxghsm6EVLMUjnM4JdCpDED+0BqZF0kycyZaiWt7jqSRvcGm66RKzSGcHJlUgahp9qcXAmSwMn00
pwvgBKb+4htp48vQc1/5MWpaBzQW4Di/tWvNkh9URtMyhtltf2u3s9r5vgF12ff7mCu3oj0bDBIa
Gs/a9EtMKoCfw/ziKUp711JYu1fbIWVOgbW9iHE24oiE33LGLm+uToCWpjGL3n9D+q+ryfIYFoes
6gPCYYStudDUB9lfpe83IOVcVslL3DmYd2oEncGCogO3qzaMSH3OVLMO4Rg5edERpMw5U0tAMeyO
0k5/tmnFfUM476lZl+ce2Ol56p7R2yjKxHJizeCOSmwDE5FXz7ll+Zq9C7QWUzoPQtyT739UGEeB
RTAz4KsO77frCtdifGRvX3lMfI8qeMnfvf08BK9e2dRkCHwDiv23Aw7QIixDS9PiSsMxObgjHwro
EqAAN2Mwz1B1zAuzZVUH7k6MyQQ/II/GDUpTjT4VKnhjdIfz5aEFHx7By2XjMkx1hyeONLS/2SoD
nKitE9yY/PASqWDCPCpSoJ+xfEdyZvoawEbJfL+CMhU5I7IXgf9f7gibghIc2CG4bf6dfVAdPcGk
Ykcjw21dtq/G1V2dHpOX67BbihThAVr8Z7NTgVAv4nC6MPpAywIDAQABo4ICHzCCAhswggEHBgNV
HSAEgf8wgfwwQwYFYEwBAQAwOjA4BggrBgEFBQcCARYsaHR0cDovL2FjcmFpei5pY3BicmFzaWwu
Z292LmJyL0RQQ2FjcmFpei5wZGYwUAYGYEwBAYECMEYwRAYIKwYBBQUHAgEWOGh0dHA6Ly9jY2Qu
YWNzb2x1dGkuY29tLmJyL2RvY3MvZHBjLWFjLXNvbHV0aS1zc2wtZXYucGRmMFAGBmBMAQIBcDBG
MEQGCCsGAQUFBwIBFjhodHRwOi8vY2NkLmFjc29sdXRpLmNvbS5ici9kb2NzL2RwYy1hYy1zb2x1
dGktc3NsLWV2LnBkZjAHBgVngQwBATAIBgZngQwBAgIwQAYDVR0fBDkwNzA1oDOgMYYvaHR0cDov
L2FjcmFpei5pY3BicmFzaWwuZ292LmJyL0xDUmFjcmFpenYxMC5jcmwwHwYDVR0jBBgwFoAUdPN+
//yfU3rxfOurPqSm2hi6RWMwHQYDVR0OBBYEFP4GuSyVfi/m0Lio8S+38i6F1dfAMA8GA1UdEwEB
/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgGGMB0GA1UdJQQWMBQGCCsGAQUFBwMBBggrBgEFBQcDAjBM
BggrBgEFBQcBAQRAMD4wPAYIKwYBBQUHMAKGMGh0dHA6Ly9hY3JhaXouaWNwYnJhc2lsLmdvdi5i
ci9JQ1AtQnJhc2lsdjEwLmNydDANBgkqhkiG9w0BAQ0FAAOCAgEAABxayeHitwL18QeXSQvRZ2ei
Nb82IlYTuvER4JRMzZDWoamKOqmD7KXSSj+sdBThYiRkkNiVFiMn2qoYAdylI2I4w1npbxyrukfX
Q7tadTEiMCFva0uHHw9lpBx+oyy9rcLM7qC5qquksyhC222Yt3WbqC6Fla+Lo3GlTOpogqexeyc9
hgvAQxeMmq+xyDcjSLzKmmRmMKQ9y3w7wpufXTO/0K5uOLLZsfyXZTw+MYYeIk2+GNv1qQBbWo3g
mwlD1W0pJEHe+/KxiCRkDHpJY7Lk2Rm4bSDZRr4Bn8bk/XJWpiu7Fm9b8piPKjTtstDYTzu40ccP
Rh9UCWDUz4nKF97dXjIgYf+aTA0vnKdlnpPUDeBVpfyXavhGf/akFh5AO7/v6xkzWOUlawn5g614
mWhOQ6ITwmuay1spnpBO684d0bynFQfMoZGS5fdKoYKKDzp29xhBm3s9WD1f/oP79Ie0eDribpOv
j3Xsjz72MTG4+UVxuv0OIYuXDc8x1foMzVOco6DxuLel6KG5RH+m0tWmX4ouCgBKTNUQC70AWHBa
4PCF5YA7H8qVnH2EUBPo3rxOY0wN6GzyMbg9+D9l5e2Xcg7/ytqYBIBnZKLPjzS3OqUsM9UgUKGw
cEnaHnmRxH8vyVEMGnoK1cZNf9uDM9sMGgQUzKwVwixwyINOM8U=
-----END CERTIFICATE-----`,
  `-----BEGIN CERTIFICATE-----
MIIGrDCCBJSgAwIBAgIJANLVi0S/gZNCMA0GCSqGSIb3DQEBDQUAMIGYMQswCQYDVQQGEwJCUjET
MBEGA1UECgwKSUNQLUJyYXNpbDE9MDsGA1UECww0SW5zdGl0dXRvIE5hY2lvbmFsIGRlIFRlY25v
bG9naWEgZGEgSW5mb3JtYWNhbyAtIElUSTE1MDMGA1UEAwwsQXV0b3JpZGFkZSBDZXJ0aWZpY2Fk
b3JhIFJhaXogQnJhc2lsZWlyYSB2MTAwHhcNMTkwNzAxMTkxNTU5WhcNMzIwNzAxMTIwMDU5WjCB
mDELMAkGA1UEBhMCQlIxEzARBgNVBAoMCklDUC1CcmFzaWwxPTA7BgNVBAsMNEluc3RpdHV0byBO
YWNpb25hbCBkZSBUZWNub2xvZ2lhIGRhIEluZm9ybWFjYW8gLSBJVEkxNTAzBgNVBAMMLEF1dG9y
aWRhZGUgQ2VydGlmaWNhZG9yYSBSYWl6IEJyYXNpbGVpcmEgdjEwMIICIjANBgkqhkiG9w0BAQEF
AAOCAg8AMIICCgKCAgEAk3AxKl1ZtP0pNyjChqO7qNkn+/sClZeqiV/Kd7KnnbkDbI2y3VWcUG7f
eCE/deIxot6GH6JXncRG794UZl+4doD0D0/cEwBd4DvrDSZm0RT40xhmYYOTxZDJxv+coTHdmsT5
aNmSkktfjzYX4HQHh/7Mem+kTOpT/3E4K6B7KVs9HkOT7nXx5yU1qYbVWqI0qpJM9mOTSFx8C9Hi
KcHvLCvt1ioXKPAmFuHPkayOcXP2MXeb+VRNjWKU4E+L2t5uZPKVx1M/9i1DztlLb4K8OfYgGaPD
USF1sxnoGk5qZHLleO6KjCpmuQepmgsBvxi2YNO7X2YUwQQx1AXNSolgtkAR5gt+1WzxhbFUhItQ
qlhqxgWHefLmiT5T/Ctz/P2v+zSO4efkkIzsi1iwD+ypZvM2lnIvB24RcSN6jzmCahLPX4CwjwIK
6JsSoMVxIhpZHCguUP4LXqP8IWUZ6WgS/4zB7B9E0EICl2rM1PRy+6ulv+ZOW256e8a0pijUB+hX
M1msUq9L92476FAAX8va3sP7+Uut94+bGHmubcTLImWUPrxNT7QyrvE3FyHicfiHioeFL2oV4cXT
LZrEq2wS8R4PKPdSzNn5Z9e2uMEGYQaSNO+OwvVycpIhOBOqrm12wJ9ZhWKtM5UOo34/o37r5ZBI
TYXAGbhqQDB9mWXwH+0CAwEAAaOB9jCB8zBOBgNVHSAERzBFMEMGBWBMAQEAMDowOAYIKwYBBQUH
AgEWLGh0dHA6Ly9hY3JhaXouaWNwYnJhc2lsLmdvdi5ici9EUENhY3JhaXoucGRmMEAGA1UdHwQ5
MDcwNaAzoDGGL2h0dHA6Ly9hY3JhaXouaWNwYnJhc2lsLmdvdi5ici9MQ1JhY3JhaXp2MTAuY3Js
MB8GA1UdIwQYMBaAFHTzfv/8n1N68Xzrqz6kptoYukVjMB0GA1UdDgQWBBR0837//J9TevF866s+
pKbaGLpFYzAPBgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIBBjANBgkqhkiG9w0BAQ0FAAOC
AgEAeCNhBSuy/Ih/T+1VOtAJju85SrtoE3vET1qXASpmjQllDHG/ph7VFNRAkC+gha+BCbjoA5oJ
/8wwl+Qdp1KGz6nXXFTLx3osU+kjm0srmBf9nyXHPqvFyvBeB0A7sYb7TmII9GKD20oCxsdkccR/
oE/JuTaNnGq0GYZ2aDb5v62uLi21Y6P9UBiTxZqQ4ojWET6kXNjlK238jpXv17FR8Sg3VusCvX7Q
8eJkavvHHZDeWck2fSA+ycAc2JeL2Z0BMSxGWpH32WM9J8+6XqCJUXHiWEV0zCE8wDYiYC+047pT
xQI/gB/FcU7jvylh98DJkQPHd/Tp6Og3ynlDA9n9uBbxYHVRZs9vsZ/7xTFaxRe+zk8dhgKgZ/3R
rcMFB5702t8LFbyuUE/kQVY6rZ0QJ9qMWQ7VPLRwRhiMeU3k8WDJb/tBbOXHBqldTbWyQ+mpMEDW
hbrzE/IED82wAuO23Tb05cYk2xC7+Izef8fSc3XdJDuPSbcDpWukzyCDtSEHisLiGEtIbYRiPsF3
czlQPsnIEVoTTCWxHCH1zYR6zScSv18Qh69qVe2J40K5jZoPGEOhq/oKhVJQAdvAFW5Odp7mF3Tk
9nivjjsctJSxY26LFiV5GRV+07SSse4ti0aOjO5PLg5SWjfcOtBG2rz02EIvQAmLcb0kGBtfdj0l
W/w=
-----END CERTIFICATE-----`,
];

let icpClientCache: unknown = undefined;

function criarFetchOptionsComCa(base: RequestInit): RequestInit & { client?: unknown } {
  if (icpClientCache === undefined) {
    try {
      const denoAny = Deno as unknown as {
        createHttpClient?: (opts: { caCerts: string[] }) => unknown;
      };
      icpClientCache =
        typeof denoAny.createHttpClient === 'function'
          ? denoAny.createHttpClient({ caCerts: ICP_BRASIL_CA_CERTS })
          : null;
    } catch {
      icpClientCache = null;
    }
  }
  return icpClientCache ? { ...base, client: icpClientCache } : base;
}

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
      const resp1 = await fetch(
        urlSegura.toString(),
        criarFetchOptionsComCa({
          method: 'GET',
          redirect: 'follow',
          signal: controller1.signal,
          headers: {
            'User-Agent': userAgent,
            Accept: 'text/html,application/xhtml+xml',
          },
        })
      );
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
          const resp2 = await fetch(
            `${urlSegura.origin}/BPe/Consulta/ExibirConsulta`,
            criarFetchOptionsComCa({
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
            })
          );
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
