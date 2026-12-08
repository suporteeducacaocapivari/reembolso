import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../services/supabaseClient';

export type UserRole = 'ALUNO' | 'ADMIN' | 'DEV';

export interface AuthUser {
  id: string;
  email: string;
  nome: string;
  role: UserRole;
  cpf?: string;
  fotoFacialBase64?: string;
  hashFacial?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  loadingAuth: boolean;
  emRecuperacaoSenha: boolean;
  erroRecuperacaoInicial: string | null;
  limparErroRecuperacaoInicial: () => void;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  registrarAluno: (
    nome: string,
    cpf: string,
    email: string,
    password: string,
    biometria?: { fotoBase64: string; hashAssinatura: string }
  ) => Promise<{ ok: boolean; requiresEmailConfirmation?: boolean; error?: string }>;
  solicitarRecuperacaoSenha: (
    email: string
  ) => Promise<{ ok: boolean; protocolo?: string; error?: string }>;
  validarCodigoRecuperacaoOtp: (
    email: string,
    codigoOtp: string
  ) => Promise<{ ok: boolean; error?: string }>;
  redefinirNovaSenha: (
    novaSenha: string
  ) => Promise<{ ok: boolean; protocolo?: string; email?: string; error?: string }>;
  cancelarRecuperacaoSenha: () => Promise<void>;
  alterarSenhaLogado: (
    senhaAtual: string,
    novaSenha: string
  ) => Promise<{ ok: boolean; protocolo?: string; error?: string }>;
  atualizarPerfilUsuario: (dados: {
    nome: string;
    fotoBase64?: string | null;
    hashFacial?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const STORAGE_KEY = 'SEMEC_AUTH_SESSION';
const RECOVERY_PENDING_KEY = 'SEMEC_RECOVERY_PENDING';
const RECOVERY_PROTOCOL_KEY = 'SEMEC_LAST_RECOVERY_PROTOCOL';
const PENDING_BIOMETRIA_KEY = 'SEMEC_PENDING_BIOMETRIA';

interface BiometriaPendenteCadastro {
  userId?: string;
  email: string;
  nome?: string;
  cpf?: string;
  fotoBase64: string;
  hashAssinatura: string;
}

function salvarBiometriaPendenteLocal(dados: BiometriaPendenteCadastro): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PENDING_BIOMETRIA_KEY, JSON.stringify(dados));
  } catch {
    // Ignora caso o armazenamento local esteja cheio ou bloqueado
  }
}

function lerBiometriaPendenteLocal(uid: string, email: string): BiometriaPendenteCadastro | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PENDING_BIOMETRIA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BiometriaPendenteCadastro;
    const emailLimpo = email.trim().toLowerCase();
    const confere =
      (parsed.userId && parsed.userId === uid) ||
      (parsed.email && parsed.email.trim().toLowerCase() === emailLimpo);
    return confere && parsed.fotoBase64 ? parsed : null;
  } catch {
    return null;
  }
}

function limparBiometriaPendenteLocal(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(PENDING_BIOMETRIA_KEY);
  } catch {
    // noop
  }
}

