import { supabase } from './supabaseClient';
import { isUuid } from '../utils/validators';
import type {
  AlunoCadastro,
  ProtocoloMensal,
  FaixaReembolso,
  StatusRecadastro,
  StatusProtocolo,
  EmpresaTransporte,
  ConfiguracaoPrazos,
  RegistroAuditoriaSistema,
  UsuarioCadastradoAdmin,
} from '../types';

export interface DbActionResult {
  ok: boolean;
  id?: string;
  error?: string;
}

function mapAlunoFromDb(row: any): AlunoCadastro {
  const assinaturaFacial =
    row.assinatura_facial_hash
      ? {
          fotoBase64: row.assinatura_facial_foto || '',
          hashAssinatura: row.assinatura_facial_hash,
          dataHora: row.assinatura_facial_data || row.updated_at || new Date().toISOString(),
          scoreConfianca: Number(row.assinatura_facial_score ?? 0.96),
          motor: (row.assinatura_facial_motor || 'BIOMETRIA_NAVEGADOR') as
            | 'UNIFACE_API'
            | 'BIOMETRIA_NAVEGADOR',
          leuLeiEDecreto: Boolean(row.leu_lei_e_decreto ?? true),
        }
      : undefined;

  return {
    id: row.id,
    userId: row.user_id || undefined,
    tipoSolicitacao: row.tipo_solicitacao || 'RECADASTRO',
    nome: row.nome,
    rg: row.rg || '',
    cpf: row.cpf,
    email: row.email || '',
    telefone: row.telefone || '',
    endereco: row.endereco || '',
    numero: row.numero || '',
    bairro: row.bairro || '',
    instituicao: row.instituicao || '',
    cidadeInstituicao: row.cidade_instituicao || '',
    curso: row.curso || '',
    banco: row.banco || '001 - Banco do Brasil',
    agencia: row.agencia || '',
    conta: row.conta || '',
    chavePix: row.chave_pix || '',
    tipoChavePix: row.tipo_chave_pix || 'CPF',
    comprovanteResidenciaUrl: row.comprovante_residencia_url || undefined,
    comprovanteMatriculaUrl: row.comprovante_matricula_url || undefined,
    declaracaoCustoUrl: row.declaracao_custo_url || undefined,
    mesesFechados: Array.isArray(row.meses_fechados) ? row.meses_fechados : [],
    faixaReembolso: row.faixa_reembolso || '75%',
    status: row.status || 'EM_ANALISE',
    motivoPendencia: row.motivo_pendencia || undefined,
    dataAtualizacao: row.updated_at || row.created_at || new Date().toISOString(),
    dataEnvio: row.data_envio || row.assinatura_facial_data || row.created_at || undefined,
    deferidoPorNome: row.deferido_por_nome || undefined,
    deferidoPorEmail: row.deferido_por_email || undefined,
    deferidoEm: row.deferido_em || undefined,
    assinaturaFacial,
    membrosFamilia: (row.membros_familia || []).map((m: any) => ({
      nomeCompleto: m.nome_completo,
      dataNasc: m.data_nasc || '',
      parentesco: m.parentesco || '',
      profissao: m.profissao || '',
      renda: Number(m.renda || 0),
    })),
  };
}

