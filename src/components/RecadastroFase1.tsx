import React, { useEffect, useRef, useState } from 'react';
import {
  Card,
  Steps,
  Form,
  Input,
  Select,
  Button,
  Upload,
  Radio,
  message,
  Typography,
  Divider,
  Alert,
  InputNumber,
  Collapse,
  Checkbox,
  Tag,
} from 'antd';
import {
  UserOutlined,
  BankOutlined,
  FileDoneOutlined,
  InboxOutlined,
  CheckCircleOutlined,
  ArrowRightOutlined,
  ArrowLeftOutlined,
  FilePdfOutlined,
  PlusOutlined,
  DeleteOutlined,
  SafetyCertificateOutlined,
  BookOutlined,
  EyeOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import type { FaixaReembolso, AlunoCadastro, MembroFamiliar } from '../types';
import { gerarPdfRequerimento } from '../services/pdfService';
import { uploadDocumentoTransporte } from '../services/storageService';
import { LEI_5103_2017_TEXTO, DECRETO_6892_2019_TEXTO } from '../constants/legislacao';
import { AssinaturaFacialBox } from './AssinaturaFacialBox';
import type { ResultadoAssinaturaFacial } from '../services/faceAuthService';
import {
  formatarCpf,
  formatarTelefone,
  formatarCep,
  buscarEnderecoPorCep,
  validarCpf,
  TETO_RENDA_FAIXA_100,
  SALARIO_MINIMO_ATUAL,
  avaliarJanelaRecadastro,
} from '../utils/validators';
import dayjs from 'dayjs';

const { Title, Text, Paragraph } = Typography;
const { Option } = Select;

export const RecadastroFase1: React.FC = () => {
  const { user, atualizarPerfilUsuario } = useAuth();
  const { alunoAtual, atualizarCadastroAluno, configPrazos, auditoriaSistema } = useApp();
  const janelaRecadastro = avaliarJanelaRecadastro(configPrazos);
  const dataAtualizacaoAluno = alunoAtual.dataAtualizacao
    ? dayjs(alunoAtual.dataAtualizacao).format('YYYY-MM-DD')
    : '';
  const jaDeferidoNoCicloAtual =
    alunoAtual.status === 'APROVADO' &&
    (!configPrazos.recadastroInicio || dataAtualizacaoAluno >= configPrazos.recadastroInicio);
  const [currentStep, setCurrentStep] = useState(0);
  const [form] = Form.useForm();
  const [faixaDesejada, setFaixaDesejada] = useState<FaixaReembolso>(
    alunoAtual.faixaReembolso || '75%'
  );
  const [semOutrosMembros, setSemOutrosMembros] = useState<boolean>(
    () =>
      Boolean(
        alunoAtual.membrosFamilia &&
          alunoAtual.membrosFamilia.length === 1 &&
          alunoAtual.membrosFamilia[0]?.parentesco?.toLowerCase().includes('requerente') &&
          Number(alunoAtual.membrosFamilia[0]?.renda || 0) === 0
      )
  );
  const [enviadoSucesso, setEnviadoSucesso] = useState(false);
  const [submetendo, setSubmetendo] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [leuLeiEDecreto, setLeuLeiEDecreto] = useState(false);
  const [abriuDecreto, setAbriuDecreto] = useState(false);
  const [assinaturaFacial, setAssinaturaFacial] = useState<ResultadoAssinaturaFacial | undefined>(
    alunoAtual.assinaturaFacial
  );

  // URLs reais dos documentos anexados (Supabase Storage ou fallback seguro)
  const [docResidenciaUrl, setDocResidenciaUrl] = useState<string | undefined>(
    alunoAtual.comprovanteResidenciaUrl
  );
  const [docMatriculaUrl, setDocMatriculaUrl] = useState<string | undefined>(
    alunoAtual.comprovanteMatriculaUrl
  );
  const [docComplementarUrl, setDocComplementarUrl] = useState<string | undefined>(
    alunoAtual.declaracaoCustoUrl
  );
  const [uploadingDoc, setUploadingDoc] = useState<string | null>(null);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [avisoCidadeCep, setAvisoCidadeCep] = useState<string | null>(null);
  const chaveHidratadaRef = useRef<string>('');

  const membrosWatch = Form.useWatch('membrosFamilia', form) as MembroFamiliar[] | undefined;
  const nomeWatch = Form.useWatch('nome', form) || alunoAtual.nome;
  const cpfWatch = Form.useWatch('cpf', form) || alunoAtual.cpf;

  const somaRendaFamiliar = (membrosWatch || []).reduce(
    (acc, m) => acc + (Number(m?.renda) || 0),
    0
  );
  const excedeTeto100 = faixaDesejada === '100%' && somaRendaFamiliar > TETO_RENDA_FAIXA_100;

  useEffect(() => {
    const chaveAtual = `${alunoAtual.id}:${alunoAtual.rg ? 'salvo' : 'rascunho'}:${alunoAtual.status}`;
    if (chaveHidratadaRef.current === chaveAtual) return;
    chaveHidratadaRef.current = chaveAtual;

    form.setFieldsValue({
      tipoSolicitacao: alunoAtual.tipoSolicitacao || 'RECADASTRO',
      nome: alunoAtual.nome,
      rg: alunoAtual.rg,
      cpf: alunoAtual.cpf,
      email: alunoAtual.email,
      telefone: alunoAtual.telefone,
      cep: alunoAtual.cep || '',
      endereco: alunoAtual.endereco,
      numero: alunoAtual.numero,
      bairro: alunoAtual.bairro,
      instituicao: alunoAtual.instituicao,
      cidadeInstituicao: alunoAtual.cidadeInstituicao,
      curso: alunoAtual.curso,
      banco: alunoAtual.banco || '001 - Banco do Brasil',
      agencia: alunoAtual.agencia,
      conta: alunoAtual.conta,
      chavePix: alunoAtual.chavePix,
      tipoChavePix: alunoAtual.tipoChavePix || 'CPF',
      faixaReembolso: alunoAtual.faixaReembolso,
      membrosFamilia:
        alunoAtual.membrosFamilia && alunoAtual.membrosFamilia.length > 0
          ? alunoAtual.membrosFamilia
          : [
              {
                nomeCompleto: alunoAtual.nome,
                dataNasc: '',
                parentesco: 'Requerente',
                profissao: 'Estudante',
                renda: 0,
              },
            ],
    });
  }, [alunoAtual, form]);

  const handleBuscarCep = async (cepDigitado?: string) => {
    const cepAlvo = cepDigitado ?? form.getFieldValue('cep') ?? '';
    const digits = String(cepAlvo).replace(/\D/g, '');
    if (digits.length !== 8) return;

    setBuscandoCep(true);
    setAvisoCidadeCep(null);
    try {
      const res = await buscarEnderecoPorCep(digits);
      if (!res.ok) {
        message.warning(res.error || 'CEP não encontrado.');
        return;
      }
      form.setFieldsValue({
        ...(res.logradouro ? { endereco: res.logradouro } : {}),
        ...(res.bairro ? { bairro: res.bairro } : {}),
      });
      if (res.localidade && res.localidade.toLowerCase() !== 'capivari') {
        setAvisoCidadeCep(
          `Este CEP pertence a ${res.localidade}/${res.uf}. Lembre-se que a Lei nº 5.103/2017 exige residência em Capivari/SP.`
        );
      } else {
        message.success('Endereço preenchido automaticamente pelo CEP!');
      }
    } finally {
      setBuscandoCep(false);
    }
  };

  const handleUploadAnexo = async (
    file: File,
    tipo: 'residencia' | 'matricula' | 'complementar'
  ) => {
    setUploadingDoc(tipo);
    const msgKey = `upload-${tipo}`;
    message.loading({ content: `Enviando "${file.name}"...`, key: msgKey });
    try {
      const res = await uploadDocumentoTransporte(file, 'recadastro', alunoAtual.cpf || alunoAtual.id);
      if (!res.ok || !res.url) {
        message.error({ content: res.error || 'Falha ao enviar documento.', key: msgKey });
        return false;
      }
      if (tipo === 'residencia') setDocResidenciaUrl(res.url);
      if (tipo === 'matricula') setDocMatriculaUrl(res.url);
      if (tipo === 'complementar') setDocComplementarUrl(res.url);
      message.success({ content: `Documento "${file.name}" anexado com sucesso!`, key: msgKey });
    } finally {
      setUploadingDoc(null);
    }
    return false;
  };

  const handleNext = async () => {
    try {
      if (currentStep === 0) {
        await form.validateFields([
          'tipoSolicitacao',
          'nome',
          'rg',
          'cpf',
          'email',
          'telefone',
          'endereco',
          'numero',
          'bairro',
          'instituicao',
          'cidadeInstituicao',
          'curso',
        ]);
      } else if (currentStep === 1) {
        await form.validateFields(['banco', 'agencia', 'conta', 'tipoChavePix', 'chavePix']);
      } else if (currentStep === 2) {
        if (faixaDesejada === '100%' && !semOutrosMembros) {
          const membros = (form.getFieldValue('membrosFamilia') || []) as MembroFamiliar[];
          const validos = membros.filter((m) => m?.nomeCompleto?.trim());
          if (validos.length === 0) {
            message.error(
              'Para a faixa de 100%, informe ao menos um membro familiar ou marque a opção declarando que mora sozinho / não há outros membros (Anexo III).'
            );
            return;
          }
        }
        if (!docResidenciaUrl || !docMatriculaUrl) {
          message.warning(
            'Anexe o Comprovante de Endereço e o Comprovante de Matrícula/Frequência antes de avançar.'
          );
          return;
        }
      }
      setCurrentStep((prev) => prev + 1);
    } catch {
      message.error('Por favor, preencha os campos obrigatórios corretamente.');
    }
  };

  const handlePrev = () => {
    setCurrentStep((prev) => prev - 1);
  };

  const handleFinalizar = async () => {
    if (jaDeferidoNoCicloAtual) {
      message.warning(
        'Seu cadastro/recadastro já foi deferido neste período. Um novo envio só será permitido na abertura do próximo recadastramento.'
      );
      return;
    }
    if (!janelaRecadastro.aberta) {
      message.error(janelaRecadastro.motivo || 'O período de Cadastro/Recadastro está fechado.');
      return;
    }
    if (!leuLeiEDecreto) {
      message.error('É obrigatório ler e concordar com a Lei Municipal nº 5.103/2017 e o Decreto nº 6.892/2019.');
      return;
    }
    if (!assinaturaFacial) {
      message.error('É obrigatório realizar a assinatura digital por reconhecimento facial antes de submeter.');
      return;
    }

    let values: Record<string, unknown>;
    try {
      values = await form.validateFields();
    } catch (validationErr: unknown) {
      const errObj = validationErr as {
        errorFields?: Array<{ name?: Array<string | number>; errors?: string[] }>;
      };
      const firstError = errObj?.errorFields?.[0];
      const fieldName = String(firstError?.name?.[0] || '');

      const etapa1Campos = new Set([
        'tipoSolicitacao',
        'nome',
        'rg',
        'cpf',
        'email',
        'telefone',
        'cep',
        'endereco',
        'numero',
        'bairro',
        'instituicao',
        'cidadeInstituicao',
        'curso',
      ]);
      const etapa2Campos = new Set(['banco', 'agencia', 'conta', 'tipoChavePix', 'chavePix']);

      let etapaAlvo = currentStep;
      if (etapa1Campos.has(fieldName)) etapaAlvo = 0;
      else if (etapa2Campos.has(fieldName)) etapaAlvo = 1;
      else if (fieldName === 'membrosFamilia') etapaAlvo = 2;

      if (etapaAlvo !== currentStep) {
        setCurrentStep(etapaAlvo);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      const motivoCampo = firstError?.errors?.[0];
      message.error(
        motivoCampo
          ? `Pendência na Etapa ${etapaAlvo + 1}: ${motivoCampo}`
          : 'Verifique os campos obrigatórios destacados antes de submeter.'
      );
      return;
    }

    setSubmetendo(true);
    try {
      const nomeSubmetido = String(values.nome || alunoAtual.nome || '').trim();
      const membrosSubmetidos =
        faixaDesejada === '100%'
          ? semOutrosMembros
            ? [
                {
                  nomeCompleto: `${nomeSubmetido} (único morador)`,
                  dataNasc: '',
                  parentesco: 'Requerente',
                  profissao: 'Estudante',
                  renda: 0,
                },
              ]
            : ((values.membrosFamilia as MembroFamiliar[] | undefined) || []).filter((m) =>
                m?.nomeCompleto?.trim()
              )
          : (values.membrosFamilia as MembroFamiliar[] | undefined);

      const res = await atualizarCadastroAluno({
        ...(values as Partial<AlunoCadastro>),
        ...(membrosSubmetidos ? { membrosFamilia: membrosSubmetidos } : {}),
        faixaReembolso: faixaDesejada,
        comprovanteResidenciaUrl: docResidenciaUrl,
        comprovanteMatriculaUrl: docMatriculaUrl,
        declaracaoCustoUrl: docComplementarUrl,
        assinaturaFacial,
      });

      if (!res.ok) {
        message.error(res.error || 'Não foi possível salvar o requerimento no servidor. Tente novamente.');
        return;
      }

      message.success('Requerimento assinado facialmente e submetido com sucesso à SEMEC Capivari!');
      setEnviadoSucesso(true);
    } catch (err: unknown) {
      message.error(
        err instanceof Error ? err.message : 'Erro inesperado ao enviar o requerimento.'
      );
    } finally {
      setSubmetendo(false);
    }
  };

  const handleBaixarPdfOficial = async () => {
    setGerandoPdf(true);
    try {
      const baseDados: AlunoCadastro = jaDeferidoNoCicloAtual
        ? { ...alunoAtual }
        : {
            ...alunoAtual,
            ...(form.getFieldsValue(true) as Partial<AlunoCadastro>),
            faixaReembolso: faixaDesejada,
          };

      if (baseDados.status === 'APROVADO' && !baseDados.deferidoPorNome) {
        const regDeferimento = auditoriaSistema.find(
          (r) =>
            r.modulo === 'RECADASTRO' &&
            r.acao.includes('Deferido') &&
            (r.alvo.includes(baseDados.cpf) || r.alvo === baseDados.id)
        );
        if (regDeferimento) {
          baseDados.deferidoPorNome = regDeferimento.usuarioNome;
          baseDados.deferidoPorEmail = regDeferimento.usuarioEmail;
          baseDados.deferidoEm = regDeferimento.dataHora;
        }
      }

      await gerarPdfRequerimento(baseDados);
      message.success(
        baseDados.faixaReembolso === '100%'
          ? 'PDF oficial (Anexo II + Termo de Ciência + Anexo III) gerado com sucesso!'
          : 'PDF oficial (Anexo I + Termo de Ciência) gerado com sucesso!'
      );
    } catch (err) {
      console.error(err);
      message.error('Erro ao gerar o PDF oficial. Verifique os dados preenchidos.');
    } finally {
      setGerandoPdf(false);
    }
  };

  return (
    <Card className="semec-card" style={{ padding: '8px 4px', marginBottom: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <Title level={4} style={{ margin: 0, color: '#1F2421' }}>
            Requerimento de Ajuda de Custo (Anexo I / Anexo II e III)
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Lei Municipal nº 5.103/2017 e Decreto nº 6.892/2019 — Preenchimento oficial para geração do PDF timbrado
          </Text>
        </div>

        {alunoAtual.status === 'APROVADO' && (
          <Button
            icon={<FilePdfOutlined />}
            loading={gerandoPdf}
            onClick={handleBaixarPdfOficial}
            style={{ borderColor: '#1B5E3A', color: '#1B5E3A', fontWeight: 600 }}
          >
            Baixar PDF Oficial ({faixaDesejada === '100%' ? 'Anexo II + III' : 'Anexo I'})
          </Button>
        )}
      </div>

      <Alert
        type={janelaRecadastro.aberta ? 'info' : 'error'}
        showIcon
        message={
          janelaRecadastro.aberta
            ? `Período de Cadastro/Recadastro aberto: ${dayjs(configPrazos.recadastroInicio).format('DD/MM/YYYY')} a ${dayjs(configPrazos.recadastroFim).format('DD/MM/YYYY')}`
            : 'Período de Cadastro/Recadastro Fechado'
        }
        description={!janelaRecadastro.aberta ? janelaRecadastro.motivo : undefined}
        style={{ marginBottom: 20, borderRadius: 6 }}
      />

      {jaDeferidoNoCicloAtual ? (
        <Alert
          type="success"
          showIcon
          icon={<CheckCircleOutlined style={{ fontSize: 24, color: '#1B5E3A' }} />}
          message="Cadastro / Recadastro Deferido neste Período"
          description={`Seu requerimento já foi homologado pela SEMEC Capivari na faixa ${alunoAtual.faixaReembolso}. Após o deferimento, não é possível alterar diretamente; um novo envio será liberado automaticamente no próximo período semestral. Caso precise corrigir algum dado já deferido, solicite à SEMEC a reabertura do seu cadastro/recadastro.`}
          style={{ borderRadius: 6, padding: 20, border: '1px solid #C8E6C9', background: '#E8F5E9' }}
          action={
            <Button
              type="primary"
              icon={<FilePdfOutlined />}
              loading={gerandoPdf}
              style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
              onClick={handleBaixarPdfOficial}
            >
              Baixar PDF Oficial Preenchido
            </Button>
          }
        />
      ) : (
        <>
          {alunoAtual.status === 'PENDENTE_CORRECAO' && (
            <Alert
              type="warning"
              showIcon
              message="Cadastro / Recadastro Liberado para Edição e Reenvio"
              description={
                <span>
                  A equipe da SEMEC liberou seu requerimento para correção e reenvio.
                  {alunoAtual.motivoPendencia ? (
                    <>
                      {' '}
                      <strong>Motivo / Orientação:</strong> {alunoAtual.motivoPendencia}
                    </>
                  ) : null}{' '}
                  Revise as etapas abaixo e submeta novamente com sua assinatura facial.
                </span>
              }
              style={{ marginBottom: 20, borderRadius: 6 }}
            />
          )}

          {alunoAtual.status === 'REPROVADO' && (
            <Alert
              type="error"
              showIcon
              message="Cadastro / Recadastro Indeferido pela SEMEC"
              description={
                <span>
                  {alunoAtual.motivoPendencia ? (
                    <>
                      <strong>Motivo técnico:</strong> {alunoAtual.motivoPendencia}.{' '}
                    </>
                  ) : null}
                  {janelaRecadastro.aberta
                    ? 'Como o prazo de cadastro/recadastro ainda está aberto, você pode corrigir suas informações ou documentos abaixo e reenviar para nova análise da SEMEC.'
                    : 'O prazo vigente já foi encerrado. Aguarde a abertura do próximo período ou contate a SEMEC.'}
                </span>
              }
              style={{ marginBottom: 20, borderRadius: 6 }}
            />
          )}

          <Steps
            current={currentStep}
            responsive
            size="small"
            style={{ marginBottom: 32 }}
            items={[
              { title: 'Dados Pessoais & Endereço', icon: <UserOutlined /> },
              { title: 'Dados Bancários & PIX', icon: <BankOutlined /> },
              { title: 'Faixa, Renda & Documentos', icon: <FileDoneOutlined /> },
              { title: 'Lei, Decreto & Assinatura Facial', icon: <SafetyCertificateOutlined /> },
            ]}
          />

          {enviadoSucesso ? (
        <Alert
          type="success"
          showIcon
          icon={<CheckCircleOutlined style={{ fontSize: 24, color: '#1B5E3A' }} />}
          message="Requerimento Encaminhado para Homologação"
          description="Seu requerimento foi protocolado e será auditado pela equipe técnica da Secretaria Municipal da Educação. O PDF oficial timbrado será liberado automaticamente após o deferimento pela SEMEC."
          style={{ borderRadius: 6, padding: 20, border: '1px solid #C8E6C9', background: '#E8F5E9' }}
          action={
            <Button size="small" onClick={() => setEnviadoSucesso(false)}>
              Revisar Requerimento
            </Button>
          }
        />
      ) : (
        <Form form={form} layout="vertical" initialValues={alunoAtual}>
          {/* ETAPA 1: DADOS PESSOAIS, ENDEREÇO E MATRÍCULA */}
          <div style={{ display: currentStep === 0 ? 'block' : 'none' }}>
            <Alert
              type="info"
              showIcon
              message="Etapa 1: Qualificação, Endereço em Capivari e Matrícula"
              description="Estes campos preenchem exatamente o cabeçalho do Anexo I (75%) ou Anexo II (100%)."
              style={{ marginBottom: 20, borderRadius: 6, border: '1px solid #E6E0D4', background: '#F9F7F2' }}
            />

            <Form.Item
              name="tipoSolicitacao"
              label="Tipo de Solicitação"
              rules={[{ required: true }]}
            >
              <Radio.Group buttonStyle="solid" className="semec-radio-wrap">
                <Radio.Button value="CADASTRO">Cadastro (1ª vez)</Radio.Button>
                <Radio.Button value="RECADASTRO">Recadastro Semestral</Radio.Button>
              </Radio.Group>
            </Form.Item>

            <Form.Item
              name="nome"
              label="Nome Completo do Estudante"
              rules={[{ required: true, message: 'Informe o nome completo' }]}
            >
              <Input size="large" placeholder="Ex: Maria Eduarda Silva" style={{ borderRadius: 6 }} />
            </Form.Item>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 16 }}>
              <Form.Item
                name="rg"
                label="RG nº"
                rules={[{ required: true, message: 'Informe o RG' }]}
              >
                <Input size="large" placeholder="00.000.000-0" style={{ borderRadius: 6 }} />
              </Form.Item>

              <Form.Item
                name="cpf"
                label="CPF nº"
                rules={[
                  { required: true, message: 'Informe o CPF' },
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
                  placeholder="000.000.000-00"
                  maxLength={14}
                  style={{ borderRadius: 6 }}
                  onChange={(e) => form.setFieldValue('cpf', formatarCpf(e.target.value))}
                />
              </Form.Item>

              <Form.Item
                name="telefone"
                label="Telefone / Celular"
                rules={[{ required: true, message: 'Informe o telefone' }]}
              >
                <Input
                  size="large"
                  placeholder="(19) 99999-9999"
                  maxLength={15}
                  style={{ borderRadius: 6 }}
                  onChange={(e) => form.setFieldValue('telefone', formatarTelefone(e.target.value))}
                />
              </Form.Item>
            </div>

            <Form.Item
              name="email"
              label="E-mail"
              rules={[
                { required: true, message: 'Informe o e-mail' },
                { type: 'email', message: 'Informe um e-mail válido' },
              ]}
            >
              <Input size="large" placeholder="estudante@email.com" style={{ borderRadius: 6 }} />
            </Form.Item>

            <Divider plain>Endereço Residencial em Capivari/SP</Divider>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 16 }}>
              <Form.Item
                name="cep"
                label="CEP (busca automática)"
              >
                <Input.Search
                  size="large"
                  placeholder="13360-000"
                  maxLength={9}
                  loading={buscandoCep}
                  enterButton="Buscar"
                  onSearch={(val) => void handleBuscarCep(val)}
                  onChange={(e) => {
                    const fmt = formatarCep(e.target.value);
                    form.setFieldValue('cep', fmt);
                    if (fmt.replace(/\D/g, '').length === 8) {
                      void handleBuscarCep(fmt);
                    }
                  }}
                />
              </Form.Item>

              <Form.Item
                name="endereco"
                label="Rua / Avenida"
                rules={[{ required: true, message: 'Informe a rua/avenida' }]}
              >
                <Input size="large" placeholder="Ex: Rua Barão do Rio Branco" style={{ borderRadius: 6 }} />
              </Form.Item>

              <Form.Item
                name="numero"
                label="Número"
                rules={[{ required: true, message: 'Informe o nº' }]}
              >
                <Input size="large" placeholder="Ex: 412" style={{ borderRadius: 6 }} />
              </Form.Item>

              <Form.Item
                name="bairro"
                label="Bairro"
                rules={[{ required: true, message: 'Informe o bairro' }]}
              >
                <Input size="large" placeholder="Ex: Centro" style={{ borderRadius: 6 }} />
              </Form.Item>
            </div>

            {avisoCidadeCep && (
              <Alert
                type="warning"
                showIcon
                message={avisoCidadeCep}
                style={{ marginBottom: 16, borderRadius: 6 }}
              />
            )}

            <Divider plain>Dados Acadêmicos</Divider>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 16 }}>
              <Form.Item
                name="curso"
                label="Curso"
                rules={[{ required: true, message: 'Informe o curso' }]}
              >
                <Input size="large" placeholder="Ex: Engenharia de Software" style={{ borderRadius: 6 }} />
              </Form.Item>

              <Form.Item
                name="instituicao"
                label="Instituição de Ensino"
                rules={[{ required: true, message: 'Informe a instituição' }]}
              >
                <Input size="large" placeholder="Ex: UNESP, UNICAMP, FATEC..." style={{ borderRadius: 6 }} />
              </Form.Item>

              <Form.Item
                name="cidadeInstituicao"
                label="Cidade da Instituição"
                rules={[{ required: true, message: 'Informe a cidade' }]}
              >
                <Input size="large" placeholder="Ex: Piracicaba, Campinas, Americana..." style={{ borderRadius: 6 }} />
              </Form.Item>
            </div>
          </div>

          {/* ETAPA 2: DADOS BANCÁRIOS / PIX */}
          <div style={{ display: currentStep === 1 ? 'block' : 'none' }}>
            <Alert
              type="info"
              showIcon
              message="Etapa 2: Conta Bancária Individual (Banco do Brasil) e Chave PIX"
              description="Conforme o Art. 3º do Decreto nº 6.892/2019, o crédito da ajuda de custo é efetuado em conta bancária individual do estudante no Banco do Brasil."
              style={{ marginBottom: 20, borderRadius: 6, border: '1px solid #E6E0D4', background: '#F9F7F2' }}
            />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 16 }}>
              <Form.Item
                name="banco"
                label="Instituição Financeira"
                rules={[{ required: true, message: 'Informe o banco' }]}
              >
                <Input size="large" placeholder="001 - Banco do Brasil" style={{ borderRadius: 6 }} />
              </Form.Item>

              <Form.Item
                name="agencia"
                label="Agência (Ag)"
                rules={[{ required: true, message: 'Informe a agência' }]}
              >
                <Input size="large" placeholder="Ex: 0345-X" style={{ borderRadius: 6 }} />
              </Form.Item>

              <Form.Item
                name="conta"
                label="Conta nº"
                rules={[{ required: true, message: 'Informe a conta' }]}
              >
                <Input size="large" placeholder="Ex: 98765-4" style={{ borderRadius: 6 }} />
              </Form.Item>
            </div>

            <Divider plain>Chave PIX do Titular (para conferência e repasse)</Divider>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 16 }}>
              <Form.Item
                name="tipoChavePix"
                label="Tipo de Chave PIX"
                rules={[{ required: true, message: 'Selecione o tipo de chave' }]}
              >
                <Select size="large">
                  <Option value="CPF">CPF do Titular</Option>
                  <Option value="EMAIL">E-mail</Option>
                  <Option value="TELEFONE">Telefone Celular</Option>
                  <Option value="ALEATORIA">Chave Aleatória (EVP)</Option>
                </Select>
              </Form.Item>

              <Form.Item
                name="chavePix"
                label="Chave PIX"
                rules={[{ required: true, message: 'Informe a chave PIX' }]}
              >
                <Input size="large" placeholder="Digite a chave PIX" style={{ borderRadius: 6 }} />
              </Form.Item>
            </div>
          </div>

          {/* ETAPA 3: FAIXA, ANEXO III (SE 100%) E DOCUMENTOS */}
          <div style={{ display: currentStep === 2 ? 'block' : 'none' }}>
            <Form.Item label="Faixa de Reembolso Solicitada (Lei nº 5.103/2017)">
              <Radio.Group
                value={faixaDesejada}
                onChange={(e) => setFaixaDesejada(e.target.value)}
                buttonStyle="solid"
                size="large"
                className="semec-radio-wrap"
                style={{ width: '100%', display: 'flex', gap: 14, flexWrap: 'wrap' }}
              >
                <Radio.Button value="75%" style={{ flex: '1 1 220px', minWidth: 'min(200px, 100%)', textAlign: 'center', height: 'auto', padding: 14, borderRadius: 6 }}>
                  <div style={{ fontWeight: 600 }}>Anexo I — Faixa de 75% (Art. 1º)</div>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Requerimento padrão + Termo de Ciência
                  </Text>
                </Radio.Button>
                <Radio.Button value="100%" style={{ flex: '1 1 220px', minWidth: 'min(200px, 100%)', textAlign: 'center', height: 'auto', padding: 14, borderRadius: 6 }}>
                  <div style={{ fontWeight: 600 }}>Anexo II + III — Faixa de 100% (Art. 2º)</div>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Renda familiar até 2,5 salários-mínimos (R$ {TETO_RENDA_FAIXA_100.toFixed(2)})
                  </Text>
                </Radio.Button>
              </Radio.Group>
            </Form.Item>

            {/* INFORMATIVO PARA 75% vs ANEXO III PARA 100% */}
            {faixaDesejada !== '100%' ? (
              <Alert
                type="info"
                showIcon
                message="Anexo I (75%) selecionado"
                description="Na faixa de 75% não é obrigatório declarar membros e renda familiar. Caso deseje concorrer à faixa integral de 100%, selecione a opção 'Anexo II + III — Faixa de 100%' acima para preencher a Declaração Familiar (Anexo III)."
                style={{ marginBottom: 20, borderRadius: 6 }}
              />
            ) : (
              <Card
                size="small"
                style={{ marginBottom: 20, background: '#F9F7F2', borderColor: '#C99B53', borderRadius: 6 }}
                title={
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <span style={{ color: '#1F2421', fontWeight: 700 }}>
                      Anexo III — Declaração dos Membros e Renda Familiar
                    </span>
                    <Tag color={excedeTeto100 ? 'error' : 'success'} style={{ margin: 0, fontWeight: 600 }}>
                      Renda Total: R$ {somaRendaFamiliar.toFixed(2)} / Teto: R$ {TETO_RENDA_FAIXA_100.toFixed(2)}
                    </Tag>
                  </div>
                }
              >
                <div
                  style={{
                    marginBottom: 14,
                    padding: '10px 12px',
                    background: '#FFFDF8',
                    border: '1px solid #E5DFD0',
                    borderRadius: 6,
                  }}
                >
                  <Checkbox
                    checked={semOutrosMembros}
                    onChange={(e) => {
                      const marcado = e.target.checked;
                      setSemOutrosMembros(marcado);
                      if (marcado) {
                        const nomeAtual = String(form.getFieldValue('nome') || alunoAtual.nome || 'Requerente').trim();
                        form.setFieldValue('membrosFamilia', [
                          {
                            nomeCompleto: `${nomeAtual} (único morador)`,
                            dataNasc: '',
                            parentesco: 'Requerente',
                            profissao: 'Estudante',
                            renda: 0,
                          },
                        ]);
                      }
                    }}
                  >
                    <Text strong style={{ color: '#1F2421' }}>
                      Moro sozinho / Não há outros membros familiares para declarar (apenas eu, requerente)
                    </Text>
                  </Checkbox>
                </div>

                {excedeTeto100 && (
                  <Alert
                    type="warning"
                    showIcon
                    icon={<WarningOutlined />}
                    message="Renda familiar acima do teto legal para Faixa 100%"
                    description={`A soma declarada (R$ ${somaRendaFamiliar.toFixed(2)}) ultrapassa 2,5 salários-mínimos (ref. R$ ${SALARIO_MINIMO_ATUAL.toFixed(2)} x 2,5 = R$ ${TETO_RENDA_FAIXA_100.toFixed(2)}, Art. 2º da Lei nº 5.103/2017). A Comissão poderá enquadrar o pedido na faixa de 75%.`}
                    style={{ marginBottom: 12, borderRadius: 6 }}
                  />
                )}

                {!semOutrosMembros && (
                  <Form.List name="membrosFamilia">
                    {(fields, { add, remove }) => (
                      <>
                        {fields.map(({ key, name, ...restField }, idx) => (
                          <div
                            key={key}
                            style={{
                              padding: 12,
                              marginBottom: 10,
                              background: '#FFFFFF',
                              border: '1px solid #E2E6E2',
                              borderRadius: 6,
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: 8,
                              }}
                            >
                              <Text strong style={{ fontSize: 12, color: '#1B5E3A' }}>
                                Membro Familiar #{idx + 1}
                              </Text>
                              {fields.length > 1 && (
                                <Button
                                  type="text"
                                  size="small"
                                  danger
                                  icon={<DeleteOutlined />}
                                  onClick={() => remove(name)}
                                >
                                  Remover
                                </Button>
                              )}
                            </div>
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                                gap: 10,
                              }}
                            >
                              <Form.Item
                                {...restField}
                                label="Nome Completo"
                                name={[name, 'nomeCompleto']}
                                rules={[{ required: true, message: 'Informe o nome completo' }]}
                                style={{ marginBottom: 0 }}
                              >
                                <Input placeholder="Nome completo do membro" />
                              </Form.Item>
                              <Form.Item
                                {...restField}
                                label="Data Nasc."
                                name={[name, 'dataNasc']}
                                style={{ marginBottom: 0 }}
                              >
                                <Input placeholder="DD/MM/AAAA" maxLength={10} />
                              </Form.Item>
                              <Form.Item
                                {...restField}
                                label="Parentesco"
                                name={[name, 'parentesco']}
                                rules={[{ required: true, message: 'Ex.: Mãe, Pai, Próprio' }]}
                                style={{ marginBottom: 0 }}
                              >
                                <Input placeholder="Ex.: Próprio, Mãe, Pai" />
                              </Form.Item>
                              <Form.Item
                                {...restField}
                                label="Profissão / Ocupação"
                                name={[name, 'profissao']}
                                style={{ marginBottom: 0 }}
                              >
                                <Input placeholder="Ex.: Estudante, Autônomo" />
                              </Form.Item>
                              <Form.Item
                                {...restField}
                                label="Renda Mensal (R$)"
                                name={[name, 'renda']}
                                style={{ marginBottom: 0 }}
                              >
                                <InputNumber
                                  prefix="R$"
                                  min={0}
                                  step={50}
                                  style={{ width: '100%' }}
                                  placeholder="0,00"
                                />
                              </Form.Item>
                            </div>
                          </div>
                        ))}
                        <Button
                          type="dashed"
                          onClick={() =>
                            add({ nomeCompleto: '', dataNasc: '', parentesco: '', profissao: '', renda: 0 })
                          }
                          block
                          icon={<PlusOutlined />}
                        >
                          Adicionar Membro da Família
                        </Button>
                      </>
                    )}
                  </Form.List>
                )}
              </Card>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: 16 }}>
              {[
                {
                  tipo: 'residencia' as const,
                  titulo: '1. Comprovante de Endereço *',
                  subtitulo: 'Conta recente de água, luz ou IPTU em Capivari/SP',
                  obrigatorio: true,
                  url: docResidenciaUrl,
                  textoVisualizar: 'Visualizar comprovante anexado',
                },
                {
                  tipo: 'matricula' as const,
                  titulo: '2. Matrícula / Frequência *',
                  subtitulo: 'Declaração da instituição de ensino',
                  obrigatorio: true,
                  url: docMatriculaUrl,
                  textoVisualizar: 'Visualizar declaração anexada',
                },
                {
                  tipo: 'complementar' as const,
                  titulo:
                    faixaDesejada === '100%'
                      ? '3. Comprovantes de Renda / RG'
                      : '3. RG/CPF, Cartão BB e Empresa',
                  subtitulo: 'Documentos previstos no Art. 3º do Decreto nº 6.892/2019',
                  obrigatorio: false,
                  url: docComplementarUrl,
                  textoVisualizar: 'Visualizar anexo complementar',
                },
              ].map((doc) => (
                <div key={doc.tipo} className={`semec-upload-card ${doc.url ? 'is-attached' : ''}`}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <Text strong style={{ color: '#1F2421', fontSize: 13.5, flex: '1 1 160px' }}>
                      {doc.titulo}
                    </Text>
                    {doc.url ? (
                      <Tag color="success" style={{ margin: 0, fontWeight: 600 }}>
                        Anexado
                      </Tag>
                    ) : (
                      <Tag color={doc.obrigatorio ? 'warning' : 'default'} style={{ margin: 0 }}>
                        {doc.obrigatorio ? 'Obrigatório' : 'Opcional'}
                      </Tag>
                    )}
                  </div>

                  <Paragraph type="secondary" style={{ fontSize: 12, margin: 0, lineHeight: 1.4 }}>
                    {doc.subtitulo}
                  </Paragraph>

                  <Upload.Dragger
                    beforeUpload={(f) => handleUploadAnexo(f, doc.tipo)}
                    showUploadList={false}
                    accept="image/*,.pdf"
                    disabled={uploadingDoc === doc.tipo}
                    style={{
                      background: '#F9F7F2',
                      borderColor: doc.url ? '#1B5E3A' : '#E6E0D4',
                      borderRadius: 6,
                    }}
                  >
                    <div style={{ padding: '6px 4px' }}>
                      <p className="ant-upload-drag-icon" style={{ marginBottom: 6 }}>
                        <InboxOutlined style={{ color: '#1B5E3A', fontSize: 26 }} />
                      </p>
                      <p className="ant-upload-text" style={{ fontSize: 13, margin: 0 }}>
                        {uploadingDoc === doc.tipo
                          ? 'Enviando...'
                          : doc.url
                          ? 'Substituir documento'
                          : 'Clique ou arraste (PDF/Imagem)'}
                      </p>
                    </div>
                  </Upload.Dragger>

                  {doc.url && (
                    <Button
                      size="small"
                      block
                      icon={<EyeOutlined />}
                      onClick={() => window.open(doc.url, '_blank')}
                      style={{ borderColor: '#1B5E3A', color: '#1B5E3A', fontWeight: 600 }}
                    >
                      {doc.textoVisualizar}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* ETAPA 4: LEITURA OBRIGATÓRIA DA LEI + DECRETO E ASSINATURA DIGITAL POR RECONHECIMENTO FACIAL */}
          <div style={{ display: currentStep === 3 ? 'block' : 'none' }}>
            <Alert
              type="info"
              showIcon
              icon={<BookOutlined />}
              message="Etapa 4: Leitura Obrigatória da Legislação Municipal e Assinatura Facial"
              description="Leia a Lei Municipal nº 5.103/2017 e abra também o acordeon do Decreto nº 6.892/2019 abaixo para liberar o aceite e a assinatura digital por reconhecimento facial."
              style={{ marginBottom: 18, borderRadius: 6, border: '1px solid #E6E0D4', background: '#F9F7F2' }}
            />

            <Collapse
              defaultActiveKey={['lei']}
              style={{ marginBottom: 16, background: '#F9F7F2', borderColor: '#E6E0D4', borderRadius: 6 }}
              onChange={(keys) => {
                const abertas = Array.isArray(keys) ? keys : [keys];
                if (abertas.includes('decreto')) setAbriuDecreto(true);
              }}
              items={[
                {
                  key: 'lei',
                  label: (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, width: '100%' }}>
                      <span style={{ fontWeight: 600, color: '#1F2421' }}>
                        1. Lei Municipal nº 5.103/2017
                      </span>
                      <Tag color="success" style={{ margin: 0 }}>Disponível</Tag>
                    </div>
                  ),
                  children: (
                    <div
                      style={{
                        maxHeight: 240,
                        overflowY: 'auto',
                        padding: 12,
                        background: '#FFFFFF',
                        border: '1px solid #E6E0D4',
                        borderRadius: 6,
                        whiteSpace: 'pre-wrap',
                        fontSize: 12.5,
                        lineHeight: 1.6,
                        color: '#1F2421',
                      }}
                    >
                      {LEI_5103_2017_TEXTO}
                    </div>
                  ),
                },
                {
                  key: 'decreto',
                  label: (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, width: '100%' }}>
                      <span style={{ fontWeight: 600, color: '#1F2421' }}>
                        2. Decreto Municipal nº 6.892/2019
                      </span>
                      {abriuDecreto ? (
                        <Tag color="success" style={{ margin: 0 }}>Lido</Tag>
                      ) : (
                        <Tag color="warning" style={{ margin: 0 }}>Toque para abrir</Tag>
                      )}
                    </div>
                  ),
                  children: (
                    <div
                      style={{
                        maxHeight: 240,
                        overflowY: 'auto',
                        padding: 12,
                        background: '#FFFFFF',
                        border: '1px solid #E6E0D4',
                        borderRadius: 6,
                        whiteSpace: 'pre-wrap',
                        fontSize: 12.5,
                        lineHeight: 1.6,
                        color: '#1F2421',
                      }}
                    >
                      {DECRETO_6892_2019_TEXTO}
                    </div>
                  ),
                },
              ]}
            />

            <div
              style={{
                background: '#F9F7F2',
                padding: 14,
                borderRadius: 6,
                border: '1px solid #E6E0D4',
                marginBottom: 18,
              }}
            >
              <Checkbox
                checked={leuLeiEDecreto}
                disabled={!abriuDecreto}
                onChange={(e) => setLeuLeiEDecreto(e.target.checked)}
              >
                <span style={{ fontSize: 13, color: '#1F2421' }}>
                  <strong>Declaro que li integralmente</strong> a <strong>Lei Municipal nº 5.103/2017</strong> e o{' '}
                  <strong>Decreto nº 6.892/2019</strong>, estando ciente das regras de frequência mínima (75%),
                  prazos semestrais e penalidades em caso de irregularidade ou desistência.
                </span>
              </Checkbox>
              {!abriuDecreto && (
                <div style={{ fontSize: 12, color: '#C99B53', marginTop: 6, marginLeft: 24 }}>
                  Toque no acordeon &quot;2. Decreto Municipal nº 6.892/2019&quot; acima para habilitar a confirmação.
                </div>
              )}
            </div>

            {user?.role === 'ALUNO' && !user?.fotoFacialBase64 && (
              <Alert
                type="info"
                showIcon
                message="Primeiro reconhecimento facial definirá sua foto oficial de perfil"
                description="Sua conta ainda não possui foto biométrica cadastrada no perfil. Ao realizar este reconhecimento facial com prova de vida, sua foto será salva automaticamente em 'Meu Perfil' para validar todas as próximas assinaturas."
                style={{ marginBottom: 14, borderRadius: 6, border: '1px solid #C99B53', background: '#FFFDF7' }}
              />
            )}

            <AssinaturaFacialBox
              modo={user?.fotoFacialBase64 ? 'ASSINATURA' : 'CADASTRO'}
              cpfAluno={cpfWatch}
              nomeAluno={nomeWatch}
              habilitado={leuLeiEDecreto}
              fotoReferenciaBase64={user?.fotoFacialBase64}
              exigirComparacaoCadastro={false}
              assinaturaAtual={assinaturaFacial}
              onAssinado={(res) => {
                setAssinaturaFacial(res);
                if (res && user && !user.fotoFacialBase64) {
                  void atualizarPerfilUsuario({
                    nome: user.nome,
                    fotoBase64: res.fotoBase64,
                    hashFacial: res.hashAssinatura,
                  }).then((sync) => {
                    if (sync.ok) {
                      message.info('Foto do primeiro reconhecimento facial salva no seu perfil oficial!');
                    }
                  });
                }
              }}
            />
          </div>

          {/* BOTÕES DE NAVEGAÇÃO */}
          <Divider style={{ margin: '24px 0 16px' }} />
          <div className="semec-form-actions">
            {currentStep > 0 ? (
              <Button size="large" icon={<ArrowLeftOutlined />} onClick={handlePrev} style={{ borderRadius: 6 }}>
                Retornar
              </Button>
            ) : <span className="semec-form-spacer" />}

            <div className="semec-form-actions-right">
              {currentStep === 3 && alunoAtual.status === 'APROVADO' && (
                <Button
                  size="large"
                  icon={<FilePdfOutlined />}
                  loading={gerandoPdf}
                  onClick={handleBaixarPdfOficial}
                  style={{ borderColor: '#C99B53', color: '#1F2421', borderRadius: 6, fontWeight: 600 }}
                >
                  Gerar PDF Oficial
                </Button>
              )}

              {currentStep < 3 ? (
                <Button type="primary" size="large" icon={<ArrowRightOutlined />} onClick={handleNext} style={{ background: '#1B5E3A', borderColor: '#1B5E3A', borderRadius: 6 }}>
                  Avançar
                </Button>
              ) : (
                <Button
                  type="primary"
                  size="large"
                  loading={submetendo}
                  disabled={!janelaRecadastro.aberta || !leuLeiEDecreto || !assinaturaFacial}
                  style={{ background: '#1B5E3A', borderColor: '#1B5E3A', borderRadius: 6, fontWeight: 600 }}
                  icon={<CheckCircleOutlined />}
                  onClick={handleFinalizar}
                >
                  Submeter Requerimento à SEMEC
                </Button>
              )}
            </div>
          </div>
        </Form>
      )}
        </>
      )}
    </Card>
  );
};
