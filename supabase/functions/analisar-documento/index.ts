// Supabase Edge Function: analisar-documento
// Proxy seguro para o Google Gemini 2.5 Flash — mantém GEMINI_API_KEY apenas no servidor.
// Deploy: supabase functions deploy analisar-documento
// Secret: supabase secrets set GEMINI_API_KEY=sua_chave_aqui

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // 1. Valida autenticação do usuário via JWT do Supabase
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Não autenticado.' }), {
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
      return new Response(JSON.stringify({ error: 'Sessão inválida ou expirada.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Recupera a chave secreta do Gemini do ambiente do servidor
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
    if (!geminiApiKey) {
      return new Response(
        JSON.stringify({ error: 'GEMINI_API_KEY não configurada no servidor.' }),
        {
          status: 503,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const body = await req.json();
    const { base64Data, mimeType = 'image/jpeg' } = body ?? {};
    if (!base64Data || typeof base64Data !== 'string') {
      return new Response(JSON.stringify({ error: 'Arquivo em base64 não informado.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const prompt = `Você é um auditor fiscal especializado em documentos de transporte escolar e intermunicipal brasileiro.
Analise cuidadosamente a imagem/PDF anexado (NF-e, NFS-e, Cupom Fiscal SAT/NFC-e ou BP-e).
Extraia EXATAMENTE os dados visíveis no documento, sem inventar nada:
1. tipo_documento: "NF", "CUPOM_FISCAL" ou "BPE"
2. empresa_emissora: Nome/Razão social da empresa de transporte emissora (se visível)
3. cnpj_emissor: CNPJ da empresa emissora formatado como XX.XXX.XXX/XXXX-XX
4. numero_documento: Número da NF, do Cupom/COO ou do BP-e
5. chave_acesso_44_digitos: Chave de acesso numérica de 44 dígitos (sem espaços) ou null
6. data_emissao: Data no formato ISO YYYY-MM-DD
7. valor_total: Valor total em Reais (número decimal)
8. confianca_leitura: "ALTA", "MEDIA" ou "BAIXA"`;

    const geminiResp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { inline_data: { mime_type: mimeType, data: base64Data } },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!geminiResp.ok) {
      const errText = await geminiResp.text();
      return new Response(
        JSON.stringify({ error: 'Falha na API Gemini.', details: errText.slice(0, 300) }),
        {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const geminiJson = await geminiResp.json();
    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return new Response(JSON.stringify({ error: 'Resposta vazia do Gemini.' }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const parsed = JSON.parse(rawText);
    return new Response(
      JSON.stringify({
        ...parsed,
        origem_leitura: 'GEMINI_REAL',
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno no servidor.' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
