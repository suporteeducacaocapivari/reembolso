-- ==============================================================================
-- MIGRAÇÃO: GERENCIAR USUÁRIOS — ADICIONAR E REMOVER CONTAS COM AUDITORIA
-- Execute no SQL Editor do Supabase (idempotente: seguro executar mais de uma vez).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. RPC para criar novo usuário diretamente pelo painel (DEV / ADMIN) com auditoria
CREATE OR REPLACE FUNCTION public.admin_criar_usuario(
  p_email TEXT,
  p_senha TEXT,
  p_nome TEXT,
  p_cpf TEXT DEFAULT NULL,
  p_role TEXT DEFAULT 'ALUNO',
  p_motivo TEXT DEFAULT 'Cadastro administrativo pela SEMEC'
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

  v_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_senha TEXT := COALESCE(p_senha, '');
  v_nome TEXT := trim(COALESCE(p_nome, ''));
  v_cpf TEXT := NULLIF(trim(COALESCE(p_cpf, '')), '');
  v_role TEXT := upper(trim(COALESCE(p_role, 'ALUNO')));
  v_motivo TEXT := trim(COALESCE(p_motivo, ''));

  v_conflito UUID;
  v_instance_id UUID;
  v_new_id UUID := gen_random_uuid();
  v_has_provider_id BOOLEAN := FALSE;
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
    RAISE EXCEPTION 'Acesso negado: apenas Secretaria (ADMIN) ou DEV podem criar usuários.';
  END IF;

  IF v_role NOT IN ('ALUNO', 'ADMIN', 'DEV') THEN
    RAISE EXCEPTION 'Perfil inválido (%). Use ALUNO, ADMIN ou DEV.', v_role;
  END IF;

  IF v_role = 'DEV' AND v_ator_role <> 'DEV' THEN
    RAISE EXCEPTION 'Apenas usuários DEV podem criar contas DEV.';
  END IF;

  IF v_nome = '' OR length(v_nome) < 3 THEN
    RAISE EXCEPTION 'Informe o nome completo do usuário (mínimo 3 caracteres).';
  END IF;

  IF v_email = '' OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Informe um e-mail válido.';
  END IF;

  IF length(v_senha) < 6 THEN
    RAISE EXCEPTION 'A senha inicial deve conter no mínimo 6 caracteres.';
  END IF;

  IF v_motivo = '' OR length(v_motivo) < 5 THEN
    RAISE EXCEPTION 'Informe o motivo do cadastro (mínimo 5 caracteres) para registro em auditoria.';
  END IF;

  SELECT id INTO v_conflito
  FROM auth.users
  WHERE lower(email) = v_email
  LIMIT 1;

  IF v_conflito IS NOT NULL THEN
    RAISE EXCEPTION 'Já existe um usuário cadastrado com o e-mail %.', v_email;
  END IF;

  SELECT COALESCE(
    (SELECT instance_id FROM auth.users LIMIT 1),
    '00000000-0000-0000-0000-000000000000'::uuid
  ) INTO v_instance_id;

  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change,
    raw_app_meta_data,
    raw_user_meta_data,
    is_super_admin,
    created_at,
    updated_at
  )
  VALUES (
    v_instance_id,
    v_new_id,
    'authenticated',
    'authenticated',
    v_email,
    crypt(v_senha, gen_salt('bf')),
    NOW(),
    '',
    '',
    '',
    '',
    jsonb_build_object('provider', 'email', 'providers', ARRAY['email']),
    jsonb_build_object(
      'nome', v_nome,
      'cpf', v_cpf,
      'role', v_role,
      'email', v_email,
      'email_verified', TRUE,
      'phone_verified', FALSE
    ),
    FALSE,
    NOW(),
    NOW()
  );

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'auth'
      AND table_name = 'identities'
      AND column_name = 'provider_id'
  ) INTO v_has_provider_id;

  IF v_has_provider_id THEN
    INSERT INTO auth.identities (
      id,
      user_id,
      provider_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    )
    VALUES (
      gen_random_uuid(),
      v_new_id,
      v_new_id::TEXT,
      jsonb_build_object(
        'sub', v_new_id::TEXT,
        'email', v_email,
        'email_verified', TRUE,
        'phone_verified', FALSE
      ),
      'email',
      NOW(),
      NOW(),
      NOW()
    );
  ELSE
    INSERT INTO auth.identities (
      id,
      user_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    )
    VALUES (
      v_new_id::TEXT,
      v_new_id,
      jsonb_build_object(
        'sub', v_new_id::TEXT,
        'email', v_email,
        'email_verified', TRUE,
        'phone_verified', FALSE
      ),
      'email',
      NOW(),
      NOW(),
      NOW()
    );
  END IF;

  INSERT INTO public.perfis_usuarios (id, email, nome, cpf, role)
  VALUES (v_new_id, v_email, v_nome, v_cpf, v_role)
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        nome = EXCLUDED.nome,
        cpf = COALESCE(EXCLUDED.cpf, public.perfis_usuarios.cpf),
        role = EXCLUDED.role;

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
    'Criação de Usuário',
    format('%s (%s)', v_nome, COALESCE(v_cpf, v_email)),
    format('E-mail: %s | Perfil criado: %s | Motivo: %s', v_email, v_role, v_motivo)
  )
  RETURNING id INTO v_auditoria_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'id', v_new_id,
    'auditoria_id', v_auditoria_id,
    'email', v_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_criar_usuario(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_criar_usuario(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 2. RPC para remover usuário pelo painel (DEV / ADMIN) preservando histórico de auditoria
CREATE OR REPLACE FUNCTION public.admin_remover_usuario(
  p_target_user_id UUID,
  p_motivo TEXT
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
  v_motivo TEXT := trim(COALESCE(p_motivo, ''));
  v_auditoria_id UUID;
BEGIN
  IF v_ator_id IS NULL THEN
    RAISE EXCEPTION 'Sessão não autenticada.';
  END IF;

  IF p_target_user_id = v_ator_id THEN
    RAISE EXCEPTION 'Por segurança, você não pode remover a sua própria conta logada.';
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
    RAISE EXCEPTION 'Acesso negado: apenas Secretaria (ADMIN) ou DEV podem remover usuários.';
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
    RAISE EXCEPTION 'Apenas usuários DEV podem remover contas DEV.';
  END IF;

  IF v_motivo = '' OR length(v_motivo) < 5 THEN
    RAISE EXCEPTION 'Informe o motivo da remoção (mínimo 5 caracteres) para registro em auditoria.';
  END IF;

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
    'Remoção de Usuário',
    format('%s (%s)', v_target_nome, COALESCE(NULLIF(v_target_cpf, ''), v_target_email)),
    format('E-mail removido: %s | Perfil alvo: %s | Motivo: %s', v_target_email, v_target_role, v_motivo)
  )
  RETURNING id INTO v_auditoria_id;

  DELETE FROM public.perfis_usuarios WHERE id = p_target_user_id;
  DELETE FROM auth.users WHERE id = p_target_user_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'auditoria_id', v_auditoria_id,
    'removed_email', v_target_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_remover_usuario(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_remover_usuario(UUID, TEXT) TO authenticated;