function mapProtocoloFromDb(row: any): ProtocoloMensal {
  return {
    id: row.id,
    codigoHash: row.codigo_hash,
    alunoId: row.aluno_id,
    alunoNome: row.aluno_nome,
    alunoRg: row.aluno_rg,
    alunoCpf: row.aluno_cpf,
    alunoCurso: row.aluno_curso,
    alunoInstituicao: row.aluno_instituicao,
    alunoCidadeInstituicao: row.aluno_cidade_instituicao,
    alunoChavePix: row.aluno_chave_pix,
    mesReferencia: row.mes_referencia,
    tipoTransporte: row.tipo_transporte,
    status: row.status,
    dataEnvio: row.data_envio || row.created_at,
    dataJulgamento: row.data_julgamento || undefined,
    motivoPendencia: row.motivo_pendencia || undefined,
    faixaAplicada: row.faixa_aplicada,
    empresaTransporte: row.empresa_transporte,
    nfNumero: row.nf_numero,
    nfCnpj: row.nf_cnpj,
    nfChaveAcesso: row.nf_chave_acesso || undefined,
    nfQrCodeUrl: row.nf_qr_code_url || undefined,
    nfDataEmissao: row.nf_data_emissao,
    nfArquivoUrl: row.nf_arquivo_url,
    nfArquivoNome: row.nf_arquivo_nome,
    valorIndividualNf: row.valor_individual_nf ? Number(row.valor_individual_nf) : undefined,
    valorTotalComprovado: Number(row.valor_total_comprovado || 0),
    valorReembolsoEstimado: Number(row.valor_reembolso_estimado || 0),
    confiancaIa: row.confianca_ia || 'ALTA',
    declaracaoVeracidade: Boolean(row.declaracao_veracidade),
    cupons: (row.cupons_fiscais || []).map((c: any) => ({
      id: c.id,
      chaveAcesso: c.chave_acesso,
      qrCodeUrl: c.qr_code_url || undefined,
      empresaEmissora: c.empresa_emissora || undefined,
      dataEmissao: c.data_emissao || '',
      numero: c.numero,
      cnpjEmissor: c.cnpj_emissor,
      valor: Number(c.valor || 0),
      comprovanteFotoUrl: c.comprovante_foto_url,
      confianca: c.confianca || 'ALTA',
    })),
    historicoAuditoria: (row.auditoria_protocolos || []).map((a: any) => ({
      data: a.data,
      autor: a.autor,
      acao: a.acao,
      observacao: a.observacao || undefined,
    })),
  };
}

export async function carregarAlunosDb(): Promise<AlunoCadastro[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('alunos')
    .select('*, membros_familia(*)')
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('Erro ao carregar alunos do banco:', error.message);
    return null;
  }
  return (data || []).map(mapAlunoFromDb);
}

export async function carregarProtocolosDb(): Promise<ProtocoloMensal[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('protocolos_mensais')
    .select('*, cupons_fiscais(*), auditoria_protocolos(*)')
    .order('data_envio', { ascending: false });

  if (error) {
    console.warn('Erro ao carregar protocolos do banco:', error.message);
    return null;
  }
  return (data || []).map(mapProtocoloFromDb);
}

export async function salvarRecadastroDb(aluno: AlunoCadastro): Promise<DbActionResult> {
  if (!supabase) return { ok: true, id: aluno.id };

  const basePayload: Record<string, unknown> = {
    tipo_solicitacao: aluno.tipoSolicitacao,
    nome: aluno.nome,
    rg: aluno.rg,
    cpf: aluno.cpf,
    email: aluno.email,
    telefone: aluno.telefone,
    endereco: aluno.endereco,
    numero: aluno.numero,
    bairro: aluno.bairro,
    instituicao: aluno.instituicao,
    cidade_instituicao: aluno.cidadeInstituicao,
    curso: aluno.curso,
    banco: aluno.banco,
    agencia: aluno.agencia,
    conta: aluno.conta,
    chave_pix: aluno.chavePix,
    tipo_chave_pix: aluno.tipoChavePix,
    comprovante_residencia_url: aluno.comprovanteResidenciaUrl ?? null,
    comprovante_matricula_url: aluno.comprovanteMatriculaUrl ?? null,
    declaracao_custo_url: aluno.declaracaoCustoUrl ?? null,
    faixa_reembolso: aluno.faixaReembolso,
    status: aluno.status,
    motivo_pendencia: aluno.motivoPendencia ?? null,
  };

  const extendedPayload: Record<string, unknown> = {
    ...basePayload,
    ...(aluno.userId && isUuid(aluno.userId) ? { user_id: aluno.userId } : {}),
    ...(aluno.mesesFechados ? { meses_fechados: aluno.mesesFechados } : {}),
    ...(aluno.dataEnvio ? { data_envio: aluno.dataEnvio } : {}),
    ...(aluno.assinaturaFacial
      ? {
          assinatura_facial_foto: aluno.assinaturaFacial.fotoBase64,
          assinatura_facial_hash: aluno.assinaturaFacial.hashAssinatura,
          assinatura_facial_data: aluno.assinaturaFacial.dataHora,
          assinatura_facial_score: aluno.assinaturaFacial.scoreConfianca,
          assinatura_facial_motor: aluno.assinaturaFacial.motor,
          leu_lei_e_decreto: aluno.assinaturaFacial.leuLeiEDecreto,
        }
      : {}),
  };

  let { data, error } = await supabase
    .from('alunos')
    .upsert(extendedPayload, { onConflict: 'cpf' })
    .select('id')
    .single();

  // Fallback compatível caso as novas colunas ainda não tenham sido migradas no banco
  if (error && error.message.toLowerCase().includes('column')) {
    const retry = await supabase
      .from('alunos')
      .upsert(basePayload, { onConflict: 'cpf' })
      .select('id')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    console.warn('Erro ao salvar aluno no banco:', error?.message);
    return { ok: false, error: error?.message || 'Erro ao salvar cadastro no banco de dados.' };
  }

  if (aluno.membrosFamilia) {
    await supabase.from('membros_familia').delete().eq('aluno_id', data.id);
    const membrosValidos = aluno.membrosFamilia.filter((m) => m.nomeCompleto?.trim());
    if (membrosValidos.length > 0) {
      await supabase.from('membros_familia').insert(
        membrosValidos.map((m) => ({
          aluno_id: data.id,
          nome_completo: m.nomeCompleto,
          data_nasc: m.dataNasc,
          parentesco: m.parentesco,
          profissao: m.profissao,
          renda: m.renda,
        }))
      );
    }
  }

  return { ok: true, id: data.id };
}

