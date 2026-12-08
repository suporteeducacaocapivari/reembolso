import React, { useState } from 'react';
import {
  Card,
  Upload,
  Button,
  Form,
  Input,
  InputNumber,
  DatePicker,
  Statistic,
  Checkbox,
  message,
  Typography,
  Tag,
  Alert,
  Modal,
  Space,
  Spin,
  Select,
} from 'antd';
import {
  FilePdfOutlined,
  ScanOutlined,
  EyeOutlined,
  SafetyCertificateOutlined,
  FileSearchOutlined,
  ExportOutlined,
  LockOutlined,
} from '@ant-design/icons';
import confetti from 'canvas-confetti';
import dayjs from 'dayjs';
import { useApp } from '../context/AppContext';
import { analisarDocumentoTransporte } from '../services/geminiService';
import { uploadDocumentoTransporte } from '../services/storageService';
import { QrCodeScannerModal } from './QrCodeScannerModal';
import { consultarRazaoSocialPorCnpj } from '../services/localOcrService';
import { gerarUrlConsultaSefaz, type DadosQrCodeFiscal } from '../services/qrFiscalParser';
import { formatarCnpj, formatarMesReferencia } from '../utils/validators';
import type { DocumentoExtraidoGemini, ProtocoloMensal } from '../types';

const { Title, Text, Paragraph } = Typography;

interface Props {
  mesReferencia: string;
  mesFechado?: boolean;
  motivoBloqueio?: string;
}

