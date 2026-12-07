import React, { useEffect, useState } from 'react';
import {
  ConfigProvider,
  Layout,
  Button,
  Spin,
  Space,
  Avatar,
} from 'antd';
import ptBR from 'antd/locale/pt_BR';
import 'dayjs/locale/pt-br';
import dayjs from 'dayjs';
import {
  UserOutlined,
  BankOutlined,
  LogoutOutlined,
} from '@ant-design/icons';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { AreaAluno } from './components/AreaAluno';
import { PainelSecretaria } from './components/PainelSecretaria';
import { LoginPage } from './components/LoginPage';
import { PerfilModal } from './components/PerfilModal';
import {
  PoliticaCookiesModal,
  CookieConsentBanner,
  RodapeInstitucionalConteudo,
} from './components/PoliticaCookies';

dayjs.locale('pt-br');

const { Header, Content, Footer } = Layout;

const MainContent: React.FC<{ onOpenCookies: () => void }> = ({ onOpenCookies }) => {
  const { user, loadingAuth, emRecuperacaoSenha, logout } = useAuth();
  const { perfil, setPerfil } = useApp();
  const [modalPerfilOpen, setModalPerfilOpen] = useState(false);

  // Sincroniza a visão inicial com o perfil autenticado (ALUNO -> ALUNO, ADMIN -> SECRETARIA, DEV -> livre)
  useEffect(() => {
    if (!user || emRecuperacaoSenha) return;
    if (user.role === 'ALUNO') setPerfil('ALUNO');
    else if (user.role === 'ADMIN') setPerfil('SECRETARIA');
  }, [user, emRecuperacaoSenha, setPerfil]);

  if (loadingAuth) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#F9F7F2',
        }}
      >
        <Spin size="large" tip="Carregando sessão..." />
      </div>
    );
  }

  // Se não houver usuário autenticado OU se estiver em sessão temporária de recuperação de senha,
  // bloqueia o acesso interno e exibe obrigatoriamente a tela de Login / Redefinição de Senha.
  if (!user || emRecuperacaoSenha) {
    return <LoginPage onOpenCookies={onOpenCookies} />;
  }

  const isDev = user.role === 'DEV';
  const isAdmin = user.role === 'ADMIN';

  return (
    <Layout style={{ minHeight: '100vh', background: '#F9F7F2' }}>
      {/* 1. FAIXA FINA DECORATIVA INSTITUCIONAL TRI-COLOR */}
      <div className="semec-flag-bar">
        <div className="bar-green" />
        <div className="bar-gold" />
        <div className="bar-terracotta" />
      </div>

      {/* 2. CABEÇALHO INSTITUCIONAL LIMPO SEMEC CAPIVARI */}
      <Header
        className="semec-header"
        style={{
          background: '#FFFFFF',
          padding: '10px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          borderBottom: '1px solid #E6E0D4',
          height: 'auto',
          minHeight: 74,
          lineHeight: 'normal',
        }}
      >
        {/* LOGO OFICIAL & TÍTULO */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <img
            src="/SEMEC_400x416.png"
            alt="SEMEC - Secretaria Municipal da Educação de Capivari"
            style={{
              height: 52,
              width: 'auto',
              objectFit: 'contain',
              display: 'block',
            }}
          />
          <div style={{ width: 1, height: 36, backgroundColor: '#E6E0D4' }} />
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div
              className="brand-title"
              style={{
                fontSize: 18,
                color: '#1F2421',
                lineHeight: 1.2,
                fontFamily: "'Merriweather', serif",
                fontWeight: 700,
                marginBottom: 3,
              }}
            >
              Transporte Escolar
            </div>
            <div style={{ color: '#59615C', fontSize: 12, lineHeight: 1.2, letterSpacing: '0.02em', fontWeight: 500 }}>
              Recadastro e Reembolso
            </div>
          </div>
        </div>

        {/* CONTROLES DE PERFIL (DEV VÊ TUDO; ADMIN VÊ SECRETARIA; ALUNO VÊ ESTUDANTE) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {isDev && (
            <>
              <Button
                type={perfil === 'ALUNO' ? 'primary' : 'default'}
                icon={<UserOutlined />}
                onClick={() => setPerfil('ALUNO')}
                style={{
                  borderRadius: 6,
                  fontWeight: 600,
                  fontSize: 12,
                  ...(perfil === 'ALUNO'
                    ? { background: '#1B5E3A', borderColor: '#1B5E3A', color: '#FFFFFF' }
                    : { background: '#FFFFFF', borderColor: '#E6E0D4', color: '#59615C' }),
                }}
              >
                Visão Estudante
              </Button>

              <Button
                type={perfil === 'SECRETARIA' ? 'primary' : 'default'}
                icon={<BankOutlined />}
                onClick={() => setPerfil('SECRETARIA')}
                style={{
                  borderRadius: 6,
                  fontWeight: 600,
                  fontSize: 12,
                  ...(perfil === 'SECRETARIA'
                    ? { background: '#14452B', borderColor: '#14452B', color: '#FFFFFF' }
                    : { background: '#FFFFFF', borderColor: '#E6E0D4', color: '#59615C' }),
                }}
              >
                Visão Secretaria
              </Button>
            </>
          )}

          <Space size={8} wrap style={{ marginLeft: 4 }}>
            <Button
              size="middle"
              onClick={() => setModalPerfilOpen(true)}
              style={{
                borderColor: isDev ? '#FFE082' : '#C8E6C9',
                background: isDev ? '#FFF8E1' : '#F3F8F5',
                color: isDev ? '#8C6214' : '#1B5E3A',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '4px 12px',
              }}
            >
              <Avatar
                size={24}
                src={user.fotoFacialBase64 || undefined}
                icon={<UserOutlined />}
                style={{ backgroundColor: '#1B5E3A' }}
              />
              <span>{user.nome}</span>
              <span style={{ opacity: 0.75, fontSize: 11 }}>• Meu Perfil</span>
            </Button>

            <Button
              size="middle"
              icon={<LogoutOutlined />}
              onClick={() => void logout()}
              style={{ borderColor: '#E6E0D4', color: '#A83A28', fontWeight: 600 }}
            >
              Sair
            </Button>
          </Space>
        </div>
      </Header>

      {/* 3. ÁREA DE CONTEÚDO PROTEGIDA POR PERFIL */}
      <Content style={{ background: '#F9F7F2', minHeight: 'calc(100vh - 145px)' }}>
        {isDev ? (
          perfil === 'ALUNO' ? <AreaAluno /> : <PainelSecretaria />
        ) : isAdmin ? (
          <PainelSecretaria />
        ) : (
          <AreaAluno />
        )}
      </Content>

      {/* 4. RODAPÉ OFICIAL */}
      <Footer className="semec-footer">
        <RodapeInstitucionalConteudo onOpenCookies={onOpenCookies} mostrarContato />
      </Footer>

      {/* MODAL MEU PERFIL (FOTO, NOME COMPLETO E TROCA DE SENHA) */}
      <PerfilModal open={modalPerfilOpen} onClose={() => setModalPerfilOpen(false)} />
    </Layout>
  );
};

