import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  Card,
  Tag,
  Alert,
  Tabs,
  Select,
  Typography,
  Space,
  Radio,
  Button,
  message,
  Modal,
  Divider,
} from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  CloseCircleOutlined,
  LockOutlined,
  CarOutlined,
  IdcardOutlined,
  DollarCircleOutlined,
  FilePdfOutlined,
  CalculatorOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { RecadastroFase1 } from './RecadastroFase1';
import { PrestacaoFretado } from './PrestacaoFretado';
import { PrestacaoLinhaCircular } from './PrestacaoLinhaCircular';
import { gerarPdfAnexoIV } from '../services/pdfService';
import {
  gerarMesesReferenciaDisponiveis,
  formatarMesReferencia,
  avaliarJanelaPrestacao,
} from '../utils/validators';
import type { TipoTransporte } from '../types';

const { Title, Text, Paragraph } = Typography;
const { Option } = Select;

const HASH_PARA_ABA_ALUNO: Record<string, string> = {
  '#/aluno/recadastro': 'recadastro',
  '#/aluno/prestacao': 'prestacao',
};

const ABA_ALUNO_PARA_HASH: Record<string, string> = {
  recadastro: '#/aluno/recadastro',
  prestacao: '#/aluno/prestacao',
};

export const AreaAluno: React.FC = () => {
  const { user } = useAuth();
  const { alunoAtual, todosAlunos, setAlunoAtualId, protocolos, fecharMesAluno, configPrazos } = useApp();

  const opcoesMeses = useMemo(() => gerarMesesReferenciaDisponiveis(4), []);
  const [mesReferencia, setMesReferencia] = useState<string>(() => opcoesMeses[0]?.value || '2026-12');
  const janelaPrestacao = avaliarJanelaPrestacao(configPrazos, mesReferencia);
  const janelaMesEspecifica = configPrazos.janelasMensais?.[mesReferencia];
  const [tipoTransporte, setTipoTransporte] = useState<TipoTransporte>('FRETADO');
  const [abaAtiva, setAbaAtiva] = useState<string>(() => {
    const h = window.location.hash.split('?')[0];
    if (HASH_PARA_ABA_ALUNO[h]) return HASH_PARA_ABA_ALUNO[h];
    return alunoAtual.status === 'APROVADO' ? 'prestacao' : 'recadastro';
  });

  const navegarParaAba = useCallback((novaAba: string) => {
    setAbaAtiva(novaAba);
    const esperado = ABA_ALUNO_PARA_HASH[novaAba] || '#/aluno/recadastro';
    if (window.location.hash !== esperado) {
      window.location.hash = esperado;
    }
  }, []);

  useEffect(() => {
    const hashAtual = window.location.hash;
    const ehHashAuth =
      hashAtual.includes('access_token=') ||
      hashAtual.includes('type=recovery') ||
      hashAtual.includes('error_code=');
    if (!ehHashAuth) {
      const esperado = ABA_ALUNO_PARA_HASH[abaAtiva] || '#/aluno/recadastro';
      if (window.location.hash !== esperado) {
        window.history.replaceState(null, '', esperado);
      }
    }
  }, [abaAtiva]);

  useEffect(() => {
    const onHashChange = () => {
      const h = window.location.hash.split('?')[0];
      const destino = HASH_PARA_ABA_ALUNO[h];
      if (destino) {
        setAbaAtiva(destino);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const isDev = user?.role === 'DEV';
  const isAprovado = alunoAtual.status === 'APROVADO';
  const isPendente = alunoAtual.status === 'PENDENTE_CORRECAO';
  const isEmAnalise = alunoAtual.status === 'EM_ANALISE';
  const isReprovado = alunoAtual.status === 'REPROVADO';

  const isMesAtualFechado = Boolean(alunoAtual.mesesFechados?.includes(mesReferencia));

  const confirmarFechamentoMesConsolidado = (
    protocolosDoMes: typeof protocolos,
    somaComprovado: number,
    somaReembolso: number
  ) => {
    Modal.confirm({
      title: `Fechar o mês ${formatarMesReferencia(mesReferencia)} e liberar Anexo IV?`,
      icon: <ExclamationCircleOutlined style={{ color: '#A83A28' }} />,
      width: 500,
      okText: 'Sim, Fechar Mês e Liberar Anexo IV',
      okButtonProps: { style: { background: '#1B5E3A', borderColor: '#1B5E3A' } },
      cancelText: 'Cancelar',
      content: (
        <div style={{ marginTop: 8 }}>
          <Alert
            type="warning"
            showIcon
            message="Atenção: ação irreversível"
            description={`Ao fechar o mês ${formatarMesReferencia(mesReferencia)}, não será possível reabri-lo para adicionar novos comprovantes. Todos os ${protocolosDoMes.length} documento(s) do mês serão somados em um único Anexo IV oficial.`}
            style={{ marginBottom: 12, borderRadius: 6 }}
          />
          <div style={{ background: '#F9F7F2', border: '1px solid #E6E0D4', borderRadius: 6, padding: 10, fontSize: 13 }}>
            <div><strong>Valor Total Somado:</strong> R$ {somaComprovado.toFixed(2)}</div>
            <div>
              <strong>Reembolso Estimado ({alunoAtual.faixaReembolso}):</strong>{' '}
              <strong style={{ color: '#1B5E3A' }}>R$ {somaReembolso.toFixed(2)}</strong>
            </div>
          </div>
        </div>
      ),
      onOk: async () => {
        await fecharMesAluno(mesReferencia);
        message.success(
          `Mês ${formatarMesReferencia(mesReferencia)} fechado com sucesso! Agora você pode gerar o Anexo IV consolidado.`
        );
      },
    });
  };

  const statusBadge = () => {
    switch (alunoAtual.status) {
      case 'APROVADO':
        return (
          <Tag
            style={{
              backgroundColor: '#E8F5E9',
              color: '#1B5E3A',
              borderColor: '#C8E6C9',
              fontSize: 13,
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: 4,
            }}
            icon={<CheckCircleOutlined />}
          >
            APROVADO — FAIXA {alunoAtual.faixaReembolso}
          </Tag>
        );
      case 'PENDENTE_CORRECAO':
        return (
          <Tag
            style={{
              backgroundColor: '#FBE9E7',
              color: '#A83A28',
              borderColor: '#FFCCBC',
              fontSize: 13,
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: 4,
            }}
            icon={<ExclamationCircleOutlined />}
          >
            PENDENTE DE CORREÇÃO
          </Tag>
        );
      case 'EM_ANALISE':
        return (
          <Tag
            style={{
              backgroundColor: '#FFF8E1',
              color: '#C99B53',
              borderColor: '#FFE082',
              fontSize: 13,
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: 4,
            }}
            icon={<ClockCircleOutlined />}
          >
            EM ANÁLISE PELA SEMEC
          </Tag>
        );
      case 'REPROVADO':
        return (
          <Tag
            style={{
              backgroundColor: '#FBE9E7',
              color: '#A83A28',
              borderColor: '#FFCCBC',
              fontSize: 13,
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: 4,
            }}
            icon={<CloseCircleOutlined />}
          >
            CADASTRO INDEFERIDO
          </Tag>
        );
    }
  };

  const meusProtocolos = protocolos.filter((p) => p.alunoId === alunoAtual.id);

  const accentCardClass = isAprovado
    ? 'semec-card semec-card-accent-green'
    : isPendente || isReprovado
    ? 'semec-card semec-card-accent-terracotta'
    : 'semec-card semec-card-accent-gold';

  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: '24px 16px 60px' }}>
      {/* SIMULADOR DE ALUNO — EXCLUSIVO PARA PERFIL DEV */}
      {isDev && todosAlunos.length > 0 && (
        <Card
          size="small"
          className="semec-card"
          style={{
            marginBottom: 20,
            background: '#FFFDF7',
            borderColor: '#FFE082',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <Text strong style={{ color: '#8C6214', fontSize: 13 }}>
              [Modo DEV] Simulando Estudante Requerente:
            </Text>
            <Select
              value={alunoAtual.id}
              onChange={(val) => {
                setAlunoAtualId(val);
                const alvo = todosAlunos.find((a) => a.id === val);
                navegarParaAba(alvo?.status === 'APROVADO' ? 'prestacao' : 'recadastro');
              }}
              style={{ width: 380, maxWidth: '100%' }}
              size="middle"
            >
              {todosAlunos.map((a) => (
                <Option key={a.id} value={a.id}>
                  {a.nome} ({a.status} — {a.faixaReembolso})
                </Option>
              ))}
            </Select>
          </div>
        </Card>
      )}

      {/* CABEÇALHO DO ESTUDANTE COM STATUS ATUAL */}
      <Card
        className={accentCardClass}
        style={{
          marginBottom: 24,
          padding: '6px 4px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
              <Title level={3} style={{ margin: 0 }}>
                {alunoAtual.nome}
              </Title>
              {statusBadge()}
            </div>
            <Text type="secondary" style={{ fontSize: 13 }}>
              CPF: {alunoAtual.cpf || 'Não informado'}
              {alunoAtual.instituicao ? ` • ${alunoAtual.instituicao} (${alunoAtual.curso})` : ''}
            </Text>
          </div>
          {alunoAtual.chavePix && (
            <div style={{ textAlign: 'right' }}>
              <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
                Conta PIX para Reembolso:
              </Text>
              <div style={{ fontWeight: 600, color: '#1B5E3A', fontFamily: 'monospace', fontSize: 13 }}>
                {alunoAtual.chavePix} ({alunoAtual.tipoChavePix})
              </div>
            </div>
          )}
        </div>

        {/* ALERTA DE PENDÊNCIA */}
        {isPendente && (
          <Alert
            type="error"
            showIcon
            message="Pendência indicada pela Secretaria de Educação"
            description={
              <div>
                <Paragraph style={{ margin: '4px 0 8px', fontWeight: 500, color: '#A83A28' }}>
                  {alunoAtual.motivoPendencia || 'Favor revisar os documentos e dados bancários anexados.'}
                </Paragraph>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Acesse a aba &quot;Fase 1: Recadastro&quot; abaixo, retifique as informações e submeta para avaliação.
                </Text>
              </div>
            }
            style={{ marginTop: 18, border: '1px solid #FFCCBC', background: '#FBE9E7' }}
          />
        )}

        {/* ALERTA DE INDEFERIMENTO */}
        {isReprovado && (
          <Alert
            type="error"
            showIcon
            message="Cadastro Indeferido pela Comissão Especial da SEMEC"
            description={
              <div>
                <Paragraph style={{ margin: '4px 0 8px', fontWeight: 500, color: '#A83A28' }}>
                  {alunoAtual.motivoPendencia || 'Requerimento indeferido conforme análise documental.'}
                </Paragraph>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Conforme Art. 4º §1º do Decreto nº 6.892/2019, você tem 15 dias para apresentar manifestação junto à SEMEC.
                </Text>
              </div>
            }
            style={{ marginTop: 18, border: '1px solid #FFCCBC', background: '#FBE9E7' }}
          />
        )}

        {isEmAnalise && (
          <Alert
            type="warning"
            showIcon
            message="Recadastro em Avaliação Técnica"
            description="Seus documentos estão sob auditoria da equipe da SEMEC. O parecer conclusivo será publicado nesta mesma tela."
            style={{ marginTop: 18, border: '1px solid #FFE082', background: '#FFF8E1' }}
          />
        )}
      </Card>

      {/* ABAS PRINCIPAIS */}
      <Tabs
        activeKey={abaAtiva}
        onChange={navegarParaAba}
        size="large"
        items={[
          {
            key: 'recadastro',
            label: (
              <span style={{ fontWeight: 600 }}>
                <IdcardOutlined /> Fase 1: Recadastro (Anexo I/II)
              </span>
            ),
            children: <RecadastroFase1 />,
          },
          {
            key: 'prestacao',
            label: (
              <span style={{ fontWeight: 600 }}>
                <DollarCircleOutlined /> Fase 2: Prestação de Contas Mensal{' '}
                {!isAprovado && <LockOutlined style={{ color: '#A83A28', marginLeft: 4 }} />}
              </span>
            ),
            children: !isAprovado ? (
              <Card
                className="semec-card"
                style={{
                  textAlign: 'center',
                  padding: '48px 24px',
                }}
              >
                <div style={{ maxWidth: 520, margin: '0 auto' }}>
                  <LockOutlined style={{ fontSize: 44, color: '#C99B53', marginBottom: 16 }} />
                  <Title level={4}>Prestação de Contas Indisponível</Title>
                  <Paragraph type="secondary" style={{ lineHeight: 1.6 }}>
                    Nos termos da legislação municipal de transporte universitário, o envio de comprovantes de despesa (notas fiscais ou cupons) exige prévia homologação do recadastro semestral.
                  </Paragraph>
                  <Alert
                    type="info"
                    message={
                      <span>
                        Situação atual do estudante: <strong>{alunoAtual.status}</strong>.
                      </span>
                    }
                    description="Após a homologação do seu recadastro pela equipe técnica da SEMEC, este módulo será liberado automaticamente."
                    style={{ marginTop: 16, border: '1px solid #E6E0D4', background: '#F9F7F2' }}
                  />
                </div>
              </Card>
            ) : (
              <div>
                {/* SELETOR DE MÊS DINÂMICO E MODALIDADE */}
                <Card
                  className="semec-card"
                  size="small"
                  style={{
                    marginBottom: 20,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16, padding: '4px 0' }}>
                    <Space wrap size="middle">
                      <Text strong style={{ color: '#1F2421' }}>Mês de Referência:</Text>
                      <Select
                        value={mesReferencia}
                        onChange={setMesReferencia}
                        style={{ width: 200 }}
                        size="middle"
                      >
                        {opcoesMeses.map((op) => (
                          <Option key={op.value} value={op.value}>
                            {op.label}
                          </Option>
                        ))}
                      </Select>
                    </Space>

                    <Space wrap size="middle">
                      <Text strong style={{ color: '#1F2421' }}>Modalidade:</Text>
                      <Radio.Group
                        value={tipoTransporte}
                        onChange={(e) => setTipoTransporte(e.target.value)}
                        buttonStyle="solid"
                      >
                        <Radio.Button value="FRETADO">
                          <CarOutlined /> Transporte Fretado (NF)
                        </Radio.Button>
                        <Radio.Button value="LINHA_CIRCULAR">
                          Linha Regular (Cupons Fiscais)
                        </Radio.Button>
                      </Radio.Group>
                    </Space>
                  </div>
                </Card>

                {/* AVISO DE JANELA DE ENVIO MENSAL (CONTROLADA PELA SEMEC) */}
                <Alert
                  type={janelaPrestacao.aberta ? 'info' : 'error'}
                  showIcon
                  message={
                    janelaPrestacao.aberta
                      ? janelaMesEspecifica
                        ? `Período de envio para ${formatarMesReferencia(mesReferencia)} aberto: ${dayjs(janelaMesEspecifica.dataInicio).format('DD/MM/YYYY')} a ${dayjs(janelaMesEspecifica.dataFim).format('DD/MM/YYYY')}`
                        : `Período de envio mensal aberto (dia ${configPrazos.prestacaoDiaInicio} ao dia ${configPrazos.prestacaoDiaLimite} de cada mês)`
                      : 'Envio de Comprovantes Mensais Fora do Prazo'
                  }
                  description={!janelaPrestacao.aberta ? janelaPrestacao.motivo : undefined}
                  style={{ marginBottom: 16, borderRadius: 6 }}
                />

                {/* FORMULÁRIO ESPECÍFICO */}
                {tipoTransporte === 'FRETADO' ? (
                  <PrestacaoFretado
                    mesReferencia={mesReferencia}
                    mesFechado={isMesAtualFechado || !janelaPrestacao.aberta}
                    motivoBloqueio={!janelaPrestacao.aberta ? janelaPrestacao.motivo : undefined}
                  />
                ) : (
                  <PrestacaoLinhaCircular
                    mesReferencia={mesReferencia}
                    prazoBloqueado={!janelaPrestacao.aberta}
                    motivoBloqueio={!janelaPrestacao.aberta ? janelaPrestacao.motivo : undefined}
                  />
                )}

                {/* HISTÓRICO DE PROTOCOLOS RECENTES */}
                {meusProtocolos.length > 0 && (() => {
                  const protocolosDoMesAtual = meusProtocolos.filter((p) => p.mesReferencia === mesReferencia);
                  const somaTotalMes = protocolosDoMesAtual.reduce((acc, p) => acc + p.valorTotalComprovado, 0);
                  const somaReembolsoMes = protocolosDoMesAtual.reduce((acc, p) => acc + p.valorReembolsoEstimado, 0);

                  const handleGerarAnexoConsolidado = () => {
                    if (protocolosDoMesAtual.length === 0) return;
                    const base = protocolosDoMesAtual[0];
                    const consolidado = {
                      ...base,
                      nfNumero:
                        protocolosDoMesAtual.length > 1
                          ? `Lote Consolidado (${protocolosDoMesAtual.length} docs)`
                          : base.nfNumero,
                      valorTotalComprovado: somaTotalMes,
                      valorIndividualNf: somaTotalMes,
                      valorReembolsoEstimado: somaReembolsoMes,
                    };
                    gerarPdfAnexoIV(consolidado, alunoAtual)
                      .then(() => message.success('Anexo IV consolidado do mês gerado com sucesso!'))
                      .catch(() => message.error('Erro ao gerar o PDF do Anexo IV.'));
                  };

                  return (
                    <Card
                      title={
                        <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700, fontSize: 15 }}>
                          Protocolos Submetidos pelo Estudante
                        </span>
                      }
                      className="semec-card"
                      size="small"
                      style={{ marginTop: 24 }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {meusProtocolos.map((p) => (
                          <div
                            key={p.id}
                            style={{
                              padding: '12px 16px',
                              background: '#F9F7F2',
                              borderRadius: 6,
                              border: '1px solid #E6E0D4',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 8,
                              }}
                            >
                              <div>
                                <Text strong style={{ color: '#1B5E3A', fontFamily: 'monospace' }}>
                                  {p.codigoHash}
                                </Text>{' '}
                                <Tag style={{ background: '#FFFFFF', borderColor: '#E6E0D4' }}>
                                  {formatarMesReferencia(p.mesReferencia)}
                                </Tag>
                                <Tag style={{ background: '#E8F5E9', color: '#1B5E3A', borderColor: '#C8E6C9' }}>
                                  {p.tipoTransporte === 'FRETADO' ? 'Fretado' : 'Circular'}
                                </Tag>
                                <div style={{ fontSize: 12, color: '#59615C', marginTop: 4 }}>
                                  Comprovado: R$ {p.valorTotalComprovado.toFixed(2)} • Reembolso Estimado: R${' '}
                                  {p.valorReembolsoEstimado.toFixed(2)}
                                </div>
                              </div>
                              <Space>
                                {p.status === 'APROVADO_PAGAMENTO' && (
                                  <Tag color="success">Autorizado para Pagamento</Tag>
                                )}
                                {p.status === 'PENDENTE_ANALISE' && (
                                  <Tag style={{ backgroundColor: '#FFF8E1', color: '#C99B53', borderColor: '#FFE082' }}>
                                    Em Auditoria
                                  </Tag>
                                )}
                                {p.status === 'PENDENTE_CORRECAO' && (
                                  <Tag color="warning">Pendência Registrada</Tag>
                                )}
                                {p.status === 'REPROVADO' && <Tag color="error">Indeferido</Tag>}
                              </Space>
                            </div>

                            {(p.status === 'PENDENTE_CORRECAO' || p.status === 'REPROVADO') && p.motivoPendencia && (
                              <Alert
                                type={p.status === 'REPROVADO' ? 'error' : 'warning'}
                                showIcon
                                message={
                                  <span style={{ fontSize: 12 }}>
                                    <strong>Parecer SEMEC:</strong> {p.motivoPendencia}
                                  </span>
                                }
                                style={{ marginTop: 10, padding: '6px 12px', borderRadius: 4 }}
                              />
                            )}
                          </div>
                        ))}
                      </div>

                      {protocolosDoMesAtual.length > 0 && (
                        <>
                          <Divider style={{ margin: '16px 0 12px' }} />
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: 12,
                              background: '#FFFFFF',
                              padding: '12px 14px',
                              borderRadius: 6,
                              border: '1px solid #E6E0D4',
                            }}
                          >
                            <div style={{ fontSize: 13 }}>
                              <Text strong style={{ color: '#1F2421' }}>
                                Fechamento de {formatarMesReferencia(mesReferencia)}:
                              </Text>{' '}
                              <Text type="secondary">
                                {protocolosDoMesAtual.length} protocolo(s) • Total:{' '}
                                <strong style={{ color: '#1B5E3A' }}>R$ {somaTotalMes.toFixed(2)}</strong>
                              </Text>
                            </div>

                            <Space wrap>
                              {!isMesAtualFechado ? (
                                <Button
                                  type="primary"
                                  icon={<CalculatorOutlined />}
                                  style={{ background: '#1B5E3A', borderColor: '#1B5E3A', fontWeight: 600 }}
                                  onClick={() =>
                                    confirmarFechamentoMesConsolidado(
                                      protocolosDoMesAtual,
                                      somaTotalMes,
                                      somaReembolsoMes
                                    )
                                  }
                                >
                                  Fechar Mês e Gerar Cálculo ({mesReferencia})
                                </Button>
                              ) : (
                                <>
                                  <Tag color="success" icon={<LockOutlined />} style={{ margin: 0, padding: '4px 10px' }}>
                                    Mês {mesReferencia} Fechado
                                  </Tag>
                                  {protocolosDoMesAtual.every((p) => p.status === 'APROVADO_PAGAMENTO') ? (
                                    <Button
                                      type="primary"
                                      icon={<FilePdfOutlined />}
                                      style={{ background: '#1B5E3A', borderColor: '#1B5E3A', fontWeight: 600 }}
                                      onClick={handleGerarAnexoConsolidado}
                                    >
                                      Gerar Anexo IV Consolidado (PDF)
                                    </Button>
                                  ) : (
                                    <Tag color="processing" style={{ margin: 0, padding: '4px 10px' }}>
                                      Aguardando deferimento da SEMEC para liberar Anexo IV
                                    </Tag>
                                  )}
                                </>
                              )}
                            </Space>
                          </div>
                        </>
                      )}
                    </Card>
                  );
                })()}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
};