export async function fecharMesAlunoDb(alunoId: string, mesesFechados: string[]): Promise<DbActionResult> {
  if (!supabase || !isUuid(alunoId)) return { ok: true };
  const { error } = await supabase
    .from('alunos')
    .update({ meses_fechados: mesesFechados })
    .eq('id', alunoId);

  if (error) {
    console.warn('Aviso ao persistir meses_fechados no banco:', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function julgarRecadastroDb(
  alunoId: string,
  status: StatusRecadastro,
  faixa?: FaixaReembolso,
  motivo?: string,
  deferidoPor?: { nome?: string; email?: string }
): Promise<DbActionResult> {
  if (!supabase || !isUuid(alunoId)) return { ok: true };

  const baseUpdate = {
    status,
    ...(faixa ? { faixa_reembolso: faixa } : {}),
    motivo_pendencia: status === 'PENDENTE_CORRECAO' || status === 'REPROVADO' ? motivo ?? null : null,
  };

  const extendedUpdate =
    status === 'APROVADO'
      ? {
          ...baseUpdate,
          deferido_por_nome: deferidoPor?.nome || null,
          deferido_por_email: deferidoPor?.email || null,
          deferido_em: new Date().toISOString(),
        }
      : {
          ...baseUpdate,
          deferido_por_nome: null,
          deferido_por_email: null,
          deferido_em: null,
        };

  let { error } = await supabase
    .from('alunos')
    .update(extendedUpdate)
    .eq('id', alunoId);

  if (error && error.message.toLowerCase().includes('column')) {
    const retry = await supabase
      .from('alunos')
      .update(baseUpdate)
      .eq('id', alunoId);
    error = retry.error;
  }

  if (error) {
    console.warn('Erro ao julgar recadastro no banco:', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function inserirProtocoloDb(protocolo: ProtocoloMensal): Promise<DbActionResult> {
  if (!supabase) return { ok: true, id: protocolo.id };

  if (!isUuid(protocolo.alunoId)) {
    return {
      ok: false,
      error: 'Cadastro do estudante ainda não sincronizado com o banco. Salve o recadastro primeiro.',
    };
  }

  const { data, error } = await supabase
    .from('protocolos_mensais')
    .insert({
      codigo_hash: protocolo.codigoHash,
      aluno_id: protocolo.alunoId,
      aluno_nome: protocolo.alunoNome,
      aluno_rg: protocolo.alunoRg,
      aluno_cpf: protocolo.alunoCpf,
      aluno_curso: protocolo.alunoCurso,
      aluno_instituicao: protocolo.alunoInstituicao,
      aluno_cidade_instituicao: protocolo.alunoCidadeInstituicao,
      aluno_chave_pix: protocolo.alunoChavePix,
      mes_referencia: protocolo.mesReferencia,
      tipo_transporte: protocolo.tipoTransporte,
      status: protocolo.status,
      faixa_aplicada: protocolo.faixaAplicada,
      empresa_transporte: protocolo.empresaTransporte,
      nf_numero: protocolo.nfNumero,
      nf_cnpj: protocolo.nfCnpj,
      nf_chave_acesso: protocolo.nfChaveAcesso ?? null,
      nf_qr_code_url: protocolo.nfQrCodeUrl ?? null,
      nf_data_emissao: protocolo.nfDataEmissao || null,
      nf_arquivo_url: protocolo.nfArquivoUrl,
      nf_arquivo_nome: protocolo.nfArquivoNome,
      valor_individual_nf: protocolo.valorIndividualNf ?? null,
      valor_total_comprovado: protocolo.valorTotalComprovado,
      valor_reembolso_estimado: protocolo.valorReembolsoEstimado,
      confianca_ia: protocolo.confiancaIa,
      declaracao_veracidade: protocolo.declaracaoVeracidade,
    })
    .select('id')
    .single();

  if (error || !data) {
    console.warn('Erro ao inserir protocolo no banco:', error?.message);
    return { ok: false, error: error?.message || 'Erro ao salvar protocolo no banco de dados.' };
  }

  if (protocolo.cupons && protocolo.cupons.length > 0) {
    const { error: cupomErr } = await supabase.from('cupons_fiscais').insert(
      protocolo.cupons.map((c) => ({
        protocolo_id: data.id,
        chave_acesso: c.chaveAcesso,
        qr_code_url: c.qrCodeUrl ?? null,
        empresa_emissora: c.empresaEmissora ?? null,
        data_emissao: c.dataEmissao || null,
        numero: c.numero,
        cnpj_emissor: c.cnpjEmissor,
        valor: c.valor,
        comprovante_foto_url: c.comprovanteFotoUrl,
        confianca: c.confianca,
      }))
    );

    if (cupomErr) {
      console.warn('Erro ao inserir cupons fiscais:', cupomErr.message);
      return { ok: false, id: data.id, error: cupomErr.message };
    }
  }

  if (protocolo.historicoAuditoria.length > 0) {
    await supabase.from('auditoria_protocolos').insert(
      protocolo.historicoAuditoria.map((h) => ({
        protocolo_id: data.id,
        data: h.data,
        autor: h.autor,
        acao: h.acao,
        observacao: h.observacao ?? null,
      }))
    );
  }

  return { ok: true, id: data.id };
}

export async function julgarProtocoloDb(
  protocoloId: string,
  status: StatusProtocolo,
  acaoTxt: string,
  motivo?: string,
  autor = 'Secretaria de Transporte Escolar (Auditor)'
): Promise<DbActionResult> {
  if (!supabase || !isUuid(protocoloId)) return { ok: true };

  const { error } = await supabase
    .from('protocolos_mensais')
    .update({
      status,
      motivo_pendencia: status === 'PENDENTE_CORRECAO' || status === 'REPROVADO' ? motivo ?? null : null,
      data_julgamento: new Date().toISOString(),
    })
    .eq('id', protocoloId);

  if (error) {
    console.warn('Erro ao julgar protocolo no banco:', error.message);
    return { ok: false, error: error.message };
  }

  await supabase.from('auditoria_protocolos').insert({
    protocolo_id: protocoloId,
    autor,
    acao: acaoTxt,
    observacao: motivo ?? null,
  });

  return { ok: true };
}

export async function carregarEmpresasDb(): Promise<EmpresaTransporte[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('empresas_transporte')
    .select('*')
    .order('razao_social', { ascending: true });

  if (error) {
    console.warn('Erro ao carregar empresas transportadoras:', error.message);
    return null;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    razaoSocial: row.razao_social,
    cnpj: row.cnpj,
    registroArtesp: row.registro_artesp || undefined,
    validadeCrc: row.validade_crc || undefined,
    status: row.status || 'REGULAR',
    observacao: row.observacao || undefined,
  }));
}

export async function salvarEmpresaDb(empresa: Omit<EmpresaTransporte, 'id'> & { id?: string }): Promise<DbActionResult> {
  if (!supabase) return { ok: true, id: empresa.id || 'emp-' + Date.now() };

  const payload = {
    razao_social: empresa.razaoSocial,
    cnpj: empresa.cnpj,
    registro_artesp: empresa.registroArtesp ?? null,
    validade_crc: empresa.validadeCrc ?? null,
    status: empresa.status,
    observacao: empresa.observacao ?? null,
  };

  const { data, error } = await supabase
    .from('empresas_transporte')
    .upsert(payload, { onConflict: 'cnpj' })
    .select('id')
    .single();

  if (error || !data) {
    console.warn('Erro ao salvar empresa transportadora:', error?.message);
    return { ok: false, error: error?.message || 'Erro ao salvar empresa no banco.' };
  }
  return { ok: true, id: data.id };
}

export async function removerEmpresaDb(id: string): Promise<DbActionResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('empresas_transporte').delete().eq('id', id);
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function carregarConfigPrazosDb(): Promise<ConfiguracaoPrazos | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('configuracoes_sistema')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  if (error || !data) return null;

  return {
    recadastroAtivo: Boolean(data.recadastro_ativo),
    recadastroInicio: data.recadastro_inicio,
    recadastroFim: data.recadastro_fim,
    prestacaoAtiva: Boolean(data.prestacao_ativa),
    prestacaoDiaInicio: Number(data.prestacao_dia_inicio ?? 1),
    prestacaoDiaLimite: Number(data.prestacao_dia_limite ?? 30),
    janelasMensais:
      data.janelas_mensais && typeof data.janelas_mensais === 'object'
        ? data.janelas_mensais
        : {},
    mensagemBloqueioRecadastro: data.mensagem_bloqueio_recadastro || undefined,
    mensagemBloqueioPrestacao: data.mensagem_bloqueio_prestacao || undefined,
    atualizadoEm: data.updated_at || undefined,
  };
}

export async function salvarConfigPrazosDb(config: ConfiguracaoPrazos): Promise<DbActionResult> {
  if (!supabase) return { ok: true };

  const basePayload = {
    id: 1,
    recadastro_ativo: config.recadastroAtivo,
    recadastro_inicio: config.recadastroInicio,
    recadastro_fim: config.recadastroFim,
    prestacao_ativa: config.prestacaoAtiva,
    prestacao_dia_inicio: config.prestacaoDiaInicio,
    prestacao_dia_limite: config.prestacaoDiaLimite,
    mensagem_bloqueio_recadastro: config.mensagemBloqueioRecadastro ?? null,
    mensagem_bloqueio_prestacao: config.mensagemBloqueioPrestacao ?? null,
  };

  let { error } = await supabase.from('configuracoes_sistema').upsert({
    ...basePayload,
    janelas_mensais: config.janelasMensais ?? {},
  });

  // Fallback compatível caso a coluna janelas_mensais ainda não tenha sido adicionada no Supabase remoto
  if (error && error.message.toLowerCase().includes('janelas_mensais')) {
    const retry = await supabase.from('configuracoes_sistema').upsert(basePayload);
    error = retry.error;
  }

  if (error) {
    console.warn('Erro ao salvar configurações de prazos:', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

function mapAuditoriaFromDb(row: any): RegistroAuditoriaSistema {
  return {
    id: row.id,
    dataHora: row.data_hora || new Date().toISOString(),
    usuarioId: row.usuario_id || undefined,
    usuarioNome: row.usuario_nome || 'Usuário SEMEC',
    usuarioEmail: row.usuario_email || '',
    usuarioPerfil: row.usuario_perfil || 'ADMIN',
    modulo: row.modulo,
    acao: row.acao,
    alvo: row.alvo,
    detalhes: row.detalhes || undefined,
  };
}

export async function carregarAuditoriaSistemaDb(): Promise<RegistroAuditoriaSistema[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('auditoria_sistema')
    .select('*')
    .order('data_hora', { ascending: false })
    .limit(500);

  if (error) {
    console.warn('Erro ao carregar auditoria do sistema:', error.message);
    return null;
  }
  return (data || []).map(mapAuditoriaFromDb);
}

export async function registrarAuditoriaSistemaDb(
  registro: Omit<RegistroAuditoriaSistema, 'id'>
): Promise<DbActionResult> {
  if (!supabase) return { ok: true };
  const { data, error } = await supabase
    .from('auditoria_sistema')
    .insert({
      data_hora: registro.dataHora,
      usuario_id: registro.usuarioId && isUuid(registro.usuarioId) ? registro.usuarioId : null,
      usuario_nome: registro.usuarioNome,
      usuario_email: registro.usuarioEmail,
      usuario_perfil: registro.usuarioPerfil,
      modulo: registro.modulo,
      acao: registro.acao,
      alvo: registro.alvo,
      detalhes: registro.detalhes ?? null,
    })
    .select('id')
    .single();

  if (error) {
    console.warn('Erro ao registrar auditoria do sistema:', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true, id: data?.id };
}

export interface ListagemUsuariosAdminResult {
  usuarios: UsuarioCadastradoAdmin[];
  rpcDisponivel: boolean;
  error?: string;
}

function mapUsuarioAdmin(row: any): UsuarioCadastradoAdmin {
  return {
    id: row.id,
    email: row.email || '',
    nome: row.nome || row.email || 'Usuário',
    cpf: row.cpf || undefined,
    role: (row.role || 'ALUNO') as 'ALUNO' | 'ADMIN' | 'DEV',
    fotoFacialBase64: row.foto_facial_base64 || undefined,
    createdAt: row.created_at || undefined,
    lastSignInAt: row.last_sign_in_at || undefined,
    emailConfirmedAt: row.email_confirmed_at || undefined,
  };
}

export async function carregarUsuariosCadastradosDb(): Promise<ListagemUsuariosAdminResult> {
  if (!supabase) {
    return {
      usuarios: [],
      rpcDisponivel: false,
      error: 'Supabase não configurado neste ambiente.',
    };
  }

  const { data, error } = await supabase.rpc('admin_listar_usuarios');
  if (!error && Array.isArray(data)) {
    return {
      usuarios: data.map(mapUsuarioAdmin),
      rpcDisponivel: true,
    };
  }

  const msg = error?.message || '';
  const funcaoAusente =
    error?.code === 'PGRST202' ||
    error?.code === '42883' ||
    msg.toLowerCase().includes('admin_listar_usuarios') ||
    msg.toLowerCase().includes('does not exist');

  if (funcaoAusente) {
    const { data: perfis, error: perfisErr } = await supabase
      .from('perfis_usuarios')
      .select('id, email, nome, cpf, role, foto_facial_base64, created_at')
      .order('created_at', { ascending: false });

    if (perfisErr) {
      return { usuarios: [], rpcDisponivel: false, error: perfisErr.message };
    }
    return {
      usuarios: (perfis || []).map(mapUsuarioAdmin),
      rpcDisponivel: false,
      error:
        'Execute o arquivo supabase/migrations_admin_usuarios.sql no SQL Editor do Supabase para listar todos os usuários e habilitar a troca de e-mail e senha.',
    };
  }

  return {
    usuarios: [],
    rpcDisponivel: false,
    error: msg || 'Não foi possível carregar os usuários cadastrados.',
  };
}

export async function atualizarCredenciaisUsuarioAdminDb(params: {
  targetUserId: string;
  novoEmail?: string;
  novaSenha?: string;
  motivo: string;
}): Promise<{
  ok: boolean;
  auditoriaId?: string;
  emailAlterado?: boolean;
  senhaAlterada?: boolean;
  emailAtual?: string;
  error?: string;
}> {
  if (!supabase) {
    return {
      ok: false,
      error: 'Operação indisponível sem conexão ativa com o Supabase.',
    };
  }

  const { data, error } = await supabase.rpc('admin_atualizar_credenciais_usuario', {
    p_target_user_id: params.targetUserId,
    p_novo_email: params.novoEmail?.trim() || null,
    p_nova_senha: params.novaSenha || null,
    p_motivo: params.motivo.trim(),
  });

  if (error) {
    const msg = error.message || '';
    if (
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      msg.toLowerCase().includes('admin_atualizar_credenciais_usuario')
    ) {
      return {
        ok: false,
        error:
          'Função RPC não encontrada no banco. Execute o script supabase/migrations_admin_usuarios.sql no SQL Editor do Supabase.',
      };
    }
    return { ok: false, error: msg || 'Erro ao atualizar credenciais do usuário.' };
  }

  return {
    ok: true,
    auditoriaId: data?.auditoria_id,
    emailAlterado: Boolean(data?.email_alterado),
    senhaAlterada: Boolean(data?.senha_alterada),
    emailAtual: data?.email_atual,
  };
}

export async function confirmarEmailUsuarioAdminDb(
  targetUserId: string,
  motivo = 'Confirmação administrativa de e-mail pela SEMEC'
): Promise<{
  ok: boolean;
  emailConfirmedAt?: string;
  error?: string;
}> {
  if (!supabase) {
    return {
      ok: false,
      error: 'Operação indisponível sem conexão ativa com o Supabase.',
    };
  }

  const { data, error } = await supabase.rpc('admin_confirmar_email_usuario', {
    p_target_user_id: targetUserId,
    p_motivo: motivo.trim() || 'Confirmação administrativa de e-mail pela SEMEC',
  });

  if (error) {
    const msg = error.message || '';
    if (
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      msg.toLowerCase().includes('admin_confirmar_email_usuario')
    ) {
      return {
        ok: false,
        error:
          'Função RPC não encontrada no banco. Execute o script supabase/migrations_confirmacao_email.sql no SQL Editor do Supabase.',
      };
    }
    return { ok: false, error: msg || 'Erro ao confirmar o e-mail do usuário.' };
  }

  return {
    ok: true,
    emailConfirmedAt: data?.email_confirmed_at || new Date().toISOString(),
  };
}

export async function criarUsuarioAdminDb(params: {
  nome: string;
  email: string;
  senha: string;
  cpf?: string;
  role: 'ALUNO' | 'ADMIN' | 'DEV';
  motivo: string;
}): Promise<{
  ok: boolean;
  id?: string;
  email?: string;
  error?: string;
}> {
  if (!supabase) {
    return {
      ok: false,
      error: 'Operação indisponível sem conexão ativa com o Supabase.',
    };
  }

  const { data, error } = await supabase.rpc('admin_criar_usuario', {
    p_email: params.email.trim().toLowerCase(),
    p_senha: params.senha,
    p_nome: params.nome.trim(),
    p_cpf: params.cpf?.trim() || null,
    p_role: params.role,
    p_motivo: params.motivo.trim(),
  });

  if (error) {
    const msg = error.message || '';
    if (
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      msg.toLowerCase().includes('admin_criar_usuario')
    ) {
      return {
        ok: false,
        error:
          'Função RPC não encontrada no banco. Execute o script supabase/migrations_gerenciar_usuarios_crud.sql no SQL Editor do Supabase.',
      };
    }
    return { ok: false, error: msg || 'Erro ao criar usuário no servidor.' };
  }

  return {
    ok: true,
    id: data?.id,
    email: data?.email,
  };
}

export async function removerUsuarioAdminDb(
  targetUserId: string,
  motivo: string
): Promise<{
  ok: boolean;
  removedEmail?: string;
  error?: string;
}> {
  if (!supabase) {
    return {
      ok: false,
      error: 'Operação indisponível sem conexão ativa com o Supabase.',
    };
  }

  const { data, error } = await supabase.rpc('admin_remover_usuario', {
    p_target_user_id: targetUserId,
    p_motivo: motivo.trim(),
  });

  if (error) {
    const msg = error.message || '';
    if (
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      msg.toLowerCase().includes('admin_remover_usuario')
    ) {
      return {
        ok: false,
        error:
          'Função RPC não encontrada no banco. Execute o script supabase/migrations_gerenciar_usuarios_crud.sql no SQL Editor do Supabase.',
      };
    }
    return { ok: false, error: msg || 'Erro ao remover usuário no servidor.' };
  }

  return {
    ok: true,
    removedEmail: data?.removed_email,
  };
}