function gerarCodigoProtocolo(prefixo: 'REC' | 'ALT'): string {
  const agora = new Date();
  const y = agora.getFullYear();
  const m = String(agora.getMonth() + 1).padStart(2, '0');
  const d = String(agora.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const sufixo = Array.from(bytes)
    .map((b) => chars[b % chars.length])
    .join('');
  return `${prefixo}-${y}${m}${d}-${sufixo}`;
}

function inspecionarUrlRecuperacao(): {
  isRecovery: boolean;
  tokenHash?: string;
  errorDesc?: string;
} {
  if (typeof window === 'undefined') return { isRecovery: false };
  const rawHash = window.location.hash || '';
  const rawSearch = window.location.search || '';
  const hashParams = new URLSearchParams(rawHash.startsWith('#') ? rawHash.slice(1) : rawHash);
  const searchParams = new URLSearchParams(rawSearch);

  const errorCode = hashParams.get('error_code') || searchParams.get('error_code');
  const errorDesc =
    hashParams.get('error_description') || searchParams.get('error_description') || undefined;
  const type = hashParams.get('type') || searchParams.get('type');
  const tokenHash = searchParams.get('token_hash') || undefined;

  return {
    isRecovery:
      type === 'recovery' ||
      Boolean(errorCode && (type === 'recovery' || errorCode.includes('otp'))),
    tokenHash,
    errorDesc,
  };
}

function limparParametrosUrl(): void {
  if (typeof window === 'undefined') return;
  if (window.location.hash || window.location.search) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

function traduzirErroAuth(msg: string): string {
  const lower = (msg || '').toLowerCase();
  if (lower.includes('rate limit') || lower.includes('once every') || lower.includes('too many')) {
    return 'Por segurança, aguarde cerca de 60 segundos antes de solicitar um novo envio.';
  }
  if (lower.includes('expired') || lower.includes('invalid')) {
    return 'O link ou código de recuperação é inválido ou expirou. Solicite um novo protocolo.';
  }
  if (lower.includes('different from the old password') || lower.includes('same_password')) {
    return 'A nova senha deve ser diferente da senha utilizada anteriormente.';
  }
  if (lower.includes('weak') || lower.includes('at least')) {
    return 'A senha informada é muito curta. Utilize no mínimo 6 caracteres com letras e números.';
  }
  if (lower.includes('sending recovery email') || lower.includes('smtp') || lower.includes('500')) {
    return 'Não foi possível disparar o e-mail de recuperação neste momento (serviço de e-mail indisponível). Contate a SEMEC pelo e-mail transporte.universitario@capivari.sp.gov.br.';
  }
  return msg || 'Não foi possível concluir a operação de segurança.';
}

async function registrarAuditoriaProtocolo(
  codigoProtocolo: string,
  email: string,
  etapa: 'SOLICITADO' | 'CODIGO_VALIDADO' | 'REDEFINIDO' | 'ALTERADO_LOGADO'
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('protocolos_recuperacao_senha').insert({
      codigo_protocolo: codigoProtocolo,
      email_usuario: email,
      etapa,
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 250) : null,
    });
  } catch {
    // Registro de auditoria complementar não-bloqueante caso a tabela ainda não tenha sido criada
  }
}

