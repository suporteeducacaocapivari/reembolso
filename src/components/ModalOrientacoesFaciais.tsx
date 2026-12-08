import React from 'react';
import { Modal, Alert, Button, Typography, Space, Tag, Spin } from 'antd';
import {
  CameraOutlined,
  EyeOutlined,
  BulbOutlined,
  SmileOutlined,
  TeamOutlined,
  SyncOutlined,
  CheckCircleOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';

const { Text } = Typography;

export interface ConteudoOrientacoesFaciaisProps {
  modo: 'CADASTRO' | 'ASSINATURA';
  motorPronto: boolean;
  carregandoMotor: boolean;
  erroMotor?: string | null;
  textoConfirmar?: string;
  onCancelar: () => void;
  onConfirmar: () => void;
}

export interface ModalOrientacoesFaciaisProps extends ConteudoOrientacoesFaciaisProps {
  open: boolean;
}

interface ItemOrientacao {
  icone: React.ReactNode;
  titulo: string;
  descricao: string;
}

const ORIENTACOES_FACIAIS: ItemOrientacao[] = [
  {
    icone: <EyeOutlined />,
    titulo: 'Óculos de grau são aceitos (retire apenas óculos escuros)',
    descricao:
      'Você pode manter seus óculos de grau com lentes transparentes; retire apenas óculos de sol ou lentes escuras e evite reflexo forte nas lentes.',
  },
  {
    icone: <SmileOutlined />,
    titulo: 'Sem máscara, boné, chapéu ou fones grandes',
    descricao:
      'Mantenha testa, olhos, nariz e boca totalmente visíveis durante toda a captura.',
  },
  {
    icone: <BulbOutlined />,
    titulo: 'Procure um local com luz de frente para o rosto',
    descricao:
      'Evite ficar no escuro ou de costas para janelas e lâmpadas fortes (contra-luz).',
  },
  {
    icone: <TeamOutlined />,
    titulo: 'Apenas você deve aparecer na câmera',
    descricao:
      'Certifique-se de que não haja outras pessoas ou fotos atrás de você no enquadramento.',
  },
  {
    icone: <SyncOutlined />,
    titulo: 'Siga os movimentos guiados na tela',
    descricao:
      'Você será orientado a olhar para os lados, para cima/baixo e aproximar o rosto para confirmar que é uma pessoa ao vivo.',
  },
];

export const ConteudoOrientacoesFaciais: React.FC<ConteudoOrientacoesFaciaisProps> = ({
  modo,
  motorPronto,
  carregandoMotor,
  erroMotor,
  textoConfirmar = 'Entendi, Iniciar Câmera',
  onCancelar,
  onConfirmar,
}) => {
  const isCadastro = modo === 'CADASTRO';

  return (
    <div>
      <Alert
        type={isCadastro ? 'info' : 'success'}
        showIcon
        style={{
          marginBottom: 12,
          borderRadius: 6,
          background: isCadastro ? '#F9F7F2' : '#F3F8F5',
          borderColor: isCadastro ? '#C99B53' : '#C8E6C9',
        }}
        message={
          isCadastro
            ? 'Esta captura definirá a foto oficial do seu perfil'
            : 'Comparação com a foto do seu perfil cadastrado'
        }
        description={
          isCadastro
            ? 'O reconhecimento facial feito agora será salvo como sua foto de perfil e usado como referência oficial para validar suas assinaturas futuras.'
            : 'A prova de vida ao vivo confirmará sua identidade comparando este reconhecimento com a foto cadastrada no seu perfil.'
        }
      />

      {erroMotor && (
        <Alert
          type="error"
          showIcon
          message="Não foi possível preparar o motor biométrico"
          description={erroMotor}
          style={{ marginBottom: 12, borderRadius: 6 }}
        />
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
        {ORIENTACOES_FACIAIS.map((item) => (
          <div
            key={item.titulo}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              padding: '8px 10px',
              background: '#F9F7F2',
              border: '1px solid #E6E0D4',
              borderRadius: 6,
            }}
          >
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                background: '#E8F5E9',
                color: '#1B5E3A',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 15,
                flexShrink: 0,
                marginTop: 1,
              }}
            >
              {item.icone}
            </div>
            <div style={{ flex: 1 }}>
              <Text strong style={{ display: 'block', fontSize: 13, color: '#1F2421' }}>
                {item.titulo}
              </Text>
              <Text type="secondary" style={{ fontSize: 12, lineHeight: 1.4 }}>
                {item.descricao}
              </Text>
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          paddingTop: 10,
          borderTop: '1px solid #E6E0D4',
        }}
      >
        <div>
          {motorPronto ? (
            <Tag color="success" icon={<CheckCircleOutlined />} style={{ margin: 0 }}>
              Leitor facial pronto
            </Tag>
          ) : carregandoMotor ? (
            <Space size={6}>
              <Spin size="small" />
              <Text type="secondary" style={{ fontSize: 12 }}>
                Preparando leitor facial...
              </Text>
            </Space>
          ) : (
            <Tag style={{ margin: 0 }}>Leitor facial aguardando início</Tag>
          )}
        </div>

        <Space wrap>
          <Button onClick={onCancelar}>Cancelar</Button>
          <Button
            type="primary"
            icon={<CameraOutlined />}
            loading={carregandoMotor && !motorPronto}
            disabled={Boolean(erroMotor)}
            style={{ background: '#1B5E3A', borderColor: '#1B5E3A', fontWeight: 600 }}
            onClick={onConfirmar}
          >
            {textoConfirmar}
          </Button>
        </Space>
      </div>
    </div>
  );
};

export const ModalOrientacoesFaciais: React.FC<ModalOrientacoesFaciaisProps> = ({
  open,
  onCancelar,
  ...props
}) => {
  return (
    <Modal
      open={open}
      onCancel={onCancelar}
      footer={null}
      width={520}
      style={{ maxWidth: 'calc(100vw - 16px)' }}
      centered
      destroyOnHidden
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <SafetyCertificateOutlined style={{ color: '#1B5E3A', fontSize: 20 }} />
          <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700, color: '#1F2421' }}>
            Orientações para Reconhecimento Facial
          </span>
        </div>
      }
    >
      <ConteudoOrientacoesFaciais {...props} onCancelar={onCancelar} />
    </Modal>
  );
};
