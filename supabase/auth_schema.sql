-- ============================================================================
-- CONTROLE DE ACESSO E PERFIS (ALUNO / ADMIN / DESENVOLVEDOR)
-- Integrado ao Supabase Auth (auth.users)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.perfis_usuarios (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL UNIQUE,
  nome VARCHAR(255) NOT NULL,
  cpf VARCHAR(20),
  role VARCHAR(20) NOT NULL DEFAULT 'ALUNO' CHECK (role IN ('ALUNO', 'ADMIN', 'DEV')),
  foto_facial_base64 TEXT,
  hash_facial VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.perfis_usuarios ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_semec_staff()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.perfis_usuarios p
    WHERE p.id = auth.uid() AND p.role IN ('ADMIN', 'DEV')
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

DROP POLICY IF EXISTS "perfis_read_own" ON public.perfis_usuarios;
CREATE POLICY "perfis_read_own" ON public.perfis_usuarios
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "perfis_read_staff" ON public.perfis_usuarios;
CREATE POLICY "perfis_read_staff" ON public.perfis_usuarios
  FOR SELECT USING (public.is_semec_staff());

DROP POLICY IF EXISTS "perfis_insert_own" ON public.perfis_usuarios;
CREATE POLICY "perfis_insert_own" ON public.perfis_usuarios
  FOR INSERT WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "perfis_update_own" ON public.perfis_usuarios;
CREATE POLICY "perfis_update_own" ON public.perfis_usuarios
  FOR UPDATE USING (auth.uid() = id);

-- ============================================================================
-- AUDITORIA DE PROTOCOLOS DE RECUPERAÇÃO E ALTERAÇÃO DE SENHA
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.protocolos_recuperacao_senha (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_protocolo VARCHAR(40) NOT NULL,
  email_usuario VARCHAR(255) NOT NULL,
  etapa VARCHAR(30) NOT NULL CHECK (etapa IN ('SOLICITADO', 'CODIGO_VALIDADO', 'REDEFINIDO', 'ALTERADO_LOGADO')),
  user_agent VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.protocolos_recuperacao_senha ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "protocolos_senha_insert_all" ON public.protocolos_recuperacao_senha;
CREATE POLICY "protocolos_senha_insert_all" ON public.protocolos_recuperacao_senha
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "protocolos_senha_select_admin" ON public.protocolos_recuperacao_senha;
CREATE POLICY "protocolos_senha_select_admin" ON public.protocolos_recuperacao_senha
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.perfis_usuarios p
      WHERE p.id = auth.uid() AND p.role IN ('ADMIN', 'DEV')
    )
  );
