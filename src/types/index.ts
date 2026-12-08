export type FaixaReembolso = '75%' | '100%';

export type TipoSolicitacao = 'CADASTRO' | 'RECADASTRO';

export type StatusRecadastro =
  | 'EM_ANALISE'
  | 'APROVADO'
  | 'PENDENTE_CORRECAO'
  | 'REPROVADO';

export type StatusProtocolo =
  | 'PENDENTE_ANALISE'
  | 'APROVADO_PAGAMENTO'
  | 'PENDENTE_CORRECAO'
  | 'REPROVADO';

export type TipoTransporte = 'FRETADO' | 'LINHA_CIRCULAR';

export type StatusEmpresaTransporte = 'REGULAR' | 'SUSPENSA' | 'VENCIDA';

export interface EmpresaTransporte {
  id: string;
  razaoSocial: string;
  cnpj: string;
  registroArtesp?: string;
  validadeCrc?: string; // YYYY-MM-DD
  status: StatusEmpresaTransporte;
  observacao?: string;
}

export interface JanelaMensalConfig {
  ativo: boolean;
  dataInicio: string; // YYYY-MM-DD
  dataFim: string; // YYYY-MM-DD
}

export interface ConfiguracaoPrazos {
  recadastroAtivo: boolean;
  recadastroInicio: string; // YYYY-MM-DD
  recadastroFim: string; // YYYY-MM-DD
  prestacaoAtiva: boolean;
  prestacaoDiaInicio: number; // 1..31
  prestacaoDiaLimite: number; // 1..31 (Art. 4º Lei 5.103/2017: até dia 30)
  janelasMensais?: Record<string, JanelaMensalConfig>;
  mensagemBloqueioRecadastro?: string;
  mensagemBloqueioPrestacao?: string;
  atualizadoEm?: string;
}

export type ModuloAuditoria =
  | 'PRAZOS'
  | 'RECADASTRO'
  | 'PRESTACAO'
  | 'EMPRESAS'
  | 'USUARIOS';

export interface UsuarioCadastradoAdmin {
  id: string;
  email: string;
  nome: string;
  cpf?: string;
  role: 'ALUNO' | 'ADMIN' | 'DEV';
  fotoFacialBase64?: string;
  createdAt?: string;
  lastSignInAt?: string;
  emailConfirmedAt?: string;
}

export interface RegistroAuditoriaSistema {
  id: string;
  dataHora: string;
  usuarioId?: string;
  usuarioNome: string;
  usuarioEmail: string;
  usuarioPerfil: string;
  modulo: ModuloAuditoria;
  acao: string;
  alvo: string;
  detalhes?: string;
}

export interface MembroFamiliar {
  nomeCompleto: string;
  dataNasc: string;
  parentesco: string;
  profissao: string;
  renda: number;
}

export interface AlunoCadastro {
  id: string;
  userId?: string;
  tipoSolicitacao: TipoSolicitacao;
  nome: string;
  rg: string;
  cpf: string;
  email: string;
  telefone: string;
  cep?: string;
  endereco: string;
  numero: string;
  bairro: string;
  instituicao: string;
  cidadeInstituicao: string;
  curso: string;
  banco: string;
  agencia: string;
  conta: string;
  chavePix: string;
  tipoChavePix: 'CPF' | 'EMAIL' | 'TELEFONE' | 'ALEATORIA';
  membrosFamilia?: MembroFamiliar[];
  comprovanteResidenciaUrl?: string;
  comprovanteMatriculaUrl?: string;
  declaracaoCustoUrl?: string;
  mesesFechados?: string[];
  faixaReembolso: FaixaReembolso;
  status: StatusRecadastro;
  motivoPendencia?: string;
  dataAtualizacao: string;
  dataEnvio?: string;
  deferidoPorNome?: string;
  deferidoPorEmail?: string;
  deferidoEm?: string;
  assinaturaFacial?: {
    fotoBase64: string;
    hashAssinatura: string;
    dataHora: string;
    scoreConfianca: number;
    motor: 'UNIFACE_API' | 'BIOMETRIA_NAVEGADOR';
    leuLeiEDecreto: boolean;
    provaVidaValidada?: boolean;
    desafiosConcluidos?: string[];
    scoreProvaVida?: number;
  };
}

export interface DocumentoExtraidoGemini {
  tipo_documento: 'NF' | 'CUPOM_FISCAL' | 'BPE';
  empresa_emissora?: string;
  cnpj_emissor: string;
  numero_documento: string;
  chave_acesso_44_digitos: string | null;
  qr_code_url?: string | null;
  data_emissao: string;
  valor_total: number;
  confianca_leitura: 'ALTA' | 'MEDIA' | 'BAIXA';
  origem_leitura?: 'GEMINI_REAL' | 'OCR_LOCAL_REAL' | 'SIMULADO_SEM_CHAVE';
}

export interface CupomFiscalItem {
  id: string;
  chaveAcesso: string;
  qrCodeUrl?: string;
  empresaEmissora?: string;
  dataEmissao: string;
  numero: string;
  cnpjEmissor: string;
  valor: number;
  comprovanteFotoUrl?: string;
  comprovanteNome?: string;
  confianca?: 'ALTA' | 'MEDIA' | 'BAIXA';
}

export interface ProtocoloMensal {
  id: string;
  codigoHash: string;
  alunoId: string;
  alunoNome: string;
  alunoRg?: string;
  alunoCpf: string;
  alunoCurso?: string;
  alunoInstituicao?: string;
  alunoCidadeInstituicao?: string;
  alunoChavePix: string;
  mesReferencia: string; // Ex: '2026-11'
  tipoTransporte: TipoTransporte;
  status: StatusProtocolo;
  dataEnvio: string;
  dataJulgamento?: string;
  motivoPendencia?: string;
  faixaAplicada: FaixaReembolso;

  // Para Fretado (Anexo IV)
  empresaTransporte?: string;
  nfNumero?: string;
  nfCnpj?: string;
  nfChaveAcesso?: string;
  nfQrCodeUrl?: string;
  nfDataEmissao?: string;
  nfArquivoUrl?: string;
  nfArquivoNome?: string;
  valorIndividualNf?: number;

  // Para Cupons
  cupons?: CupomFiscalItem[];

  valorTotalComprovado: number;
  valorReembolsoEstimado: number;
  confiancaIa?: 'ALTA' | 'MEDIA' | 'BAIXA';
  declaracaoVeracidade: boolean;
  historicoAuditoria: {
    data: string;
    autor: string;
    acao: string;
    observacao?: string;
  }[];
}
