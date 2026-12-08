-- ============================================================================
-- SCHEMA DO BANCO DE DADOS - SEMEC CAPIVARI
-- Sistema de Recadastro e Reembolso de Transporte Escolar Universitário
-- Compatível com PostgreSQL 15+ e Supabase (Self-Hosted no Coolify ou Cloud)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABELA DE ALUNOS / RECADASTROS (ANEXO I e ANEXO II)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.alunos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  tipo_solicitacao VARCHAR(20) NOT NULL DEFAULT 'RECADASTRO' CHECK (tipo_solicitacao IN ('CADASTRO', 'RECADASTRO')),
  nome VARCHAR(255) NOT NULL,
  rg VARCHAR(30) NOT NULL,
  cpf VARCHAR(20) NOT NULL UNIQUE,
  email VARCHAR(255) NOT NULL,
  telefone VARCHAR(30) NOT NULL,

  -- Endereço em Capivari/SP
  endereco VARCHAR(255) NOT NULL,
  numero VARCHAR(20) NOT NULL,
  bairro VARCHAR(120) NOT NULL,

  -- Dados Acadêmicos
  instituicao VARCHAR(255) NOT NULL,
  cidade_instituicao VARCHAR(120) NOT NULL,
  curso VARCHAR(255) NOT NULL,

  -- Dados Bancários (Banco do Brasil) e PIX
  banco VARCHAR(100) NOT NULL DEFAULT '001 - Banco do Brasil',
  agencia VARCHAR(30) NOT NULL,
  conta VARCHAR(40) NOT NULL,
  chave_pix VARCHAR(255) NOT NULL,
  tipo_chave_pix VARCHAR(20) NOT NULL CHECK (tipo_chave_pix IN ('CPF', 'EMAIL', 'TELEFONE', 'ALEATORIA')),

  -- Documentos Anexados (URLs do Supabase Storage)
  comprovante_residencia_url TEXT,
  comprovante_matricula_url TEXT,
  declaracao_custo_url TEXT,

  -- Assinatura Digital por Reconhecimento Facial e Ciência Legal
  assinatura_facial_foto TEXT,
  assinatura_facial_hash VARCHAR(64),
  assinatura_facial_data TIMESTAMPTZ,
  assinatura_facial_score NUMERIC(4, 3),
  assinatura_facial_motor VARCHAR(30),
  leu_lei_e_decreto BOOLEAN NOT NULL DEFAULT FALSE,

  -- Controle de meses fechados pelo estudante (ex: ARRAY['2026-11','2026-12'])
  meses_fechados TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],

  -- Enquadramento e Status
  faixa_reembolso VARCHAR(10) NOT NULL DEFAULT '75%' CHECK (faixa_reembolso IN ('75%', '100%')),
  status VARCHAR(30) NOT NULL DEFAULT 'EM_ANALISE' CHECK (status IN ('EM_ANALISE', 'APROVADO', 'PENDENTE_CORRECAO', 'REPROVADO')),
  motivo_pendencia TEXT,
  data_envio TIMESTAMPTZ,
  deferido_por_nome VARCHAR(255),
  deferido_por_email VARCHAR(255),
  deferido_em TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migração idempotente para bases já existentes
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS assinatura_facial_foto TEXT;
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS assinatura_facial_hash VARCHAR(64);
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS assinatura_facial_data TIMESTAMPTZ;
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS assinatura_facial_score NUMERIC(4, 3);
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS assinatura_facial_motor VARCHAR(30);
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS leu_lei_e_decreto BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS meses_fechados TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS data_envio TIMESTAMPTZ;
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS deferido_por_nome VARCHAR(255);
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS deferido_por_email VARCHAR(255);
ALTER TABLE public.alunos ADD COLUMN IF NOT EXISTS deferido_em TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_alunos_status ON public.alunos(status);
CREATE INDEX IF NOT EXISTS idx_alunos_cpf ON public.alunos(cpf);
CREATE INDEX IF NOT EXISTS idx_alunos_user_id ON public.alunos(user_id);

