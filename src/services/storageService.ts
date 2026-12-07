import { supabase, isSupabaseConfigured } from './supabaseClient';

const BUCKET_DOCUMENTOS = 'documentos-transporte';
const MAX_TAMANHO_BYTES = 15 * 1024 * 1024; // 15MB

export interface ResultadoUpload {
  ok: boolean;
  url?: string;
  storagePath?: string;
  nomeArquivo: string;
  error?: string;
}

function sanitizarNomeArquivo(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 100);
}

function lerArquivoComoDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Envia documento (PDF ou imagem) para o bucket privado/público `documentos-transporte` no Supabase Storage.
 * Caso o Supabase não esteja configurado ou o bucket ainda não tenha sido criado, faz fallback controlado
 * para Data URL (somente arquivos <= 2MB) para não quebrar a demonstração local.
 */
export async function uploadDocumentoTransporte(
  file: File,
  pasta: 'recadastro' | 'fretado' | 'cupons',
  identificadorAluno: string
): Promise<ResultadoUpload> {
  if (file.size > MAX_TAMANHO_BYTES) {
    return {
      ok: false,
      nomeArquivo: file.name,
      error: 'O arquivo ultrapassa o limite máximo de 15MB.',
    };
  }

  const nomeSeguro = sanitizarNomeArquivo(file.name);
  const pastaAluno = sanitizarNomeArquivo(identificadorAluno || 'anonimo');
  const caminho = `${pasta}/${pastaAluno}/${Date.now()}_${nomeSeguro}`;

  if (isSupabaseConfigured && supabase) {
    try {
      const { error: uploadError } = await supabase.storage
        .from(BUCKET_DOCUMENTOS)
        .upload(caminho, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type || undefined,
        });

      if (!uploadError) {
        // Gera URL assinada de longa duração ou URL pública conforme configuração do bucket
        const { data: signed } = await supabase.storage
          .from(BUCKET_DOCUMENTOS)
          .createSignedUrl(caminho, 60 * 60 * 24 * 365);

        const urlFinal =
          signed?.signedUrl ||
          supabase.storage.from(BUCKET_DOCUMENTOS).getPublicUrl(caminho).data.publicUrl;

        return {
          ok: true,
          url: urlFinal,
          storagePath: caminho,
          nomeArquivo: file.name,
        };
      }

      console.warn('Supabase Storage indisponível para upload, tentando fallback local:', uploadError.message);
    } catch (err) {
      console.warn('Exceção no upload para Supabase Storage:', err);
    }
  }

  // Fallback seguro para ambiente sem Storage configurado (evita blob: que quebra no reload)
  if (file.size <= 2 * 1024 * 1024) {
    try {
      const dataUrl = await lerArquivoComoDataUrl(file);
      return {
        ok: true,
        url: dataUrl,
        nomeArquivo: file.name,
      };
    } catch {
      return {
        ok: false,
        nomeArquivo: file.name,
        error: 'Não foi possível ler o arquivo selecionado.',
      };
    }
  }

  return {
    ok: false,
    nomeArquivo: file.name,
    error: 'Configure o bucket "documentos-transporte" no Supabase Storage para enviar arquivos acima de 2MB.',
  };
}
