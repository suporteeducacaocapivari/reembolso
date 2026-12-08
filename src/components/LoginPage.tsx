import React, { useEffect, useState } from 'react';
import {
  Card,
  Form,
  Input,
  Button,
  Tabs,
  Typography,
  Alert,
  Space,
  Steps,
  Progress,
  Divider,
  message,
} from 'antd';
import {
  MailOutlined,
  LockOutlined,
  UserOutlined,
  IdcardOutlined,
  LoginOutlined,
  UserAddOutlined,
  KeyOutlined,
  ArrowLeftOutlined,
  SafetyCertificateOutlined,
  CheckCircleOutlined,
  SendOutlined,
} from '@ant-design/icons';
import { useAuth } from '../context/AuthContext';
import { AssinaturaFacialBox } from './AssinaturaFacialBox';
import type { ResultadoAssinaturaFacial } from '../services/faceAuthService';
import { formatarCpf, validarCpf } from '../utils/validators';
import { RodapeInstitucionalConteudo } from './PoliticaCookies';

const { Title, Text } = Typography;

function mascararEmail(email: string): string {
  const [local, dominio] = email.split('@');
  if (!local || !dominio) return email;
  if (local.length <= 2) return `${local[0] || '*'}***@${dominio}`;
  return `${local.slice(0, 2)}***${local.slice(-1)}@${dominio}`;
}

function calcularForcaSenha(senha: string): {
  percent: number;
  label: string;
  cor: string;
} {
  if (!senha) return { percent: 0, label: 'Aguardando digitação', cor: '#D9D9D9' };
  let pontos = 0;
  if (senha.length >= 6) pontos += 25;
  if (senha.length >= 8) pontos += 25;
  if (/[A-Z]/.test(senha) && /[a-z]/.test(senha)) pontos += 25;
  if (/\d/.test(senha) || /[^A-Za-z0-9]/.test(senha)) pontos += 25;

  if (pontos <= 25) return { percent: 30, label: 'Fraca (adicione letras e números)', cor: '#A83A28' };
  if (pontos <= 50) return { percent: 60, label: 'Média', cor: '#C99B53' };
  if (pontos <= 75) return { percent: 85, label: 'Boa', cor: '#2E7D32' };
  return { percent: 100, label: 'Forte', cor: '#1B5E3A' };
}

