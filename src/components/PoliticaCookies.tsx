import React, { useState } from 'react';
import { Modal, Button, Typography, Space, Divider, Tag } from 'antd';
import { SafetyCertificateOutlined, CheckCircleOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { APP_VERSION, APP_UPDATED_AT } from '../config/version';

const { Title, Paragraph, Text } = Typography;

const COOKIES_STORAGE_KEY = 'SEMEC_COOKIES_ACEITO_V1';

interface PoliticaCookiesModalProps {
  open: boolean;
  onClose: () => void;
}

export const PoliticaCookiesModal: React.FC<PoliticaCookiesModalProps> = ({ open, onClose }) => {
  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={[
        <Button
          key="fechar"
          type="primary"
          onClick={onClose}
          style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
        >
          Entendi
        </Button>,
      ]}
      width={680}
      title={
        <Space>
          <SafetyCertificateOutlined style={{ color: '#1B5E3A', fontSize: 18 }} />
          <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700, color: '#1F2421' }}>
            Política de Cookies e Privacidade (LGPD)
          </span>
        </Space>
      }
    >
      <div style={{ fontSize: 13.5, color: '#2F3632', lineHeight: 1.65 }}>
        <Paragraph>
          O Portal de Reembolso e Recadastramento do Transporte Escolar da{' '}
          <strong>Secretaria Municipal da Educação de Capivari (SEMEC)</strong> utiliza cookies e
          armazenamento local estritamente necessários para garantir o funcionamento seguro e
          adequado do atendimento ao estudante, em conformidade com a{' '}
          <strong>Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD)</strong>.
        </Paragraph>

        <Divider style={{ margin: '12px 0' }} />

        <Title level={5} style={{ marginTop: 0, color: '#1B5E3A' }}>
          1. Cookies Essenciais e de Autenticação
        </Title>
        <Paragraph style={{ marginBottom: 10 }}>
          Utilizados para manter sua sessão autenticada com segurança, validar tokens de acesso e
          recuperação de senha e assegurar o controle de perfil (Estudante / Secretaria). Sem esses
          dados, não é possível acessar a área restrita do portal.
        </Paragraph>

        <Title level={5} style={{ marginTop: 0, color: '#1B5E3A' }}>
          2. Armazenamento Funcional e de Preferências
        </Title>
        <Paragraph style={{ marginBottom: 10 }}>
          Utilizamos armazenamento temporário do navegador (<code>localStorage</code> e{' '}
          <code>sessionStorage</code>) apenas para preservar rascunhos de preenchimento (como
          cupons fiscais em andamento), preferências de exibição e o registro do seu aceite desta
          Política de Cookies.
        </Paragraph>

        <Title level={5} style={{ marginTop: 0, color: '#1B5E3A' }}>
          3. Ausência de Cookies Comerciais ou Publicitários
        </Title>
        <Paragraph style={{ marginBottom: 10 }}>
          Este portal institucional <strong>não utiliza cookies de publicidade, rastreamento
          comercial ou perfilamento de marketing</strong>, nem comercializa ou compartilha dados
          pessoais com terceiros fora das finalidades públicas previstas na legislação municipal de
          transporte universitário.
        </Paragraph>

        <Divider style={{ margin: '12px 0' }} />

        <Space direction="vertical" size={4}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            <strong>Controlador:</strong> Prefeitura Municipal de Capivari / SEMEC — Rua Pedro
            Stucchi, 381, Pão de Açúcar, Capivari/SP.
          </Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            <strong>Canal de Atendimento:</strong> transporte.universitario@capivari.sp.gov.br
          </Text>
        </Space>
      </div>
    </Modal>
  );
};

interface CookieConsentBannerProps {
  onOpenPolicy: () => void;
}

export const RodapeInstitucionalConteudo: React.FC<{
  onOpenCookies?: () => void;
  mostrarContato?: boolean;
}> = ({ onOpenCookies, mostrarContato = true }) => (
  <>
    <div>
      <strong>Secretaria Municipal da Educação de Capivari (SEMEC)</strong> — Rua Pedro Stucchi, 381, Pão de Açúcar, Capivari/SP | CEP 13360-000
    </div>
    {mostrarContato && (
      <div style={{ marginTop: 4, fontSize: 12 }}>
        Atendimento ao Estudante: transporte.universitario@capivari.sp.gov.br | Portal Oficial:{' '}
        <a href="https://www.capivari.sp.gov.br" target="_blank" rel="noreferrer">
          www.capivari.sp.gov.br
        </a>
      </div>
    )}
    <div
      style={{
        marginTop: 6,
        fontSize: 12,
        color: '#464E49',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '6px 14px',
      }}
    >
      <span>© 2026 TI - Secretaria Municipal de Educação de Capivari. Todos os direitos reservados</span>
      {onOpenCookies && (
        <>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            onClick={onOpenCookies}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              color: '#1B5E3A',
              fontWeight: 600,
              fontSize: 12,
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            Política de Cookies
          </button>
        </>
      )}
      <span aria-hidden="true">•</span>
      <span style={{ color: '#59615C', fontWeight: 500 }}>
        Versão {APP_VERSION} (Atualizado em {APP_UPDATED_AT})
      </span>
    </div>
  </>
);

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({ onOpenPolicy }) => {
  const [visivel, setVisivel] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(COOKIES_STORAGE_KEY);
    } catch {
      return true;
    }
  });

  if (!visivel) return null;

  const aceitarCookies = () => {
    try {
      localStorage.setItem(COOKIES_STORAGE_KEY, new Date().toISOString());
    } catch {
      // ignora caso bloqueado no navegador
    }
    setVisivel(false);
  };

  return (
    <div
      role="region"
      aria-label="Aviso de Cookies"
      style={{
        position: 'fixed',
        left: 16,
        right: 16,
        bottom: 16,
        zIndex: 1050,
        maxWidth: 960,
        margin: '0 auto',
        background: '#FFFFFF',
        border: '1px solid #D5CEC0',
        borderLeft: '4px solid #1B5E3A',
        borderRadius: 8,
        padding: '12px 16px',
        boxShadow: '0 8px 24px rgba(31, 36, 33, 0.14)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 14,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ flex: '1 1 260px', fontSize: 12.5, color: '#2F3632', lineHeight: 1.5 }}>
        <Space size={6} wrap style={{ marginBottom: 2 }}>
          <InfoCircleOutlined style={{ color: '#1B5E3A' }} />
          <Text strong style={{ color: '#1F2421', fontSize: 13 }}>
            Uso de Cookies Essenciais (LGPD)
          </Text>
          <Tag color="green" style={{ fontSize: 10, marginInlineEnd: 0 }}>
            Sem rastreamento comercial
          </Tag>
        </Space>
        <div>
          Utilizamos cookies estritamente necessários para autenticação segura e funcionamento do
          sistema de reembolso da SEMEC Capivari.
        </div>
      </div>

      <Space size={8} wrap>
        <Button size="small" onClick={onOpenPolicy}>
          Política de Cookies
        </Button>
        <Button
          size="small"
          type="primary"
          icon={<CheckCircleOutlined />}
          onClick={aceitarCookies}
          style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
        >
          Aceitar e Continuar
        </Button>
      </Space>
    </div>
  );
};