export const PrestacaoFretado: React.FC<Props> = ({
  mesReferencia,
  mesFechado = false,
  motivoBloqueio,
}) => {
  const { alunoAtual, submeterProtocoloMensal, empresasTransporte } = useApp();
  const [form] = Form.useForm();
  const [loadingIa, setLoadingIa] = useState(false);
  const [submetendo, setSubmetendo] = useState(false);
  const [dadosIa, setDadosIa] = useState<DocumentoExtraidoGemini | null>(null);
  const [arquivoFile, setArquivoFile] = useState<File | null>(null);
  const [arquivoUrlPersistida, setArquivoUrlPersistida] = useState<string>('');
  const [valorTotal, setValorTotal] = useState<number>(0);
  const [valorIndividual, setValorIndividual] = useState<number>(0);
  const [declarou, setDeclarou] = useState(false);
  const [protocoloGerado, setProtocoloGerado] = useState<ProtocoloMensal | null>(null);
  const [modalSucesso, setModalSucesso] = useState(false);
  const [modalQrOpen, setModalQrOpen] = useState(false);
  const [chaveOuQrAtual, setChaveOuQrAtual] = useState<string>('');
  const [urlVerificacaoAtual, setUrlVerificacaoAtual] = useState<string>('');

  const dataEmissaoWatch = Form.useWatch('dataEmissao', form) as dayjs.Dayjs | undefined;
  const cnpjWatch = (Form.useWatch('cnpj', form) as string | undefined) || '';
  const mesEmissaoDivergente =
    Boolean(dataEmissaoWatch) && dataEmissaoWatch?.format('YYYY-MM') !== mesReferencia;

  const cnpjLimpoWatch = cnpjWatch.replace(/\D/g, '');
  const empresaEncontrada =
    cnpjLimpoWatch.length === 14
      ? empresasTransporte.find((e) => e.cnpj.replace(/\D/g, '') === cnpjLimpoWatch)
      : undefined;
  const empresaIrregular = Boolean(empresaEncontrada && empresaEncontrada.status !== 'REGULAR');

  const handleQrDecodedFretado = async (dados: DadosQrCodeFiscal) => {
    const razao = dados.cnpjEmissor ? await consultarRazaoSocialPorCnpj(dados.cnpjEmissor) : '';
    setChaveOuQrAtual(dados.chaveAcesso);
    setUrlVerificacaoAtual(dados.urlVerificacao);
    form.setFieldsValue({
      ...(razao ? { empresaTransporte: razao } : {}),
      numero: dados.numeroDocumento,
      cnpj: dados.cnpjEmissor,
      chaveQrCode: dados.chaveAcesso,
      ...(dados.dataEmissao ? { dataEmissao: dayjs(dados.dataEmissao) } : {}),
      ...(dados.valorTotal ? { valorTotal: dados.valorTotal } : {}),
    });
    if (dados.valorTotal) {
      setValorTotal(dados.valorTotal);
    }
    setDadosIa({
      tipo_documento: dados.modelo === 'BP-e' ? 'BPE' : 'NF',
      empresa_emissora: razao,
      cnpj_emissor: dados.cnpjEmissor,
      numero_documento: dados.numeroDocumento,
      chave_acesso_44_digitos: dados.chaveAcesso,
      qr_code_url: dados.urlVerificacao,
      data_emissao: dados.dataEmissao || `${dados.anoMes}-01`,
      valor_total: dados.valorTotal || valorTotal,
      confianca_leitura: 'ALTA',
      origem_leitura: 'OCR_LOCAL_REAL',
    });
    message.success(`Dados do QR Code (${dados.numeroDocumento}) preenchidos automaticamente!`);
  };

  // Quando a NF for coletiva, o reembolso incide sobre o Valor Individual do estudante
  const baseCalculo = valorIndividual > 0 ? valorIndividual : valorTotal;
  const percentualFaixa = alunoAtual.faixaReembolso === '100%' ? 1.0 : 0.75;
  const valorEstimadoReembolso = Number((baseCalculo * percentualFaixa).toFixed(2));

  const handleProcessarDocumento = async (file: File) => {
    setLoadingIa(true);
    message.loading({ content: 'Enviando arquivo e realizando leitura estruturada da NF...', key: 'doc-msg' });
    try {
      const [uploadRes, extraido] = await Promise.all([
        uploadDocumentoTransporte(file, 'fretado', alunoAtual.cpf || alunoAtual.id),
        analisarDocumentoTransporte(file, 'NF'),
      ]);

      if (uploadRes.ok && uploadRes.url) {
        setArquivoUrlPersistida(uploadRes.url);
      } else {
        setArquivoUrlPersistida(URL.createObjectURL(file));
      }

      setDadosIa(extraido);
      setValorTotal(extraido.valor_total);
      const chExtraida = extraido.chave_acesso_44_digitos || '';
      const urlExtraida = extraido.qr_code_url || (chExtraida ? gerarUrlConsultaSefaz(chExtraida) : '');
      setChaveOuQrAtual(chExtraida);
      setUrlVerificacaoAtual(urlExtraida);

      form.setFieldsValue({
        ...(extraido.empresa_emissora ? { empresaTransporte: extraido.empresa_emissora } : {}),
        numero: extraido.numero_documento || '',
        cnpj: extraido.cnpj_emissor || '',
        chaveQrCode: chExtraida,
        dataEmissao: extraido.data_emissao ? dayjs(extraido.data_emissao) : undefined,
        valorTotal: extraido.valor_total || undefined,
      });

      if (extraido.origem_leitura === 'OCR_LOCAL_REAL') {
        message.success({
          content: `Leitura concluída (QR Code + OCR Local — confiança ${extraido.confianca_leitura}). Confira os campos.`,
          key: 'doc-msg',
        });
      } else {
        message.success({
          content: `Dados extraídos pelo Gemini (confiança ${extraido.confianca_leitura}). Confira os campos.`,
          key: 'doc-msg',
        });
      }
    } catch {
      message.error({ content: 'Falha na leitura automática. Favor preencher os campos manualmente.', key: 'doc-msg' });
    } finally {
      setLoadingIa(false);
    }
  };

  const handleCustomUpload = (file: File) => {
    setArquivoFile(file);
    void handleProcessarDocumento(file);
    return false;
  };

  const limparFormulario = () => {
    form.resetFields();
    setArquivoFile(null);
    setArquivoUrlPersistida('');
    setDadosIa(null);
    setValorTotal(0);
    setValorIndividual(0);
    setDeclarou(false);
    setChaveOuQrAtual('');
    setUrlVerificacaoAtual('');
  };

  const handleSubmit = async () => {
    if (mesFechado) {
      message.warning(`O mês ${formatarMesReferencia(mesReferencia)} já está fechado.`);
      return;
    }
    if (!arquivoFile && !dadosIa) {
      message.warning('Por favor, anexe a Nota Fiscal do serviço de transporte.');
      return;
    }
    if (!declarou) {
      message.error('É obrigatório assinalar o termo de veracidade e responsabilidade.');
      return;
    }

    setSubmetendo(true);
    try {
      const values = await form.validateFields();
      const valTotalNum = Number(values.valorTotal);
      const valIndivNum = Number(values.valorIndividual || 0);
      const baseFinal = valIndivNum > 0 ? valIndivNum : valTotalNum;
      const reembolsoFinal = Number((baseFinal * percentualFaixa).toFixed(2));

      const res = await submeterProtocoloMensal({
        alunoId: alunoAtual.id,
        alunoNome: alunoAtual.nome,
        alunoRg: alunoAtual.rg,
        alunoCpf: alunoAtual.cpf,
        alunoCurso: alunoAtual.curso,
        alunoInstituicao: alunoAtual.instituicao,
        alunoCidadeInstituicao: alunoAtual.cidadeInstituicao,
        alunoChavePix: alunoAtual.chavePix,
        mesReferencia,
        tipoTransporte: 'FRETADO',
        status: 'PENDENTE_ANALISE',
        faixaAplicada: alunoAtual.faixaReembolso,
        empresaTransporte: values.empresaTransporte || 'Empresa de Transporte Escolar',
        nfNumero: values.numero,
        nfCnpj: values.cnpj,
        nfChaveAcesso: values.chaveQrCode || chaveOuQrAtual || undefined,
        nfQrCodeUrl:
          urlVerificacaoAtual ||
          (values.chaveQrCode ? gerarUrlConsultaSefaz(values.chaveQrCode) : undefined),
        nfDataEmissao: values.dataEmissao.format('YYYY-MM-DD'),
        nfArquivoNome: arquivoFile?.name || 'Nota_Fiscal.pdf',
        nfArquivoUrl: arquivoUrlPersistida || undefined,
        valorTotalComprovado: baseFinal,
        valorIndividualNf: valIndivNum > 0 ? valIndivNum : valTotalNum,
        valorReembolsoEstimado: reembolsoFinal,
        confiancaIa: dadosIa?.confianca_leitura || 'ALTA',
        declaracaoVeracidade: true,
      });

      if (!res.ok || !res.protocolo) {
        message.error(res.error || 'Não foi possível protocolar a Nota Fiscal.');
        return;
      }

      setProtocoloGerado(res.protocolo);
      setModalSucesso(true);
      confetti({
        particleCount: 70,
        spread: 60,
        origin: { y: 0.6 },
      });
    } catch {
      message.error('Preencha os campos obrigatórios da nota fiscal antes de enviar.');
    } finally {
      setSubmetendo(false);
    }
  };

  return (
    <div>
      <Card className="semec-card" style={{ padding: '8px 4px' }}>
        <div style={{ marginBottom: 24 }}>
          <Title level={4} style={{ margin: 0, color: '#1F2421' }}>
            Prestação de Contas — Transporte Fretado
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Envie a Nota Fiscal de serviço de van, micro-ônibus ou ônibus referente a {formatarMesReferencia(mesReferencia)}.
          </Text>
        </div>

        {mesFechado && (
          <Alert
            type="warning"
            showIcon
            icon={<LockOutlined />}
            message={
              motivoBloqueio
                ? 'Envio bloqueado pela janela de prazos'
                : `Mês ${formatarMesReferencia(mesReferencia)} fechado`
            }
            description={
              motivoBloqueio ||
              'Este mês de referência já foi encerrado e consolidado. Não é possível enviar novas Notas Fiscais para este período.'
            }
            style={{ marginBottom: 20, borderRadius: 6 }}
          />
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: 24 }}>
          {/* COLUNA ESQUERDA: DOCUMENTO & EXTRAÇÃO */}
          <div>
            <Text strong style={{ color: '#1F2421' }}>1. Documento Fiscal (PDF ou Imagem)</Text>
            <div style={{ marginTop: 8, marginBottom: 16 }}>
              <Upload.Dragger
                beforeUpload={handleCustomUpload}
                showUploadList={false}
                accept="image/*,.pdf"
                disabled={mesFechado}
                style={{ padding: 24, background: '#F9F7F2', borderColor: '#E6E0D4', borderRadius: 6 }}
              >
                {loadingIa ? (
                  <Spin tip="Realizando leitura estruturada do documento fiscal..." />
                ) : (
                  <>
                    <p className="ant-upload-drag-icon">
                      <FilePdfOutlined style={{ color: '#1B5E3A', fontSize: 38 }} />
                    </p>
                    <p className="ant-upload-text" style={{ fontWeight: 600, fontSize: 14 }}>
                      {arquivoFile ? arquivoFile.name : 'Clique ou arraste a Nota Fiscal aqui'}
                    </p>
                    <p className="ant-upload-hint" style={{ fontSize: 12 }}>
                      Formatos aceitos: PDF, PNG ou JPG (até 15MB)
                    </p>
                  </>
                )}
              </Upload.Dragger>
            </div>

            <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
              <Button
                icon={<ScanOutlined />}
                type="primary"
                disabled={mesFechado}
                style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
                onClick={() => setModalQrOpen(true)}
              >
                Ler QR Code (Câmera / Foto)
              </Button>

              {arquivoFile && (
                <>
                  <Button
                    icon={<FileSearchOutlined />}
                    type="default"
                    loading={loadingIa}
                    disabled={mesFechado}
                    style={{ borderColor: '#1B5E3A', color: '#1B5E3A' }}
                    onClick={() => void handleProcessarDocumento(arquivoFile)}
                  >
                    Extrair dados novamente
                  </Button>
                  {arquivoUrlPersistida && (
                    <Button
                      icon={<EyeOutlined />}
                      onClick={() => window.open(arquivoUrlPersistida, '_blank')}
                    >
                      Visualizar Anexo
                    </Button>
                  )}
                </>
              )}
            </div>

            {dadosIa && (
              <Alert
                type="info"
                showIcon
                message={
                  <Space>
                    <span>
                      {dadosIa.origem_leitura === 'OCR_LOCAL_REAL'
                        ? 'Leitura real via QR Code + OCR Local (Gratuito)'
                        : 'Dados reais extraídos pelo Gemini'}
                    </span>
                    <Tag
                      style={{
                        background: '#E8F5E9',
                        color: '#1B5E3A',
                        borderColor: '#C8E6C9',
                      }}
                    >
                      Confiabilidade {dadosIa.confianca_leitura}
                    </Tag>
                  </Space>
                }
                description="Os campos ao lado foram lidos diretamente do arquivo enviado. Confira os valores antes de protocolar."
                style={{
                  borderRadius: 6,
                  border: '1px solid #E6E0D4',
                  background: '#F9F7F2',
                }}
              />
            )}
          </div>

          {/* COLUNA DIREITA: CONFERÊNCIA DOS DADOS & VALOR */}
          <div>
            <Text strong style={{ color: '#1F2421' }}>2. Conferência dos Dados Fiscais</Text>
            <Form
              form={form}
              layout="vertical"
              disabled={mesFechado}
              style={{ marginTop: 12 }}
              onValuesChange={(_, all) => {
                setValorTotal(Number(all.valorTotal) || 0);
                setValorIndividual(Number(all.valorIndividual) || 0);
              }}
            >
              {empresasTransporte.length > 0 && (
                <Form.Item label="Selecionar Empresa Cadastrada na Prefeitura (Opcional)">
                  <Select
                    allowClear
                    placeholder="Escolha uma transportadora regular (Art. 7º Decreto 6.892/2019)..."
                    onChange={(empresaId: string | undefined) => {
                      const emp = empresasTransporte.find((e) => e.id === empresaId);
                      if (emp) {
                        form.setFieldsValue({
                          empresaTransporte: emp.razaoSocial,
                          cnpj: emp.cnpj,
                        });
                      }
                    }}
                    options={empresasTransporte.map((e) => ({
                      value: e.id,
                      label: `${e.razaoSocial} (${e.cnpj}) — ${e.status}`,
                    }))}
                  />
                </Form.Item>
              )}

              {empresaIrregular && (
                <Alert
                  type="error"
                  showIcon
                  message={`Empresa com situação "${empresaEncontrada?.status}" na Prefeitura`}
                  description="Conforme Art. 7º e 8º do Decreto nº 6.892/2019, o cancelamento ou suspensão do cadastro da transportadora impossibilita o reembolso."
                  style={{ marginBottom: 14, borderRadius: 6 }}
                />
              )}

              <Form.Item
                name="empresaTransporte"
                label="Empresa de Transporte"
                rules={[{ required: true, message: 'Informe a empresa de transporte' }]}
              >
                <Input placeholder="Ex: TransCapivari Fretamento Ltda" style={{ borderRadius: 6 }} />
              </Form.Item>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 14 }}>
                <Form.Item
                  name="numero"
                  label="Número do Documento (NF)"
                  rules={[{ required: true, message: 'Informe o número da NF' }]}
                >
                  <Input placeholder="Ex: NF-e 004812" style={{ borderRadius: 6 }} />
                </Form.Item>

                <Form.Item
                  name="cnpj"
                  label="CNPJ do Prestador"
                  rules={[{ required: true, message: 'Informe o CNPJ' }]}
                >
                  <Input
                    placeholder="00.000.000/0000-00"
                    maxLength={18}
                    style={{ borderRadius: 6 }}
                    onChange={(e) => form.setFieldValue('cnpj', formatarCnpj(e.target.value))}
                  />
                </Form.Item>
              </div>

              <Form.Item
                name="chaveQrCode"
                label="Código do QR Code / Chave de Acesso (44 dígitos p/ Verificação)"
              >
                <Input
                  placeholder="44 dígitos ou link do QR Code (preenchido automaticamente na leitura)"
                  style={{ borderRadius: 6, fontFamily: 'monospace', fontSize: 12 }}
                  onChange={(e) => {
                    const val = e.target.value;
                    setChaveOuQrAtual(val);
                    setUrlVerificacaoAtual(val.trim() ? gerarUrlConsultaSefaz(val) : '');
                  }}
                  suffix={
                    (urlVerificacaoAtual || chaveOuQrAtual.trim()) ? (
                      <a
                        href={urlVerificacaoAtual || gerarUrlConsultaSefaz(chaveOuQrAtual)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: '#1B5E3A',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        Confirmar na SEFAZ <ExportOutlined />
                      </a>
                    ) : null
                  }
                />
              </Form.Item>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                <Form.Item
                  name="dataEmissao"
                  label="Data de Emissão"
                  rules={[{ required: true, message: 'Informe a data' }]}
                >
                  <DatePicker format="DD/MM/YYYY" style={{ width: '100%', borderRadius: 6 }} />
                </Form.Item>

                <Form.Item
                  name="valorTotal"
                  label="Valor TOTAL NF (R$)"
                  rules={[{ required: true, message: 'Informe o valor total' }]}
                >
                  <InputNumber
                    precision={2}
                    decimalSeparator=","
                    step={0.1}
                    min={0.01}
                    prefix="R$"
                    placeholder="0,00"
                    style={{ width: '100%', borderRadius: 6 }}
                    onChange={(val) => setValorTotal(Number(val) || 0)}
                  />
                </Form.Item>

                <Form.Item
                  name="valorIndividual"
                  label="Valor INDIVIDUAL (R$)"
                  tooltip="Preencha se a NF for coletiva e você pagou apenas a sua cota."
                >
                  <InputNumber
                    precision={2}
                    decimalSeparator=","
                    step={0.1}
                    min={0}
                    prefix="R$"
                    placeholder="Igual ao total"
                    style={{ width: '100%', borderRadius: 6 }}
                    onChange={(val) => setValorIndividual(Number(val) || 0)}
                  />
                </Form.Item>
              </div>

              {mesEmissaoDivergente && (
                <Alert
                  type="warning"
                  showIcon
                  message="Data de emissão difere do mês de referência selecionado"
                  description={`A data informada (${dataEmissaoWatch?.format('MM/YYYY')}) não corresponde ao mês selecionado (${formatarMesReferencia(mesReferencia)}). Confira se selecionou o mês correto no topo.`}
                  style={{ marginBottom: 14, borderRadius: 6 }}
                />
              )}
            </Form>

            {/* ESTIMATIVA INSTITUCIONAL */}
            <Card
              size="small"
              className="semec-card semec-card-accent-green"
              style={{
                borderRadius: 6,
                marginBottom: 20,
                background: '#FFFFFF',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 4px', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
                    Base de Cálculo ({valorIndividual > 0 ? 'Cota Individual' : 'Valor Total NF'}):
                  </Text>
                  <div style={{ fontWeight: 600, color: '#1F2421', fontSize: 13 }}>
                    Faixa {alunoAtual.faixaReembolso} sobre R$ {baseCalculo.toFixed(2)}
                  </div>
                </div>
                <Statistic
                  title={<span style={{ fontSize: 12, color: '#59615C' }}>Valor Estimado de Reembolso</span>}
                  value={valorEstimadoReembolso}
                  precision={2}
                  prefix="R$"
                  valueStyle={{ color: '#1B5E3A', fontWeight: 700, fontSize: 22 }}
                />
              </div>
            </Card>

            {/* TERMO DE VERACIDADE */}
            <div
              style={{
                background: '#F9F7F2',
                padding: 14,
                borderRadius: 6,
                border: '1px solid #E6E0D4',
                marginBottom: 20,
              }}
            >
              <Checkbox checked={declarou} disabled={mesFechado} onChange={(e) => setDeclarou(e.target.checked)}>
                <span style={{ fontSize: 12, color: '#1F2421', lineHeight: 1.5 }}>
                  <strong>Declaro sob as penas da lei</strong> a veracidade e autenticidade dos dados fiscais
                  prestados para fins de reembolso público junto à Secretaria Municipal da Educação de Capivari.
                </span>
              </Checkbox>
            </div>

            <Button
              type="primary"
              size="large"
              block
              loading={submetendo}
              disabled={mesFechado}
              icon={<SafetyCertificateOutlined />}
              style={{ background: '#1B5E3A', borderColor: '#1B5E3A', height: 46, fontWeight: 600 }}
              onClick={() => void handleSubmit()}
            >
              Gerar Protocolo Digital e Submeter
            </Button>
          </div>
        </div>
      </Card>

      {/* MODAL LEITOR REAL DE QR CODE (CÂMERA / FOTO) */}
      <QrCodeScannerModal
        open={modalQrOpen}
        onClose={() => setModalQrOpen(false)}
        onDecoded={handleQrDecodedFretado}
        exigirValor={false}
      />

      {/* MODAL SUCESSO PROTOCOLO TIMBRADO SEMEC */}
      <Modal
        open={modalSucesso}
        footer={null}
        onCancel={() => {
          setModalSucesso(false);
          limparFormulario();
        }}
        centered
        width={540}
      >
        <div style={{ textAlign: 'center', paddingTop: 8 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 12 }}>
            <img
              src="/SEMEC_400x416.png"
              alt="SEMEC Capivari"
              style={{
                height: 88,
                width: 'auto',
                objectFit: 'contain',
                marginBottom: 8,
              }}
            />
            <div style={{ width: 80, height: 2, backgroundColor: '#C99B53', marginBottom: 8 }} />
            <div
              style={{
                fontSize: 16,
                fontFamily: "'Merriweather', serif",
                fontWeight: 700,
                color: '#1F2421',
              }}
            >
              Comprovante de Protocolo Digital
            </div>
            <div style={{ fontSize: 12, color: '#59615C' }}>
              Secretaria Municipal da Educação de Capivari
            </div>
          </div>

          <Paragraph style={{ margin: '8px 0 16px', color: '#59615C', fontSize: 13 }}>
            A prestação de contas de <strong>{formatarMesReferencia(mesReferencia)}</strong> (Transporte Fretado) foi protocolada e registrada sob guarda digital da SEMEC Capivari.
          </Paragraph>

          <div
            style={{
              background: '#F9F7F2',
              border: '1px solid #E6E0D4',
              borderTop: '3px solid #1B5E3A',
              padding: 16,
              borderRadius: 6,
              textAlign: 'center',
              marginBottom: 20,
            }}
          >
            <Text type="secondary" style={{ fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              Código Autenticador / HASH do Protocolo
            </Text>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#1B5E3A', letterSpacing: 1.5, margin: '6px 0', fontFamily: 'monospace' }}>
              {protocoloGerado?.codigoHash}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-around', fontSize: 12, color: '#59615C', marginTop: 10 }}>
              <span>
                <strong>Estudante:</strong> {protocoloGerado?.alunoNome}
              </span>
              <span>
                <strong>Reembolso Estimado:</strong> R$ {protocoloGerado?.valorReembolsoEstimado.toFixed(2)}
              </span>
            </div>
            <Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 8 }}>
              Registrado em: {protocoloGerado?.dataEnvio ? dayjs(protocoloGerado.dataEnvio).format('DD/MM/YYYY [às] HH:mm:ss') : ''}
            </Text>
          </div>

          <Button
            type="primary"
            size="large"
            block
            style={{ background: '#1B5E3A', borderColor: '#1B5E3A', height: 44, fontWeight: 600 }}
            onClick={() => {
              setModalSucesso(false);
              limparFormulario();
            }}
          >
            Concluir
          </Button>
        </div>
      </Modal>
    </div>
  );
};