export const LoginPage: React.FC<{ onOpenCookies?: () => void }> = ({ onOpenCookies }) => {
  const {
    user,
    emRecuperacaoSenha,
    erroRecuperacaoInicial,
    limparErroRecuperacaoInicial,
    avisoConfirmacaoInicial,
    erroConfirmacaoInicial,
    limparMensagensConfirmacao,
    login,
    registrarAluno,
    reenviarConfirmacaoEmail,
    solicitarRecuperacaoSenha,
    validarCodigoRecuperacaoOtp,
    redefinirNovaSenha,
    cancelarRecuperacaoSenha,
  } = useAuth();

  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucessoBanner, setSucessoBanner] = useState<{
    titulo: string;
    descricao: string;
  } | null>(null);
  const [emailConfirmacaoPendente, setEmailConfirmacaoPendente] = useState<string | null>(null);
  const [cooldownConfirmacao, setCooldownConfirmacao] = useState(0);
  const [reenviandoConfirmacao, setReenviandoConfirmacao] = useState(false);
  const [aba, setAba] = useState<'login' | 'cadastro'>('login');

  // Estados do fluxo "Esqueceu a Senha"
  const [modoRecuperacao, setModoRecuperacao] = useState(false);
  const [etapaSolicitacao, setEtapaSolicitacao] = useState<'email' | 'validacao'>('email');
  const [emailRecuperacao, setEmailRecuperacao] = useState('');
  const [protocoloGerado, setProtocoloGerado] = useState<string | null>(null);
  const [dataHoraProtocolo, setDataHoraProtocolo] = useState<string>('');
  const [cooldownSegundos, setCooldownSegundos] = useState(0);
  const [novaSenhaDigitada, setNovaSenhaDigitada] = useState('');

  const [biometriaCadastro, setBiometriaCadastro] = useState<ResultadoAssinaturaFacial | undefined>();

  const [formLogin] = Form.useForm();
  const [formCadastro] = Form.useForm();
  const [formSolicitar] = Form.useForm();
  const [formOtp] = Form.useForm();
  const [formNovaSenha] = Form.useForm();

  const nomeCadastroWatch = Form.useWatch('nome', formCadastro) || '';
  const cpfCadastroWatch = Form.useWatch('cpf', formCadastro) || '';
  const podeCapturarBiometriaCadastro =
    nomeCadastroWatch.trim().length >= 3 && validarCpf(cpfCadastroWatch);

  // Caso chegue com link de recuperação expirado, abre automaticamente a tela de recuperação mostrando o motivo
  useEffect(() => {
    if (erroRecuperacaoInicial) {
      setModoRecuperacao(true);
      setEtapaSolicitacao('email');
      setErro(erroRecuperacaoInicial);
      limparErroRecuperacaoInicial();
    }
  }, [erroRecuperacaoInicial, limparErroRecuperacaoInicial]);

  // Contador regressivo de 60s para evitar disparo repetido (rate-limit)
  useEffect(() => {
    if (cooldownSegundos <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSegundos((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSegundos]);

  useEffect(() => {
    if (cooldownConfirmacao <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownConfirmacao((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownConfirmacao]);

  const abrirFluxoEsqueceuSenha = () => {
    setErro(null);
    setSucessoBanner(null);
    setEmailConfirmacaoPendente(null);
    limparMensagensConfirmacao();
    const emailPreenchido = (formLogin.getFieldValue('email') || '').trim();
    if (emailPreenchido) {
      setEmailRecuperacao(emailPreenchido);
      formSolicitar.setFieldsValue({ email: emailPreenchido });
    }
    setEtapaSolicitacao('email');
    setModoRecuperacao(true);
  };

  const voltarParaLogin = () => {
    setErro(null);
    setModoRecuperacao(false);
    setEtapaSolicitacao('email');
  };

  const handleLogin = async (values: { email: string; password: string }) => {
    setErro(null);
    setSucessoBanner(null);
    setEmailConfirmacaoPendente(null);
    limparMensagensConfirmacao();
    setLoading(true);
    try {
      const res = await login(values.email, values.password);
      if (!res.ok) {
        setErro(res.error || 'Falha ao entrar.');
        if (res.emailNotConfirmed) {
          setEmailConfirmacaoPendente(values.email.trim().toLowerCase());
        }
      } else {
        message.success('Acesso autorizado!');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCadastro = async (values: {
    nome: string;
    cpf: string;
    email: string;
    password: string;
  }) => {
    if (!biometriaCadastro) {
      setErro('É obrigatório cadastrar sua biometria facial pela câmera antes de criar a conta.');
      return;
    }
    setErro(null);
    setSucessoBanner(null);
    setEmailConfirmacaoPendente(null);
    limparMensagensConfirmacao();
    setLoading(true);
    try {
      const res = await registrarAluno(
        values.nome,
        values.cpf,
        values.email,
        values.password,
        {
          fotoBase64: biometriaCadastro.fotoBase64,
          hashAssinatura: biometriaCadastro.hashAssinatura,
        }
      );
      if (!res.ok) {
        setErro(res.error || 'Não foi possível concluir o cadastro.');
      } else if (res.requiresEmailConfirmation) {
        const emailLimpo = values.email.trim().toLowerCase();
        formCadastro.resetFields();
        setBiometriaCadastro(undefined);
        setAba('login');
        formLogin.setFieldsValue({ email: emailLimpo, password: '' });
        setEmailConfirmacaoPendente(emailLimpo);
        setCooldownConfirmacao(60);
        setSucessoBanner({
          titulo: 'Cadastro Realizado — Aguardando Confirmação de E-mail',
          descricao: `Sua conta para ${mascararEmail(emailLimpo)} foi criada! Caso não receba o link de confirmação em até 2 minutos (inclusive na pasta Spam/Lixo Eletrônico), clique em "Reenviar e-mail de confirmação" ou procure a SEMEC para liberação manual.`,
        });
        message.success('Conta criada! Verifique seu e-mail para confirmar o acesso.');
      } else {
        message.success('Conta de estudante e biometria facial cadastradas com sucesso!');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleReenviarConfirmacao = async () => {
    if (!emailConfirmacaoPendente || cooldownConfirmacao > 0) return;
    setErro(null);
    setReenviandoConfirmacao(true);
    try {
      const res = await reenviarConfirmacaoEmail(emailConfirmacaoPendente);
      if (!res.ok) {
        setErro(res.error || 'Não foi possível reenviar o e-mail de confirmação.');
        return;
      }
      setCooldownConfirmacao(60);
      message.success('E-mail de confirmação reenviado! Verifique também a pasta Spam/Lixo Eletrônico.');
    } finally {
      setReenviandoConfirmacao(false);
    }
  };

  const handleSolicitarRecuperacao = async (values: { email: string }) => {
    setErro(null);
    setLoading(true);
    try {
      const emailLimpo = values.email.trim().toLowerCase();
      const res = await solicitarRecuperacaoSenha(emailLimpo);
      if (!res.ok) {
        setErro(res.error || 'Não foi possível processar a solicitação.');
        return;
      }
      setEmailRecuperacao(emailLimpo);
      setProtocoloGerado(res.protocolo || null);
      setDataHoraProtocolo(new Date().toLocaleString('pt-BR'));
      setCooldownSegundos(60);
      setEtapaSolicitacao('validacao');
      formOtp.setFieldsValue({ email: emailLimpo });
      message.success('Protocolo de recuperação emitido com sucesso!');
    } finally {
      setLoading(false);
    }
  };

  const handleReenviarEmail = async () => {
    if (!emailRecuperacao || cooldownSegundos > 0) return;
    setErro(null);
    setLoading(true);
    try {
      const res = await solicitarRecuperacaoSenha(emailRecuperacao);
      if (!res.ok) {
        setErro(res.error || 'Aguarde antes de reenviar.');
        return;
      }
      if (res.protocolo) setProtocoloGerado(res.protocolo);
      setDataHoraProtocolo(new Date().toLocaleString('pt-BR'));
      setCooldownSegundos(60);
      message.success('Instruções reenviadas para o e-mail informado.');
    } finally {
      setLoading(false);
    }
  };

  const handleValidarOtp = async (values: { email?: string; codigo: string }) => {
    const emailAlvo = (values.email || emailRecuperacao).trim().toLowerCase();
    if (!emailAlvo) {
      setErro('Informe o e-mail correspondente ao código de recuperação.');
      return;
    }
    setErro(null);
    setLoading(true);
    try {
      const res = await validarCodigoRecuperacaoOtp(emailAlvo, values.codigo);
      if (!res.ok) {
        setErro(res.error || 'Código inválido ou expirado.');
        return;
      }
      message.success('Código verificado! Defina sua nova senha.');
    } finally {
      setLoading(false);
    }
  };

  const handleSalvarNovaSenha = async (values: { novaSenha: string; confirmarSenha: string }) => {
    if (values.novaSenha !== values.confirmarSenha) {
      setErro('A confirmação de senha não confere com a nova senha.');
      return;
    }
    setErro(null);
    setLoading(true);
    try {
      const res = await redefinirNovaSenha(values.novaSenha);
      if (!res.ok) {
        setErro(res.error || 'Não foi possível salvar a nova senha.');
        return;
      }

      formNovaSenha.resetFields();
      setNovaSenhaDigitada('');
      setModoRecuperacao(false);
      setEtapaSolicitacao('email');
      setAba('login');

      if (res.email) {
        formLogin.setFieldsValue({ email: res.email, password: '' });
      }

      setSucessoBanner({
        titulo: 'Protocolo de Recuperação Concluído',
        descricao: `Senha redefinida com sucesso (Protocolo ${res.protocolo || 'confirmado'}). Utilize sua nova senha para entrar.`,
      });
      message.success('Nova senha cadastrada com sucesso!');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelarSessaoRecuperacao = async () => {
    setLoading(true);
    try {
      await cancelarRecuperacaoSenha();
      setNovaSenhaDigitada('');
      setModoRecuperacao(false);
      setErro(null);
    } finally {
      setLoading(false);
    }
  };

  const forca = calcularForcaSenha(novaSenhaDigitada);

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#F9F7F2',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Faixa institucional SEMEC */}
      <div className="semec-flag-bar">
        <div className="bar-green" />
        <div className="bar-gold" />
        <div className="bar-terracotta" />
      </div>

      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '28px 16px',
        }}
      >
        <Card
          className="semec-card semec-card-accent-green"
          style={{ width: 460, maxWidth: '100%', padding: '8px 6px' }}
        >
          {/* CABEÇALHO COM BRASÃO OFICIAL */}
          <div style={{ textAlign: 'center', marginBottom: 18 }}>
            <img
              src="/SEMEC_400x416.png"
              alt="SEMEC - Secretaria Municipal da Educação de Capivari"
              style={{ height: 80, width: 'auto', objectFit: 'contain', marginBottom: 10 }}
            />
            <Title level={4} style={{ margin: 0, color: '#1F2421' }}>
              Transporte Escolar Universitário
            </Title>
            <Text type="secondary" style={{ fontSize: 13 }}>
              Portal de Recadastro e Reembolso — SEMEC Capivari
            </Text>
          </div>

          {avisoConfirmacaoInicial && !emRecuperacaoSenha && !modoRecuperacao && (
            <Alert
              type="success"
              showIcon
              icon={<CheckCircleOutlined />}
              message="E-mail Confirmado"
              description={avisoConfirmacaoInicial}
              closable
              onClose={limparMensagensConfirmacao}
              style={{ marginBottom: 16, borderRadius: 6 }}
            />
          )}

          {erroConfirmacaoInicial && !emRecuperacaoSenha && !modoRecuperacao && (
            <Alert
              type="error"
              showIcon
              message="Falha na Confirmação de E-mail"
              description={erroConfirmacaoInicial}
              closable
              onClose={limparMensagensConfirmacao}
              style={{ marginBottom: 16, borderRadius: 6 }}
            />
          )}

          {sucessoBanner && !emRecuperacaoSenha && !modoRecuperacao && (
            <Alert
              type="success"
              showIcon
              icon={<CheckCircleOutlined />}
              message={sucessoBanner.titulo}
              description={sucessoBanner.descricao}
              closable
              onClose={() => {
                setSucessoBanner(null);
                setEmailConfirmacaoPendente(null);
              }}
              action={
                emailConfirmacaoPendente ? (
                  <Button
                    size="small"
                    type="primary"
                    loading={reenviandoConfirmacao}
                    disabled={cooldownConfirmacao > 0}
                    onClick={() => void handleReenviarConfirmacao()}
                    style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
                  >
                    {cooldownConfirmacao > 0
                      ? `Reenviar em ${cooldownConfirmacao}s`
                      : 'Reenviar e-mail de confirmação'}
                  </Button>
                ) : undefined
              }
              style={{ marginBottom: 16, borderRadius: 6 }}
            />
          )}

          {erro && (
            <Alert
              type="error"
              showIcon
              message={erro}
              closable
              onClose={() => setErro(null)}
              action={
                emailConfirmacaoPendente && !sucessoBanner && !emRecuperacaoSenha && !modoRecuperacao ? (
                  <Button
                    size="small"
                    danger
                    loading={reenviandoConfirmacao}
                    disabled={cooldownConfirmacao > 0}
                    onClick={() => void handleReenviarConfirmacao()}
                  >
                    {cooldownConfirmacao > 0
                      ? `Reenviar em ${cooldownConfirmacao}s`
                      : 'Reenviar e-mail de confirmação'}
                  </Button>
                ) : undefined
              }
              style={{ marginBottom: 16, borderRadius: 6 }}
            />
          )}

          {/* =====================================================================
              CENÁRIO A: SESSÃO DE REDEFINIÇÃO DE SENHA ATIVA (LINK DO E-MAIL OU OTP)
              ===================================================================== */}
          {emRecuperacaoSenha ? (
            <div>
              <Steps
                size="small"
                current={2}
                style={{ marginBottom: 18 }}
                items={[
                  { title: 'Solicitação' },
                  { title: 'Validação' },
                  { title: 'Nova Senha' },
                ]}
              />

              <Alert
                type="info"
                showIcon
                icon={<SafetyCertificateOutlined />}
                message="Autenticação de Recuperação Verificada"
                description={
                  <span>
                    Identidade validada{user?.email ? <> para <strong>{user.email}</strong></> : ''}.
                    Cadastre abaixo sua nova senha pessoal de acesso.
                  </span>
                }
                style={{ marginBottom: 16, borderRadius: 6 }}
              />

              <Form form={formNovaSenha} layout="vertical" onFinish={handleSalvarNovaSenha}>
                <Form.Item
                  name="novaSenha"
                  label="Nova Senha (mín. 6 caracteres)"
                  rules={[
                    { required: true, message: 'Informe a nova senha' },
                    { min: 6, message: 'A senha deve ter no mínimo 6 caracteres' },
                  ]}
                  style={{ marginBottom: 8 }}
                >
                  <Input.Password
                    size="large"
                    prefix={<LockOutlined style={{ color: '#59615C' }} />}
                    placeholder="Digite sua nova senha"
                    onChange={(e) => setNovaSenhaDigitada(e.target.value)}
                  />
                </Form.Item>

                {/* Indicador de força da senha */}
                <div style={{ marginBottom: 14 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12,
                      color: '#59615C',
                      marginBottom: 2,
                    }}
                  >
                    <span>Segurança da senha:</span>
                    <strong style={{ color: forca.cor }}>{forca.label}</strong>
                  </div>
                  <Progress
                    percent={forca.percent}
                    showInfo={false}
                    strokeColor={forca.cor}
                    size="small"
                  />
                </div>

                <Form.Item
                  name="confirmarSenha"
                  label="Confirmar Nova Senha"
                  dependencies={['novaSenha']}
                  rules={[
                    { required: true, message: 'Confirme a nova senha' },
                    ({ getFieldValue }) => ({
                      validator(_, value) {
                        if (!value || getFieldValue('novaSenha') === value) {
                          return Promise.resolve();
                        }
                        return Promise.reject(new Error('As senhas digitadas não coincidem.'));
                      },
                    }),
                  ]}
                >
                  <Input.Password
                    size="large"
                    prefix={<LockOutlined style={{ color: '#59615C' }} />}
                    placeholder="Repita a nova senha"
                  />
                </Form.Item>

                <Space direction="vertical" style={{ width: '100%' }} size={10}>
                  <Button
                    type="primary"
                    htmlType="submit"
                    size="large"
                    block
                    loading={loading}
                    icon={<CheckCircleOutlined />}
                    style={{
                      background: '#1B5E3A',
                      borderColor: '#1B5E3A',
                      height: 44,
                      fontWeight: 600,
                    }}
                  >
                    Salvar Nova Senha e Concluir
                  </Button>

                  <Button
                    type="default"
                    block
                    disabled={loading}
                    onClick={() => void handleCancelarSessaoRecuperacao()}
                  >
                    Cancelar Recuperação
                  </Button>
                </Space>
              </Form>
            </div>
          ) : modoRecuperacao ? (
            /* =====================================================================
               CENÁRIO B: FLUXO "ESQUECEU A SENHA" (ETAPAS 1 E 2)
               ===================================================================== */
            <div>
              <div style={{ marginBottom: 14 }}>
                <Button
                  type="link"
                  icon={<ArrowLeftOutlined />}
                  onClick={voltarParaLogin}
                  style={{ padding: 0, color: '#1B5E3A', fontWeight: 600 }}
                >
                  Voltar ao Login
                </Button>
              </div>

              <Steps
                size="small"
                current={etapaSolicitacao === 'email' ? 0 : 1}
                style={{ marginBottom: 18 }}
                items={[
                  { title: 'Solicitação' },
                  { title: 'Validação' },
                  { title: 'Nova Senha' },
                ]}
              />

              {etapaSolicitacao === 'email' ? (
                <>
                  <div style={{ marginBottom: 14 }}>
                    <Text strong style={{ fontSize: 15, color: '#1F2421', display: 'block' }}>
                      Recuperação de Senha de Acesso
                    </Text>
                    <Text type="secondary" style={{ fontSize: 13 }}>
                      Informe o e-mail cadastrado no portal. Enviaremos um link seguro e um protocolo
                      para redefinição da sua senha.
                    </Text>
                  </div>

                  <Form form={formSolicitar} layout="vertical" onFinish={handleSolicitarRecuperacao}>
                    <Form.Item
                      name="email"
                      label="E-mail Cadastrado"
                      rules={[
                        { required: true, message: 'Informe seu e-mail cadastrado' },
                        { type: 'email', message: 'Informe um e-mail válido' },
                      ]}
                    >
                      <Input
                        size="large"
                        prefix={<MailOutlined style={{ color: '#59615C' }} />}
                        placeholder="seu.email@exemplo.com"
                      />
                    </Form.Item>

                    <Space direction="vertical" style={{ width: '100%' }} size={10}>
                      <Button
                        type="primary"
                        htmlType="submit"
                        size="large"
                        block
                        loading={loading}
                        icon={<SendOutlined />}
                        style={{
                          background: '#1B5E3A',
                          borderColor: '#1B5E3A',
                          height: 44,
                          fontWeight: 600,
                        }}
                      >
                        Enviar Link de Recuperação
                      </Button>

                      <Button
                        type="default"
                        block
                        icon={<KeyOutlined />}
                        onClick={() => {
                          setErro(null);
                          const em = (formSolicitar.getFieldValue('email') || '').trim();
                          if (em) {
                            setEmailRecuperacao(em);
                            formOtp.setFieldsValue({ email: em });
                          }
                          setEtapaSolicitacao('validacao');
                        }}
                      >
                        Já recebi um código de verificação
                      </Button>
                    </Space>
                  </Form>
                </>
              ) : (
                <>
                  {protocoloGerado && (
                    <div
                      style={{
                        background: '#F3F8F5',
                        border: '1px solid #C8E6C9',
                        borderRadius: 6,
                        padding: '12px 14px',
                        marginBottom: 16,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          color: '#1B5E3A',
                          fontWeight: 700,
                          fontSize: 13,
                          marginBottom: 4,
                        }}
                      >
                        <SafetyCertificateOutlined />
                        <span>Protocolo: {protocoloGerado}</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#1F2421', lineHeight: 1.5 }}>
                        Solicitação registrada em <strong>{dataHoraProtocolo}</strong> para{' '}
                        <strong>{mascararEmail(emailRecuperacao)}</strong>.
                      </div>
                      <div style={{ fontSize: 12, color: '#59615C', marginTop: 6 }}>
                        1. Abra seu e-mail (verifique também <strong>Spam / Lixo Eletrônico</strong>) e
                        clique no <strong>link de redefinição</strong>; <em>ou</em>
                        <br />
                        2. Caso o e-mail contenha um código numérico, informe-o abaixo:
                      </div>
                    </div>
                  )}

                  <Form form={formOtp} layout="vertical" onFinish={handleValidarOtp}>
                    {!emailRecuperacao && (
                      <Form.Item
                        name="email"
                        label="E-mail Cadastrado"
                        rules={[
                          { required: true, message: 'Informe seu e-mail' },
                          { type: 'email', message: 'Informe um e-mail válido' },
                        ]}
                      >
                        <Input
                          size="large"
                          prefix={<MailOutlined style={{ color: '#59615C' }} />}
                          placeholder="seu.email@exemplo.com"
                        />
                      </Form.Item>
                    )}

                    <Form.Item
                      name="codigo"
                      label="Código de Verificação (opcional se usar o link do e-mail)"
                      rules={[{ required: true, message: 'Digite o código recebido por e-mail' }]}
                    >
                      <Input
                        size="large"
                        prefix={<KeyOutlined style={{ color: '#59615C' }} />}
                        placeholder="Ex: 123456"
                        maxLength={10}
                        style={{ letterSpacing: 2, fontWeight: 600 }}
                      />
                    </Form.Item>

                    <Space direction="vertical" style={{ width: '100%' }} size={8}>
                      <Button
                        type="primary"
                        htmlType="submit"
                        size="large"
                        block
                        loading={loading}
                        icon={<CheckCircleOutlined />}
                        style={{
                          background: '#1B5E3A',
                          borderColor: '#1B5E3A',
                          height: 42,
                          fontWeight: 600,
                        }}
                      >
                        Validar Código e Trocar Senha
                      </Button>

                      {emailRecuperacao && (
                        <Button
                          type="default"
                          block
                          disabled={cooldownSegundos > 0 || loading}
                          onClick={() => void handleReenviarEmail()}
                        >
                          {cooldownSegundos > 0
                            ? `Reenviar instruções em ${cooldownSegundos}s`
                            : 'Reenviar e-mail de recuperação'}
                        </Button>
                      )}
                    </Space>
                  </Form>
                </>
              )}

              <Divider style={{ margin: '16px 0 12px' }} />
              <div style={{ fontSize: 12, color: '#59615C', lineHeight: 1.5 }}>
                <strong>Perdeu acesso ao seu e-mail?</strong> Por segurança cadastral, compareça ou
                solicite atualização pelo canal oficial da SEMEC:{' '}
                <a
                  href="mailto:transporte.universitario@capivari.sp.gov.br"
                  style={{ color: '#1B5E3A', fontWeight: 600 }}
                >
                  transporte.universitario@capivari.sp.gov.br
                </a>{' '}
                informando seu Nome Completo e CPF.
              </div>
            </div>
          ) : (
            /* =====================================================================
               CENÁRIO C: TELA PADRÃO DE LOGIN / PRIMEIRO ACESSO
               ===================================================================== */
            <Tabs
              activeKey={aba}
              onChange={(k) => {
                setErro(null);
                setAba(k as 'login' | 'cadastro');
              }}
              centered
              items={[
                {
                  key: 'login',
                  label: (
                    <Space size={6}>
                      <LoginOutlined />
                      <span>Entrar</span>
                    </Space>
                  ),
                  children: (
                    <Form form={formLogin} layout="vertical" onFinish={handleLogin}>
                      <Form.Item
                        name="email"
                        label="E-mail de Acesso"
                        rules={[
                          { required: true, message: 'Informe seu e-mail' },
                          { type: 'email', message: 'Informe um e-mail válido' },
                        ]}
                      >
                        <Input
                          size="large"
                          prefix={<MailOutlined style={{ color: '#59615C' }} />}
                          placeholder="seu.email@exemplo.com"
                        />
                      </Form.Item>

                      <Form.Item
                        name="password"
                        label="Senha"
                        rules={[{ required: true, message: 'Informe sua senha' }]}
                        style={{ marginBottom: 8 }}
                      >
                        <Input.Password
                          size="large"
                          prefix={<LockOutlined style={{ color: '#59615C' }} />}
                          placeholder="Digite sua senha"
                        />
                      </Form.Item>

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'flex-end',
                          marginBottom: 14,
                        }}
                      >
                        <Button
                          type="link"
                          size="small"
                          icon={<KeyOutlined />}
                          onClick={abrirFluxoEsqueceuSenha}
                          style={{
                            padding: 0,
                            height: 'auto',
                            color: '#1B5E3A',
                            fontWeight: 600,
                            fontSize: 13,
                          }}
                        >
                          Esqueceu sua senha?
                        </Button>
                      </div>

                      <Button
                        type="primary"
                        htmlType="submit"
                        size="large"
                        block
                        loading={loading}
                        icon={<LoginOutlined />}
                        style={{
                          background: '#1B5E3A',
                          borderColor: '#1B5E3A',
                          height: 44,
                          fontWeight: 600,
                        }}
                      >
                        Acessar Sistema
                      </Button>
                    </Form>
                  ),
                },
                {
                  key: 'cadastro',
                  label: (
                    <Space size={6}>
                      <UserAddOutlined />
                      <span>Primeiro Acesso</span>
                    </Space>
                  ),
                  children: (
                    <Form form={formCadastro} layout="vertical" onFinish={handleCadastro}>
                      <Form.Item
                        name="nome"
                        label="Nome Completo"
                        rules={[{ required: true, message: 'Informe seu nome completo' }]}
                      >
                        <Input
                          size="large"
                          prefix={<UserOutlined style={{ color: '#59615C' }} />}
                          placeholder="Nome completo do estudante"
                        />
                      </Form.Item>

                      <Form.Item
                        name="cpf"
                        label="CPF"
                        rules={[
                          { required: true, message: 'Informe seu CPF' },
                          {
                            validator: (_, value) =>
                              !value || validarCpf(value)
                                ? Promise.resolve()
                                : Promise.reject(new Error('CPF inválido. Verifique os dígitos.')),
                          },
                        ]}
                      >
                        <Input
                          size="large"
                          prefix={<IdcardOutlined style={{ color: '#59615C' }} />}
                          placeholder="000.000.000-00"
                          maxLength={14}
                          onChange={(e) => {
                            formCadastro.setFieldValue('cpf', formatarCpf(e.target.value));
                          }}
                        />
                      </Form.Item>

                      <Form.Item
                        name="email"
                        label="E-mail"
                        rules={[
                          { required: true, message: 'Informe seu e-mail' },
                          { type: 'email', message: 'E-mail inválido' },
                        ]}
                      >
                        <Input
                          size="large"
                          prefix={<MailOutlined style={{ color: '#59615C' }} />}
                          placeholder="estudante@email.com"
                        />
                      </Form.Item>

                      <Form.Item
                        name="password"
                        label="Crie uma Senha (mín. 6 caracteres)"
                        rules={[
                          { required: true, message: 'Crie uma senha' },
                          { min: 6, message: 'A senha deve ter pelo menos 6 caracteres' },
                        ]}
                      >
                        <Input.Password
                          size="large"
                          prefix={<LockOutlined style={{ color: '#59615C' }} />}
                          placeholder="Mínimo 6 caracteres"
                        />
                      </Form.Item>

                      <div style={{ marginBottom: 16 }}>
                        <Text strong style={{ display: 'block', marginBottom: 4, color: '#1F2421' }}>
                          1º Reconhecimento Facial — Foto Oficial do Perfil (Obrigatório):
                        </Text>
                        <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                          {!podeCapturarBiometriaCadastro && !biometriaCadastro
                            ? 'Preencha primeiro seu Nome Completo e um CPF válido para habilitar a câmera.'
                            : 'Esta primeira captura com prova de vida definirá sua foto oficial de perfil para validar suas assinaturas futuras.'}
                        </Text>
                        <AssinaturaFacialBox
                          modo="CADASTRO"
                          cpfAluno={cpfCadastroWatch || 'NOVO-CADASTRO'}
                          nomeAluno={nomeCadastroWatch || 'Estudante'}
                          habilitado={podeCapturarBiometriaCadastro}
                          assinaturaAtual={biometriaCadastro}
                          tituloCustomizado="Cadastrar Foto Facial de Perfil"
                          descricaoCustomizada="Clique abaixo para ler as orientações (óculos de grau aceitos; sem óculos escuros ou máscara), realizar os movimentos na câmera e salvar sua foto oficial."
                          onAssinado={(res) => {
                            setErro(null);
                            setBiometriaCadastro(res);
                          }}
                        />
                      </div>

                      <Button
                        type="primary"
                        htmlType="submit"
                        size="large"
                        block
                        loading={loading}
                        disabled={!biometriaCadastro}
                        icon={<UserAddOutlined />}
                        style={{
                          background: '#1B5E3A',
                          borderColor: '#1B5E3A',
                          height: 44,
                          fontWeight: 600,
                          marginTop: 4,
                        }}
                      >
                        Criar Conta com Biometria Facial
                      </Button>
                    </Form>
                  ),
                },
              ]}
            />
          )}

          <div
            style={{
              marginTop: 18,
              paddingTop: 14,
              borderTop: '1px solid #E6E0D4',
              textAlign: 'center',
              fontSize: 12,
              color: '#59615C',
            }}
          >
            Acesso unificado para <strong>Estudantes</strong>, <strong>Administração SEMEC</strong> e{' '}
            <strong>Desenvolvimento</strong>.
          </div>
        </Card>
      </div>

      <footer className="semec-footer">
        <RodapeInstitucionalConteudo onOpenCookies={onOpenCookies} mostrarContato={false} />
      </footer>
    </div>
  );
};
