-- ============================================================================
-- MIGRAÇÃO: GESTÃO ADMINISTRATIVA DE USUÁRIOS E AUDITORIA (DEV / ADMIN)
-- Execute este script no SQL Editor do Supabase (Self-Hosted ou Cloud).
-- Idempotente: pode ser executado mais de uma vez com segurança.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Atualiza o módulo permitido na tabela de auditoria para incluir 'USUARIOS'
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.auditoria_sistema'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%modulo%'
  LOOP
    EXECUTE format('ALTER TABLE public.auditoria_sistema DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
END
$$;

ALTER TABLE public.auditoria_sistema
  ADD CONSTRAINT auditoria_sistema_modulo_check
  CHECK (modulo IN ('PRAZOS', 'RECADASTRO', 'PRESTACAO', 'EMPRESAS', 'USUARIOS'));

-- 2. Garante leitura de perfis_usuarios para equipe da Secretaria (ADMIN / DEV)
DROP POLICY IF EXISTS "perfis_read_staff" ON public.perfis_usuarios;
CREATE POLICY "perfis_read_staff" ON public.perfis_usuarios
  FOR SELECT USING (public.is_semec_staff());

-- 3. RPC para listar todos os usuários cadastrados (auth.users + perfis_usuarios)
CREATE OR REPLACE FUNCTION public.admin_listar_usuarios()
RETURNS TABLE (
  id UUID,
  email TEXT,
  nome TEXT,
  cpf TEXT,
  role TEXT,
  foto_facial_base64 TEXT,
  created_at TIMESTAMPTZ,
  last_sign_in_at TIMESTAMPTZ,
  email_confirmed_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_semec_staff() THEN
    RAISE EXCEPTION 'Acesso negado: apenas Secretaria (ADMIN) ou DEV podem listar usuários.';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.email::TEXT AS email,
    COALESCE(
      NULLIF(trim(p.nome), ''),
      NULLIF(trim(u.raw_user_meta_data ->> 'nome'), ''),
      split_part(COALESCE(u.email::TEXT, ''), '@', 1)
    )::TEXT AS nome,
    COALESCE(
      NULLIF(trim(p.cpf), ''),
      NULLIF(trim(u.raw_user_meta_data ->> 'cpf'), '')
    )::TEXT AS cpf,
    COALESCE(
      NULLIF(trim(p.role), ''),
      NULLIF(trim(u.raw_user_meta_data ->> 'role'), ''),
      'ALUNO'
    )::TEXT AS role,
    p.foto_facial_base64::TEXT AS foto_facial_base64,
    u.created_at,
    u.last_sign_in_at,
    u.email_confirmed_at
  FROM auth.users u
  LEFT JOIN public.perfis_usuarios p ON p.id = u.id
  ORDER BY u.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_listar_usuarios() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_listar_usuarios() TO authenticated;

-- 4. RPC para alteração administrativa de e-mail e/ou senha com auditoria imutável
CREATE OR REPLACE FUNCTION public.admin_atualizar_credenciais_usuario(
  p_target_user_id UUID,
  p_novo_email TEXT DEFAULT NULL,
  p_nova_senha TEXT DEFAULT NULL,
  p_motivo TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_ator_id UUID := auth.uid();
  v_ator_nome TEXT;
  v_ator_email TEXT;
  v_ator_role TEXT;

  v_target_email TEXT;
  v_target_nome TEXT;
  v_target_cpf TEXT;
  v_target_role TEXT;

  v_novo_email TEXT := NULLIF(lower(trim(COALESCE(p_novo_email, ''))), '');
  v_nova_senha TEXT := NULLIF(COALESCE(p_nova_senha, ''), '');
  v_motivo TEXT := NULLIF(trim(COALESCE(p_motivo, '')), '');

  v_alterou_email BOOLEAN := FALSE;
  v_alterou_senha BOOLEAN := FALSE;
  v_conflito_email UUID;
  v_acao TEXT;
  v_detalhes TEXT := '';
  v_auditoria_id UUID;
BEGIN
  IF v_ator_id IS NULL THEN
    RAISE EXCEPTION 'Sessão não autenticada.';
  END IF;

  SELECT
    COALESCE(NULLIF(trim(p.nome), ''), NULLIF(trim(u.raw_user_meta_data ->> 'nome'), ''), u.email::TEXT),
    COALESCE(NULLIF(trim(p.email), ''), u.email::TEXT),
    COALESCE(NULLIF(trim(p.role), ''), NULLIF(trim(u.raw_user_meta_data ->> 'role'), ''), 'ALUNO')
  INTO v_ator_nome, v_ator_email, v_ator_role
  FROM auth.users u
  LEFT JOIN public.perfis_usuarios p ON p.id = u.id
  WHERE u.id = v_ator_id;

  IF v_ator_role IS NULL OR v_ator_role NOT IN ('ADMIN', 'DEV') THEN
    RAISE EXCEPTION 'Acesso negado: apenas Secretaria (ADMIN) ou DEV podem alterar credenciais.';
  END IF;

  SELECT
    u.email::TEXT,
    COALESCE(
      NULLIF(trim(p.nome), ''),
      NULLIF(trim(u.raw_user_meta_data ->> 'nome'), ''),
      split_part(COALESCE(u.email::TEXT, ''), '@', 1)
    ),
    COALESCE(NULLIF(trim(p.cpf), ''), NULLIF(trim(u.raw_user_meta_data ->> 'cpf'), '')),
    COALESCE(NULLIF(trim(p.role), ''), NULLIF(trim(u.raw_user_meta_data ->> 'role'), ''), 'ALUNO')
  INTO v_target_email, v_target_nome, v_target_cpf, v_target_role
  FROM auth.users u
  LEFT JOIN public.perfis_usuarios p ON p.id = u.id
  WHERE u.id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuário alvo não encontrado.';
  END IF;

  IF v_target_role = 'DEV' AND v_ator_role <> 'DEV' THEN
    RAISE EXCEPTION 'Apenas usuários DEV podem alterar credenciais de contas DEV.';
  END IF;

  v_alterou_email := (v_novo_email IS NOT NULL AND lower(v_novo_email) <> lower(COALESCE(v_target_email, '')));
  v_alterou_senha := (v_nova_senha IS NOT NULL);

  IF NOT v_alterou_email AND NOT v_alterou_senha THEN
    RAISE EXCEPTION 'Informe um novo e-mail diferente do atual ou uma nova senha para atualizar.';
  END IF;

  IF v_motivo IS NULL OR length(v_motivo) < 5 THEN
    RAISE EXCEPTION 'Informe o motivo da alteração (mínimo 5 caracteres) para registro em auditoria.';
  END IF;

  IF v_alterou_email THEN
    IF v_novo_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
      RAISE EXCEPTION 'O novo e-mail informado é inválido.';
    END IF;

    SELECT id INTO v_conflito_email
    FROM auth.users
    WHERE lower(email) = v_novo_email
      AND id <> p_target_user_id
    LIMIT 1;

    IF v_conflito_email IS NOT NULL THEN
      RAISE EXCEPTION 'Já existe outro usuário cadastrado com o e-mail %.', v_novo_email;
    END IF;

    UPDATE auth.users
    SET
      email = v_novo_email,
      email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
      raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('email', v_novo_email),
      updated_at = NOW()
    WHERE id = p_target_user_id;

    UPDATE auth.identities
    SET
      identity_data = COALESCE(identity_data, '{}'::jsonb) || jsonb_build_object('email', v_novo_email),
      updated_at = NOW()
    WHERE user_id = p_target_user_id
      AND provider = 'email';

    INSERT INTO public.perfis_usuarios (id, email, nome, cpf, role)
    VALUES (p_target_user_id, v_novo_email, v_target_nome, v_target_cpf, v_target_role)
    ON CONFLICT (id) DO UPDATE
      SET email = EXCLUDED.email;

    UPDATE public.alunos
    SET email = v_novo_email
    WHERE user_id = p_target_user_id
       OR (v_target_email IS NOT NULL AND lower(email) = lower(v_target_email));
  END IF;

  IF v_alterou_senha THEN
    IF length(v_nova_senha) < 6 THEN
      RAISE EXCEPTION 'A nova senha deve conter no mínimo 6 caracteres.';
    END IF;

    UPDATE auth.users
    SET
      encrypted_password = crypt(v_nova_senha, gen_salt('bf')),
      updated_at = NOW()
    WHERE id = p_target_user_id;
  END IF;

  IF v_alterou_email AND v_alterou_senha THEN
    v_acao := 'Alteração de E-mail e Senha';
  ELSIF v_alterou_email THEN
    v_acao := 'Alteração de E-mail';
  ELSE
    v_acao := 'Redefinição de Senha';
  END IF;

  IF v_alterou_email THEN
    v_detalhes := format('E-mail: %s -> %s', COALESCE(v_target_email, '(sem e-mail)'), v_novo_email);
  END IF;
  IF v_alterou_senha THEN
    IF length(v_detalhes) > 0 THEN
      v_detalhes := v_detalhes || ' | ';
    END IF;
    v_detalhes := v_detalhes || 'Senha redefinida administrativamente (ocultada por segurança)';
  END IF;
  v_detalhes := v_detalhes || format(' | Perfil alvo: %s | Motivo: %s', v_target_role, v_motivo);

  INSERT INTO public.auditoria_sistema (
    data_hora,
    usuario_id,
    usuario_nome,
    usuario_email,
    usuario_perfil,
    modulo,
    acao,
    alvo,
    detalhes
  )
  VALUES (
    NOW(),
    v_ator_id,
    v_ator_nome,
    v_ator_email,
    v_ator_role,
    'USUARIOS',
    v_acao,
    format('%s (%s)', v_target_nome, COALESCE(NULLIF(v_target_cpf, ''), COALESCE(v_novo_email, v_target_email))),
    v_detalhes
  )
  RETURNING id INTO v_auditoria_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'auditoria_id', v_auditoria_id,
    'email_alterado', v_alterou_email,
    'senha_alterada', v_alterou_senha,
    'email_atual', COALESCE(v_novo_email, v_target_email)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_atualizar_credenciais_usuario(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_atualizar_credenciais_usuario(UUID, TEXT, TEXT, TEXT) TO authenticated;
