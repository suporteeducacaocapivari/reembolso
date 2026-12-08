-- ==============================================================================
-- MIGRAÇÃO: Campos de Data de Envio / Deferimento para Impressão no Protocolo PDF
-- Execute no SQL Editor do Supabase (é seguro executar mais de uma vez).
-- ==============================================================================

ALTER TABLE public.alunos
  ADD COLUMN IF NOT EXISTS data_envio TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deferido_por_nome VARCHAR(255),
  ADD COLUMN IF NOT EXISTS deferido_por_email VARCHAR(255),
  ADD COLUMN IF NOT EXISTS deferido_em TIMESTAMPTZ;

-- Preenche data_envio nos registros existentes que ainda não possuem o campo
UPDATE public.alunos
   SET data_envio = COALESCE(assinatura_facial_data, created_at)
 WHERE data_envio IS NULL;