export default function App() {
  const [modalCookiesOpen, setModalCookiesOpen] = useState(false);

  return (
    <ConfigProvider
      locale={ptBR}
      theme={{
        token: {
          colorPrimary: '#1B5E3A',
          colorInfo: '#1B5E3A',
          colorSuccess: '#2E7D32',
          colorWarning: '#C99B53',
          colorError: '#A83A28',
          colorBgLayout: '#F9F7F2',
          colorBgContainer: '#FFFFFF',
          colorBorderSecondary: '#E6E0D4',
          colorText: '#1F2421',
          colorTextSecondary: '#59615C',
          borderRadius: 6,
          fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          boxShadow: 'none',
        },
        components: {
          Card: { borderRadiusLG: 6, colorBorderSecondary: '#E6E0D4' },
          Button: { borderRadius: 6, controlHeight: 38, fontWeight: 600 },
          Table: { borderRadius: 6, headerBg: '#F9F7F2', headerColor: '#1F2421', borderColor: '#E6E0D4' },
          Drawer: { colorBgElevated: '#FFFFFF' },
          Tabs: { itemSelectedColor: '#1B5E3A', inkBarColor: '#1B5E3A' },
          Steps: { colorPrimary: '#1B5E3A' },
          Alert: { borderRadiusLG: 6 },
        },
      }}
    >
      <AuthProvider>
        <AppProvider>
          <MainContent onOpenCookies={() => setModalCookiesOpen(true)} />
          <CookieConsentBanner onOpenPolicy={() => setModalCookiesOpen(true)} />
          <PoliticaCookiesModal
            open={modalCookiesOpen}
            onClose={() => setModalCookiesOpen(false)}
          />
        </AppProvider>
      </AuthProvider>
    </ConfigProvider>
  );
}
