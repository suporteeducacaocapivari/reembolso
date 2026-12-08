import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import type {
  AlunoCadastro,
  ProtocoloMensal,
  CupomFiscalItem,
  FaixaReembolso,
  StatusRecadastro,
  StatusProtocolo,
  EmpresaTransporte,
  ConfiguracaoPrazos,
  ModuloAuditoria,
  RegistroAuditoriaSistema,
} from '../types';
import { ALUNOS_MOCK, PROTOCOLOS_MOCK } from '../mocks/initialData';
import { isSupabaseConfigured } from '../services/supabaseClient';
import { useAuth } from './AuthContext';
import {
  carregarAlunosDb,
  carregarProtocolosDb,
  salvarRecadastroDb,
  fecharMesAlunoDb,
  julgarRecadastroDb,
  inserirProtocoloDb,
  julgarProtocoloDb,
  carregarEmpresasDb,
  salvarEmpresaDb,
  removerEmpresaDb,
  carregarConfigPrazosDb,
  salvarConfigPrazosDb,
  carregarAuditoriaSistemaDb,
  registrarAuditoriaSistemaDb,
} from '../services/databaseService';
import dayjs from 'dayjs';

interface AppContextType {
  // Perfil Atual
  perfil: 'ALUNO' | 'SECRETARIA';
  setPerfil: (p: 'ALUNO' | 'SECRETARIA') => void;

  // Aluno Ativo (para ALUNO: sempre o próprio usuário; para DEV: selecionável)
  alunoAtual: AlunoCadastro;
  setAlunoAtualId: (id: string) => void;
  todosAlunos: AlunoCadastro[];

  // Operações de Aluno
  atualizarCadastroAluno: (
    dados: Partial<AlunoCadastro>
  ) => Promise<{ ok: boolean; error?: string }>;
  fecharMesAluno: (mesReferencia: string) => Promise<void>;
  submeterProtocoloMensal: (
    protocolo: Omit<ProtocoloMensal, 'id' | 'codigoHash' | 'dataEnvio' | 'historicoAuditoria'>
  ) => Promise<{ ok: boolean; protocolo?: ProtocoloMensal; error?: string }>;

  // Cupons da Linha Circular em rascunho (isolados por aluno + mês)
  obterCuponsRascunho: (alunoId: string, mesReferencia: string) => CupomFiscalItem[];
  adicionarCupomRascunho: (
    alunoId: string,
    mesReferencia: string,
    cupom: CupomFiscalItem
  ) => { sucesso: boolean; mensagem?: string };
  removerCupomRascunho: (alunoId: string, mesReferencia: string, cupomId: string) => void;
  limparCuponsRascunho: (alunoId: string, mesReferencia: string) => void;
  todasChavesUsadas: Set<string>;

