-- ==============================================================================
-- MIGRAÇÃO: CONFIRMAÇÃO ADMINISTRATIVA DE E-MAIL (SEMEC / DEV) + AUDITORIA
-- Execute no SQL Editor do Supabase (seguro executar múltiplas vezes).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.admin_confirmar_email_usuario(
  p_target_user_id UUID,
  p_motivo TEXT DEFAULT 'Confirmação administrativa de e-mail pela SEMEC'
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
  v_confirmed_at TIMESTAMPTZ;

  v_motivo TEXT := COALESCE(
    NULLIF(trim(COALESCE(p_motivo, '')), ''),
    'Confirmação administrativa de e-mail pela SEMEC'
  );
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
    RAISE EXCEPTION 'Acesso negado: apenas Secretaria (ADMIN) ou DEV podem confirmar e-mails.';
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
    RAISE EXCEPTION 'Apenas usuários DEV podem confirmar contas DEV.';
  END IF;

  UPDATE auth.users
  SET
    email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
    updated_at = NOW()
  WHERE id = p_target_user_id
  RETURNING email_confirmed_at INTO v_confirmed_at;

  INSERT INTO public.perfis_usuarios (id, email, nome, cpf, role)
  VALUES (p_target_user_id, v_target_email, v_target_nome, v_target_cpf, v_target_role)
  ON CONFLICT (id) DO NOTHING;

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
    'Confirmação Manual de E-mail',
    format('%s (%s)', v_target_nome, COALESCE(NULLIF(v_target_cpf, ''), v_target_email)),
    format('E-mail %s liberado administrativamente | Perfil: %s | Motivo: %s', v_target_email, v_target_role, v_motivo)
  )
  RETURNING id INTO v_auditoria_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'auditoria_id', v_auditoria_id,
    'email_confirmed_at', v_confirmed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_confirmar_email_usuario(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_confirmar_email_usuario(UUID, TEXT) TO authenticated;

-- ==============================================================================
-- OPCIONAL: Caso queira confirmar em lote todos os usuários atualmente travados
-- aguardando e-mail de confirmação (descomente as 3 linhas abaixo se desejar):
-- ==============================================================================
-- UPDATE auth.users
-- SET email_confirmed_at = NOW(), updated_at = NOW()
-- WHERE email_confirmed_at IS NULL;