-- ============================================================================
-- 2. TABELA DE MEMBROS E RENDA FAMILIAR (ANEXO III - SOMENTE FAIXA 100%)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.membros_familia (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  aluno_id UUID NOT NULL REFERENCES public.alunos(id) ON DELETE CASCADE,
  nome_completo VARCHAR(255) NOT NULL,
  data_nasc VARCHAR(20),
  parentesco VARCHAR(80),
  profissao VARCHAR(120),
  renda NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_membros_familia_aluno ON public.membros_familia(aluno_id);

-- ============================================================================
-- 3. TABELA DE PROTOCOLOS MENSAIS (ANEXO IV - FRETADO OU LOTE CIRCULAR)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.protocolos_mensais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_hash VARCHAR(40) NOT NULL UNIQUE,
  aluno_id UUID NOT NULL REFERENCES public.alunos(id) ON DELETE CASCADE,

  -- Snapshot dos dados do aluno no momento do protocolo
  aluno_nome VARCHAR(255) NOT NULL,
  aluno_rg VARCHAR(30),
  aluno_cpf VARCHAR(20) NOT NULL,
  aluno_curso VARCHAR(255),
  aluno_instituicao VARCHAR(255),
  aluno_cidade_instituicao VARCHAR(120),
  aluno_chave_pix VARCHAR(255) NOT NULL,

  mes_referencia VARCHAR(7) NOT NULL, -- Formato YYYY-MM
  tipo_transporte VARCHAR(20) NOT NULL CHECK (tipo_transporte IN ('FRETADO', 'LINHA_CIRCULAR')),
  status VARCHAR(30) NOT NULL DEFAULT 'PENDENTE_ANALISE' CHECK (status IN ('PENDENTE_ANALISE', 'APROVADO_PAGAMENTO', 'PENDENTE_CORRECAO', 'REPROVADO')),
  faixa_aplicada VARCHAR(10) NOT NULL CHECK (faixa_aplicada IN ('75%', '100%')),

  -- Dados da Nota Fiscal / Fretado (Anexo IV)
  empresa_transporte VARCHAR(255),
  nf_numero VARCHAR(60),
  nf_cnpj VARCHAR(25),
  nf_chave_acesso VARCHAR(60),
  nf_qr_code_url TEXT,
  nf_data_emissao DATE,
  nf_arquivo_url TEXT,
  nf_arquivo_nome VARCHAR(255),
  valor_individual_nf NUMERIC(10, 2),

  -- Valores consolidados
  valor_total_comprovado NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  valor_reembolso_estimado NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  confianca_ia VARCHAR(15) CHECK (confianca_ia IN ('ALTA', 'MEDIA', 'BAIXA')),
  declaracao_veracidade BOOLEAN NOT NULL DEFAULT TRUE,

  motivo_pendencia TEXT,
  data_envio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  data_julgamento TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_protocolos_aluno ON public.protocolos_mensais(aluno_id);
CREATE INDEX IF NOT EXISTS idx_protocolos_status ON public.protocolos_mensais(status);
CREATE INDEX IF NOT EXISTS idx_protocolos_mes ON public.protocolos_mensais(mes_referencia);
-- Trava antifraude no banco para NF-e de fretado (impede reutilização da mesma chave de acesso)
CREATE UNIQUE INDEX IF NOT EXISTS uq_protocolos_nf_chave
  ON public.protocolos_mensais(nf_chave_acesso)
  WHERE nf_chave_acesso IS NOT NULL AND length(trim(nf_chave_acesso)) = 44;

-- ============================================================================
-- 4. TABELA DE CUPONS FISCAIS / BP-e (TRAVA ANTIFRAUDE NA CHAVE DE 44 DÍGITOS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cupons_fiscais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  protocolo_id UUID NOT NULL REFERENCES public.protocolos_mensais(id) ON DELETE CASCADE,
  chave_acesso VARCHAR(44) NOT NULL UNIQUE,
  qr_code_url TEXT,
  empresa_emissora VARCHAR(255),
  data_emissao DATE,
  numero VARCHAR(60) NOT NULL,
  cnpj_emissor VARCHAR(25) NOT NULL,
  valor NUMERIC(10, 2) NOT NULL,
  comprovante_foto_url TEXT,
  confianca VARCHAR(15) CHECK (confianca IN ('ALTA', 'MEDIA', 'BAIXA')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cupons_protocolo ON public.cupons_fiscais(protocolo_id);

-- ============================================================================
-- 5. TABELA DE AUDITORIA DE PROTOCOLOS (HISTÓRICO CRONOLÓGICO)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.auditoria_protocolos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  protocolo_id UUID NOT NULL REFERENCES public.protocolos_mensais(id) ON DELETE CASCADE,
  data TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  autor VARCHAR(255) NOT NULL,
  acao VARCHAR(255) NOT NULL,
  observacao TEXT
);

CREATE INDEX IF NOT EXISTS idx_auditoria_protocolo ON public.auditoria_protocolos(protocolo_id);

-- ============================================================================
-- 6. TRIGGER PARA ATUALIZAR updated_at AUTOMATICAMENTE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_alunos_updated_at ON public.alunos;
CREATE TRIGGER trg_alunos_updated_at
  BEFORE UPDATE ON public.alunos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_protocolos_updated_at ON public.protocolos_mensais;
CREATE TRIGGER trg_protocolos_updated_at
  BEFORE UPDATE ON public.protocolos_mensais
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. FUNÇÃO AUXILIAR DE PERFIL E SEGURANÇA (ROW LEVEL SECURITY - PRODUÇÃO)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_semec_staff()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.perfis_usuarios p
    WHERE p.id = auth.uid() AND p.role IN ('ADMIN', 'DEV')
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

ALTER TABLE public.alunos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membros_familia ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.protocolos_mensais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cupons_fiscais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auditoria_protocolos ENABLE ROW LEVEL SECURITY;

-- Remove políticas permissivas antigas de homologação
DROP POLICY IF EXISTS "homologacao_alunos_all" ON public.alunos;
DROP POLICY IF EXISTS "homologacao_membros_all" ON public.membros_familia;
DROP POLICY IF EXISTS "homologacao_protocolos_all" ON public.protocolos_mensais;
DROP POLICY IF EXISTS "homologacao_cupons_all" ON public.cupons_fiscais;
DROP POLICY IF EXISTS "homologacao_auditoria_all" ON public.auditoria_protocolos;

-- ALUNOS: Estudante vê/insere/atualiza apenas o próprio registro; ADMIN/DEV gerencia todos
DROP POLICY IF EXISTS "alunos_select_own_or_staff" ON public.alunos;
CREATE POLICY "alunos_select_own_or_staff" ON public.alunos
  FOR SELECT USING (
    public.is_semec_staff()
    OR user_id = auth.uid()
    OR lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "alunos_insert_own_or_staff" ON public.alunos;
CREATE POLICY "alunos_insert_own_or_staff" ON public.alunos
  FOR INSERT WITH CHECK (
    public.is_semec_staff()
    OR user_id = auth.uid()
    OR lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "alunos_update_own_or_staff" ON public.alunos;
CREATE POLICY "alunos_update_own_or_staff" ON public.alunos
  FOR UPDATE USING (
    public.is_semec_staff()
    OR user_id = auth.uid()
    OR lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

-- MEMBROS FAMÍLIA
DROP POLICY IF EXISTS "membros_all_own_or_staff" ON public.membros_familia;
CREATE POLICY "membros_all_own_or_staff" ON public.membros_familia
  FOR ALL USING (
    public.is_semec_staff()
    OR EXISTS (
      SELECT 1 FROM public.alunos a
      WHERE a.id = aluno_id
        AND (a.user_id = auth.uid() OR lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
    )
  ) WITH CHECK (
    public.is_semec_staff()
    OR EXISTS (
      SELECT 1 FROM public.alunos a
      WHERE a.id = aluno_id
        AND (a.user_id = auth.uid() OR lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
    )
  );

-- PROTOCOLOS MENSAIS
DROP POLICY IF EXISTS "protocolos_select_own_or_staff" ON public.protocolos_mensais;
CREATE POLICY "protocolos_select_own_or_staff" ON public.protocolos_mensais
  FOR SELECT USING (
    public.is_semec_staff()
    OR EXISTS (
      SELECT 1 FROM public.alunos a
      WHERE a.id = aluno_id
        AND (a.user_id = auth.uid() OR lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
    )
  );

DROP POLICY IF EXISTS "protocolos_insert_own_or_staff" ON public.protocolos_mensais;
CREATE POLICY "protocolos_insert_own_or_staff" ON public.protocolos_mensais
  FOR INSERT WITH CHECK (
    public.is_semec_staff()
    OR EXISTS (
      SELECT 1 FROM public.alunos a
      WHERE a.id = aluno_id
        AND (a.user_id = auth.uid() OR lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
    )
  );

DROP POLICY IF EXISTS "protocolos_update_staff" ON public.protocolos_mensais;
CREATE POLICY "protocolos_update_staff" ON public.protocolos_mensais
  FOR UPDATE USING (public.is_semec_staff());

-- CUPONS FISCAIS
DROP POLICY IF EXISTS "cupons_all_own_or_staff" ON public.cupons_fiscais;
CREATE POLICY "cupons_all_own_or_staff" ON public.cupons_fiscais
  FOR ALL USING (
    public.is_semec_staff()
    OR EXISTS (
      SELECT 1 FROM public.protocolos_mensais pm
      JOIN public.alunos a ON a.id = pm.aluno_id
      WHERE pm.id = protocolo_id
        AND (a.user_id = auth.uid() OR lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
    )
  ) WITH CHECK (
    public.is_semec_staff()
    OR EXISTS (
      SELECT 1 FROM public.protocolos_mensais pm
      JOIN public.alunos a ON a.id = pm.aluno_id
      WHERE pm.id = protocolo_id
        AND (a.user_id = auth.uid() OR lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
    )
  );

-- AUDITORIA DE PROTOCOLOS
DROP POLICY IF EXISTS "auditoria_select_own_or_staff" ON public.auditoria_protocolos;
CREATE POLICY "auditoria_select_own_or_staff" ON public.auditoria_protocolos
  FOR SELECT USING (
    public.is_semec_staff()
    OR EXISTS (
      SELECT 1 FROM public.protocolos_mensais pm
      JOIN public.alunos a ON a.id = pm.aluno_id
      WHERE pm.id = protocolo_id
        AND (a.user_id = auth.uid() OR lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
    )
  );

DROP POLICY IF EXISTS "auditoria_insert_authenticated" ON public.auditoria_protocolos;
CREATE POLICY "auditoria_insert_authenticated" ON public.auditoria_protocolos
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- ============================================================================
-- 8. TABELA DE EMPRESAS TRANSPORTADORAS CADASTRADAS (ART. 7º e 8º DECRETO 6.892/2019)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.empresas_transporte (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  razao_social VARCHAR(255) NOT NULL,
  cnpj VARCHAR(25) NOT NULL UNIQUE,
  registro_artesp VARCHAR(80),
  validade_crc DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'REGULAR' CHECK (status IN ('REGULAR', 'SUSPENSA', 'VENCIDA')),
  observacao TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_empresas_status ON public.empresas_transporte(status);

DROP TRIGGER IF EXISTS trg_empresas_updated_at ON public.empresas_transporte;
CREATE TRIGGER trg_empresas_updated_at
  BEFORE UPDATE ON public.empresas_transporte
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.empresas_transporte ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "empresas_select_authenticated" ON public.empresas_transporte;
CREATE POLICY "empresas_select_authenticated" ON public.empresas_transporte
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "empresas_manage_staff" ON public.empresas_transporte;
CREATE POLICY "empresas_manage_staff" ON public.empresas_transporte
  FOR ALL USING (public.is_semec_staff()) WITH CHECK (public.is_semec_staff());

-- ============================================================================
-- 9. CONFIGURAÇÕES DE CALENDÁRIO E PRAZOS (CONTROLADO PELO ADMIN SEMEC)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.configuracoes_sistema (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  recadastro_ativo BOOLEAN NOT NULL DEFAULT TRUE,
  recadastro_inicio DATE NOT NULL DEFAULT CURRENT_DATE,
  recadastro_fim DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '60 days')::DATE,
  prestacao_ativa BOOLEAN NOT NULL DEFAULT TRUE,
  prestacao_dia_inicio INTEGER NOT NULL DEFAULT 1 CHECK (prestacao_dia_inicio BETWEEN 1 AND 31),
  prestacao_dia_limite INTEGER NOT NULL DEFAULT 30 CHECK (prestacao_dia_limite BETWEEN 1 AND 31),
  janelas_mensais JSONB NOT NULL DEFAULT '{}'::jsonb,
  mensagem_bloqueio_recadastro TEXT,
  mensagem_bloqueio_prestacao TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.configuracoes_sistema ADD COLUMN IF NOT EXISTS janelas_mensais JSONB NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO public.configuracoes_sistema (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_config_updated_at ON public.configuracoes_sistema;
CREATE TRIGGER trg_config_updated_at
  BEFORE UPDATE ON public.configuracoes_sistema
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.configuracoes_sistema ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "config_select_authenticated" ON public.configuracoes_sistema;
CREATE POLICY "config_select_authenticated" ON public.configuracoes_sistema
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "config_update_staff" ON public.configuracoes_sistema;
CREATE POLICY "config_update_staff" ON public.configuracoes_sistema
  FOR ALL USING (public.is_semec_staff()) WITH CHECK (public.is_semec_staff());

-- ============================================================================
-- 9.5 TABELA DE AUDITORIA DE AÇÕES ADMINISTRATIVAS (HISTÓRICO)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.auditoria_sistema (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  data_hora TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  usuario_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  usuario_nome TEXT NOT NULL,
  usuario_email TEXT NOT NULL,
  usuario_perfil TEXT NOT NULL,
  modulo TEXT NOT NULL CHECK (modulo IN ('PRAZOS', 'RECADASTRO', 'PRESTACAO', 'EMPRESAS', 'USUARIOS')),
  acao TEXT NOT NULL,
  alvo TEXT NOT NULL,
  detalhes TEXT
);

CREATE INDEX IF NOT EXISTS idx_auditoria_sistema_data_hora
  ON public.auditoria_sistema (data_hora DESC);

ALTER TABLE public.auditoria_sistema ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auditoria_select_staff" ON public.auditoria_sistema;
CREATE POLICY "auditoria_select_staff" ON public.auditoria_sistema
  FOR SELECT USING (public.is_semec_staff());

DROP POLICY IF EXISTS "auditoria_insert_staff" ON public.auditoria_sistema;
CREATE POLICY "auditoria_insert_staff" ON public.auditoria_sistema
  FOR INSERT WITH CHECK (public.is_semec_staff());

-- ============================================================================
-- 10. BUCKET DE STORAGE PARA DOCUMENTOS (COMPROVANTES E NOTAS FISCAIS)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'documentos-transporte',
  'documentos-transporte',
  FALSE,
  15728640,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "storage_docs_upload_auth" ON storage.objects;
CREATE POLICY "storage_docs_upload_auth" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documentos-transporte');

DROP POLICY IF EXISTS "storage_docs_read_auth" ON storage.objects;
CREATE POLICY "storage_docs_read_auth" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documentos-transporte');