  // Operações da Secretaria
  protocolos: ProtocoloMensal[];
  empresasTransporte: EmpresaTransporte[];
  configPrazos: ConfiguracaoPrazos;
  auditoriaSistema: RegistroAuditoriaSistema[];
  atualizarConfigPrazos: (
    novaConfig: ConfiguracaoPrazos
  ) => Promise<{ ok: boolean; error?: string }>;
  salvarEmpresaTransporte: (
    empresa: Omit<EmpresaTransporte, 'id'> & { id?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  removerEmpresaTransporte: (id: string) => Promise<{ ok: boolean; error?: string }>;
  julgarRecadastro: (
    alunoId: string,
    status: StatusRecadastro,
    faixa?: FaixaReembolso,
    motivo?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  julgarProtocolo: (
    protocoloId: string,
    status: StatusProtocolo,
    motivo?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  recarregarAuditoriaSistema: () => Promise<void>;
  sincronizarEmailAlunoLocal: (userId: string, emailAntigo: string, novoEmail: string) => void;

  // API Key do Gemini
  geminiApiKey: string;
  setGeminiApiKey: (key: string) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);
const RASCUNHO_STORAGE_KEY = 'SEMEC_CUPONS_RASCUNHO_V2';
const CONFIG_PRAZOS_STORAGE_KEY = 'SEMEC_CONFIG_PRAZOS_V1';
const AUDITORIA_STORAGE_KEY = 'SEMEC_AUDITORIA_SISTEMA_V1';

const DEFAULT_CONFIG_PRAZOS: ConfiguracaoPrazos = {
  recadastroAtivo: true,
  recadastroInicio: dayjs().startOf('month').format('YYYY-MM-DD'),
  recadastroFim: dayjs().add(60, 'day').format('YYYY-MM-DD'),
  prestacaoAtiva: true,
  prestacaoDiaInicio: 1,
  prestacaoDiaLimite: 30,
};

function chaveRascunho(alunoId: string, mesReferencia: string): string {
  return `${alunoId}__${mesReferencia}`;
}

function criarAlunoInicialParaUsuario(user: {
  id: string;
  nome: string;
  email: string;
  cpf?: string;
}): AlunoCadastro {
  return {
    id: user.id,
    userId: user.id,
    tipoSolicitacao: 'CADASTRO',
    nome: user.nome || 'Estudante',
    rg: '',
    cpf: user.cpf || '',
    email: user.email || '',
    telefone: '',
    endereco: '',
    numero: '',
    bairro: '',
    instituicao: '',
    cidadeInstituicao: '',
    curso: '',
    banco: '001 - Banco do Brasil',
    agencia: '',
    conta: '',
    chavePix: user.cpf || '',
    tipoChavePix: 'CPF',
    faixaReembolso: '75%',
    status: 'PENDENTE_CORRECAO',
    motivoPendencia:
      'Complete e submeta seu Requerimento inicial (Fase 1) para análise e homologação da SEMEC.',
    dataAtualizacao: new Date().toISOString(),
    mesesFechados: [],
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [perfil, setPerfil] = useState<'ALUNO' | 'SECRETARIA'>('ALUNO');

  // Lista de Alunos — não grava dados sensíveis em localStorage quando Supabase está ativo
  const [todosAlunos, setTodosAlunos] = useState<AlunoCadastro[]>(() => {
    if (isSupabaseConfigured) return [];
    return ALUNOS_MOCK;
  });

  const [alunoAtualId, setAlunoAtualId] = useState<string>(() =>
    isSupabaseConfigured ? '' : ALUNOS_MOCK[0]?.id || ''
  );

  // Lista de Protocolos
  const [protocolos, setProtocolos] = useState<ProtocoloMensal[]>(() => {
    if (isSupabaseConfigured) return [];
    return PROTOCOLOS_MOCK;
  });

  // Configurações de Calendário e Prazos (Admin)
  const [configPrazos, setConfigPrazos] = useState<ConfiguracaoPrazos>(() => {
    try {
      const saved = localStorage.getItem(CONFIG_PRAZOS_STORAGE_KEY);
      return saved ? { ...DEFAULT_CONFIG_PRAZOS, ...JSON.parse(saved) } : DEFAULT_CONFIG_PRAZOS;
    } catch {
      return DEFAULT_CONFIG_PRAZOS;
    }
  });

  // Histórico de Auditoria Administrativa (quem alterou prazos, deferiu, indeferiu etc.)
  const [auditoriaSistema, setAuditoriaSistema] = useState<RegistroAuditoriaSistema[]>(() => {
    try {
      const saved = localStorage.getItem(AUDITORIA_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Empresas Transportadoras Cadastradas (Art. 7º e 8º Decreto 6.892/2019)
  const [empresasTransporte, setEmpresasTransporte] = useState<EmpresaTransporte[]>(() =>
    isSupabaseConfigured
      ? []
      : [
          {
            id: 'emp-1',
            razaoSocial: 'TransCapivari Fretamento Universitário Ltda',
            cnpj: '12.345.678/0001-90',
            registroArtesp: 'ARTESP-SP-44102',
            validadeCrc: '2027-06-30',
            status: 'REGULAR',
          },
          {
            id: 'emp-2',
            razaoSocial: 'Viação Rápido Capivari Transportes Ltda',
            cnpj: '98.765.432/0001-10',
            registroArtesp: 'ARTESP-SP-11890',
            validadeCrc: '2027-03-31',
            status: 'REGULAR',
          },
        ]
  );

  // Cupons fiscais em rascunho separados por `${alunoId}__${mesReferencia}` e persistidos em sessionStorage
  const [rascunhosPorChave, setRascunhosPorChave] = useState<Record<string, CupomFiscalItem[]>>(() => {
    try {
      const saved = sessionStorage.getItem(RASCUNHO_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(RASCUNHO_STORAGE_KEY, JSON.stringify(rascunhosPorChave));
    } catch {
      // ignora caso cota de sessionStorage exceda
    }
  }, [rascunhosPorChave]);

  // API Key Gemini
  const [geminiApiKey, setGeminiApiKeyState] = useState<string>(() => {
    return localStorage.getItem('GEMINI_API_KEY') || '';
  });

  const setGeminiApiKey = (key: string) => {
    setGeminiApiKeyState(key);
    if (key) {
      localStorage.setItem('GEMINI_API_KEY', key);
    } else {
      localStorage.removeItem('GEMINI_API_KEY');
    }
  };

  // Sincronização com o Banco de Dados ao autenticar (não dispara ao atualizar apenas foto/nome no perfil)
  const authUserId = user?.id;
  const authUserRole = user?.role;
  const authUserEmail = user?.email;
  const authUserNome = user?.nome;
  const authUserCpf = user?.cpf;

  useEffect(() => {
    if (!isSupabaseConfigured || !authUserId || !authUserRole) return;
    let ativo = true;

    (async () => {
      const [alunosDb, protocolosDb, empresasDb, configDb, auditoriaDb] = await Promise.all([
        carregarAlunosDb(),
        carregarProtocolosDb(),
        carregarEmpresasDb(),
        carregarConfigPrazosDb(),
        authUserRole === 'ADMIN' || authUserRole === 'DEV'
          ? carregarAuditoriaSistemaDb()
          : Promise.resolve(null),
      ]);
      if (!ativo) return;

      if (alunosDb) {
        setTodosAlunos(alunosDb);
        if (authUserRole === 'DEV' && alunosDb.length > 0) {
          setAlunoAtualId((prev) => prev || alunosDb[0].id);
        }
      }
      if (protocolosDb) {
        setProtocolos(protocolosDb);
      }
      if (empresasDb) {
        setEmpresasTransporte(empresasDb);
      }
      if (configDb) {
        setConfigPrazos(configDb);
        try {
          localStorage.setItem(CONFIG_PRAZOS_STORAGE_KEY, JSON.stringify(configDb));
        } catch {
          // ignora
        }
      }
      if (auditoriaDb && auditoriaDb.length > 0) {
        setAuditoriaSistema(auditoriaDb);
        try {
          localStorage.setItem(AUDITORIA_STORAGE_KEY, JSON.stringify(auditoriaDb));
        } catch {
          // ignora
        }
      }
    })();

    return () => {
      ativo = false;
    };
  }, [authUserId, authUserRole]);

  // Resolve o aluno ativo respeitando rigorosamente o isolamento de perfis
  const alunoAtual: AlunoCadastro = useMemo(() => {
    if (authUserId && authUserRole === 'ALUNO') {
      const meuRegistro = todosAlunos.find(
        (a) =>
          (a.userId && a.userId === authUserId) ||
          a.id === authUserId ||
          (a.email && authUserEmail && a.email.toLowerCase() === authUserEmail.toLowerCase())
      );
      return (
        meuRegistro ||
        criarAlunoInicialParaUsuario({
          id: authUserId,
          nome: authUserNome || 'Estudante',
          email: authUserEmail || '',
          cpf: authUserCpf,
        })
      );
    }

    const selecionado = todosAlunos.find((a) => a.id === alunoAtualId);
    if (selecionado) return selecionado;
    if (todosAlunos.length > 0) return todosAlunos[0];
    if (authUserId) {
      return criarAlunoInicialParaUsuario({
        id: authUserId,
        nome: authUserNome || 'Estudante',
        email: authUserEmail || '',
        cpf: authUserCpf,
      });
    }
    return ALUNOS_MOCK[0];
  }, [authUserId, authUserRole, authUserEmail, authUserNome, authUserCpf, todosAlunos, alunoAtualId]);

  // Trava antifraude global: chaves de 44 dígitos de Cupons + Notas Fiscais (Fretado) + Rascunhos
  const todasChavesUsadas = useMemo(() => {
    const set = new Set<string>();
    protocolos.forEach((p) => {
      if (p.nfChaveAcesso) {
        const limpa = p.nfChaveAcesso.replace(/\D/g, '');
        if (limpa.length === 44) set.add(limpa);
        else if (p.nfChaveAcesso.trim()) set.add(p.nfChaveAcesso.trim());
      }
      p.cupons?.forEach((c) => {
        if (c.chaveAcesso) set.add(c.chaveAcesso.trim());
      });
    });
    Object.values(rascunhosPorChave).forEach((lista) => {
      lista.forEach((c) => {
        if (c.chaveAcesso) set.add(c.chaveAcesso.trim());
      });
    });
    return set;
  }, [protocolos, rascunhosPorChave]);

  // Atualizar cadastro do aluno (com await e retorno real do UUID do banco)
  const atualizarCadastroAluno = useCallback(
    async (dados: Partial<AlunoCadastro>): Promise<{ ok: boolean; error?: string }> => {
      const agoraIso = new Date().toISOString();
      const atualizado: AlunoCadastro = {
        ...alunoAtual,
        ...dados,
        userId: alunoAtual.userId || (user?.role === 'ALUNO' ? user.id : undefined),
        status: 'EM_ANALISE',
        dataAtualizacao: agoraIso,
        dataEnvio: dados.dataEnvio || dados.assinaturaFacial?.dataHora || agoraIso,
        motivoPendencia: undefined,
      };

      const res = await salvarRecadastroDb(atualizado);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }

      const registroFinal: AlunoCadastro = {
        ...atualizado,
        id: res.id || atualizado.id,
      };

      setTodosAlunos((prev) => {
        const existe = prev.some(
          (a) => a.id === alunoAtual.id || a.id === registroFinal.id || a.cpf === registroFinal.cpf
        );
        if (existe) {
          return prev.map((a) =>
            a.id === alunoAtual.id || a.id === registroFinal.id || a.cpf === registroFinal.cpf
              ? registroFinal
              : a
          );
        }
        return [registroFinal, ...prev];
      });
      setAlunoAtualId(registroFinal.id);
      return { ok: true };
    },
    [alunoAtual, user]
  );

  // Fechar mês de referência (persistido no estado e no Supabase)
  const fecharMesAluno = useCallback(
    async (mesReferencia: string): Promise<void> => {
      const atuais = alunoAtual.mesesFechados || [];
      if (atuais.includes(mesReferencia)) return;
      const novos = [...atuais, mesReferencia];

      setTodosAlunos((prev) =>
        prev.map((a) => (a.id === alunoAtual.id ? { ...a, mesesFechados: novos } : a))
      );
      await fecharMesAlunoDb(alunoAtual.id, novos);
    },
    [alunoAtual]
  );

  // Rascunhos de cupons por (alunoId, mesReferencia)
  const obterCuponsRascunho = useCallback(
    (alunoId: string, mesReferencia: string): CupomFiscalItem[] => {
      return rascunhosPorChave[chaveRascunho(alunoId, mesReferencia)] || [];
    },
    [rascunhosPorChave]
  );

  const adicionarCupomRascunho = useCallback(
    (
      alunoId: string,
      mesReferencia: string,
      novoCupom: CupomFiscalItem
    ): { sucesso: boolean; mensagem?: string } => {
      const chave = novoCupom.chaveAcesso.trim();
      if (todasChavesUsadas.has(chave)) {
        return {
          sucesso: false,
          mensagem: `A chave de acesso "${chave}" já foi utilizada anteriormente em outro lote ou prestação de contas! Duplicidade detectada pela trava antifraude.`,
        };
      }
      const k = chaveRascunho(alunoId, mesReferencia);
      setRascunhosPorChave((prev) => ({
        ...prev,
        [k]: [...(prev[k] || []), novoCupom],
      }));
      return { sucesso: true };
    },
    [todasChavesUsadas]
  );

  const removerCupomRascunho = useCallback(
    (alunoId: string, mesReferencia: string, cupomId: string) => {
      const k = chaveRascunho(alunoId, mesReferencia);
      setRascunhosPorChave((prev) => ({
        ...prev,
        [k]: (prev[k] || []).filter((c) => c.id !== cupomId),
      }));
    },
    []
  );

  const limparCuponsRascunho = useCallback((alunoId: string, mesReferencia: string) => {
    const k = chaveRascunho(alunoId, mesReferencia);
    setRascunhosPorChave((prev) => {
      const copia = { ...prev };
      delete copia[k];
      return copia;
    });
  }, []);

  // Submeter protocolo de reembolso mensal (com trava antifraude para NF e UUID real do banco)
  const submeterProtocoloMensal = useCallback(
    async (
      dados: Omit<ProtocoloMensal, 'id' | 'codigoHash' | 'dataEnvio' | 'historicoAuditoria'>
    ): Promise<{ ok: boolean; protocolo?: ProtocoloMensal; error?: string }> => {
      if (dados.nfChaveAcesso) {
        const chaveLimpa = dados.nfChaveAcesso.replace(/\D/g, '');
        const chaveCheck = chaveLimpa.length === 44 ? chaveLimpa : dados.nfChaveAcesso.trim();
        if (chaveCheck && todasChavesUsadas.has(chaveCheck)) {
          return {
            ok: false,
            error: `Trava antifraude: a chave de acesso "${chaveCheck}" já foi utilizada em outro protocolo!`,
          };
        }
      }

      const hash = 'PROTO-' + Math.random().toString(36).substring(2, 8).toUpperCase();
      const agora = new Date().toISOString();
      const rascunho: ProtocoloMensal = {
        ...dados,
        id: 'prot-' + Date.now(),
        codigoHash: hash,
        dataEnvio: agora,
        historicoAuditoria: [
          {
            data: agora,
            autor: `${dados.alunoNome} (Aluno)`,
            acao: 'Protocolo de prestação de contas submetido digitalmente',
          },
        ],
      };

      const res = await inserirProtocoloDb(rascunho);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }

      const salvo: ProtocoloMensal = {
        ...rascunho,
        id: res.id || rascunho.id,
      };

      setProtocolos((prev) => [salvo, ...prev]);
      return { ok: true, protocolo: salvo };
    },
    [todasChavesUsadas]
  );

  const registrarEventoAuditoria = useCallback(
    async (modulo: ModuloAuditoria, acao: string, alvo: string, detalhes?: string) => {
      const novoBase: Omit<RegistroAuditoriaSistema, 'id'> = {
        dataHora: new Date().toISOString(),
        usuarioId: user?.id,
        usuarioNome: user?.nome || 'Secretaria SEMEC',
        usuarioEmail: user?.email || 'semec@capivari.sp.gov.br',
        usuarioPerfil: user?.role || 'ADMIN',
        modulo,
        acao,
        alvo,
        detalhes,
      };
      const localId = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const registroLocal: RegistroAuditoriaSistema = { ...novoBase, id: localId };
      setAuditoriaSistema((prev) => {
        const atualizado = [registroLocal, ...prev].slice(0, 500);
        try {
          localStorage.setItem(AUDITORIA_STORAGE_KEY, JSON.stringify(atualizado));
        } catch {
          // ignora
        }
        return atualizado;
      });
      const res = await registrarAuditoriaSistemaDb(novoBase);
      if (res.ok && res.id) {
        setAuditoriaSistema((prev) => {
          const atualizado = prev.map((r) => (r.id === localId ? { ...r, id: res.id! } : r));
          try {
            localStorage.setItem(AUDITORIA_STORAGE_KEY, JSON.stringify(atualizado));
          } catch {
            // ignora
          }
          return atualizado;
        });
      }
    },
    [user]
  );

  // Julgamento de recadastro (Secretaria)
  const julgarRecadastro = useCallback(
    async (
      alunoId: string,
      status: StatusRecadastro,
      faixa?: FaixaReembolso,
      motivo?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const res = await julgarRecadastroDb(alunoId, status, faixa, motivo, {
        nome: user?.nome,
        email: user?.email,
      });
      if (!res.ok) return { ok: false, error: res.error };

      const agoraIso = new Date().toISOString();
      const alunoAlvo = todosAlunos.find((a) => a.id === alunoId);
      setTodosAlunos((prev) =>
        prev.map((a) => {
          if (a.id !== alunoId) return a;
          return {
            ...a,
            status,
            faixaReembolso: faixa || a.faixaReembolso,
            motivoPendencia:
              status === 'PENDENTE_CORRECAO' || status === 'REPROVADO' ? motivo : undefined,
            dataAtualizacao: agoraIso,
            ...(status === 'APROVADO'
              ? {
                  deferidoPorNome: user?.nome || 'Equipe SEMEC',
                  deferidoPorEmail: user?.email,
                  deferidoEm: agoraIso,
                }
              : {
                  deferidoPorNome: undefined,
                  deferidoPorEmail: undefined,
                  deferidoEm: undefined,
                }),
          };
        })
      );

      const ehReabertura =
        status === 'PENDENTE_CORRECAO' &&
        (alunoAlvo?.status === 'APROVADO' || alunoAlvo?.status === 'REPROVADO');

      const acaoRecadastro =
        status === 'APROVADO'
          ? 'Deferido Cadastro/Recadastro'
          : ehReabertura
          ? 'Reaberto Cadastro/Recadastro para Edição'
          : status === 'PENDENTE_CORRECAO'
          ? 'Sinalizada Pendência no Cadastro/Recadastro'
          : status === 'REPROVADO'
          ? 'Indeferido Cadastro/Recadastro'
          : 'Alterado Status do Cadastro/Recadastro';
      const alvoRecadastro = alunoAlvo
        ? `${alunoAlvo.nome} (CPF: ${alunoAlvo.cpf || 'N/I'})`
        : alunoId;
      const faixaFinal = faixa || alunoAlvo?.faixaReembolso || 'N/I';
      void registrarEventoAuditoria(
        'RECADASTRO',
        acaoRecadastro,
        alvoRecadastro,
        `Faixa: ${faixaFinal}${motivo ? ` • Motivo: ${motivo}` : ''}`
      );
      return { ok: true };
    },
    [todosAlunos, registrarEventoAuditoria, user?.nome, user?.email]
  );

  // Julgamento de protocolo mensal (Secretaria)
  const julgarProtocolo = useCallback(
    async (
      protocoloId: string,
      status: StatusProtocolo,
      motivo?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const acaoTxt =
        status === 'APROVADO_PAGAMENTO'
          ? 'Aprovado para pagamento'
          : status === 'PENDENTE_CORRECAO'
          ? 'Devolvido com pendência de correção'
          : 'Reprovado / Indeferido';

      const autorNome = user?.nome
        ? `${user.nome} (SEMEC)`
        : 'Secretaria de Transporte Escolar (Auditor)';

      const res = await julgarProtocoloDb(protocoloId, status, acaoTxt, motivo, autorNome);
      if (!res.ok) return { ok: false, error: res.error };

      const protAlvo = protocolos.find((p) => p.id === protocoloId);
      setProtocolos((prev) =>
        prev.map((p) => {
          if (p.id !== protocoloId) return p;

          return {
            ...p,
            status,
            motivoPendencia:
              status === 'PENDENTE_CORRECAO' || status === 'REPROVADO' ? motivo : undefined,
            dataJulgamento: new Date().toISOString(),
            historicoAuditoria: [
              ...p.historicoAuditoria,
              {
                data: new Date().toISOString(),
                autor: autorNome,
                acao: acaoTxt,
                observacao: motivo,
              },
            ],
          };
        })
      );

      const acaoAudit =
        status === 'APROVADO_PAGAMENTO'
          ? 'Deferida Prestação Mensal'
          : status === 'PENDENTE_CORRECAO'
          ? 'Sinalizada Pendência na Prestação'
          : 'Indeferida Prestação Mensal';
      const alvoAudit = protAlvo
        ? `${protAlvo.alunoNome} — Ref. ${protAlvo.mesReferencia}`
        : protocoloId;
      const detalhesAudit = protAlvo
        ? `Valor Nota: R$ ${protAlvo.valorTotalComprovado.toFixed(2)} • Reembolso: R$ ${protAlvo.valorReembolsoEstimado.toFixed(2)}${motivo ? ` • Motivo: ${motivo}` : ''}`
        : motivo;
      void registrarEventoAuditoria('PRESTACAO', acaoAudit, alvoAudit, detalhesAudit);

      return { ok: true };
    },
    [user, protocolos, registrarEventoAuditoria]
  );

  const salvarEmpresaTransporte = useCallback(
    async (
      empresa: Omit<EmpresaTransporte, 'id'> & { id?: string }
    ): Promise<{ ok: boolean; error?: string }> => {
      const res = await salvarEmpresaDb(empresa);
      if (!res.ok) return { ok: false, error: res.error };

      const isEdicao = Boolean(empresa.id && empresasTransporte.some((e) => e.id === empresa.id));
      const salva: EmpresaTransporte = {
        ...empresa,
        id: res.id || empresa.id || 'emp-' + Date.now(),
      };
      setEmpresasTransporte((prev) => {
        const existe = prev.some((e) => e.id === salva.id || e.cnpj === salva.cnpj);
        if (existe) {
          return prev.map((e) => (e.id === salva.id || e.cnpj === salva.cnpj ? salva : e));
        }
        return [salva, ...prev];
      });
      void registrarEventoAuditoria(
        'EMPRESAS',
        isEdicao ? 'Editada Empresa Transportadora' : 'Cadastrada Empresa Transportadora',
        `${salva.razaoSocial} (${salva.cnpj})`,
        `ARTESP: ${salva.registroArtesp} • Status: ${salva.status}`
      );
      return { ok: true };
    },
    [empresasTransporte, registrarEventoAuditoria]
  );

  const removerEmpresaTransporte = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      const empAlvo = empresasTransporte.find((e) => e.id === id);
      const res = await removerEmpresaDb(id);
      if (!res.ok) return { ok: false, error: res.error };
      setEmpresasTransporte((prev) => prev.filter((e) => e.id !== id));
      void registrarEventoAuditoria(
        'EMPRESAS',
        'Removida Empresa Transportadora',
        empAlvo ? `${empAlvo.razaoSocial} (${empAlvo.cnpj})` : id
      );
      return { ok: true };
    },
    [empresasTransporte, registrarEventoAuditoria]
  );

  const atualizarConfigPrazos = useCallback(
    async (novaConfig: ConfiguracaoPrazos): Promise<{ ok: boolean; error?: string }> => {
      const comTimestamp: ConfiguracaoPrazos = {
        ...novaConfig,
        atualizadoEm: new Date().toISOString(),
      };
      setConfigPrazos(comTimestamp);
      try {
        localStorage.setItem(CONFIG_PRAZOS_STORAGE_KEY, JSON.stringify(comTimestamp));
      } catch {
        // ignora
      }
      const res = await salvarConfigPrazosDb(comTimestamp);

      const qtdJanelasMensais = Object.keys(comTimestamp.janelasMensais || {}).length;
      const detalhesPrazos = [
        `Recadastro: ${comTimestamp.recadastroAtivo ? 'Liberado' : 'Bloqueado'} (${dayjs(comTimestamp.recadastroInicio).format('DD/MM/YYYY')} a ${dayjs(comTimestamp.recadastroFim).format('DD/MM/YYYY')})`,
        `Prestação Padrão: ${comTimestamp.prestacaoAtiva ? 'Liberada' : 'Bloqueada'} (dia ${comTimestamp.prestacaoDiaInicio} ao dia ${comTimestamp.prestacaoDiaLimite})`,
        qtdJanelasMensais > 0
          ? `${qtdJanelasMensais} mês(es) com regra específica`
          : 'Sem regras mensais específicas',
      ].join(' • ');
      void registrarEventoAuditoria(
        'PRAZOS',
        'Atualizou Calendário & Prazos',
        'Configuração Global de Datas e Prazos',
        detalhesPrazos
      );

      if (!res.ok) {
        return {
          ok: false,
          error: `Salvo localmente, mas não sincronizou no Supabase: ${res.error}`,
        };
      }
      return { ok: true };
    },
    [registrarEventoAuditoria]
  );

  const recarregarAuditoriaSistema = useCallback(async (): Promise<void> => {
    if (!isSupabaseConfigured) return;
    const auditoriaDb = await carregarAuditoriaSistemaDb();
    if (auditoriaDb) {
      setAuditoriaSistema(auditoriaDb);
      try {
        localStorage.setItem(AUDITORIA_STORAGE_KEY, JSON.stringify(auditoriaDb));
      } catch {
        // ignora
      }
    }
  }, []);

  const sincronizarEmailAlunoLocal = useCallback(
    (userId: string, emailAntigo: string, novoEmail: string) => {
      const antigoLower = emailAntigo.trim().toLowerCase();
      setTodosAlunos((prev) =>
        prev.map((a) => {
          const bate =
            a.userId === userId ||
            a.id === userId ||
            (antigoLower && a.email?.trim().toLowerCase() === antigoLower);
          return bate ? { ...a, email: novoEmail } : a;
        })
      );
    },
    []
  );

  return (
    <AppContext.Provider
      value={{
        perfil,
        setPerfil,
        alunoAtual,
        setAlunoAtualId,
        todosAlunos,
        atualizarCadastroAluno,
        fecharMesAluno,
        submeterProtocoloMensal,
        obterCuponsRascunho,
        adicionarCupomRascunho,
        removerCupomRascunho,
        limparCuponsRascunho,
        todasChavesUsadas,
        protocolos,
        empresasTransporte,
        configPrazos,
        auditoriaSistema,
        atualizarConfigPrazos,
        salvarEmpresaTransporte,
        removerEmpresaTransporte,
        julgarRecadastro,
        julgarProtocolo,
        recarregarAuditoriaSistema,
        sincronizarEmailAlunoLocal,
        geminiApiKey,
        setGeminiApiKey,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp deve ser usado dentro de AppProvider');
  return context;
};
