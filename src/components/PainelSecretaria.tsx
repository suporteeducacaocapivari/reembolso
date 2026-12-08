import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  Layout,
  Menu,
  Card,
  Statistic,
  Table,
  Tag,
  Button,
  Drawer,
  Radio,
  Input,
  Select,
  message,
  Typography,
  Space,
  Divider,
  Timeline,
  Image,
  Collapse,
  Alert,
  Modal,
  Form,
  DatePicker,
  Popconfirm,
  Switch,
  InputNumber,
  Tooltip,
  Descriptions,
} from 'antd';
import {
  DashboardOutlined,
  SolutionOutlined,
  AuditOutlined,
  FileExcelOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  CloseCircleOutlined,
  EyeOutlined,
  UsergroupAddOutlined,
  FilePdfOutlined,
  SafetyCertificateOutlined,
  ExportOutlined,
  SearchOutlined,
  CarOutlined,
  PlusOutlined,
  DeleteOutlined,
  EditOutlined,
  CalendarOutlined,
  SaveOutlined,
  WhatsAppOutlined,
  HistoryOutlined,
  TeamOutlined,
  UnlockOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useApp } from '../context/AppContext';
import { GestaoUsuariosSecretaria } from './GestaoUsuariosSecretaria';
import { gerarPdfRequerimento, gerarPdfAnexoIV } from '../services/pdfService';
import { gerarUrlConsultaSefaz } from '../services/qrFiscalParser';
import {
  formatarMesReferencia,
  formatarCnpj,
  TETO_RENDA_FAIXA_100,
  avaliarJanelaRecadastro,
  avaliarJanelaPrestacao,
  gerarLinkWhatsApp,
} from '../utils/validators';
import type {
  AlunoCadastro,
  ProtocoloMensal,
  FaixaReembolso,
  StatusRecadastro,
  StatusProtocolo,
  EmpresaTransporte,
  StatusEmpresaTransporte,
  JanelaMensalConfig,
  ModuloAuditoria,
  RegistroAuditoriaSistema,
} from '../types';

type MenuSecretaria =
  | 'dashboard'
  | 'recadastros'
  | 'validacao'
  | 'financeiro'
  | 'empresas'
  | 'prazos'
  | 'usuarios'
  | 'auditoria';

const HASH_PARA_MENU: Record<string, MenuSecretaria> = {
  '#/secretaria/painel': 'dashboard',
  '#/secretaria/recadastros': 'recadastros',
  '#/secretaria/prestacoes': 'validacao',
  '#/secretaria/remessa': 'financeiro',
  '#/secretaria/empresas': 'empresas',
  '#/secretaria/prazos': 'prazos',
  '#/secretaria/usuarios': 'usuarios',
  '#/secretaria/auditoria': 'auditoria',
};

const MENU_PARA_HASH: Record<MenuSecretaria, string> = {
  dashboard: '#/secretaria/painel',
  recadastros: '#/secretaria/recadastros',
  validacao: '#/secretaria/prestacoes',
  financeiro: '#/secretaria/remessa',
  empresas: '#/secretaria/empresas',
  prazos: '#/secretaria/prazos',
  usuarios: '#/secretaria/usuarios',
  auditoria: '#/secretaria/auditoria',
};

const TITULO_MENU: Record<MenuSecretaria, string> = {
  dashboard: 'Painel Geral',
  recadastros: 'Cadastros / Recadastros',
  validacao: 'Prestações Mensais',
  financeiro: 'Remessa Bancária',
  empresas: 'Empresas (ARTESP)',
  prazos: 'Calendário & Prazos',
  usuarios: 'Gerenciar Usuários',
  auditoria: 'Auditoria',
};

const { Content, Sider } = Layout;
const { Title, Text } = Typography;
const { TextArea } = Input;

