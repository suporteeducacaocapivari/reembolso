import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Avatar,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  CopyOutlined,
  EditOutlined,
  HistoryOutlined,
  KeyOutlined,
  LockOutlined,
  MailOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import {
  atualizarCredenciaisUsuarioAdminDb,
  carregarUsuariosCadastradosDb,
  confirmarEmailUsuarioAdminDb,
} from '../services/databaseService';
import type { UsuarioCadastradoAdmin } from '../types';

const { Title, Text } = Typography;
const { TextArea } = Input;

interface Props {
  onVerAuditoriaUsuarios?: () => void;
}

function gerarSenhaTemporaria(tamanho = 10): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#$';
  const bytes = new Uint8Array(tamanho);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < tamanho; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).join('');
}

export const GestaoUsuariosSecretaria: React.FC<Props> = ({ onVerAuditoriaUsuarios }) => {
  const { user } = useAuth();
  const { recarregarAuditoriaSistema, sincronizarEmailAlunoLocal } = useApp();

  const [usuarios, setUsuarios] = useState<UsuarioCadastradoAdmin[]>([]);
  const [rpcDisponivel, setRpcDisponivel] = useState(true);
  const [avisoBanco, setAvisoBanco] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  const [busca, setBusca] = useState('');
  const [filtroPerfil, setFiltroPerfil] = useState<'TODOS' | 'ALUNO' | 'ADMIN' | 'DEV'>('TODOS');

  const [usuarioEditando, setUsuarioEditando] = useState<UsuarioCadastradoAdmin | null>(null);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [confirmandoUserId, setConfirmandoUserId] = useState<string | null>(null);
  const [erroEdicao, setErroEdicao] = useState<string | null>(null);
  const [senhaGeradaRecente, setSenhaGeradaRecente] = useState<string | null>(null);
  const [formEdicao] = Form.useForm();

  useEffect(() => {
    let ativo = true;
    (async () => {
      const res = await carregarUsuariosCadastradosDb();
      if (!ativo) return;
      setUsuarios(res.usuarios);
      setRpcDisponivel(res.rpcDisponivel);
      setAvisoBanco(res.error || null);
      setCarregando(false);
    })();
    return () => {
      ativo = false;
    };
  }, []);

  const recarregarUsuarios = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await carregarUsuariosCadastradosDb();
      setUsuarios(res.usuarios);
      setRpcDisponivel(res.rpcDisponivel);
      setAvisoBanco(res.error || null);
    } finally {
      setCarregando(false);
    }
  }, []);

  const usuariosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return usuarios.filter((u) => {
      if (filtroPerfil !== 'TODOS' && u.role !== filtroPerfil) return false;
      if (!q) return true;
      return (
        u.nome.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.cpf || '').toLowerCase().includes(q)
      );
    });
  }, [usuarios, busca, filtroPerfil]);

  const stats = useMemo(() => {
    const total = usuarios.length;
    const alunos = usuarios.filter((u) => u.role === 'ALUNO').length;
    const equipe = usuarios.filter((u) => u.role === 'ADMIN' || u.role === 'DEV').length;
    const comBiometria = usuarios.filter((u) => Boolean(u.fotoFacialBase64)).length;
    return { total, alunos, equipe, comBiometria };
  }, [usuarios]);

  const abrirModalEdicao = (alvo: UsuarioCadastradoAdmin) => {
    setErroEdicao(null);
    setSenhaGeradaRecente(null);
    setUsuarioEditando(alvo);
    formEdicao.setFieldsValue({
      novoEmail: alvo.email,
      novaSenha: '',
      confirmarSenha: '',
      motivo: '',
    });
  };

  const handleGerarSenha = () => {
    const temp = gerarSenhaTemporaria(10);
    formEdicao.setFieldsValue({
      novaSenha: temp,
      confirmarSenha: temp,
    });
    setSenhaGeradaRecente(temp);
  };

  const handleCopiarSenha = async () => {
    const atual = senhaGeradaRecente || formEdicao.getFieldValue('novaSenha');
    if (!atual) return;
    try {
      await navigator.clipboard.writeText(atual);
      message.success('Senha copiada para a área de transferência.');
    } catch {
      message.warning('Não foi possível copiar automaticamente. Selecione e copie manualmente.');
    }
  };

  const handleSalvarCredenciais = async (values: {
    novoEmail: string;
    novaSenha?: string;
    confirmarSenha?: string;
    motivo: string;
  }) => {
    if (!usuarioEditando) return;
    const emailLimpo = (values.novoEmail || '').trim().toLowerCase();
    const senhaInformada = (values.novaSenha || '').trim();
    const mudouEmail = emailLimpo !== usuarioEditando.email.trim().toLowerCase();

    if (!mudouEmail && !senhaInformada) {
      setErroEdicao('Altere o e-mail para um endereço diferente ou informe uma nova senha.');
      return;
    }
    if (senhaInformada && senhaInformada !== (values.confirmarSenha || '').trim()) {
      setErroEdicao('A confirmação da nova senha não coincide.');
      return;
    }

    setErroEdicao(null);
    setSalvandoEdicao(true);
    try {
      const res = await atualizarCredenciaisUsuarioAdminDb({
        targetUserId: usuarioEditando.id,
        novoEmail: mudouEmail ? emailLimpo : undefined,
        novaSenha: senhaInformada || undefined,
        motivo: values.motivo,
      });

      if (!res.ok) {
        setErroEdicao(res.error || 'Não foi possível atualizar as credenciais.');
        return;
      }

      if (res.emailAlterado && res.emailAtual) {
        sincronizarEmailAlunoLocal(usuarioEditando.id, usuarioEditando.email, res.emailAtual);
        setUsuarios((prev) =>
          prev.map((item) =>
            item.id === usuarioEditando.id
              ? { ...item, email: res.emailAtual!, emailConfirmedAt: item.emailConfirmedAt || new Date().toISOString() }
              : item
          )
        );
      }

      await recarregarAuditoriaSistema();
      message.success(
        `Credenciais de ${usuarioEditando.nome} atualizadas e registradas na auditoria!`
      );
      setUsuarioEditando(null);
      formEdicao.resetFields();
      await recarregarUsuarios();
    } finally {
      setSalvandoEdicao(false);
    }
  };

  const handleConfirmarEmailAdmin = async (alvo: UsuarioCadastradoAdmin) => {
    setConfirmandoUserId(alvo.id);
    try {
      const res = await confirmarEmailUsuarioAdminDb(
        alvo.id,
        'Liberação manual pela SEMEC devido à ausência de e-mail de confirmação'
      );
      if (!res.ok) {
        message.error(res.error || 'Não foi possível confirmar o e-mail.');
        return;
      }
      setUsuarios((prev) =>
        prev.map((item) =>
          item.id === alvo.id
            ? { ...item, emailConfirmedAt: res.emailConfirmedAt || new Date().toISOString() }
            : item
        )
      );
      await recarregarAuditoriaSistema();
      message.success(`E-mail de ${alvo.nome} confirmado e acesso liberado!`);
    } finally {
      setConfirmandoUserId(null);
    }
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <Title level={3} style={{ margin: 0, color: '#1F2421' }}>
            Usuários Cadastrados &amp; Credenciais
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Visualize todas as contas registradas no portal e realize troca auditável de e-mail ou senha para estudantes e equipe.
          </Text>
        </div>

        <Space wrap>
          {onVerAuditoriaUsuarios && (
            <Button
              icon={<HistoryOutlined />}
              onClick={onVerAuditoriaUsuarios}
              style={{ borderColor: '#C99B53', color: '#8C6214', fontWeight: 600 }}
            >
              Ver Auditoria de Usuários
            </Button>
          )}
          <Button
            icon={<ReloadOutlined />}
            loading={carregando}
            onClick={() => void recarregarUsuarios()}
          >
            Atualizar Lista
          </Button>
        </Space>
      </div>

      {avisoBanco && (
        <Alert
          type={rpcDisponivel ? 'info' : 'warning'}
          showIcon
          message={
            rpcDisponivel
              ? 'Aviso de consulta'
              : 'Migração SQL pendente no Supabase para edição administrativa'
          }
          description={avisoBanco}
          style={{ marginBottom: 18, borderRadius: 6 }}
        />
      )}

      {/* KPIs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 14,
          marginBottom: 20,
        }}
      >
        <Card size="small" className="semec-card semec-card-accent-green">
          <Statistic
            title={<span style={{ color: '#59615C', fontSize: 12.5 }}>Total de Usuários</span>}
            value={stats.total}
            prefix={<TeamOutlined style={{ color: '#1B5E3A' }} />}
          />
        </Card>
        <Card size="small" className="semec-card semec-card-accent-gold">
          <Statistic
            title={<span style={{ color: '#59615C', fontSize: 12.5 }}>Estudantes (ALUNO)</span>}
            value={stats.alunos}
            prefix={<UserOutlined style={{ color: '#C99B53' }} />}
          />
        </Card>
        <Card size="small" className="semec-card semec-card-accent-green">
          <Statistic
            title={<span style={{ color: '#59615C', fontSize: 12.5 }}>Secretaria / DEV</span>}
            value={stats.equipe}
            prefix={<SafetyCertificateOutlined style={{ color: '#1B5E3A' }} />}
          />
        </Card>
        <Card size="small" className="semec-card semec-card-accent-green">
          <Statistic
            title={<span style={{ color: '#59615C', fontSize: 12.5 }}>Com Biometria Facial</span>}
            value={stats.comBiometria}
            prefix={<CheckCircleOutlined style={{ color: '#2E7D32' }} />}
          />
        </Card>
      </div>

      {/* Filtros */}
      <Card size="small" className="semec-card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <Input
            allowClear
            prefix={<SearchOutlined style={{ color: '#59615C' }} />}
            placeholder="Buscar por nome, e-mail ou CPF..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            style={{ flex: '1 1 280px' }}
          />
          <Select
            value={filtroPerfil}
            onChange={setFiltroPerfil}
            style={{ width: 200 }}
            options={[
              { value: 'TODOS', label: 'Todos os Perfis' },
              { value: 'ALUNO', label: 'Estudante (ALUNO)' },
              { value: 'ADMIN', label: 'Secretaria (ADMIN)' },
              { value: 'DEV', label: 'Desenvolvedor (DEV)' },
            ]}
          />
          <Tag style={{ margin: 0, padding: '4px 10px' }}>
            {usuariosFiltrados.length} usuário(s)
          </Tag>
        </div>
      </Card>

      {/* Tabela */}
      <Card className="semec-card">
        <Table<UsuarioCadastradoAdmin>
          dataSource={usuariosFiltrados}
          rowKey="id"
          loading={carregando}
          pagination={{ pageSize: 12, showSizeChanger: true }}
          scroll={{ x: 860 }}
          locale={{
            emptyText: 'Nenhum usuário encontrado com os filtros atuais.',
          }}
          columns={[
            {
              title: 'Usuário',
              key: 'usuario',
              width: 250,
              render: (_, r) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Avatar
                    size={38}
                    src={r.fotoFacialBase64 || undefined}
                    icon={<UserOutlined />}
                    style={{ backgroundColor: '#1B5E3A', flexShrink: 0 }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: '#1F2421', fontSize: 13 }}>
                      {r.nome}
                    </div>
                    <div style={{ fontSize: 12, color: '#59615C' }}>
                      {r.cpf ? `CPF: ${r.cpf}` : 'CPF não informado'}
                    </div>
                  </div>
                </div>
              ),
            },
            {
              title: 'E-mail de Acesso',
              key: 'email',
              width: 240,
              render: (_, r) => (
                <div>
                  <div style={{ fontSize: 13, color: '#1F2421', wordBreak: 'break-all' }}>
                    {r.email}
                  </div>
                  <div style={{ marginTop: 2 }}>
                    {r.emailConfirmedAt ? (
                      <Tag color="success" style={{ fontSize: 11, margin: 0 }}>
                        E-mail confirmado
                      </Tag>
                    ) : (
                      <Tag color="default" style={{ fontSize: 11, margin: 0 }}>
                        Aguardando confirmação
                      </Tag>
                    )}
                  </div>
                </div>
              ),
            },
            {
              title: 'Perfil',
              dataIndex: 'role',
              key: 'role',
              width: 130,
              render: (role: UsuarioCadastradoAdmin['role']) => {
                if (role === 'DEV') return <Tag color="gold">DEV</Tag>;
                if (role === 'ADMIN') return <Tag color="blue">Secretaria</Tag>;
                return <Tag color="green">Estudante</Tag>;
              },
            },
            {
              title: 'Biometria',
              key: 'biometria',
              width: 120,
              render: (_, r) =>
                r.fotoFacialBase64 ? (
                  <Tag color="cyan">Cadastrada</Tag>
                ) : (
                  <Tag color="warning">Pendente</Tag>
                ),
            },
            {
              title: 'Último Acesso',
              key: 'acesso',
              width: 155,
              render: (_, r) => (
                <div style={{ fontSize: 12, color: '#59615C', fontVariantNumeric: 'tabular-nums' }}>
                  <div>
                    {r.lastSignInAt
                      ? dayjs(r.lastSignInAt).format('DD/MM/YYYY HH:mm')
                      : 'Nunca acessou'}
                  </div>
                  {r.createdAt && (
                    <div style={{ fontSize: 11 }}>
                      Criado: {dayjs(r.createdAt).format('DD/MM/YYYY')}
                    </div>
                  )}
                </div>
              ),
            },
            {
              title: 'Ações',
              key: 'acoes',
              width: 240,
              fixed: 'right',
              render: (_, r) => {
                const bloqueadoPorHierarquia = r.role === 'DEV' && user?.role !== 'DEV';
                const desabilitado = !rpcDisponivel || bloqueadoPorHierarquia;
                const motivoBloqueio = !rpcDisponivel
                  ? 'Aplique os scripts SQL no Supabase para habilitar'
                  : bloqueadoPorHierarquia
                  ? 'Apenas usuários DEV podem alterar contas DEV'
                  : '';

                return (
                  <Space size={6} wrap>
                    {!r.emailConfirmedAt && (
                      <Tooltip title={motivoBloqueio || 'Liberar login manualmente sem depender do e-mail'}>
                        <Popconfirm
                          title={`Confirmar o e-mail de ${r.nome}?`}
                          description="O estudante poderá acessar imediatamente com o e-mail e senha cadastrados. A ação ficará registrada na auditoria."
                          okText="Confirmar Acesso"
                          cancelText="Cancelar"
                          disabled={desabilitado}
                          onConfirm={() => void handleConfirmarEmailAdmin(r)}
                        >
                          <Button
                            size="small"
                            type="primary"
                            icon={<CheckCircleOutlined />}
                            loading={confirmandoUserId === r.id}
                            disabled={desabilitado}
                            style={
                              desabilitado
                                ? undefined
                                : { background: '#1B5E3A', borderColor: '#1B5E3A', fontWeight: 600 }
                            }
                          >
                            Confirmar E-mail
                          </Button>
                        </Popconfirm>
                      </Tooltip>
                    )}

                    <Tooltip title={motivoBloqueio}>
                      <Button
                        size="small"
                        icon={<EditOutlined />}
                        disabled={desabilitado}
                        style={
                          desabilitado
                            ? undefined
                            : { borderColor: '#1B5E3A', color: '#1B5E3A', fontWeight: 600 }
                        }
                        onClick={() => abrirModalEdicao(r)}
                      >
                        Alterar E-mail / Senha
                      </Button>
                    </Tooltip>
                  </Space>
                );
              },
            },
          ]}
        />
      </Card>

      {/* Modal de Alteração Auditável de E-mail / Senha */}
      <Modal
        open={Boolean(usuarioEditando)}
        onCancel={() => {
          if (!salvandoEdicao) setUsuarioEditando(null);
        }}
        footer={null}
        width={520}
        destroyOnHidden
        title={
          <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700, color: '#1F2421' }}>
            Alterar E-mail ou Senha do Usuário
          </span>
        }
      >
        {usuarioEditando && (
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: 12,
                background: '#F9F7F2',
                border: '1px solid #E6E0D4',
                borderRadius: 6,
                marginBottom: 14,
              }}
            >
              <Avatar
                size={46}
                src={usuarioEditando.fotoFacialBase64 || undefined}
                icon={<UserOutlined />}
                style={{ backgroundColor: '#1B5E3A', flexShrink: 0 }}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, color: '#1F2421' }}>{usuarioEditando.nome}</div>
                <div style={{ fontSize: 12, color: '#59615C' }}>
                  {usuarioEditando.cpf ? `CPF: ${usuarioEditando.cpf} • ` : ''}
                  Perfil: <strong>{usuarioEditando.role}</strong>
                </div>
                <div style={{ fontSize: 12, color: '#59615C' }}>
                  E-mail atual: <strong>{usuarioEditando.email}</strong>
                </div>
              </div>
            </div>

            <Alert
              type="info"
              showIcon
              message="Alteração registrada na Auditoria Administrativa"
              description="Seu nome, e-mail, data/hora, justificativa e a mudança de e-mail ficarão gravados de forma imutável na aba Auditoria. Por segurança, a senha nunca é armazenada em texto puro."
              style={{ marginBottom: 14, borderRadius: 6 }}
            />

            {erroEdicao && (
              <Alert
                type="error"
                showIcon
                message={erroEdicao}
                style={{ marginBottom: 14, borderRadius: 6 }}
              />
            )}

            <Form form={formEdicao} layout="vertical" onFinish={handleSalvarCredenciais}>
              <Form.Item
                name="novoEmail"
                label="E-mail de Acesso"
                rules={[
                  { required: true, message: 'Informe o e-mail' },
                  { type: 'email', message: 'Informe um e-mail válido' },
                ]}
              >
                <Input
                  prefix={<MailOutlined style={{ color: '#59615C' }} />}
                  placeholder="novo.email@exemplo.com"
                />
              </Form.Item>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6,
                }}
              >
                <Text strong style={{ fontSize: 13, color: '#1F2421' }}>
                  Nova Senha (opcional — deixe em branco para manter a atual)
                </Text>
                <Space size={6}>
                  <Button size="small" icon={<KeyOutlined />} onClick={handleGerarSenha}>
                    Gerar Temporária
                  </Button>
                  {senhaGeradaRecente && (
                    <Button size="small" icon={<CopyOutlined />} onClick={() => void handleCopiarSenha()}>
                      Copiar
                    </Button>
                  )}
                </Space>
              </div>

              {senhaGeradaRecente && (
                <Alert
                  type="success"
                  showIcon
                  style={{ marginBottom: 10, padding: '6px 12px', borderRadius: 6 }}
                  message={
                    <span style={{ fontSize: 12 }}>
                      Senha gerada para repasse ao usuário:{' '}
                      <Text code copyable>
                        {senhaGeradaRecente}
                      </Text>
                    </span>
                  }
                />
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                <Form.Item
                  name="novaSenha"
                  label="Nova Senha"
                  rules={[
                    {
                      validator: (_, v) =>
                        !v || String(v).trim().length >= 6
                          ? Promise.resolve()
                          : Promise.reject(new Error('Mínimo de 6 caracteres')),
                    },
                  ]}
                >
                  <Input.Password
                    prefix={<LockOutlined style={{ color: '#59615C' }} />}
                    placeholder="Mínimo 6 caracteres"
                  />
                </Form.Item>

                <Form.Item
                  name="confirmarSenha"
                  label="Confirmar Nova Senha"
                  dependencies={['novaSenha']}
                  rules={[
                    ({ getFieldValue }) => ({
                      validator(_, value) {
                        const nova = (getFieldValue('novaSenha') || '').trim();
                        if (!nova && !value) return Promise.resolve();
                        if (nova === (value || '').trim()) return Promise.resolve();
                        return Promise.reject(new Error('As senhas não coincidem'));
                      },
                    }),
                  ]}
                >
                  <Input.Password
                    prefix={<LockOutlined style={{ color: '#59615C' }} />}
                    placeholder="Repita a nova senha"
                  />
                </Form.Item>
              </div>

              <Form.Item
                name="motivo"
                label="Motivo / Justificativa para Auditoria"
                rules={[
                  { required: true, message: 'Informe o motivo da alteração' },
                  { min: 5, message: 'Descreva o motivo com pelo menos 5 caracteres' },
                ]}
              >
                <TextArea
                  rows={2}
                  placeholder="Ex: Estudante solicitou alteração de e-mail pois perdeu acesso ao anterior / redefinição de senha via atendimento presencial SEMEC."
                />
              </Form.Item>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <Button disabled={salvandoEdicao} onClick={() => setUsuarioEditando(null)}>
                  Cancelar
                </Button>
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={salvandoEdicao}
                  icon={<SafetyCertificateOutlined />}
                  style={{ background: '#1B5E3A', borderColor: '#1B5E3A', fontWeight: 600 }}
                >
                  Confirmar e Registrar Auditoria
                </Button>
              </div>
            </Form>
          </div>
        )}
      </Modal>
    </div>
  );
};