// Captura estado inicial da URL imediatamente antes que o cliente OAuth consuma o hash
const estadoInicialUrl = inspecionarUrlRecuperacao();

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [emRecuperacaoSenha, setEmRecuperacaoSenha] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      (estadoInicialUrl.isRecovery && !estadoInicialUrl.errorDesc) ||
      sessionStorage.getItem(RECOVERY_PENDING_KEY) === '1'
    );
  });
  const [erroRecuperacaoInicial, setErroRecuperacaoInicial] = useState<string | null>(() => {
    if (estadoInicialUrl.errorDesc) {
      return traduzirErroAuth(estadoInicialUrl.errorDesc);
    }
    return null;
  });

  const limparErroRecuperacaoInicial = () => setErroRecuperacaoInicial(null);

  const carregarPerfilSupabase = async (
    uid: string,
    emailFallback: string,
    meta?: Record<string, unknown>
  ): Promise<AuthUser> => {
    const pendente = lerBiometriaPendenteLocal(uid, emailFallback);
    const roleMeta = (meta?.role as UserRole) || 'ALUNO';
    const nomeMeta = (meta?.nome as string) || pendente?.nome || emailFallback.split('@')[0];
    const cpfMeta = (meta?.cpf as string | undefined) || pendente?.cpf;

    if (supabase) {
      const { data } = await supabase
        .from('perfis_usuarios')
        .select('id, email, nome, cpf, role, foto_facial_base64, hash_facial')
        .eq('id', uid)
        .maybeSingle();

      if (data) {
        let fotoFinal = data.foto_facial_base64 || undefined;
        let hashFinal = data.hash_facial || undefined;

        // Se a conta foi criada com confirmação de e-mail, sincroniza a foto facial capturada no cadastro
        if (!fotoFinal && pendente) {
          const { error: syncErr } = await supabase
            .from('perfis_usuarios')
            .update({
              foto_facial_base64: pendente.fotoBase64,
              hash_facial: pendente.hashAssinatura,
            })
            .eq('id', uid);
          if (!syncErr) {
            fotoFinal = pendente.fotoBase64;
            hashFinal = pendente.hashAssinatura;
            limparBiometriaPendenteLocal();
          }
        } else if (fotoFinal && pendente) {
          limparBiometriaPendenteLocal();
        }

        return {
          id: data.id,
          email: data.email,
          nome: data.nome,
          cpf: data.cpf || undefined,
          role: (data.role as UserRole) || 'ALUNO',
          fotoFacialBase64: fotoFinal,
          hashFacial: hashFinal,
        };
      }

      // Primeiro login após confirmação de e-mail quando o registro ainda não existe em perfis_usuarios
      if (pendente) {
        const { error: upsertErr } = await supabase.from('perfis_usuarios').upsert({
          id: uid,
          email: emailFallback.trim().toLowerCase(),
          nome: nomeMeta,
          cpf: cpfMeta ?? null,
          role: roleMeta,
          foto_facial_base64: pendente.fotoBase64,
          hash_facial: pendente.hashAssinatura,
        });
        if (!upsertErr) {
          limparBiometriaPendenteLocal();
          return {
            id: uid,
            email: emailFallback,
            nome: nomeMeta,
            cpf: cpfMeta,
            role: roleMeta,
            fotoFacialBase64: pendente.fotoBase64,
            hashFacial: pendente.hashAssinatura,
          };
        }
      }
    }

    return {
      id: uid,
      email: emailFallback,
      nome: nomeMeta,
      cpf: cpfMeta,
      role: roleMeta,
      fotoFacialBase64: pendente?.fotoBase64,
      hashFacial: pendente?.hashAssinatura,
    };
  };

  useEffect(() => {
    let ativo = true;

    const init = async () => {
      try {
        if (estadoInicialUrl.errorDesc) {
          sessionStorage.removeItem(RECOVERY_PENDING_KEY);
          limparParametrosUrl();
        } else if (estadoInicialUrl.isRecovery) {
          sessionStorage.setItem(RECOVERY_PENDING_KEY, '1');
          setEmRecuperacaoSenha(true);
        }

        if (isSupabaseConfigured && supabase) {
          // Suporte a links PKCE/TokenHash (?token_hash=...&type=recovery)
          if (estadoInicialUrl.tokenHash && estadoInicialUrl.isRecovery && !estadoInicialUrl.errorDesc) {
            const { error: otpErr } = await supabase.auth.verifyOtp({
              token_hash: estadoInicialUrl.tokenHash,
              type: 'recovery',
            });
            if (otpErr && ativo) {
              sessionStorage.removeItem(RECOVERY_PENDING_KEY);
              setEmRecuperacaoSenha(false);
              setErroRecuperacaoInicial(traduzirErroAuth(otpErr.message));
              limparParametrosUrl();
            }
          }

          const { data } = await supabase.auth.getSession();
          if (data.session?.user && ativo) {
            const u = data.session.user;
            const perfil = await carregarPerfilSupabase(
              u.id,
              u.email || '',
              u.user_metadata as Record<string, unknown>
            );
            if (ativo) setUser(perfil);
          } else if (sessionStorage.getItem(RECOVERY_PENDING_KEY) === '1' && !estadoInicialUrl.isRecovery) {
            // Sem sessão ativa de recuperação válida: limpa trava residual
            sessionStorage.removeItem(RECOVERY_PENDING_KEY);
            if (ativo) setEmRecuperacaoSenha(false);
          }
        } else {
          const saved = sessionStorage.getItem(STORAGE_KEY);
          if (saved && ativo) {
            setUser(JSON.parse(saved));
          }
        }
      } finally {
        if (ativo) setLoadingAuth(false);
      }
    };

    void init();

    if (isSupabaseConfigured && supabase) {
      const { data: listener } = supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          sessionStorage.setItem(RECOVERY_PENDING_KEY, '1');
          if (ativo) setEmRecuperacaoSenha(true);
          limparParametrosUrl();
        }

        if (session?.user) {
          const perfil = await carregarPerfilSupabase(
            session.user.id,
            session.user.email || '',
            session.user.user_metadata as Record<string, unknown>
          );
          if (ativo) setUser(perfil);
        } else {
          if (ativo) setUser(null);
        }
      });
      return () => {
        ativo = false;
        listener.subscription.unsubscribe();
      };
    }

    return () => {
      ativo = false;
    };
  }, []);

  const login = async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
    const emailLimpo = email.trim().toLowerCase();

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailLimpo,
        password,
      });

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes('email not confirmed')) {
          return {
            ok: false,
            error: 'Seu e-mail aguarda confirmação. Verifique sua caixa de entrada e spam.',
          };
        }
        return { ok: false, error: 'E-mail ou senha inválidos. Verifique suas credenciais.' };
      }

      if (data.user) {
        sessionStorage.removeItem(RECOVERY_PENDING_KEY);
        setEmRecuperacaoSenha(false);
        const perfil = await carregarPerfilSupabase(
          data.user.id,
          data.user.email || emailLimpo,
          data.user.user_metadata as Record<string, unknown>
        );
        setUser(perfil);
        return { ok: true };
      }
    }

    return {
      ok: false,
      error: 'Serviço de autenticação indisponível. Verifique a configuração do Supabase.',
    };
  };

  const registrarAluno = async (
    nome: string,
    cpf: string,
    email: string,
    password: string,
    biometria?: { fotoBase64: string; hashAssinatura: string }
  ): Promise<{ ok: boolean; requiresEmailConfirmation?: boolean; error?: string }> => {
    const emailLimpo = email.trim().toLowerCase();

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: emailLimpo,
        password,
        options: {
          data: {
            nome,
            cpf,
            role: 'ALUNO',
            hash_facial: biometria?.hashAssinatura,
          },
        },
      });

      if (error) {
        return { ok: false, error: traduzirErroAuth(error.message) };
      }

      if (data.user) {
        // Só persiste perfil diretamente quando já existe sessão ativa (sem bloqueio de confirmação de e-mail)
        if (data.session) {
          await supabase.from('perfis_usuarios').upsert({
            id: data.user.id,
            email: emailLimpo,
            nome,
            cpf,
            role: 'ALUNO',
            foto_facial_base64: biometria?.fotoBase64 ?? null,
            hash_facial: biometria?.hashAssinatura ?? null,
          });

          const novoUser: AuthUser = {
            id: data.user.id,
            email: emailLimpo,
            nome,
            cpf,
            role: 'ALUNO',
            fotoFacialBase64: biometria?.fotoBase64,
            hashFacial: biometria?.hashAssinatura,
          };
          setUser(novoUser);
          limparBiometriaPendenteLocal();
          return { ok: true, requiresEmailConfirmation: false };
        }

        if (biometria) {
          salvarBiometriaPendenteLocal({
            userId: data.user.id,
            email: emailLimpo,
            nome,
            cpf,
            fotoBase64: biometria.fotoBase64,
            hashAssinatura: biometria.hashAssinatura,
          });
        }
        return { ok: true, requiresEmailConfirmation: true };
      }
    }

    return {
      ok: false,
      error: 'Não foi possível concluir o cadastro. Verifique a conexão com o servidor.',
    };
  };

  const solicitarRecuperacaoSenha = async (
    email: string
  ): Promise<{ ok: boolean; protocolo?: string; error?: string }> => {
    const emailLimpo = email.trim().toLowerCase();
    if (!emailLimpo) {
      return { ok: false, error: 'Informe o e-mail cadastrado para recuperar sua senha.' };
    }

    if (!isSupabaseConfigured || !supabase) {
      return {
        ok: false,
        error: 'Serviço de autenticação indisponível no momento.',
      };
    }

    const protocolo = gerarCodigoProtocolo('REC');
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/?type=recovery` : undefined;

    const { error } = await supabase.auth.resetPasswordForEmail(emailLimpo, {
      redirectTo,
    });

    if (error) {
      return { ok: false, error: traduzirErroAuth(error.message) };
    }

    if (typeof window !== 'undefined') {
      sessionStorage.setItem(RECOVERY_PROTOCOL_KEY, protocolo);
    }
    await registrarAuditoriaProtocolo(protocolo, emailLimpo, 'SOLICITADO');

    return { ok: true, protocolo };
  };

  const validarCodigoRecuperacaoOtp = async (
    email: string,
    codigoOtp: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const emailLimpo = email.trim().toLowerCase();
    const tokenLimpo = codigoOtp.replace(/\s+/g, '').trim();

    if (!emailLimpo || !tokenLimpo) {
      return { ok: false, error: 'Informe o e-mail e o código recebido.' };
    }

    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Serviço de autenticação indisponível.' };
    }

    const { data, error } = await supabase.auth.verifyOtp({
      email: emailLimpo,
      token: tokenLimpo,
      type: 'recovery',
    });

    if (error || !data.session) {
      return {
        ok: false,
        error: traduzirErroAuth(error?.message || 'Código inválido ou expirado.'),
      };
    }

    sessionStorage.setItem(RECOVERY_PENDING_KEY, '1');
    setEmRecuperacaoSenha(true);

    const protocoloAtual =
      sessionStorage.getItem(RECOVERY_PROTOCOL_KEY) || gerarCodigoProtocolo('REC');
    sessionStorage.setItem(RECOVERY_PROTOCOL_KEY, protocoloAtual);
    await registrarAuditoriaProtocolo(protocoloAtual, emailLimpo, 'CODIGO_VALIDADO');

    return { ok: true };
  };

  const redefinirNovaSenha = async (
    novaSenha: string
  ): Promise<{ ok: boolean; protocolo?: string; email?: string; error?: string }> => {
    if (!novaSenha || novaSenha.length < 6) {
      return { ok: false, error: 'A nova senha deve conter no mínimo 6 caracteres.' };
    }

    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Serviço de autenticação indisponível.' };
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const emailAtual = sessionData.session?.user?.email || user?.email || '';

    const { error } = await supabase.auth.updateUser({
      password: novaSenha,
    });

    if (error) {
      return { ok: false, error: traduzirErroAuth(error.message) };
    }

    const protocolo =
      sessionStorage.getItem(RECOVERY_PROTOCOL_KEY) || gerarCodigoProtocolo('REC');
    await registrarAuditoriaProtocolo(protocolo, emailAtual || 'usuario-autenticado', 'REDEFINIDO');

    // Encerra a sessão temporária de recuperação e limpa artefatos de URL por segurança
    sessionStorage.removeItem(RECOVERY_PENDING_KEY);
    sessionStorage.removeItem(RECOVERY_PROTOCOL_KEY);
    limparParametrosUrl();
    await supabase.auth.signOut();
    setEmRecuperacaoSenha(false);
    setUser(null);

    return { ok: true, protocolo, email: emailAtual };
  };

  const cancelarRecuperacaoSenha = async (): Promise<void> => {
    sessionStorage.removeItem(RECOVERY_PENDING_KEY);
    sessionStorage.removeItem(RECOVERY_PROTOCOL_KEY);
    limparParametrosUrl();
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    setEmRecuperacaoSenha(false);
    setUser(null);
  };

  const alterarSenhaLogado = async (
    senhaAtual: string,
    novaSenha: string
  ): Promise<{ ok: boolean; protocolo?: string; error?: string }> => {
    if (!user?.email) {
      return { ok: false, error: 'Usuário não identificado na sessão atual.' };
    }
    if (!novaSenha || novaSenha.length < 6) {
      return { ok: false, error: 'A nova senha deve ter pelo menos 6 caracteres.' };
    }
    if (senhaAtual === novaSenha) {
      return { ok: false, error: 'A nova senha deve ser diferente da senha atual.' };
    }
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Serviço de autenticação indisponível.' };
    }

    // Reautenticação obrigatória para confirmar posse da senha atual
    const { error: checkErr } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: senhaAtual,
    });

    if (checkErr) {
      return { ok: false, error: 'A senha atual informada está incorreta.' };
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: novaSenha,
    });

    if (updateErr) {
      return { ok: false, error: traduzirErroAuth(updateErr.message) };
    }

    const protocolo = gerarCodigoProtocolo('ALT');
    await registrarAuditoriaProtocolo(protocolo, user.email, 'ALTERADO_LOGADO');

    return { ok: true, protocolo };
  };

  const atualizarPerfilUsuario = async (dados: {
    nome: string;
    fotoBase64?: string | null;
    hashFacial?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!user) {
      return { ok: false, error: 'Sessão não autenticada.' };
    }
    const nomeLimpo = dados.nome.trim();
    if (nomeLimpo.length < 3) {
      return { ok: false, error: 'Informe seu nome completo (mínimo 3 caracteres).' };
    }

    const novaFoto =
      dados.fotoBase64 === undefined ? user.fotoFacialBase64 : dados.fotoBase64 || undefined;
    const novoHash = dados.hashFacial ?? user.hashFacial;

    if (isSupabaseConfigured && supabase) {
      const payload: Record<string, unknown> = {
        id: user.id,
        email: user.email,
        nome: nomeLimpo,
        cpf: user.cpf ?? null,
        role: user.role,
      };
      if (dados.fotoBase64 !== undefined) {
        payload.foto_facial_base64 = dados.fotoBase64;
      }
      if (dados.hashFacial !== undefined) {
        payload.hash_facial = dados.hashFacial;
      }

      const { error: dbErr } = await supabase.from('perfis_usuarios').upsert(payload);
      if (dbErr) {
        return { ok: false, error: `Erro ao atualizar perfil: ${dbErr.message}` };
      }

      await supabase.auth.updateUser({
        data: { nome: nomeLimpo },
      });
    }

    const atualizado: AuthUser = {
      ...user,
      nome: nomeLimpo,
      fotoFacialBase64: novaFoto,
      hashFacial: novoHash,
    };
    setUser(atualizado);
    if (!isSupabaseConfigured) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(atualizado));
    }
    return { ok: true };
  };

  const logout = async () => {
    sessionStorage.removeItem(RECOVERY_PENDING_KEY);
    sessionStorage.removeItem(RECOVERY_PROTOCOL_KEY);
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    sessionStorage.removeItem(STORAGE_KEY);
    setEmRecuperacaoSenha(false);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loadingAuth,
        emRecuperacaoSenha,
        erroRecuperacaoInicial,
        limparErroRecuperacaoInicial,
        login,
        registrarAluno,
        solicitarRecuperacaoSenha,
        validarCodigoRecuperacaoOtp,
        redefinirNovaSenha,
        cancelarRecuperacaoSenha,
        alterarSenhaLogado,
        atualizarPerfilUsuario,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
};