export const PainelSecretaria: React.FC = () => {
  const {
    todosAlunos,
    protocolos,
    empresasTransporte,
    configPrazos,
    auditoriaSistema,
    atualizarConfigPrazos,
    salvarEmpresaTransporte,
    removerEmpresaTransporte,
    julgarRecadastro,
    julgarProtocolo,
  } = useApp();
  const [menuSelecionado, setMenuSelecionado] = useState<MenuSecretaria>(() => {
    const h = window.location.hash.split('?')[0];
    return HASH_PARA_MENU[h] || 'dashboard';
  });

  const [modalEmpresaOpen, setModalEmpresaOpen] = useState(false);
  const [empresaEditando, setEmpresaEditando] = useState<EmpresaTransporte | null>(null);
  const [salvandoEmpresa, setSalvandoEmpresa] = useState(false);
  const [formEmpresa] = Form.useForm();
  const [salvandoPrazos, setSalvandoPrazos] = useState(false);
  const [formPrazos] = Form.useForm();
  const [anoPrazos, setAnoPrazos] = useState<number>(() => dayjs().year());
  const [janelasMensaisEdit, setJanelasMensaisEdit] = useState<Record<string, JanelaMensalConfig>>(
    () => configPrazos.janelasMensais || {}
  );

  const [drawerRecadastroOpen, setDrawerRecadastroOpen] = useState(false);
  const [alunoEmAnalise, setAlunoEmAnalise] = useState<AlunoCadastro | null>(null);
  const [faixaDefinida, setFaixaDefinida] = useState<FaixaReembolso>('75%');
  const [justificativaRecadastro, setJustificativaRecadastro] = useState('');

  const [alunoParaReabrir, setAlunoParaReabrir] = useState<AlunoCadastro | null>(null);
  const [motivoReabertura, setMotivoReabertura] = useState('');
  const [reabrindoCadastro, setReabrindoCadastro] = useState(false);

  const [siderCollapsed, setSiderCollapsed] = useState(false);

  const [drawerProtocoloOpen, setDrawerProtocoloOpen] = useState(false);
  const [protocoloEmAnalise, setProtocoloEmAnalise] = useState<ProtocoloMensal | null>(null);
  const [justificativaProtocolo, setJustificativaProtocolo] = useState('');
  const [salvandoParecer, setSalvandoParecer] = useState(false);

  // Filtros e buscas
  const [filtroStatusRecadastro, setFiltroStatusRecadastro] = useState<string>('TODOS');
  const [buscaRecadastro, setBuscaRecadastro] = useState('');

  const [filtroStatusProtocolo, setFiltroStatusProtocolo] = useState<string>('TODOS');
  const [filtroMesProtocolo, setFiltroMesProtocolo] = useState<string>('TODOS');
  const [buscaProtocolo, setBuscaProtocolo] = useState('');

  const [filtroMesFinanceiro, setFiltroMesFinanceiro] = useState<string>('TODOS');
  const [filtroModuloAuditoria, setFiltroModuloAuditoria] = useState<'TODOS' | ModuloAuditoria>('TODOS');
  const [buscaAuditoria, setBuscaAuditoria] = useState('');

  const auditoriaFiltrada = useMemo(() => {
    const q = buscaAuditoria.trim().toLowerCase();
    return auditoriaSistema.filter((r) => {
      const okModulo = filtroModuloAuditoria === 'TODOS' || r.modulo === filtroModuloAuditoria;
      const okBusca =
        !q ||
        r.usuarioNome.toLowerCase().includes(q) ||
        r.usuarioEmail.toLowerCase().includes(q) ||
        r.acao.toLowerCase().includes(q) ||
        r.alvo.toLowerCase().includes(q) ||
        (r.detalhes || '').toLowerCase().includes(q);
      return okModulo && okBusca;
    });
  }, [auditoriaSistema, filtroModuloAuditoria, buscaAuditoria]);

  const navegarParaMenu = useCallback(
    (k: MenuSecretaria) => {
      setMenuSelecionado(k);
      const esperado = MENU_PARA_HASH[k];
      if (window.location.hash !== esperado) {
        window.location.hash = esperado;
      }
      if (k === 'prazos') {
        setJanelasMensaisEdit(configPrazos.janelasMensais || {});
        formPrazos.setFieldsValue({
          recadastroAtivo: configPrazos.recadastroAtivo,
          recadastroInicio: dayjs(configPrazos.recadastroInicio),
          recadastroFim: dayjs(configPrazos.recadastroFim),
          prestacaoAtiva: configPrazos.prestacaoAtiva,
          prestacaoDiaInicio: configPrazos.prestacaoDiaInicio,
          prestacaoDiaLimite: configPrazos.prestacaoDiaLimite,
          mensagemBloqueioRecadastro: configPrazos.mensagemBloqueioRecadastro || '',
          mensagemBloqueioPrestacao: configPrazos.mensagemBloqueioPrestacao || '',
        });
      }
    },
    [configPrazos, formPrazos]
  );

  useEffect(() => {
    const hashAtual = window.location.hash;
    const ehHashAuth =
      hashAtual.includes('access_token=') ||
      hashAtual.includes('type=recovery') ||
      hashAtual.includes('error_code=');
    if (!ehHashAuth) {
      const esperado = MENU_PARA_HASH[menuSelecionado];
      if (window.location.hash !== esperado) {
        window.history.replaceState(null, '', esperado);
      }
    }
  }, [menuSelecionado]);

  useEffect(() => {
    const onHashChange = () => {
      const h = window.location.hash.split('?')[0];
      const destino = HASH_PARA_MENU[h];
      if (destino) {
        setMenuSelecionado(destino);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const mesesDisponiveis = useMemo(() => {
    const set = new Set<string>();
    protocolos.forEach((p) => {
      if (p.mesReferencia) set.add(p.mesReferencia);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [protocolos]);

  // Métricas
  const alunosAtivos = todosAlunos.filter((a) => a.status === 'APROVADO');
  const alunos75 = alunosAtivos.filter((a) => a.faixaReembolso === '75%').length;
  const alunos100 = alunosAtivos.filter((a) => a.faixaReembolso === '100%').length;
  const recadastrosPendentes = todosAlunos.filter((a) => a.status === 'EM_ANALISE').length;
  const protocolosPendentes = protocolos.filter((p) => p.status === 'PENDENTE_ANALISE').length;

  const protocolosFinanceiroFiltrados = useMemo(
    () =>
      protocolos.filter(
        (p) =>
          p.status === 'APROVADO_PAGAMENTO' &&
          (filtroMesFinanceiro === 'TODOS' || p.mesReferencia === filtroMesFinanceiro)
      ),
    [protocolos, filtroMesFinanceiro]
  );

  const totalReembolsoAprovadoMes = protocolosFinanceiroFiltrados.reduce(
    (acc, p) => acc + p.valorReembolsoEstimado,
    0
  );

  const totalReembolsoPendenteMes = protocolos
    .filter(
      (p) =>
        p.status === 'PENDENTE_ANALISE' &&
        (filtroMesFinanceiro === 'TODOS' || p.mesReferencia === filtroMesFinanceiro)
    )
    .reduce((acc, p) => acc + p.valorReembolsoEstimado, 0);

  const alunosFiltrados = useMemo(() => {
    const q = buscaRecadastro.trim().toLowerCase();
    return todosAlunos.filter((a) => {
      if (filtroStatusRecadastro !== 'TODOS' && a.status !== filtroStatusRecadastro) return false;
      if (!q) return true;
      return (
        a.nome.toLowerCase().includes(q) ||
        a.cpf.toLowerCase().includes(q) ||
        a.instituicao.toLowerCase().includes(q) ||
        a.curso.toLowerCase().includes(q)
      );
    });
  }, [todosAlunos, filtroStatusRecadastro, buscaRecadastro]);

  const protocolosFiltrados = useMemo(() => {
    const q = buscaProtocolo.trim().toLowerCase();
    return protocolos.filter((p) => {
      if (filtroStatusProtocolo !== 'TODOS' && p.status !== filtroStatusProtocolo) return false;
      if (filtroMesProtocolo !== 'TODOS' && p.mesReferencia !== filtroMesProtocolo) return false;
      if (!q) return true;
      return (
        p.alunoNome.toLowerCase().includes(q) ||
        p.alunoCpf.toLowerCase().includes(q) ||
        p.codigoHash.toLowerCase().includes(q)
      );
    });
  }, [protocolos, filtroStatusProtocolo, filtroMesProtocolo, buscaProtocolo]);

  const abrirAnaliseRecadastro = (aluno: AlunoCadastro) => {
    setAlunoEmAnalise(aluno);
    setFaixaDefinida(aluno.faixaReembolso || '75%');
    setJustificativaRecadastro(aluno.motivoPendencia || '');
    setDrawerRecadastroOpen(true);
  };

  const handleSalvarRecadastro = async (status: StatusRecadastro) => {
    if (!alunoEmAnalise) return;
    if ((status === 'PENDENTE_CORRECAO' || status === 'REPROVADO') && !justificativaRecadastro.trim()) {
      message.error(
        'Informe a justificativa técnica para devolução ou indeferimento (exigido pelo Art. 4º §1º do Decreto nº 6.892/2019).'
      );
      return;
    }

    setSalvandoParecer(true);
    try {
      const res = await julgarRecadastro(
        alunoEmAnalise.id,
        status,
        faixaDefinida,
        justificativaRecadastro.trim() || undefined
      );
      if (!res.ok) {
        message.error(res.error || 'Erro ao salvar parecer no servidor.');
        return;
      }
      message.success(`Requerimento de ${alunoEmAnalise.nome} avaliado como ${status}.`);
      setDrawerRecadastroOpen(false);
    } finally {
      setSalvandoParecer(false);
    }
  };

  const abrirModalReabertura = (aluno: AlunoCadastro) => {
    setAlunoParaReabrir(aluno);
    setMotivoReabertura(
      aluno.status === 'REPROVADO'
        ? 'Reaberto pela SEMEC para correção e reenvio dentro do prazo.'
        : 'Reaberto pela SEMEC para atualização de dados/documentos após deferimento.'
    );
  };

  const handleConfirmarReabertura = async () => {
    if (!alunoParaReabrir) return;
    if (motivoReabertura.trim().length < 5) {
      message.error('Informe o motivo da reabertura (mínimo 5 caracteres) para registro na auditoria.');
      return;
    }

    setReabrindoCadastro(true);
    try {
      const res = await julgarRecadastro(
        alunoParaReabrir.id,
        'PENDENTE_CORRECAO',
        alunoParaReabrir.faixaReembolso,
        motivoReabertura.trim()
      );
      if (!res.ok) {
        message.error(res.error || 'Não foi possível reabrir o cadastro para edição.');
        return;
      }
      message.success(
        `Cadastro/recadastro de ${alunoParaReabrir.nome} reaberto para edição e reenvio pelo estudante!`
      );
      setAlunoParaReabrir(null);
      setMotivoReabertura('');
      setDrawerRecadastroOpen(false);
    } finally {
      setReabrindoCadastro(false);
    }
  };

  const abrirAnaliseProtocolo = (protocolo: ProtocoloMensal) => {
    setProtocoloEmAnalise(protocolo);
    setJustificativaProtocolo(protocolo.motivoPendencia || '');
    setDrawerProtocoloOpen(true);
  };

  const handleSalvarProtocolo = async (status: StatusProtocolo) => {
    if (!protocoloEmAnalise) return;
    if ((status === 'PENDENTE_CORRECAO' || status === 'REPROVADO') && !justificativaProtocolo.trim()) {
      message.error('Preencha o motivo técnico antes de devolver com pendência ou indeferir.');
      return;
    }

    setSalvandoParecer(true);
    try {
      const res = await julgarProtocolo(
        protocoloEmAnalise.id,
        status,
        justificativaProtocolo.trim() || undefined
      );
      if (!res.ok) {
        message.error(res.error || 'Erro ao salvar parecer do protocolo.');
        return;
      }
      message.success(`Protocolo ${protocoloEmAnalise.codigoHash} atualizado com sucesso.`);
      setDrawerProtocoloOpen(false);
    } finally {
      setSalvandoParecer(false);
    }
  };

  const exportarLoteCsv = () => {
    const aprovados = protocolosFinanceiroFiltrados;
    if (aprovados.length === 0) {
      message.warning('Não há protocolos autorizados para pagamento no filtro selecionado.');
      return;
    }

    const headers = [
      'Mês Referência',
      'Nome do Estudante',
      'CPF',
      'Banco',
      'Agência',
      'Conta',
      'Tipo PIX',
      'Chave PIX',
      'Faixa',
      'Valor Comprovado (R$)',
      'Valor Final a Pagar (R$)',
      'Protocolo HASH',
    ];

    const rows = aprovados.map((p) => {
      const alunoRef = todosAlunos.find((a) => a.id === p.alunoId);
      return [
        `"${p.mesReferencia}"`,
        `"${p.alunoNome}"`,
        `"${p.alunoCpf}"`,
        `"${alunoRef?.banco || '001 - Banco do Brasil'}"`,
        `"${alunoRef?.agencia || ''}"`,
        `"${alunoRef?.conta || ''}"`,
        `"${alunoRef?.tipoChavePix || ''}"`,
        `"${p.alunoChavePix}"`,
        `"${p.faixaAplicada}"`,
        p.valorTotalComprovado.toFixed(2),
        p.valorReembolsoEstimado.toFixed(2),
        `"${p.codigoHash}"`,
      ];
    });

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(';'), ...rows.map((e) => e.join(';'))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    const sufixoMes = filtroMesFinanceiro === 'TODOS' ? 'Geral' : filtroMesFinanceiro;
    link.setAttribute(
      'download',
      `SEMEC_Capivari_Remessa_${sufixoMes}_${dayjs().format('YYYY-MM-DD_HHmm')}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    message.success(`Arquivo de remessa financeira (${aprovados.length} pagamentos) gerado.`);
  };

  const colunasRecadastro = [
    {
      title: 'Estudante Requerente',
      key: 'aluno',
      render: (_: unknown, r: AlunoCadastro) => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, color: '#1F2421' }}>{r.nome}</span>
            <Tag
              style={{
                fontSize: 11,
                margin: 0,
                background: r.tipoSolicitacao === 'CADASTRO' ? '#EEF5FB' : '#F4F6F4',
                color: r.tipoSolicitacao === 'CADASTRO' ? '#1E4E79' : '#49524D',
                borderColor: '#DCE2DE',
              }}
            >
              {r.tipoSolicitacao === 'CADASTRO' ? 'Cadastro' : 'Recadastro'}
            </Tag>
          </div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            CPF: {r.cpf} • {r.instituicao}
          </Text>
        </div>
      ),
    },
    {
      title: 'Curso',
      dataIndex: 'curso',
      key: 'curso',
      render: (c: string) => <Text style={{ fontSize: 13 }}>{c}</Text>,
    },
    {
      title: 'Faixa Pleiteada',
      dataIndex: 'faixaReembolso',
      key: 'faixaReembolso',
      render: (f: FaixaReembolso) => (
        <Tag
          style={{
            background: f === '100%' ? '#FFF8E1' : '#E8F5E9',
            color: f === '100%' ? '#C99B53' : '#1B5E3A',
            borderColor: '#E6E0D4',
          }}
        >
          {f}
        </Tag>
      ),
    },
    {
      title: 'Situação',
      dataIndex: 'status',
      key: 'status',
      render: (s: StatusRecadastro) => {
        if (s === 'APROVADO') return <Tag color="success">Deferido</Tag>;
        if (s === 'PENDENTE_CORRECAO') return <Tag color="warning">Com Pendência</Tag>;
        if (s === 'EM_ANALISE') return <Tag color="processing">Em Análise</Tag>;
        return <Tag color="error">Indeferido</Tag>;
      },
    },
    {
      title: 'Ações',
      key: 'acoes',
      align: 'right' as const,
      render: (_: unknown, r: AlunoCadastro) => {
        const msgWpp = `Olá ${r.nome}, aqui é da SEMEC Capivari (Transporte Universitário).${
          r.motivoPendencia
            ? ` Entramos em contato sobre o seu cadastro: ${r.motivoPendencia}`
            : ' Entramos em contato sobre o seu cadastro no Transporte Escolar.'
        }`;
        const linkWpp = gerarLinkWhatsApp(r.telefone, msgWpp);
        const podeReabrir = r.status === 'APROVADO' || r.status === 'REPROVADO';
        return (
          <Space size={6} wrap>
            {linkWpp && (
              <Button
                size="small"
                icon={<WhatsAppOutlined />}
                href={linkWpp}
                target="_blank"
                rel="noopener noreferrer"
                title={`Chamar ${r.nome} no WhatsApp (${r.telefone})`}
                style={{
                  background: '#25D366',
                  borderColor: '#25D366',
                  color: '#FFFFFF',
                  borderRadius: 4,
                }}
              >
                WhatsApp
              </Button>
            )}
            {podeReabrir && (
              <Tooltip title="Liberar edição para o estudante corrigir/atualizar dados e reenviar">
                <Button
                  size="small"
                  icon={<UnlockOutlined />}
                  style={{ borderColor: '#C99B53', color: '#8C6214', borderRadius: 4 }}
                  onClick={() => abrirModalReabertura(r)}
                >
                  Reabrir Edição
                </Button>
              </Tooltip>
            )}
            <Button
              type="default"
              icon={<EyeOutlined />}
              size="small"
              style={{ borderColor: '#1B5E3A', color: '#1B5E3A', borderRadius: 4 }}
              onClick={() => abrirAnaliseRecadastro(r)}
            >
              Auditar
            </Button>
          </Space>
        );
      },
    },
  ];

  const colunasProtocolos = [
    {
      title: 'Protocolo / Registro',
      key: 'hash',
      render: (_: unknown, r: ProtocoloMensal) => (
        <div>
          <Text strong style={{ color: '#1B5E3A', fontFamily: 'monospace' }}>
            {r.codigoHash}
          </Text>
          <div style={{ fontSize: 12, color: '#59615C' }}>
            {dayjs(r.dataEnvio).format('DD/MM/YYYY HH:mm')}
          </div>
        </div>
      ),
    },
    {
      title: 'Estudante / Chave PIX',
      key: 'aluno',
      render: (_: unknown, r: ProtocoloMensal) => (
        <div>
          <div style={{ fontWeight: 600, color: '#1F2421' }}>{r.alunoNome}</div>
          <Text type="secondary" style={{ fontSize: 12, fontFamily: 'monospace' }}>
            PIX: {r.alunoChavePix}
          </Text>
        </div>
      ),
    },
    {
      title: 'Modalidade',
      key: 'tipo',
      render: (_: unknown, r: ProtocoloMensal) => (
        <Space>
          <Tag style={{ background: '#F9F7F2', borderColor: '#E6E0D4', color: '#1F2421' }}>
            {r.tipoTransporte === 'FRETADO' ? 'Fretado' : 'Circular'}
          </Tag>
          <Tag style={{ background: '#FFFFFF', borderColor: '#E6E0D4' }}>
            {formatarMesReferencia(r.mesReferencia)}
          </Tag>
        </Space>
      ),
    },
    {
      title: 'Despesa',
      dataIndex: 'valorTotalComprovado',
      key: 'valorTotal',
      align: 'right' as const,
      render: (v: number) => <span className="tabular-nums">R$ {v.toFixed(2)}</span>,
    },
    {
      title: 'Reembolso Autorizado',
      key: 'reembolso',
      align: 'right' as const,
      render: (_: unknown, r: ProtocoloMensal) => (
        <div>
          <strong style={{ color: '#1B5E3A' }} className="tabular-nums">
            R$ {r.valorReembolsoEstimado.toFixed(2)}
          </strong>
          <div style={{ fontSize: 11, color: '#59615C' }}>Faixa {r.faixaAplicada}</div>
        </div>
      ),
    },
    {
      title: 'Situação',
      dataIndex: 'status',
      key: 'status',
      render: (s: StatusProtocolo) => {
        if (s === 'APROVADO_PAGAMENTO') return <Tag color="success">Autorizado</Tag>;
        if (s === 'PENDENTE_CORRECAO') return <Tag color="warning">Com Pendência</Tag>;
        if (s === 'PENDENTE_ANALISE') return <Tag color="processing">Em Análise</Tag>;
        return <Tag color="error">Indeferido</Tag>;
      },
    },
    {
      title: 'Auditoria',
      key: 'acao',
      align: 'right' as const,
      render: (_: unknown, r: ProtocoloMensal) => (
        <Button
          type="primary"
          icon={<AuditOutlined />}
          size="small"
          style={{ background: '#1B5E3A', borderColor: '#1B5E3A', borderRadius: 4 }}
          onClick={() => abrirAnaliseProtocolo(r)}
        >
          Conferir
        </Button>
      ),
    },
  ];

  const somaRendaAlunoAnalise = (alunoEmAnalise?.membrosFamilia || []).reduce(
    (acc, m) => acc + (Number(m.renda) || 0),
    0
  );

  return (
    <Layout style={{ minHeight: 'calc(100vh - 120px)', background: '#F9F7F2' }}>
      {/* SIDER LATERAL RESPONSIVO */}
      <Sider
        width={250}
        collapsible
        collapsed={siderCollapsed}
        onCollapse={(collapsed) => setSiderCollapsed(collapsed)}
        trigger={null}
        breakpoint="lg"
        collapsedWidth={0}
        style={{
          background: '#14452B',
          borderRight: siderCollapsed ? 0 : '1px solid #0E331F',
        }}
      >
        <div style={{ padding: '24px 20px 20px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
          <div
            style={{
              fontFamily: "'Merriweather', serif",
              color: '#FFFFFF',
              fontWeight: 700,
              fontSize: 15,
            }}
          >
            Gestão SEMEC
          </div>
          <div style={{ color: '#C99B53', fontSize: 11, letterSpacing: '0.04em', textTransform: 'uppercase', marginTop: 2 }}>
            Transporte Universitário
          </div>
        </div>

        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[menuSelecionado]}
          onClick={({ key }) => {
            navegarParaMenu(key as MenuSecretaria);
            if (typeof window !== 'undefined' && window.innerWidth < 992) {
              setSiderCollapsed(true);
            }
          }}
          style={{
            background: 'transparent',
            borderRight: 0,
            marginTop: 12,
            fontSize: 14,
            fontWeight: 500,
          }}
          items={[
            {
              key: 'dashboard',
              icon: <DashboardOutlined style={{ fontSize: 16 }} />,
              label: 'Painel Geral',
            },
            {
              key: 'recadastros',
              icon: <SolutionOutlined style={{ fontSize: 16 }} />,
              label: (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <span>Cadastros / Recadastros</span>
                  {recadastrosPendentes > 0 && (
                    <Tag style={{ background: '#C99B53', color: '#1F2421', border: 0, fontSize: 11, fontWeight: 700 }}>
                      {recadastrosPendentes}
                    </Tag>
                  )}
                </div>
              ),
            },
            {
              key: 'validacao',
              icon: <AuditOutlined style={{ fontSize: 16 }} />,
              label: (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <span>Prestações Mensais</span>
                  {protocolosPendentes > 0 && (
                    <Tag style={{ background: '#4CAF50', color: '#FFFFFF', border: 0, fontSize: 11, fontWeight: 700 }}>
                      {protocolosPendentes}
                    </Tag>
                  )}
                </div>
              ),
            },
            {
              key: 'financeiro',
              icon: <FileExcelOutlined style={{ fontSize: 16 }} />,
              label: 'Remessa Bancária',
            },
            {
              key: 'empresas',
              icon: <CarOutlined style={{ fontSize: 16 }} />,
              label: 'Empresas (ARTESP)',
            },
            {
              key: 'prazos',
              icon: <CalendarOutlined style={{ fontSize: 16 }} />,
              label: 'Calendário & Prazos',
            },
            {
              key: 'usuarios',
              icon: <TeamOutlined style={{ fontSize: 16 }} />,
              label: 'Gerenciar Usuários',
            },
            {
              key: 'auditoria',
              icon: <HistoryOutlined style={{ fontSize: 16 }} />,
              label: 'Auditoria',
            },
          ]}
        />
      </Sider>

      {/* CONTEÚDO */}
      <Content className="semec-secretaria-content">
        <div className="semec-sider-topbar">
          <Tooltip title={siderCollapsed ? 'Mostrar menu lateral' : 'Ocultar menu lateral'}>
            <button
              type="button"
              className="semec-sider-toggle-btn"
              onClick={() => setSiderCollapsed((prev) => !prev)}
              aria-label={siderCollapsed ? 'Mostrar menu lateral' : 'Ocultar menu lateral'}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <line x1="9" y1="4" x2="9" y2="20" />
              </svg>
            </button>
          </Tooltip>
          <Text strong style={{ color: '#49524D', fontSize: 13 }}>
            {TITULO_MENU[menuSelecionado]}
          </Text>
        </div>
        {/* ================= ABA 1: DASHBOARD ================= */}
        {menuSelecionado === 'dashboard' && (
          <div>
            <div style={{ marginBottom: 24 }}>
              <Title level={3} style={{ margin: 0, color: '#1F2421' }}>
                Auditoria do Transporte Universitário
              </Title>
              <Text type="secondary" style={{ fontSize: 13 }}>
                Acompanhamento em tempo real de cadastros, validações contábeis e estimativas orçamentárias
              </Text>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 18, marginBottom: 28 }}>
              <Card className="semec-card semec-card-accent-green">
                <Statistic
                  title={<span style={{ color: '#59615C', fontSize: 13 }}>Estudantes Ativos Deferidos</span>}
                  value={alunosAtivos.length}
                  prefix={<UsergroupAddOutlined style={{ color: '#1B5E3A' }} />}
                  suffix={<span style={{ fontSize: 12, color: '#59615C' }}>({alunos75} na 75% | {alunos100} na 100%)</span>}
                />
              </Card>

              <Card className="semec-card semec-card-accent-gold">
                <Statistic
                  title={<span style={{ color: '#59615C', fontSize: 13 }}>Cadastros / Recadastros a Homologar</span>}
                  value={recadastrosPendentes}
                  valueStyle={{ color: recadastrosPendentes > 0 ? '#C99B53' : '#1B5E3A', fontWeight: 700 }}
                  prefix={<SolutionOutlined />}
                />
              </Card>

              <Card className="semec-card semec-card-accent-terracotta">
                <Statistic
                  title={<span style={{ color: '#59615C', fontSize: 13 }}>Comprovantes a Auditar</span>}
                  value={protocolosPendentes}
                  valueStyle={{ color: protocolosPendentes > 0 ? '#A83A28' : '#1B5E3A', fontWeight: 700 }}
                  prefix={<AuditOutlined />}
                />
              </Card>

              <Card className="semec-card semec-card-accent-green">
                <Statistic
                  title={<span style={{ color: '#59615C', fontSize: 13 }}>Total Liberado para Repasse</span>}
                  value={totalReembolsoAprovadoMes}
                  precision={2}
                  prefix="R$"
                  valueStyle={{ color: '#1B5E3A', fontWeight: 700 }}
                />
              </Card>
            </div>

            <Card
              className="semec-card"
              title={
                <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700, fontSize: 15 }}>
                  Ações de Auditoria
                </span>
              }
              style={{ marginBottom: 28 }}
            >
              <Space wrap size="middle">
                <Button
                  type="primary"
                  icon={<SolutionOutlined />}
                  style={{ background: '#1B5E3A', borderColor: '#1B5E3A', borderRadius: 6 }}
                  onClick={() => navegarParaMenu('recadastros')}
                >
                  Conferir Cadastros / Recadastros ({recadastrosPendentes})
                </Button>
                <Button
                  icon={<AuditOutlined />}
                  style={{ borderColor: '#E6E0D4', borderRadius: 6 }}
                  onClick={() => navegarParaMenu('validacao')}
                >
                  Auditar Protocolos Mensais ({protocolosPendentes})
                </Button>
                <Button
                  icon={<FileExcelOutlined />}
                  style={{ borderColor: '#C99B53', color: '#C99B53', borderRadius: 6, fontWeight: 600 }}
                  onClick={exportarLoteCsv}
                >
                  Exportar Relatório Financeiro (CSV)
                </Button>
              </Space>
            </Card>

            <Card
              className="semec-card"
              title={
                <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700, fontSize: 15 }}>
                  Últimos Protocolos Mensais Submetidos
                </span>
              }
            >
              <Table
                dataSource={protocolos.slice(0, 5)}
                columns={colunasProtocolos}
                rowKey="id"
                pagination={false}
                size="small"
                scroll={{ x: 760 }}
              />
            </Card>
          </div>
        )}

        {/* ================= ABA 2: RECADASTROS ================= */}
        {menuSelecionado === 'recadastros' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
              <div>
                <Title level={3} style={{ margin: 0, color: '#1F2421' }}>
                  Fila de Cadastros e Recadastros Semestrais
                </Title>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  Conferência de novos cadastros e recadastros semestrais, fixação da faixa regulamentar (75% ou 100%) e reabertura para edição.
                </Text>
              </div>

              <Radio.Group
                value={filtroStatusRecadastro}
                onChange={(e) => setFiltroStatusRecadastro(e.target.value)}
                buttonStyle="solid"
                size="middle"
                className="semec-radio-wrap"
              >
                <Radio.Button value="TODOS">Todos ({todosAlunos.length})</Radio.Button>
                <Radio.Button value="EM_ANALISE">Em Análise ({recadastrosPendentes})</Radio.Button>
                <Radio.Button value="APROVADO">Deferidos ({alunosAtivos.length})</Radio.Button>
                <Radio.Button value="PENDENTE_CORRECAO">Com Pendência</Radio.Button>
                <Radio.Button value="REPROVADO">
                  Indeferidos ({todosAlunos.filter((a) => a.status === 'REPROVADO').length})
                </Radio.Button>
              </Radio.Group>
            </div>

            <div style={{ marginBottom: 16 }}>
              <Input
                allowClear
                prefix={<SearchOutlined style={{ color: '#59615C' }} />}
                placeholder="Buscar estudante por nome, CPF, instituição ou curso..."
                value={buscaRecadastro}
                onChange={(e) => setBuscaRecadastro(e.target.value)}
                style={{ maxWidth: 420, borderRadius: 6 }}
              />
            </div>

            <Card className="semec-card">
              <Table
                dataSource={alunosFiltrados}
                columns={colunasRecadastro}
                rowKey="id"
                pagination={{ pageSize: 8 }}
                scroll={{ x: 700 }}
              />
            </Card>
          </div>
        )}

        {/* ================= ABA 3: VALIDAÇÃO MENSAL ================= */}
        {menuSelecionado === 'validacao' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
              <div>
                <Title level={3} style={{ margin: 0, color: '#1F2421' }}>
                  Auditoria Fiscal de Comprovantes
                </Title>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  Conferência de Notas Fiscais e lotes de cupons fiscais com validação contra duplicidade de chave.
                </Text>
              </div>

              <Radio.Group
                value={filtroStatusProtocolo}
                onChange={(e) => setFiltroStatusProtocolo(e.target.value)}
                buttonStyle="solid"
                size="middle"
                className="semec-radio-wrap"
              >
                <Radio.Button value="TODOS">Todos ({protocolos.length})</Radio.Button>
                <Radio.Button value="PENDENTE_ANALISE">A Conferir ({protocolosPendentes})</Radio.Button>
                <Radio.Button value="APROVADO_PAGAMENTO">Autorizados</Radio.Button>
                <Radio.Button value="PENDENTE_CORRECAO">Pendências</Radio.Button>
              </Radio.Group>
            </div>

            <Space wrap style={{ marginBottom: 16 }}>
              <Input
                allowClear
                prefix={<SearchOutlined style={{ color: '#59615C' }} />}
                placeholder="Buscar por nome, CPF ou código HASH..."
                value={buscaProtocolo}
                onChange={(e) => setBuscaProtocolo(e.target.value)}
                style={{ width: 320, maxWidth: '100%', borderRadius: 6 }}
              />

              <Select
                value={filtroMesProtocolo}
                onChange={setFiltroMesProtocolo}
                style={{ width: 200 }}
                options={[
                  { value: 'TODOS', label: 'Todos os Meses' },
                  ...mesesDisponiveis.map((m) => ({ value: m, label: formatarMesReferencia(m) })),
                ]}
              />
            </Space>

            <Card className="semec-card">
              <Table
                dataSource={protocolosFiltrados}
                columns={colunasProtocolos}
                rowKey="id"
                pagination={{ pageSize: 8 }}
                scroll={{ x: 780 }}
              />
            </Card>
          </div>
        )}

        {/* ================= ABA 4: FINANCEIRO ================= */}
        {menuSelecionado === 'financeiro' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
              <div>
                <Title level={3} style={{ margin: 0, color: '#1F2421' }}>
                  Fechamento Financeiro & Tesouraria
                </Title>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  Geração de arquivo de remessa com Conta Bancária (Banco do Brasil) e Chave PIX por competência.
                </Text>
              </div>

              <Space>
                <Text strong style={{ fontSize: 13 }}>Competência:</Text>
                <Select
                  value={filtroMesFinanceiro}
                  onChange={setFiltroMesFinanceiro}
                  style={{ width: 200 }}
                  options={[
                    { value: 'TODOS', label: 'Todos os Meses' },
                    ...mesesDisponiveis.map((m) => ({ value: m, label: formatarMesReferencia(m) })),
                  ]}
                />
              </Space>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(250px, 100%), 1fr))', gap: 18, marginBottom: 24 }}>
              <Card className="semec-card semec-card-accent-green">
                <Statistic
                  title={<span style={{ color: '#59615C', fontSize: 13 }}>Valor Total Homologado para Pagamento</span>}
                  value={totalReembolsoAprovadoMes}
                  precision={2}
                  prefix="R$"
                  valueStyle={{ color: '#1B5E3A', fontWeight: 700 }}
                />
                <div style={{ marginTop: 8 }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Contempla {protocolosFinanceiroFiltrados.length} protocolo(s) autorizado(s)
                  </Text>
                </div>
              </Card>

              <Card className="semec-card semec-card-accent-gold">
                <Statistic
                  title={<span style={{ color: '#59615C', fontSize: 13 }}>Montante em Auditoria Técnica</span>}
                  value={totalReembolsoPendenteMes}
                  precision={2}
                  prefix="R$"
                  valueStyle={{ color: '#C99B53' }}
                />
                <div style={{ marginTop: 8 }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Protocolos aguardando conferência nesta competência
                  </Text>
                </div>
              </Card>
            </div>

            <Card
              className="semec-card"
              title={
                <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700, fontSize: 15 }}>
                  Relação de Pagamentos Autorizados
                </span>
              }
              extra={
                <Button
                  type="primary"
                  icon={<FileExcelOutlined />}
                  style={{ background: '#1B5E3A', borderColor: '#1B5E3A', borderRadius: 6, fontWeight: 600 }}
                  onClick={exportarLoteCsv}
                >
                  Exportar Remessa Bancária (CSV)
                </Button>
              }
            >
              <Table
                dataSource={protocolosFinanceiroFiltrados}
                columns={colunasProtocolos}
                rowKey="id"
                pagination={{ pageSize: 8 }}
                scroll={{ x: 780 }}
                locale={{ emptyText: 'Nenhum protocolo autorizado para pagamento nesta competência.' }}
              />
            </Card>
          </div>
        )}

        {/* ================= ABA 5: EMPRESAS TRANSPORTADORAS (ART. 7º E 8º DECRETO 6.892/2019) ================= */}
        {menuSelecionado === 'empresas' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
              <div>
                <Title level={3} style={{ margin: 0, color: '#1F2421' }}>
                  Empresas Transportadoras Cadastradas
                </Title>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  Controle de regularidade ARTESP e Certificado de Registro Cadastral (Art. 7º e 8º do Decreto nº 6.892/2019).
                </Text>
              </div>

              <Button
                type="primary"
                icon={<PlusOutlined />}
                style={{ background: '#1B5E3A', borderColor: '#1B5E3A', borderRadius: 6, fontWeight: 600 }}
                onClick={() => {
                  setEmpresaEditando(null);
                  formEmpresa.resetFields();
                  formEmpresa.setFieldsValue({ status: 'REGULAR' });
                  setModalEmpresaOpen(true);
                }}
              >
                Cadastrar Empresa
              </Button>
            </div>

            <Card className="semec-card">
              <Table
                dataSource={empresasTransporte}
                rowKey="id"
                pagination={{ pageSize: 8 }}
                scroll={{ x: 720 }}
                locale={{ emptyText: 'Nenhuma empresa transportadora cadastrada.' }}
                columns={[
                  {
                    title: 'Razão Social',
                    dataIndex: 'razaoSocial',
                    key: 'razaoSocial',
                    render: (v: string) => <Text strong style={{ color: '#1F2421' }}>{v}</Text>,
                  },
                  {
                    title: 'CNPJ',
                    dataIndex: 'cnpj',
                    key: 'cnpj',
                    render: (v: string) => <span style={{ fontFamily: 'monospace' }}>{v}</span>,
                  },
                  {
                    title: 'Registro ARTESP',
                    dataIndex: 'registroArtesp',
                    key: 'registroArtesp',
                    render: (v?: string) => v || '—',
                  },
                  {
                    title: 'Validade CRC',
                    dataIndex: 'validadeCrc',
                    key: 'validadeCrc',
                    render: (v?: string) => (v ? dayjs(v).format('DD/MM/YYYY') : '—'),
                  },
                  {
                    title: 'Situação',
                    dataIndex: 'status',
                    key: 'status',
                    render: (s: StatusEmpresaTransporte) => {
                      if (s === 'REGULAR') return <Tag color="success">Regular</Tag>;
                      if (s === 'SUSPENSA') return <Tag color="error">Suspensa</Tag>;
                      return <Tag color="warning">CRC Vencido</Tag>;
                    },
                  },
                  {
                    title: 'Ações',
                    key: 'acoes',
                    align: 'right' as const,
                    render: (_: unknown, r: EmpresaTransporte) => (
                      <Space>
                        <Button
                          size="small"
                          icon={<EditOutlined />}
                          onClick={() => {
                            setEmpresaEditando(r);
                            formEmpresa.setFieldsValue({
                              ...r,
                              validadeCrc: r.validadeCrc ? dayjs(r.validadeCrc) : undefined,
                            });
                            setModalEmpresaOpen(true);
                          }}
                        >
                          Editar
                        </Button>
                        <Popconfirm
                          title="Remover esta empresa cadastrada?"
                          okText="Remover"
                          cancelText="Cancelar"
                          onConfirm={async () => {
                            const res = await removerEmpresaTransporte(r.id);
                            if (res.ok) message.success('Empresa removida.');
                            else message.error(res.error || 'Erro ao remover.');
                          }}
                        >
                          <Button size="small" danger icon={<DeleteOutlined />} />
                        </Popconfirm>
                      </Space>
                    ),
                  },
                ]}
              />
            </Card>
          </div>
        )}

        {/* ================= ABA 6: CALENDÁRIO & PRAZOS (ADMIN) ================= */}
        {menuSelecionado === 'prazos' && (() => {
          const stRec = avaliarJanelaRecadastro(configPrazos);
          const stPrest = avaliarJanelaPrestacao(configPrazos);
          const anoAtual = dayjs().year();

          return (
            <div>
              <div style={{ marginBottom: 20 }}>
                <Title level={3} style={{ margin: 0, color: '#1F2421' }}>
                  Calendário & Prazos de Liberação
                </Title>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  Controle os períodos oficiais em que os estudantes podem realizar Cadastro/Recadastro e enviar Notas Fiscais ou Cupons Mensais.
                </Text>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(250px, 100%), 1fr))', gap: 16, marginBottom: 20 }}>
                <Alert
                  type={stRec.aberta ? 'success' : 'warning'}
                  showIcon
                  message={
                    <strong>
                      Fase 1 (Cadastro/Recadastro): {stRec.aberta ? 'LIBERADO AGORA' : 'BLOQUEADO'}
                    </strong>
                  }
                  description={
                    stRec.aberta
                      ? `Aberto de ${dayjs(configPrazos.recadastroInicio).format('DD/MM/YYYY')} até ${dayjs(configPrazos.recadastroFim).format('DD/MM/YYYY')}.`
                      : stRec.motivo
                  }
                  style={{ borderRadius: 6 }}
                />
                <Alert
                  type={stPrest.aberta ? 'success' : 'warning'}
                  showIcon
                  message={
                    <strong>
                      Fase 2 (NF / Cupons Mensais): {stPrest.aberta ? 'LIBERADO AGORA' : 'BLOQUEADO'}
                    </strong>
                  }
                  description={
                    stPrest.aberta
                      ? `Envio aberto do dia ${configPrazos.prestacaoDiaInicio} ao dia ${configPrazos.prestacaoDiaLimite} de cada mês.`
                      : stPrest.motivo
                  }
                  style={{ borderRadius: 6 }}
                />
              </div>

              <Card className="semec-card">
                <Form
                  form={formPrazos}
                  layout="vertical"
                  initialValues={{
                    recadastroAtivo: configPrazos.recadastroAtivo,
                    recadastroInicio: dayjs(configPrazos.recadastroInicio),
                    recadastroFim: dayjs(configPrazos.recadastroFim),
                    prestacaoAtiva: configPrazos.prestacaoAtiva,
                    prestacaoDiaInicio: configPrazos.prestacaoDiaInicio,
                    prestacaoDiaLimite: configPrazos.prestacaoDiaLimite,
                    mensagemBloqueioRecadastro: configPrazos.mensagemBloqueioRecadastro || '',
                    mensagemBloqueioPrestacao: configPrazos.mensagemBloqueioPrestacao || '',
                  }}
                  onFinish={async (values) => {
                    if (values.recadastroFim.isBefore(values.recadastroInicio, 'day')) {
                      message.error('A data limite do recadastro não pode ser anterior à data de início.');
                      return;
                    }
                    if (values.prestacaoDiaLimite < values.prestacaoDiaInicio) {
                      message.error('O dia limite de envio mensal não pode ser menor que o dia de início.');
                      return;
                    }
                    setSalvandoPrazos(true);
                    try {
                      const res = await atualizarConfigPrazos({
                        recadastroAtivo: Boolean(values.recadastroAtivo),
                        recadastroInicio: values.recadastroInicio.format('YYYY-MM-DD'),
                        recadastroFim: values.recadastroFim.format('YYYY-MM-DD'),
                        prestacaoAtiva: Boolean(values.prestacaoAtiva),
                        prestacaoDiaInicio: Number(values.prestacaoDiaInicio),
                        prestacaoDiaLimite: Number(values.prestacaoDiaLimite),
                        janelasMensais: janelasMensaisEdit,
                        mensagemBloqueioRecadastro: values.mensagemBloqueioRecadastro?.trim() || undefined,
                        mensagemBloqueioPrestacao: values.mensagemBloqueioPrestacao?.trim() || undefined,
                      });
                      if (res.ok) {
                        message.success('Calendário e prazos atualizados com sucesso!');
                      } else {
                        message.warning(res.error || 'Prazos salvos localmente.');
                      }
                    } finally {
                      setSalvandoPrazos(false);
                    }
                  }}
                >
                  <Divider plain>1. Janela de Cadastro / Recadastro Semestral (Art. 5º Decreto nº 6.892/2019)</Divider>

                  <Space wrap style={{ marginBottom: 14 }}>
                    <Button
                      size="small"
                      onClick={() =>
                        formPrazos.setFieldsValue({
                          recadastroAtivo: true,
                          recadastroInicio: dayjs(`${anoAtual}-01-15`),
                          recadastroFim: dayjs(`${anoAtual}-03-15`),
                        })
                      }
                    >
                      Aplicar 1º Semestre (15/01 a 15/03)
                    </Button>
                    <Button
                      size="small"
                      onClick={() =>
                        formPrazos.setFieldsValue({
                          recadastroAtivo: true,
                          recadastroInicio: dayjs(`${anoAtual}-06-15`),
                          recadastroFim: dayjs(`${anoAtual}-08-15`),
                        })
                      }
                    >
                      Aplicar 2º Semestre (15/06 a 15/08)
                    </Button>
                  </Space>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
                    <Form.Item
                      name="recadastroAtivo"
                      label="Permitir Cadastro / Recadastro"
                      valuePropName="checked"
                    >
                      <Switch checkedChildren="Liberado" unCheckedChildren="Bloqueado" />
                    </Form.Item>

                    <Form.Item
                      name="recadastroInicio"
                      label="Data de Início"
                      rules={[{ required: true, message: 'Informe a data de início' }]}
                    >
                      <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
                    </Form.Item>

                    <Form.Item
                      name="recadastroFim"
                      label="Data Limite (Encerramento)"
                      rules={[{ required: true, message: 'Informe a data limite' }]}
                    >
                      <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
                    </Form.Item>
                  </div>

                  <Form.Item
                    name="mensagemBloqueioRecadastro"
                    label="Mensagem personalizada quando o Recadastro estiver fechado (Opcional)"
                  >
                    <Input placeholder="Ex: Prazo semestral encerrado. Próxima abertura em 15/01." />
                  </Form.Item>

                  <Divider plain>2. Janela Mensal de Envio de NF e Cupons Fiscais (Art. 4º Lei nº 5.103/2017)</Divider>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
                    <Form.Item
                      name="prestacaoAtiva"
                      label="Permitir Envio de NF e Cupons"
                      valuePropName="checked"
                    >
                      <Switch checkedChildren="Liberado" unCheckedChildren="Bloqueado" />
                    </Form.Item>

                    <Form.Item
                      name="prestacaoDiaInicio"
                      label="Dia de Início no Mês (1 a 31)"
                      rules={[{ required: true, message: 'Informe o dia inicial' }]}
                    >
                      <InputNumber min={1} max={31} style={{ width: '100%' }} />
                    </Form.Item>

                    <Form.Item
                      name="prestacaoDiaLimite"
                      label="Dia Limite no Mês (padrão: dia 30)"
                      rules={[{ required: true, message: 'Informe o dia limite' }]}
                    >
                      <InputNumber min={1} max={31} style={{ width: '100%' }} />
                    </Form.Item>
                  </div>

                  <Form.Item
                    name="mensagemBloqueioPrestacao"
                    label="Mensagem personalizada quando o Envio Mensal estiver fechado (Opcional)"
                  >
                    <Input placeholder="Ex: O prazo mensal encerrou no dia 30. Aguarde a abertura do próximo mês." />
                  </Form.Item>

                  {/* ACCORDION MENSAL POR COMPETÊNCIA */}
                  <div
                    style={{
                      background: '#F9F7F2',
                      border: '1px solid #E6E0D4',
                      borderRadius: 6,
                      padding: 16,
                      marginBottom: 20,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 12,
                        marginBottom: 12,
                      }}
                    >
                      <div>
                        <Text strong style={{ color: '#1F2421', fontSize: 14, display: 'block' }}>
                          Liberação Específica por Mês (Accordion Mensal)
                        </Text>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          Defina datas exatas para cada mês (ex.: Julho aberto até 02/08). Meses sem regra própria seguem o padrão geral acima.
                        </Text>
                      </div>

                      <Space>
                        <Text strong style={{ fontSize: 13 }}>Ano:</Text>
                        <Select
                          value={anoPrazos}
                          onChange={setAnoPrazos}
                          style={{ width: 110 }}
                          options={[
                            { value: anoAtual - 1, label: String(anoAtual - 1) },
                            { value: anoAtual, label: String(anoAtual) },
                            { value: anoAtual + 1, label: String(anoAtual + 1) },
                          ]}
                        />
                      </Space>
                    </div>

                    <Collapse
                      size="small"
                      style={{ background: '#FFFFFF', borderColor: '#E6E0D4' }}
                      items={Array.from({ length: 12 }, (_, idx) => {
                        const mesNum = String(idx + 1).padStart(2, '0');
                        const chaveMes = `${anoPrazos}-${mesNum}`;
                        const nomeMes = formatarMesReferencia(chaveMes);
                        const cfg = janelasMensaisEdit[chaveMes];

                        const padraoInicio = dayjs(`${chaveMes}-01`).format('YYYY-MM-DD');
                        const padraoFim = dayjs(`${chaveMes}-01`).endOf('month').format('YYYY-MM-DD');

                        const atualizarMes = (novo: JanelaMensalConfig) => {
                          setJanelasMensaisEdit((prev) => ({ ...prev, [chaveMes]: novo }));
                        };

                        const limparMes = () => {
                          setJanelasMensaisEdit((prev) => {
                            const copia = { ...prev };
                            delete copia[chaveMes];
                            return copia;
                          });
                        };

                        return {
                          key: chaveMes,
                          label: (
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                width: '100%',
                                flexWrap: 'wrap',
                                gap: 8,
                                paddingRight: 8,
                              }}
                            >
                              <Text strong style={{ color: '#1F2421' }}>{nomeMes}</Text>
                              {!cfg ? (
                                <Tag color="default" style={{ margin: 0 }}>
                                  Padrão Geral (Dia {configPrazos.prestacaoDiaInicio} a {configPrazos.prestacaoDiaLimite})
                                </Tag>
                              ) : cfg.ativo ? (
                                <Tag color="success" style={{ margin: 0 }}>
                                  Liberado: {dayjs(cfg.dataInicio).format('DD/MM/YYYY')} a {dayjs(cfg.dataFim).format('DD/MM/YYYY')}
                                </Tag>
                              ) : (
                                <Tag color="error" style={{ margin: 0 }}>
                                  Bloqueado
                                </Tag>
                              )}
                            </div>
                          ),
                          children: (
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                                gap: 14,
                                alignItems: 'end',
                              }}
                            >
                              <div>
                                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>
                                  Status do Mês
                                </Text>
                                <Switch
                                  checked={cfg ? cfg.ativo : true}
                                  checkedChildren="Liberado"
                                  unCheckedChildren="Bloqueado"
                                  onChange={(checked) => {
                                    atualizarMes({
                                      ativo: checked,
                                      dataInicio: cfg?.dataInicio || padraoInicio,
                                      dataFim: cfg?.dataFim || padraoFim,
                                    });
                                  }}
                                />
                              </div>

                              <div>
                                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>
                                  Data de Início
                                </Text>
                                <DatePicker
                                  format="DD/MM/YYYY"
                                  style={{ width: '100%' }}
                                  value={dayjs(cfg?.dataInicio || padraoInicio)}
                                  onChange={(d) => {
                                    if (!d) return;
                                    atualizarMes({
                                      ativo: cfg ? cfg.ativo : true,
                                      dataInicio: d.format('YYYY-MM-DD'),
                                      dataFim: cfg?.dataFim || padraoFim,
                                    });
                                  }}
                                />
                              </div>

                              <div>
                                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>
                                  Data Limite (aceita mês seguinte)
                                </Text>
                                <DatePicker
                                  format="DD/MM/YYYY"
                                  style={{ width: '100%' }}
                                  value={dayjs(cfg?.dataFim || padraoFim)}
                                  onChange={(d) => {
                                    if (!d) return;
                                    atualizarMes({
                                      ativo: cfg ? cfg.ativo : true,
                                      dataInicio: cfg?.dataInicio || padraoInicio,
                                      dataFim: d.format('YYYY-MM-DD'),
                                    });
                                  }}
                                />
                              </div>

                              <div>
                                <Button
                                  size="middle"
                                  disabled={!cfg}
                                  onClick={limparMes}
                                  style={{ width: '100%' }}
                                >
                                  Usar Padrão Geral
                                </Button>
                              </div>
                            </div>
                          ),
                        };
                      })}
                    />
                  </div>

                  <Button
                    type="primary"
                    htmlType="submit"
                    size="large"
                    loading={salvandoPrazos}
                    icon={<SaveOutlined />}
                    style={{ background: '#1B5E3A', borderColor: '#1B5E3A', fontWeight: 600 }}
                  >
                    Salvar Configurações de Prazos
                  </Button>
                </Form>
              </Card>
            </div>
          );
        })()}

        {/* ================= USUÁRIOS CADASTRADOS (SEMEC / DEV) ================= */}
        {menuSelecionado === 'usuarios' && (
          <GestaoUsuariosSecretaria
            onVerAuditoriaUsuarios={() => {
              setFiltroModuloAuditoria('USUARIOS');
              navegarParaMenu('auditoria');
            }}
          />
        )}

        {/* ================= AUDITORIA ADMINISTRATIVA ================= */}
        {menuSelecionado === 'auditoria' && (
          <div>
            <div style={{ marginBottom: 24 }}>
              <Title level={2} style={{ margin: 0, color: '#1F2421' }}>
                Histórico de Auditoria Administrativa
              </Title>
              <Text type="secondary">
                Registro cronológico imutável de quem estipulou datas, deferiu, indeferiu ou alterou cadastros e empresas na SEMEC.
              </Text>
            </div>

            <Alert
              type="info"
              showIcon
              message="Rastreabilidade Multi-Usuário"
              description="Se diferentes servidores da secretaria alterarem datas ou julgarem solicitações ao longo do tempo, cada ação permanece registrada separadamente com data, hora e identificação do usuário."
              style={{ marginBottom: 20 }}
            />

            <Card className="semec-card" style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <Input
                  placeholder="Buscar por usuário, ação, estudante ou detalhes..."
                  prefix={<SearchOutlined style={{ color: '#8C8C8C' }} />}
                  value={buscaAuditoria}
                  onChange={(e) => setBuscaAuditoria(e.target.value)}
                  style={{ flex: '1 1 280px' }}
                  allowClear
                />
                <Select
                  value={filtroModuloAuditoria}
                  onChange={setFiltroModuloAuditoria}
                  style={{ width: 220 }}
                  options={[
                    { value: 'TODOS', label: 'Todos os Módulos' },
                    { value: 'PRAZOS', label: 'Calendário & Prazos' },
                    { value: 'RECADASTRO', label: 'Cadastros / Recadastros' },
                    { value: 'PRESTACAO', label: 'Prestações Mensais' },
                    { value: 'EMPRESAS', label: 'Empresas (ARTESP)' },
                    { value: 'USUARIOS', label: 'Gerenciar Usuários' },
                  ]}
                />
                <Tag color="default" style={{ padding: '4px 10px', fontSize: 12 }}>
                  {auditoriaFiltrada.length} registro(s)
                </Tag>
              </div>
            </Card>

            <Card className="semec-card">
              <Table<RegistroAuditoriaSistema>
                dataSource={auditoriaFiltrada}
                rowKey="id"
                pagination={{ pageSize: 15, showSizeChanger: true }}
                scroll={{ x: 850 }}
                locale={{
                  emptyText:
                    'Nenhuma ação administrativa registrada ainda nesta sessão ou no banco.',
                }}
                columns={[
                  {
                    title: 'Data e Hora',
                    dataIndex: 'dataHora',
                    key: 'dataHora',
                    width: 155,
                    render: (v: string) => (
                      <span style={{ fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
                        {dayjs(v).format('DD/MM/YYYY HH:mm:ss')}
                      </span>
                    ),
                  },
                  {
                    title: 'Usuário Responsável',
                    key: 'usuario',
                    width: 220,
                    render: (_, r) => (
                      <div>
                        <div style={{ fontWeight: 600, color: '#1F2421', fontSize: 13 }}>
                          {r.usuarioNome}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#5A655F' }}>
                          {r.usuarioEmail}{' '}
                          <Tag style={{ marginLeft: 4, fontSize: 10 }}>{r.usuarioPerfil}</Tag>
                        </div>
                      </div>
                    ),
                  },
                  {
                    title: 'Módulo',
                    dataIndex: 'modulo',
                    key: 'modulo',
                    width: 150,
                    render: (m: ModuloAuditoria) => {
                      const mapa: Record<ModuloAuditoria, { cor: string; texto: string }> = {
                        PRAZOS: { cor: 'gold', texto: 'Prazos / Datas' },
                        RECADASTRO: { cor: 'green', texto: 'Recadastros' },
                        PRESTACAO: { cor: 'blue', texto: 'Prestações' },
                        EMPRESAS: { cor: 'purple', texto: 'Empresas' },
                        USUARIOS: { cor: 'geekblue', texto: 'Usuários' },
                      };
                      const info = mapa[m] || { cor: 'default', texto: m };
                      return <Tag color={info.cor}>{info.texto}</Tag>;
                    },
                  },
                  {
                    title: 'Ação',
                    dataIndex: 'acao',
                    key: 'acao',
                    width: 210,
                    render: (acao: string) => {
                      const lower = acao.toLowerCase();
                      const cor =
                        lower.includes('deferid') || lower.includes('aprovad') || lower.includes('cadastrada')
                          ? 'success'
                          : lower.includes('indeferid') || lower.includes('removid') || lower.includes('reprovad')
                          ? 'error'
                          : lower.includes('pendência')
                          ? 'warning'
                          : 'processing';
                      return (
                        <Tag color={cor} style={{ fontWeight: 600 }}>
                          {acao}
                        </Tag>
                      );
                    },
                  },
                  {
                    title: 'Alvo e Detalhes',
                    key: 'detalhes',
                    render: (_, r) => (
                      <div>
                        <div style={{ fontWeight: 600, color: '#1F2421', fontSize: 13 }}>
                          {r.alvo}
                        </div>
                        {r.detalhes && (
                          <div style={{ fontSize: 12, color: '#5A655F', marginTop: 2 }}>
                            {r.detalhes}
                          </div>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>
          </div>
        )}
      </Content>

      {/* ================= MODAL CADASTRO/EDIÇÃO DE EMPRESA TRANSPORTADORA ================= */}
      <Modal
        title={
          <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700 }}>
            {empresaEditando ? 'Editar Empresa Transportadora' : 'Cadastrar Empresa Transportadora'}
          </span>
        }
        open={modalEmpresaOpen}
        onCancel={() => setModalEmpresaOpen(false)}
        confirmLoading={salvandoEmpresa}
        okText="Salvar Empresa"
        okButtonProps={{ style: { background: '#1B5E3A', borderColor: '#1B5E3A' } }}
        cancelText="Cancelar"
        onOk={async () => {
          try {
            const values = await formEmpresa.validateFields();
            setSalvandoEmpresa(true);
            const res = await salvarEmpresaTransporte({
              id: empresaEditando?.id,
              razaoSocial: values.razaoSocial,
              cnpj: values.cnpj,
              registroArtesp: values.registroArtesp,
              validadeCrc: values.validadeCrc ? values.validadeCrc.format('YYYY-MM-DD') : undefined,
              status: values.status,
              observacao: values.observacao,
            });
            if (!res.ok) {
              message.error(res.error || 'Erro ao salvar empresa.');
              return;
            }
            message.success('Empresa transportadora salva com sucesso!');
            setModalEmpresaOpen(false);
          } catch {
            // validação do form
          } finally {
            setSalvandoEmpresa(false);
          }
        }}
      >
        <Form form={formEmpresa} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item
            name="razaoSocial"
            label="Razão Social"
            rules={[{ required: true, message: 'Informe a razão social' }]}
          >
            <Input placeholder="Ex: TransCapivari Fretamento Ltda" />
          </Form.Item>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(190px, 100%), 1fr))', gap: 12 }}>
            <Form.Item
              name="cnpj"
              label="CNPJ"
              rules={[{ required: true, message: 'Informe o CNPJ' }]}
            >
              <Input
                placeholder="00.000.000/0000-00"
                maxLength={18}
                onChange={(e) => formEmpresa.setFieldValue('cnpj', formatarCnpj(e.target.value))}
              />
            </Form.Item>
            <Form.Item name="registroArtesp" label="Registro ARTESP">
              <Input placeholder="Ex: ARTESP-SP-12345" />
            </Form.Item>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(190px, 100%), 1fr))', gap: 12 }}>
            <Form.Item name="validadeCrc" label="Validade do Certificado (CRC)">
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="status"
              label="Situação Cadastral"
              rules={[{ required: true }]}
            >
              <Select
                options={[
                  { value: 'REGULAR', label: 'Regular (Habilitada)' },
                  { value: 'SUSPENSA', label: 'Suspensa (Bloqueia Reembolso)' },
                  { value: 'VENCIDA', label: 'CRC Vencido' },
                ]}
              />
            </Form.Item>
          </div>
          <Form.Item name="observacao" label="Observações">
            <TextArea rows={2} placeholder="Observações de vistoria ou pendências documentais..." />
          </Form.Item>
        </Form>
      </Modal>

      {/* ================= DRAWER: ANÁLISE DE RECADASTRO (FASE 1) ================= */}
      <Drawer
        title={
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 16, flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700 }}>
              Auditoria de Cadastro / Recadastro: {alunoEmAnalise?.nome || ''}
            </span>
            {alunoEmAnalise && (
              <Button
                size="small"
                icon={<FilePdfOutlined />}
                style={{ borderColor: '#1B5E3A', color: '#1B5E3A' }}
                onClick={() => {
                  const dadosPdf: AlunoCadastro = { ...alunoEmAnalise };
                  if (dadosPdf.status === 'APROVADO' && !dadosPdf.deferidoPorNome) {
                    const regDeferimento = auditoriaSistema.find(
                      (r) =>
                        r.modulo === 'RECADASTRO' &&
                        r.acao.includes('Deferido') &&
                        (r.alvo.includes(dadosPdf.cpf) || r.alvo === dadosPdf.id)
                    );
                    if (regDeferimento) {
                      dadosPdf.deferidoPorNome = regDeferimento.usuarioNome;
                      dadosPdf.deferidoPorEmail = regDeferimento.usuarioEmail;
                      dadosPdf.deferidoEm = regDeferimento.dataHora;
                    }
                  }
                  gerarPdfRequerimento(dadosPdf)
                    .then(() => message.success('Requerimento oficial baixado em PDF!'))
                    .catch(() => message.error('Erro ao gerar PDF.'));
                }}
              >
                Baixar PDF ({alunoEmAnalise.faixaReembolso === '100%' ? 'Anexo II+III' : 'Anexo I'})
              </Button>
            )}
          </div>
        }
        placement="right"
        width={680}
        style={{ maxWidth: '100vw' }}
        onClose={() => setDrawerRecadastroOpen(false)}
        open={drawerRecadastroOpen}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <Button
              danger
              loading={salvandoParecer}
              onClick={() => void handleSalvarRecadastro('REPROVADO')}
              icon={<CloseCircleOutlined />}
              style={{ borderRadius: 6 }}
            >
              Indeferir
            </Button>
            <Space>
              <Button
                type="default"
                loading={salvandoParecer}
                style={{ borderColor: '#C99B53', color: '#C99B53', borderRadius: 6 }}
                onClick={() => void handleSalvarRecadastro('PENDENTE_CORRECAO')}
                icon={<ExclamationCircleOutlined />}
              >
                Apontar Pendência
              </Button>
              <Button
                type="primary"
                loading={salvandoParecer}
                style={{ background: '#1B5E3A', borderColor: '#1B5E3A', borderRadius: 6 }}
                onClick={() => void handleSalvarRecadastro('APROVADO')}
                icon={<CheckCircleOutlined />}
              >
                Deferir Cadastro / Recadastro
              </Button>
            </Space>
          </div>
        }
      >
        {alunoEmAnalise && (
          <div>
            {(alunoEmAnalise.status === 'APROVADO' || alunoEmAnalise.status === 'REPROVADO') && (
              <Alert
                type={alunoEmAnalise.status === 'APROVADO' ? 'success' : 'warning'}
                showIcon
                message={
                  alunoEmAnalise.status === 'APROVADO'
                    ? 'Cadastro / Recadastro já deferido'
                    : 'Cadastro / Recadastro indeferido'
                }
                description={
                  alunoEmAnalise.status === 'APROVADO'
                    ? 'Precisa liberar alteração de dados para este estudante após o deferimento? Reabra a edição abaixo.'
                    : 'O estudante também pode reenviar enquanto o prazo semestral estiver aberto, ou você pode reabrir diretamente para correção.'
                }
                action={
                  <Button
                    size="small"
                    icon={<UnlockOutlined />}
                    style={{ borderColor: '#C99B53', color: '#8C6214', fontWeight: 600 }}
                    onClick={() => abrirModalReabertura(alunoEmAnalise)}
                  >
                    Reabrir para Edição do Estudante
                  </Button>
                }
                style={{ marginBottom: 14, borderRadius: 6 }}
              />
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                padding: '10px 12px',
                background: '#F9F7F2',
                border: '1px solid #E6E0D4',
                borderRadius: 6,
                marginBottom: 14,
              }}
            >
              <Space size={[6, 6]} wrap>
                <Tag color={alunoEmAnalise.tipoSolicitacao === 'CADASTRO' ? 'geekblue' : 'default'}>
                  {alunoEmAnalise.tipoSolicitacao === 'CADASTRO' ? 'Cadastro (1ª vez)' : 'Recadastro Semestral'}
                </Tag>
                <Tag color={alunoEmAnalise.faixaReembolso === '100%' ? 'gold' : 'green'}>
                  Faixa {alunoEmAnalise.faixaReembolso}
                </Tag>
                <Tag
                  color={
                    alunoEmAnalise.status === 'APROVADO'
                      ? 'success'
                      : alunoEmAnalise.status === 'PENDENTE_CORRECAO'
                      ? 'warning'
                      : alunoEmAnalise.status === 'EM_ANALISE'
                      ? 'processing'
                      : 'error'
                  }
                >
                  {alunoEmAnalise.status === 'APROVADO'
                    ? 'Deferido'
                    : alunoEmAnalise.status === 'PENDENTE_CORRECAO'
                    ? 'Com Pendência'
                    : alunoEmAnalise.status === 'EM_ANALISE'
                    ? 'Em Análise'
                    : 'Indeferido'}
                </Tag>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Enviado em:{' '}
                  <strong>
                    {dayjs(
                      alunoEmAnalise.dataEnvio ||
                        alunoEmAnalise.assinaturaFacial?.dataHora ||
                        alunoEmAnalise.dataAtualizacao
                    ).format('DD/MM/YYYY HH:mm')}
                  </strong>
                </Text>
                {alunoEmAnalise.status === 'APROVADO' && alunoEmAnalise.deferidoPorNome && (
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    • Deferido por <strong>{alunoEmAnalise.deferidoPorNome}</strong>
                    {alunoEmAnalise.deferidoEm
                      ? ` (${dayjs(alunoEmAnalise.deferidoEm).format('DD/MM/YYYY HH:mm')})`
                      : ''}
                  </Text>
                )}
              </Space>
              {(() => {
                const obsTexto = justificativaRecadastro.trim() || alunoEmAnalise.motivoPendencia;
                const msg = `Olá ${alunoEmAnalise.nome}, aqui é da SEMEC Capivari (Transporte Universitário).${
                  obsTexto
                    ? ` Sobre o seu cadastro: ${obsTexto}`
                    : ' Entramos em contato referente ao seu cadastro no Transporte Universitário.'
                }`;
                const wppUrl = gerarLinkWhatsApp(alunoEmAnalise.telefone, msg);
                return wppUrl ? (
                  <Button
                    size="small"
                    icon={<WhatsAppOutlined />}
                    href={wppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      background: '#25D366',
                      borderColor: '#25D366',
                      color: '#FFFFFF',
                      fontWeight: 600,
                    }}
                  >
                    Chamar no WhatsApp
                  </Button>
                ) : null;
              })()}
            </div>

            <Divider plain>1. Dados Pessoais, Contato &amp; Endereço</Divider>
            <Descriptions
              bordered
              size="small"
              column={{ xs: 1, sm: 2 }}
              style={{ marginBottom: 14 }}
              labelStyle={{ fontWeight: 600, background: '#F9F7F2', width: 135 }}
            >
              <Descriptions.Item label="Nome Completo" span={2}>
                <Text strong copyable>
                  {alunoEmAnalise.nome}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="CPF">
                <Text copyable>{alunoEmAnalise.cpf || 'Não informado'}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="RG">
                <Text copyable>{alunoEmAnalise.rg || 'Não informado'}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="E-mail" span={2}>
                {alunoEmAnalise.email ? (
                  <Text copyable>{alunoEmAnalise.email}</Text>
                ) : (
                  <Text type="secondary">Não informado</Text>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Telefone / WhatsApp">
                <Text copyable>{alunoEmAnalise.telefone || 'Não informado'}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="CEP">
                {alunoEmAnalise.cep || 'Não informado'}
              </Descriptions.Item>
              <Descriptions.Item label="Endereço Completo" span={2}>
                {alunoEmAnalise.endereco || 'Não informado'}
                {alunoEmAnalise.numero ? `, nº ${alunoEmAnalise.numero}` : ''}
              </Descriptions.Item>
              <Descriptions.Item label="Bairro / Cidade" span={2}>
                {alunoEmAnalise.bairro || 'Não informado'} — Capivari/SP
              </Descriptions.Item>
            </Descriptions>

            <Divider plain>2. Dados Acadêmicos</Divider>
            <Descriptions
              bordered
              size="small"
              column={{ xs: 1, sm: 2 }}
              style={{ marginBottom: 14 }}
              labelStyle={{ fontWeight: 600, background: '#F9F7F2', width: 145 }}
            >
              <Descriptions.Item label="Instituição" span={2}>
                {alunoEmAnalise.instituicao || 'Não informado'}
              </Descriptions.Item>
              <Descriptions.Item label="Curso">
                {alunoEmAnalise.curso || 'Não informado'}
              </Descriptions.Item>
              <Descriptions.Item label="Cidade">
                {alunoEmAnalise.cidadeInstituicao || 'Não informado'}
              </Descriptions.Item>
            </Descriptions>

            <Divider plain>3. Domicílio Bancário &amp; PIX</Divider>
            <Descriptions
              bordered
              size="small"
              column={{ xs: 1, sm: 2 }}
              style={{ marginBottom: 14 }}
              labelStyle={{ fontWeight: 600, background: '#F9F7F2', width: 135 }}
            >
              <Descriptions.Item label="Banco" span={2}>
                {alunoEmAnalise.banco || 'Não informado'}
              </Descriptions.Item>
              <Descriptions.Item label="Agência">
                {alunoEmAnalise.agencia || 'Não informado'}
              </Descriptions.Item>
              <Descriptions.Item label="Conta">
                {alunoEmAnalise.conta || 'Não informado'}
              </Descriptions.Item>
              <Descriptions.Item label={`Chave PIX (${alunoEmAnalise.tipoChavePix})`} span={2}>
                <Text code copyable>
                  {alunoEmAnalise.chavePix || 'Não informado'}
                </Text>
              </Descriptions.Item>
            </Descriptions>

            {/* ANEXO III: COMPOSIÇÃO E RENDA FAMILIAR */}
            {((alunoEmAnalise.membrosFamilia && alunoEmAnalise.membrosFamilia.length > 0) ||
              alunoEmAnalise.faixaReembolso === '100%') && (
              <>
                <Divider plain>4. Anexo III — Membros e Renda Familiar</Divider>
                <div style={{ marginBottom: 16 }}>
                  {alunoEmAnalise.membrosFamilia && alunoEmAnalise.membrosFamilia.length > 0 ? (
                    <>
                      <Alert
                        type={somaRendaAlunoAnalise <= TETO_RENDA_FAIXA_100 ? 'success' : 'warning'}
                        showIcon
                        message={`Renda Familiar Total Declarada: R$ ${somaRendaAlunoAnalise.toFixed(2)} (Teto 100%: R$ ${TETO_RENDA_FAIXA_100.toFixed(2)})`}
                        style={{ marginBottom: 10, borderRadius: 6 }}
                      />
                      <Table
                        size="small"
                        pagination={false}
                        scroll={{ x: 480 }}
                        rowKey={(r, idx) => `${r.nomeCompleto}-${idx}`}
                        dataSource={alunoEmAnalise.membrosFamilia}
                        columns={[
                          { title: 'Nome Completo', dataIndex: 'nomeCompleto', key: 'nome' },
                          {
                            title: 'Data Nasc.',
                            dataIndex: 'dataNasc',
                            key: 'dataNasc',
                            render: (v: string) => v || '-',
                          },
                          { title: 'Parentesco', dataIndex: 'parentesco', key: 'par' },
                          {
                            title: 'Profissão',
                            dataIndex: 'profissao',
                            key: 'prof',
                            render: (v: string) => v || '-',
                          },
                          {
                            title: 'Renda',
                            dataIndex: 'renda',
                            key: 'renda',
                            align: 'right' as const,
                            render: (v: number) => `R$ ${(Number(v) || 0).toFixed(2)}`,
                          },
                        ]}
                      />
                    </>
                  ) : (
                    <Alert
                      type="info"
                      showIcon
                      message="Nenhum outro membro familiar informado (apenas o próprio requerente)"
                      style={{ borderRadius: 6 }}
                    />
                  )}
                </div>
              </>
            )}

            {/* ASSINATURA FACIAL */}
            {alunoEmAnalise.assinaturaFacial && (
              <>
                <Divider plain>5. Assinatura Digital Facial &amp; Aceite Legal</Divider>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    background: '#E8F5E9',
                    border: '1px solid #C8E6C9',
                    borderRadius: 6,
                    padding: 12,
                    marginBottom: 16,
                  }}
                >
                  {alunoEmAnalise.assinaturaFacial.fotoBase64 && (
                    <Image
                      src={alunoEmAnalise.assinaturaFacial.fotoBase64}
                      alt="Biometria Facial"
                      width={64}
                      height={64}
                      style={{ borderRadius: '50%', objectFit: 'cover', border: '2px solid #1B5E3A' }}
                    />
                  )}
                  <div style={{ fontSize: 12 }}>
                    <div>
                      <strong>Hash Biométrico:</strong>{' '}
                      <Text code>{alunoEmAnalise.assinaturaFacial.hashAssinatura}</Text>
                    </div>
                    <div style={{ marginTop: 2 }}>
                      <strong>Motor:</strong>{' '}
                      {alunoEmAnalise.assinaturaFacial.motor === 'UNIFACE_API'
                        ? 'UniFace ArcFace'
                        : 'Biometria Neural'}{' '}
                      • <strong>Confiança:</strong>{' '}
                      {(alunoEmAnalise.assinaturaFacial.scoreConfianca * 100).toFixed(0)}%
                      {alunoEmAnalise.assinaturaFacial.provaVidaValidada && (
                        <Tag color="cyan" style={{ marginLeft: 8 }}>
                          Prova de Vida Validada
                        </Tag>
                      )}
                      {alunoEmAnalise.assinaturaFacial.leuLeiEDecreto && (
                        <Tag color="success" style={{ marginLeft: 4 }}>
                          Aceite da Lei nº 5.103/2017 e Decreto nº 6.892/2019 confirmado
                        </Tag>
                      )}
                    </div>
                    <div style={{ color: '#59615C', marginTop: 2 }}>
                      Assinado em {dayjs(alunoEmAnalise.assinaturaFacial.dataHora).format('DD/MM/YYYY [às] HH:mm:ss')}
                    </div>
                  </div>
                </div>
              </>
            )}

            <Divider plain>6. Comprovação Documental Anexada</Divider>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text>1. Comprovante de Residência em Capivari</Text>
                {alunoEmAnalise.comprovanteResidenciaUrl ? (
                  <Button
                    size="small"
                    icon={<EyeOutlined />}
                    onClick={() => window.open(alunoEmAnalise.comprovanteResidenciaUrl, '_blank')}
                  >
                    Conferir Anexo
                  </Button>
                ) : (
                  <Tag color="default">Não anexado</Tag>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text>2. Atestado de Matrícula e Frequência</Text>
                {alunoEmAnalise.comprovanteMatriculaUrl ? (
                  <Button
                    size="small"
                    icon={<EyeOutlined />}
                    onClick={() => window.open(alunoEmAnalise.comprovanteMatriculaUrl, '_blank')}
                  >
                    Conferir Anexo
                  </Button>
                ) : (
                  <Tag color="default">Não anexado</Tag>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text strong={alunoEmAnalise.faixaReembolso === '100%'} style={alunoEmAnalise.faixaReembolso === '100%' ? { color: '#C99B53' } : undefined}>
                  3. {alunoEmAnalise.faixaReembolso === '100%' ? 'Comprovantes de Renda / Documentos (100%)' : 'Documentos Complementares (RG/CPF, BB, Empresa)'}
                </Text>
                {alunoEmAnalise.declaracaoCustoUrl ? (
                  <Button
                    size="small"
                    icon={<EyeOutlined />}
                    onClick={() => window.open(alunoEmAnalise.declaracaoCustoUrl, '_blank')}
                  >
                    Conferir Anexo
                  </Button>
                ) : (
                  <Tag color="default">Não anexado</Tag>
                )}
              </div>
            </div>

            <Divider plain>Parecer da SEMEC Capivari</Divider>
            <div style={{ marginBottom: 16 }}>
              <Text strong style={{ color: '#1F2421' }}>Faixa Oficial de Enquadramento:</Text>
              <div style={{ marginTop: 8 }}>
                <Radio.Group
                  value={faixaDefinida}
                  onChange={(e) => setFaixaDefinida(e.target.value)}
                  buttonStyle="solid"
                  className="semec-radio-wrap"
                >
                  <Radio.Button value="75%">Faixa Regulamentar (75%)</Radio.Button>
                  <Radio.Button value="100%">Faixa Integral (100%)</Radio.Button>
                </Radio.Group>
              </div>
              {faixaDefinida === '100%' &&
                (!alunoEmAnalise?.membrosFamilia || alunoEmAnalise.membrosFamilia.length === 0) && (
                  <Alert
                    type="warning"
                    showIcon
                    message="Anexo III sem membros declarados"
                    description="O estudante não enviou lista de membros familiares para 100% (ou declarou residir sozinho). Ao deferir em 100%, o Anexo III do PDF será emitido constando apenas o próprio requerente."
                    style={{ marginTop: 10, borderRadius: 6 }}
                  />
                )}
            </div>

            <div>
              <Text strong style={{ color: '#1F2421' }}>Motivo / Justificativa Técnica:</Text>
              <TextArea
                rows={3}
                value={justificativaRecadastro}
                onChange={(e) => setJustificativaRecadastro(e.target.value)}
                placeholder="Obrigatório ao apontar pendência ou indeferir (será exibido ao estudante)..."
                style={{ marginTop: 6, borderRadius: 6 }}
              />
            </div>
          </div>
        )}
      </Drawer>

      {/* ================= DRAWER LARGO: AUDITORIA DE PROTOCOLO MENSAL (FASE 2) ================= */}
      <Drawer
        title={
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 16, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700 }}>
                Auditoria do Protocolo: {protocoloEmAnalise?.codigoHash}
              </span>
              <Tag style={{ background: '#F9F7F2', borderColor: '#E6E0D4', color: '#1F2421' }}>
                {protocoloEmAnalise?.tipoTransporte === 'FRETADO' ? 'Nota Fiscal' : 'Lote de Cupons'}
              </Tag>
            </div>
            {protocoloEmAnalise && (
              <Button
                size="small"
                icon={<FilePdfOutlined />}
                style={{ borderColor: '#1B5E3A', color: '#1B5E3A' }}
                onClick={() => {
                  const alunoRef = todosAlunos.find((a) => a.id === protocoloEmAnalise.alunoId);
                  gerarPdfAnexoIV(protocoloEmAnalise, alunoRef)
                    .then(() => message.success('Anexo IV (Protocolo + Recibo) baixado em PDF!'))
                    .catch(() => message.error('Erro ao gerar PDF.'));
                }}
              >
                Baixar Anexo IV (PDF)
              </Button>
            )}
          </div>
        }
        placement="right"
        width={850}
        onClose={() => setDrawerProtocoloOpen(false)}
        open={drawerProtocoloOpen}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <Button
              danger
              loading={salvandoParecer}
              onClick={() => void handleSalvarProtocolo('REPROVADO')}
              icon={<CloseCircleOutlined />}
              style={{ borderRadius: 6 }}
            >
              Indeferir Despesa
            </Button>
            <Space>
              <Button
                type="default"
                loading={salvandoParecer}
                style={{ borderColor: '#C99B53', color: '#C99B53', borderRadius: 6 }}
                onClick={() => void handleSalvarProtocolo('PENDENTE_CORRECAO')}
                icon={<ExclamationCircleOutlined />}
              >
                Apontar Pendência
              </Button>
              <Button
                type="primary"
                loading={salvandoParecer}
                style={{ background: '#1B5E3A', borderColor: '#1B5E3A', borderRadius: 6 }}
                onClick={() => void handleSalvarProtocolo('APROVADO_PAGAMENTO')}
                icon={<CheckCircleOutlined />}
              >
                Autorizar Repasse (R$ {protocoloEmAnalise?.valorReembolsoEstimado.toFixed(2)})
              </Button>
            </Space>
          </div>
        }
      >
        {protocoloEmAnalise && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 24 }}>
            {/* COLUNA ESQUERDA: COMPROVANTES */}
            <div style={{ borderRight: '1px solid #E6E0D4', paddingRight: 18 }}>
              <Title level={5} style={{ margin: 0, marginBottom: 12, color: '#1F2421' }}>
                Comprovantes Anexados
              </Title>

              {protocoloEmAnalise.tipoTransporte === 'FRETADO' ? (
                <div>
                  <div style={{ marginBottom: 10 }}>
                    <Text strong style={{ fontSize: 13 }}>{protocoloEmAnalise.nfArquivoNome || 'Nota_Fiscal.pdf'}</Text>
                  </div>
                  {protocoloEmAnalise.nfArquivoUrl ? (
                    <>
                      <div
                        style={{
                          border: '1px solid #E6E0D4',
                          borderRadius: 6,
                          overflow: 'hidden',
                          background: '#F9F7F2',
                          textAlign: 'center',
                          padding: 8,
                        }}
                      >
                        <Image
                          src={protocoloEmAnalise.nfArquivoUrl}
                          alt="Nota Fiscal"
                          style={{ maxHeight: 360, objectFit: 'contain' }}
                        />
                      </div>
                      <div style={{ textAlign: 'center', marginTop: 10 }}>
                        <Button
                          size="small"
                          icon={<EyeOutlined />}
                          onClick={() => window.open(protocoloEmAnalise.nfArquivoUrl, '_blank')}
                        >
                          Abrir Documento em Nova Aba
                        </Button>
                      </div>
                    </>
                  ) : (
                    <Alert
                      type="warning"
                      showIcon
                      message="Nenhum arquivo de Nota Fiscal anexado neste protocolo."
                    />
                  )}
                </div>
              ) : (
                <div>
                  <Text strong style={{ fontSize: 13 }}>
                    Cupons Fiscais Diários do Lote ({protocoloEmAnalise.cupons?.length || 0}):
                  </Text>
                  <div style={{ marginTop: 10, maxHeight: 440, overflowY: 'auto' }}>
                    <Collapse
                      size="small"
                      style={{ background: '#F9F7F2', borderColor: '#E6E0D4' }}
                      items={(protocoloEmAnalise.cupons || []).map((c, idx) => {
                        const urlSefaz = c.qrCodeUrl || gerarUrlConsultaSefaz(c.chaveAcesso);
                        return {
                          key: c.id || String(idx),
                          label: (
                            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', paddingRight: 8 }}>
                              <span>
                                <strong>#{idx + 1}</strong> • {c.dataEmissao} — {c.numero}
                              </span>
                              <span style={{ fontWeight: 700, color: '#1B5E3A' }} className="tabular-nums">
                                R$ {c.valor.toFixed(2)}
                              </span>
                            </div>
                          ),
                          children: (
                            <div style={{ fontSize: 12 }}>
                              <div>
                                <strong>CNPJ Emissor:</strong> {c.cnpjEmissor}
                              </div>
                              <div style={{ marginTop: 4 }}>
                                <strong>Chave / Código QR (44 dígitos):</strong>
                                <div
                                  style={{
                                    fontFamily: 'monospace',
                                    fontSize: 11,
                                    background: '#FFF',
                                    padding: '3px 6px',
                                    borderRadius: 4,
                                    border: '1px solid #E6E0D4',
                                    wordBreak: 'break-all',
                                    marginTop: 2,
                                  }}
                                >
                                  <Text copyable={{ text: c.chaveAcesso }} style={{ fontSize: 11, fontFamily: 'monospace' }}>
                                    {c.chaveAcesso}
                                  </Text>
                                </div>
                              </div>
                              <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <Button
                                  type="primary"
                                  size="small"
                                  icon={<SafetyCertificateOutlined />}
                                  href={urlSefaz}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
                                >
                                  Confirmar Veracidade na SEFAZ <ExportOutlined />
                                </Button>
                                {c.comprovanteFotoUrl && (
                                  <Button
                                    size="small"
                                    icon={<EyeOutlined />}
                                    onClick={() => window.open(c.comprovanteFotoUrl, '_blank')}
                                  >
                                    Ver Foto
                                  </Button>
                                )}
                              </div>
                            </div>
                          ),
                        };
                      })}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* COLUNA DIREITA: DADOS E AUDITORIA */}
            <div>
              <Title level={5} style={{ margin: 0, marginBottom: 12, color: '#1F2421' }}>
                Dados Extraídos & Cálculos
              </Title>

              {protocoloEmAnalise.tipoTransporte === 'FRETADO' && (
                <div style={{ background: '#F9F7F2', padding: 12, borderRadius: 6, border: '1px solid #E6E0D4', marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <Text strong style={{ fontSize: 12 }}>Extração Documental:</Text>
                    <Tag style={{ background: '#E8F5E9', color: '#1B5E3A', borderColor: '#C8E6C9' }}>
                      Confiabilidade {protocoloEmAnalise.confiancaIa || 'ALTA'}
                    </Tag>
                  </div>
                  <div><strong>Empresa:</strong> {protocoloEmAnalise.empresaTransporte}</div>
                  <div><strong>NF:</strong> {protocoloEmAnalise.nfNumero}</div>
                  <div><strong>CNPJ:</strong> {protocoloEmAnalise.nfCnpj}</div>
                  <div><strong>Emissão:</strong> {protocoloEmAnalise.nfDataEmissao}</div>
                  {protocoloEmAnalise.nfChaveAcesso && (
                    <div style={{ marginTop: 8 }}>
                      <strong>Chave / QR Code:</strong>
                      <div style={{ fontFamily: 'monospace', fontSize: 11, wordBreak: 'break-all', marginTop: 2 }}>
                        <Text copyable={{ text: protocoloEmAnalise.nfChaveAcesso }} style={{ fontSize: 11, fontFamily: 'monospace' }}>
                          {protocoloEmAnalise.nfChaveAcesso}
                        </Text>
                      </div>
                      <Button
                        type="primary"
                        size="small"
                        icon={<SafetyCertificateOutlined />}
                        href={
                          protocoloEmAnalise.nfQrCodeUrl ||
                          gerarUrlConsultaSefaz(protocoloEmAnalise.nfChaveAcesso)
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ marginTop: 6, background: '#1B5E3A', borderColor: '#1B5E3A' }}
                      >
                        Confirmar Veracidade na SEFAZ <ExportOutlined />
                      </Button>
                    </div>
                  )}
                </div>
              )}

              <Card size="small" className="semec-card" style={{ marginBottom: 16, background: '#FFFFFF' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text type="secondary">Base Comprovada:</Text>
                  <strong className="tabular-nums">R$ {protocoloEmAnalise.valorTotalComprovado.toFixed(2)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text type="secondary">Faixa do Estudante:</Text>
                  <Tag style={{ background: '#FFF8E1', color: '#C99B53', borderColor: '#FFE082' }}>
                    Faixa {protocoloEmAnalise.faixaAplicada}
                  </Tag>
                </div>
                <Divider style={{ margin: '8px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text strong>Valor Homologado:</Text>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#1B5E3A' }} className="tabular-nums">
                    R$ {protocoloEmAnalise.valorReembolsoEstimado.toFixed(2)}
                  </div>
                </div>
              </Card>

              <div style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <Text strong style={{ color: '#1F2421' }}>Destinatário do Repasse:</Text>
                  {(() => {
                    const alunoRef = todosAlunos.find((a) => a.id === protocoloEmAnalise.alunoId);
                    const obs = justificativaProtocolo.trim() || protocoloEmAnalise.motivoPendencia;
                    const msg = `Olá ${protocoloEmAnalise.alunoNome}, aqui é da SEMEC Capivari (Transporte Universitário) sobre o protocolo ${protocoloEmAnalise.codigoHash} (${formatarMesReferencia(protocoloEmAnalise.mesReferencia)}).${
                      obs ? ` Observação: ${obs}` : ''
                    }`;
                    const wppUrl = gerarLinkWhatsApp(alunoRef?.telefone, msg);
                    return wppUrl ? (
                      <Button
                        size="small"
                        icon={<WhatsAppOutlined />}
                        href={wppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          background: '#25D366',
                          borderColor: '#25D366',
                          color: '#FFFFFF',
                          fontWeight: 600,
                        }}
                      >
                        WhatsApp do Estudante
                      </Button>
                    ) : null;
                  })()}
                </div>
                <div style={{ fontSize: 13, marginTop: 4 }}>
                  <div><strong>Estudante:</strong> {protocoloEmAnalise.alunoNome}</div>
                  <div><strong>CPF:</strong> {protocoloEmAnalise.alunoCpf}</div>
                  <div><strong>Chave PIX:</strong> <Text code copyable>{protocoloEmAnalise.alunoChavePix}</Text></div>
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <Text strong style={{ color: '#1F2421' }}>Despacho / Notificação ao Estudante:</Text>
                <TextArea
                  rows={2}
                  value={justificativaProtocolo}
                  onChange={(e) => setJustificativaProtocolo(e.target.value)}
                  placeholder="Obrigatório ao apontar pendência ou indeferir a despesa..."
                  style={{ marginTop: 6, borderRadius: 6 }}
                />
              </div>

              <Divider plain>Trilha de Auditoria</Divider>
              <Timeline
                style={{ marginTop: 12 }}
                items={protocoloEmAnalise.historicoAuditoria.map((h, i) => ({
                  key: i,
                  children: (
                    <div>
                      <Text strong style={{ fontSize: 12 }}>{h.acao}</Text>
                      <div style={{ fontSize: 11, color: '#59615C' }}>
                        {dayjs(h.data).format('DD/MM/YYYY HH:mm')} — {h.autor}
                      </div>
                      {h.observacao && (
                        <div style={{ fontSize: 11, color: '#A83A28', marginTop: 2 }}>
                          Obs: {h.observacao}
                        </div>
                      )}
                    </div>
                  ),
                }))}
              />
            </div>
          </div>
        )}
      </Drawer>

      {/* ================= MODAL: REABRIR CADASTRO / RECADASTRO PARA EDIÇÃO ================= */}
      <Modal
        open={Boolean(alunoParaReabrir)}
        onCancel={() => {
          if (!reabrindoCadastro) setAlunoParaReabrir(null);
        }}
        footer={null}
        width={500}
        destroyOnHidden
        title={
          <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700, color: '#1F2421' }}>
            Reabrir Cadastro / Recadastro para Edição
          </span>
        }
      >
        {alunoParaReabrir && (
          <div>
            <Alert
              type="info"
              showIcon
              message={`Liberar edição para ${alunoParaReabrir.nome}?`}
              description="O status retornará para 'Com Pendência (PENDENTE_CORRECAO)', destravando o formulário do estudante mesmo após deferimento ou indeferimento, com registro na Auditoria."
              style={{ marginBottom: 14, borderRadius: 6 }}
            />

            <div style={{ marginBottom: 14 }}>
              <Text strong style={{ display: 'block', marginBottom: 6, color: '#1F2421' }}>
                Motivo / Orientação para o Estudante e Auditoria (obrigatório):
              </Text>
              <TextArea
                rows={3}
                value={motivoReabertura}
                onChange={(e) => setMotivoReabertura(e.target.value)}
                placeholder="Ex: Estudante informou mudança de curso/endereço ou correção de documento anexado."
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button disabled={reabrindoCadastro} onClick={() => setAlunoParaReabrir(null)}>
                Cancelar
              </Button>
              <Button
                type="primary"
                loading={reabrindoCadastro}
                icon={<UnlockOutlined />}
                style={{ background: '#1B5E3A', borderColor: '#1B5E3A', fontWeight: 600 }}
                onClick={() => void handleConfirmarReabertura()}
              >
                Confirmar Reabertura
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Layout>
  );
};
