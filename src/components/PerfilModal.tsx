import React, { useState } from 'react';
import {
  Modal,
  Tabs,
  Form,
  Input,
  Button,
  Avatar,
  Upload,
  Alert,
  Space,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  UserOutlined,
  CameraOutlined,
  DeleteOutlined,
  KeyOutlined,
  LockOutlined,
  SaveOutlined,
  MailOutlined,
  IdcardOutlined,
  SafetyCertificateOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useAuth, type AuthUser } from '../context/AuthContext';
import { AssinaturaFacialBox } from './AssinaturaFacialBox';
import {
  validarQualidadeFotoReferencia,
  type ResultadoAssinaturaFacial,
} from '../services/faceAuthService';

const { Text } = Typography;

interface Props {
  open: boolean;
  onClose: () => void;
}

/**
 * Redimensiona e comprime a foto enviada (máx. 640x640 JPEG) preservando nitidez facial.
 */
function redimensionarFotoPerfil(file: File, maxSize = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const escala = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * escala));
        const height = Math.max(1, Math.round(img.height * escala));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Falha ao processar imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    reader.readAsDataURL(file);
  });
}

const PerfilModalConteudo: React.FC<{
  user: AuthUser;
  salvandoDados: boolean;
  setSalvandoDados: (v: boolean) => void;
  salvandoSenha: boolean;
  setSalvandoSenha: (v: boolean) => void;
  onClose: () => void;
}> = ({
  user,
  salvandoDados,
  setSalvandoDados,
  salvandoSenha,
  setSalvandoSenha,
  onClose,
}) => {
  const { atualizarPerfilUsuario, alterarSenhaLogado } = useAuth();

  const [abaAtiva, setAbaAtiva] = useState<'dados' | 'senha'>('dados');
  const [formDados] = Form.useForm();
  const [formSenha] = Form.useForm();

  const [fotoPreview, setFotoPreview] = useState<string | null>(user.fotoFacialBase64 || null);
  const [capturandoBiometria, setCapturandoBiometria] = useState(false);
  const [biometriaRecente, setBiometriaRecente] = useState<ResultadoAssinaturaFacial | undefined>();
  const [erroDados, setErroDados] = useState<string | null>(null);
  const [erroSenha, setErroSenha] = useState<string | null>(null);

  const isAluno = user.role === 'ALUNO';

  const handleUploadFoto = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      message.error('Selecione uma imagem válida (JPG, PNG ou WebP).');
      return false;
    }
    try {
      const compactada = await redimensionarFotoPerfil(file, 640);
      const checagem = await validarQualidadeFotoReferencia(compactada);
      if (!checagem.ok) {
        message.warning(checagem.motivo || 'A foto precisa mostrar um rosto nítido.');
        return false;
      }
      setFotoPreview(compactada);
      message.success('Foto carregada! Clique em "Salvar Alterações do Perfil" para confirmar.');
    } catch {
      message.error('Não foi possível processar esta imagem.');
    }
    return false;
  };

  const handleConcluirCapturaBiometrica = async (res: ResultadoAssinaturaFacial | undefined) => {
    setBiometriaRecente(res);
    if (!res) return;

    setFotoPreview(res.fotoBase64);
    const nomeAtual = (formDados.getFieldValue('nome') || user.nome || '').trim();
    const nomeValido = nomeAtual.length >= 3 ? nomeAtual : user.nome;

    setSalvandoDados(true);
    setErroDados(null);
    try {
      const sync = await atualizarPerfilUsuario({
        nome: nomeValido,
        fotoBase64: res.fotoBase64,
        hashFacial: res.hashAssinatura,
      });
      if (!sync.ok) {
        setErroDados(sync.error || 'Não foi possível salvar a nova foto biométrica.');
        return;
      }
      setCapturandoBiometria(false);
      message.success('Foto oficial do perfil atualizada com sucesso via reconhecimento facial!');
    } finally {
      setSalvandoDados(false);
    }
  };

  const handleSalvarDados = async (values: { nome: string }) => {
    setErroDados(null);
    setSalvandoDados(true);
    try {
      const res = await atualizarPerfilUsuario({
        nome: values.nome,
        fotoBase64: isAluno ? undefined : fotoPreview,
        hashFacial: biometriaRecente?.hashAssinatura,
      });
      if (!res.ok) {
        setErroDados(res.error || 'Não foi possível salvar o perfil.');
        return;
      }
      message.success('Perfil atualizado com sucesso!');
      onClose();
    } finally {
      setSalvandoDados(false);
    }
  };

  const handleConfirmarTrocaSenha = async (values: {
    senhaAtual: string;
    novaSenha: string;
    confirmarSenha: string;
  }) => {
    if (values.novaSenha !== values.confirmarSenha) {
      setErroSenha('A confirmação não coincide com a nova senha.');
      return;
    }
    setErroSenha(null);
    setSalvandoSenha(true);
    try {
      const res = await alterarSenhaLogado(values.senhaAtual, values.novaSenha);
      if (!res.ok) {
        setErroSenha(res.error || 'Não foi possível alterar sua senha.');
        return;
      }
      message.success(`Senha atualizada com sucesso! Protocolo: ${res.protocolo}`);
      formSenha.resetFields();
      onClose();
    } finally {
      setSalvandoSenha(false);
    }
  };

  const roleLabel =
    user.role === 'DEV'
      ? 'Desenvolvedor'
      : user.role === 'ADMIN'
      ? 'Administração SEMEC'
      : 'Estudante Universitário';

  return (
    <Tabs
      activeKey={abaAtiva}
      onChange={(k) => setAbaAtiva(k as 'dados' | 'senha')}
      items={[
        {
          key: 'dados',
          label: (
            <span>
              <UserOutlined /> Meus Dados & Foto
            </span>
          ),
          children: (
            <div>
              {erroDados && (
                <Alert
                  type="error"
                  showIcon
                  message={erroDados}
                  style={{ marginBottom: 14, borderRadius: 6 }}
                />
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 18,
                  padding: 14,
                  background: '#F9F7F2',
                  border: '1px solid #E6E0D4',
                  borderRadius: 6,
                  marginBottom: 16,
                  flexWrap: 'wrap',
                }}
              >
                <Avatar
                  size={88}
                  src={fotoPreview || undefined}
                  icon={<UserOutlined />}
                  style={{
                    backgroundColor: '#1B5E3A',
                    border: '3px solid #C99B53',
                    flexShrink: 0,
                  }}
                />

                <div style={{ flex: 1, minWidth: 200 }}>
                  <Space wrap size={6} style={{ marginBottom: 4 }}>
                    <Text strong style={{ color: '#1F2421' }}>
                      Foto Biométrica Oficial
                    </Text>
                    {fotoPreview ? (
                      <Tag color="success" icon={<SafetyCertificateOutlined />} style={{ margin: 0 }}>
                        Biometria Cadastrada
                      </Tag>
                    ) : (
                      <Tag color="warning" style={{ margin: 0 }}>
                        Pendente
                      </Tag>
                    )}
                  </Space>

                  <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 10 }}>
                    {isAluno
                      ? 'Por segurança, a foto do perfil é capturada via câmera com prova de vida e usada para validar suas assinaturas.'
                      : 'Capture pela câmera ou envie uma foto nítida do seu rosto (JPG/PNG).'}
                  </Text>

                  <Space wrap size={8}>
                    <Button
                      size="small"
                      type={capturandoBiometria ? 'default' : 'primary'}
                      icon={<CameraOutlined />}
                      style={
                        capturandoBiometria
                          ? undefined
                          : { background: '#1B5E3A', borderColor: '#1B5E3A', fontWeight: 600 }
                      }
                      onClick={() => setCapturandoBiometria((prev) => !prev)}
                    >
                      {capturandoBiometria
                        ? 'Fechar Câmera'
                        : fotoPreview
                        ? 'Atualizar via Câmera'
                        : 'Cadastrar via Câmera'}
                    </Button>

                    {!isAluno && (
                      <>
                        <Upload
                          beforeUpload={handleUploadFoto}
                          showUploadList={false}
                          accept="image/*"
                        >
                          <Button
                            size="small"
                            icon={<UploadOutlined />}
                            style={{ borderColor: '#1B5E3A', color: '#1B5E3A', fontWeight: 600 }}
                          >
                            Enviar Arquivo
                          </Button>
                        </Upload>

                        {fotoPreview && (
                          <Button
                            size="small"
                            danger
                            icon={<DeleteOutlined />}
                            onClick={() => setFotoPreview(null)}
                          >
                            Remover
                          </Button>
                        )}
                      </>
                    )}
                  </Space>
                </div>
              </div>

              {capturandoBiometria && (
                <div style={{ marginBottom: 16 }}>
                  <AssinaturaFacialBox
                    modo="CADASTRO"
                    cpfAluno={user.cpf || 'PERFIL'}
                    nomeAluno={user.nome}
                    habilitado
                    assinaturaAtual={biometriaRecente}
                    tituloCustomizado="Atualizar Foto Oficial do Perfil"
                    descricaoCustomizada="Siga as orientações (sem óculos ou máscara) e realize os movimentos na câmera para registrar sua nova foto de referência."
                    onAssinado={(res) => void handleConcluirCapturaBiometrica(res)}
                  />
                </div>
              )}

              <Form
                form={formDados}
                layout="vertical"
                initialValues={{ nome: user.nome }}
                onFinish={handleSalvarDados}
              >
                <Form.Item
                  name="nome"
                  label="Nome Completo"
                  rules={[
                    { required: true, message: 'Informe seu nome completo' },
                    { min: 3, message: 'O nome deve ter pelo menos 3 caracteres' },
                  ]}
                >
                  <Input
                    size="large"
                    prefix={<UserOutlined style={{ color: '#59615C' }} />}
                    placeholder="Digite seu nome completo"
                  />
                </Form.Item>

                <div
                  style={{
                    background: '#F9F7F2',
                    border: '1px solid #E6E0D4',
                    borderRadius: 6,
                    padding: '10px 12px',
                    marginBottom: 18,
                    fontSize: 12.5,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div>
                    <MailOutlined style={{ color: '#59615C', marginRight: 6 }} />
                    <strong>E-mail:</strong> {user.email}
                  </div>
                  {user.cpf && (
                    <div>
                      <IdcardOutlined style={{ color: '#59615C', marginRight: 6 }} />
                      <strong>CPF:</strong> {user.cpf}
                    </div>
                  )}
                  <div>
                    <strong>Perfil de Acesso:</strong>{' '}
                    <Tag color={user.role === 'DEV' ? 'gold' : 'green'} style={{ marginLeft: 4 }}>
                      {roleLabel}
                    </Tag>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <Button disabled={salvandoDados} onClick={onClose}>
                    Fechar
                  </Button>
                  <Button
                    type="primary"
                    htmlType="submit"
                    loading={salvandoDados}
                    icon={<SaveOutlined />}
                    style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
                  >
                    Salvar Alterações do Perfil
                  </Button>
                </div>
              </Form>
            </div>
          ),
        },
        {
          key: 'senha',
          label: (
            <span>
              <KeyOutlined /> Alterar Senha
            </span>
          ),
          children: (
            <div>
              <p style={{ color: '#59615C', fontSize: 13, marginBottom: 14 }}>
                Por segurança, confirme sua senha atual antes de definir a nova credencial para{' '}
                <strong>{user.email}</strong>.
              </p>

              {erroSenha && (
                <Alert
                  type="error"
                  showIcon
                  message={erroSenha}
                  style={{ marginBottom: 14, borderRadius: 6 }}
                />
              )}

              <Form form={formSenha} layout="vertical" onFinish={handleConfirmarTrocaSenha}>
                <Form.Item
                  name="senhaAtual"
                  label="Senha Atual"
                  rules={[{ required: true, message: 'Informe sua senha atual' }]}
                >
                  <Input.Password
                    prefix={<LockOutlined style={{ color: '#59615C' }} />}
                    placeholder="Digite sua senha atual"
                  />
                </Form.Item>

                <Form.Item
                  name="novaSenha"
                  label="Nova Senha (mín. 6 caracteres)"
                  rules={[
                    { required: true, message: 'Informe a nova senha' },
                    { min: 6, message: 'Mínimo de 6 caracteres' },
                  ]}
                >
                  <Input.Password
                    prefix={<KeyOutlined style={{ color: '#59615C' }} />}
                    placeholder="Digite a nova senha"
                  />
                </Form.Item>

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
                        return Promise.reject(new Error('As senhas não coincidem.'));
                      },
                    }),
                  ]}
                >
                  <Input.Password
                    prefix={<KeyOutlined style={{ color: '#59615C' }} />}
                    placeholder="Repita a nova senha"
                  />
                </Form.Item>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                  <Button disabled={salvandoSenha} onClick={onClose}>
                    Cancelar
                  </Button>
                  <Button
                    type="primary"
                    htmlType="submit"
                    loading={salvandoSenha}
                    style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
                  >
                    Atualizar Senha
                  </Button>
                </div>
              </Form>
            </div>
          ),
        },
      ]}
    />
  );
};

export const PerfilModal: React.FC<Props> = ({ open, onClose }) => {
  const { user } = useAuth();
  const [salvandoDados, setSalvandoDados] = useState(false);
  const [salvandoSenha, setSalvandoSenha] = useState(false);

  if (!user) return null;

  return (
    <Modal
      title={
        <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700, color: '#1F2421' }}>
          Meu Perfil de Acesso
        </span>
      }
      open={open}
      onCancel={() => {
        if (!salvandoDados && !salvandoSenha) onClose();
      }}
      footer={null}
      width={540}
      destroyOnHidden
    >
      {open && (
        <PerfilModalConteudo
          key={`${user.id}-${user.fotoFacialBase64 ? 'com-foto' : 'sem-foto'}`}
          user={user}
          salvandoDados={salvandoDados}
          setSalvandoDados={setSalvandoDados}
          salvandoSenha={salvandoSenha}
          setSalvandoSenha={setSalvandoSenha}
          onClose={onClose}
        />
      )}
    </Modal>
  );
};
