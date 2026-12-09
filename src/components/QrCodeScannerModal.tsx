import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Tabs,
  Upload,
  Button,
  Alert,
  Typography,
  InputNumber,
  Space,
  Tag,
  Spin,
  message,
} from 'antd';
import {
  CameraOutlined,
  PictureOutlined,
  CheckCircleOutlined,
  QrcodeOutlined,
  ExportOutlined,
  LoadingOutlined,
} from '@ant-design/icons';
import { Html5Qrcode } from 'html5-qrcode';
import {
  consultarValorSefazPorQr,
  decodificarQrCodeFiscal,
  type DadosQrCodeFiscal,
} from '../services/qrFiscalParser';
import { lerQrCodeDeArquivoImagem } from '../services/localOcrService';
import { analisarDocumentoTransporte } from '../services/geminiService';

const { Text } = Typography;

interface Props {
  open: boolean;
  onClose: () => void;
  onDecoded: (dados: DadosQrCodeFiscal) => void;
  /** Se true, exige que o valor seja informado caso o QR Code (ex: BP-e / NFC-e v2) não traga o valor */
  exigirValor?: boolean;
}

const READER_ELEMENT_ID = 'semec-qr-reader-region';

async function capturarFrameCameraComoFile(): Promise<File | null> {
  try {
    const container = document.getElementById(READER_ELEMENT_ID);
    const video = container?.querySelector('video');
    if (!video || !video.videoWidth || !video.videoHeight) return null;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    );
    if (!blob) return null;
    return new File([blob], `cupom-camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
  } catch {
    return null;
  }
}

export const QrCodeScannerModal: React.FC<Props> = ({ open, onClose, onDecoded, exigirValor = true }) => {
  const [abaAtiva, setAbaAtiva] = useState<'camera' | 'imagem'>('camera');
  const [cameraErro, setCameraErro] = useState<string | null>(null);
  const [cameraAtiva, setCameraAtiva] = useState(false);
  const [dadosLidos, setDadosLidos] = useState<DadosQrCodeFiscal | null>(null);
  const [valorInformado, setValorInformado] = useState<number | null>(null);
  const [buscandoValor, setBuscandoValor] = useState(false);
  const [lendoFotoValor, setLendoFotoValor] = useState(false);
  const [fotoCapturada, setFotoCapturada] = useState<File | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const leitorSessaoRef = useRef(0);

  const pararCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // ignora erro ao limpar instância já parada
      }
      scannerRef.current = null;
    }
    setCameraAtiva(false);
  };

  const enriquecerDadosComValor = async (
    parsedInicial: DadosQrCodeFiscal,
    frameFile: File | null,
    sessaoId: number
  ) => {
    setDadosLidos(parsedInicial);
    setValorInformado(parsedInicial.valorTotal ?? null);

    if (parsedInicial.valorTotal && parsedInicial.valorTotal > 0) {
      return;
    }

    setBuscandoValor(true);
    try {
      let valorEncontrado: number | undefined;
      let dataEncontrada = parsedInicial.dataEmissao;
      let empresaEncontrada = parsedInicial.empresaEmissora;
      let origemEncontrado: DadosQrCodeFiscal['origemValor'] = undefined;

      // 1) Tenta consulta pública direta na SEFAZ (Edge Function) se houver URL oficial
      const sefazRes = await consultarValorSefazPorQr(parsedInicial.urlVerificacao);
      if (leitorSessaoRef.current !== sessaoId) return;

      if (sefazRes) {
        if (sefazRes.valorTotal && sefazRes.valorTotal > 0) {
          valorEncontrado = sefazRes.valorTotal;
          origemEncontrado = 'SEFAZ';
        }
        if (!dataEncontrada && sefazRes.dataEmissao) {
          dataEncontrada = sefazRes.dataEmissao;
        }
        if (!empresaEncontrada && sefazRes.empresaEmissora) {
          empresaEncontrada = sefazRes.empresaEmissora;
        }
      }

      // 2) Se ainda não achou o valor, analisa o quadro da câmera / foto do cupom via OCR/Gemini
      if (!valorEncontrado && frameFile) {
        const extraOcr = await analisarDocumentoTransporte(frameFile, 'CUPOM_FISCAL');
        if (leitorSessaoRef.current !== sessaoId) return;

        if (extraOcr.valor_total && extraOcr.valor_total > 0) {
          valorEncontrado = extraOcr.valor_total;
          origemEncontrado = 'OCR';
        }
        if (!dataEncontrada && extraOcr.data_emissao) {
          dataEncontrada = extraOcr.data_emissao;
        }
        if (!empresaEncontrada && extraOcr.empresa_emissora) {
          empresaEncontrada = extraOcr.empresa_emissora;
        }
      }

      if (leitorSessaoRef.current !== sessaoId) return;

      if (valorEncontrado || dataEncontrada !== parsedInicial.dataEmissao || empresaEncontrada) {
        setDadosLidos((prev) =>
          prev
            ? {
                ...prev,
                valorTotal: valorEncontrado ?? prev.valorTotal,
                origemValor: origemEncontrado ?? prev.origemValor,
                dataEmissao: dataEncontrada || prev.dataEmissao,
                empresaEmissora: empresaEncontrada || prev.empresaEmissora,
              }
            : prev
        );
        if (valorEncontrado) {
          setValorInformado(valorEncontrado);
          message.success(`Valor R$ ${valorEncontrado.toFixed(2)} puxado automaticamente!`);
        }
      }
    } catch {
      // Fallback silencioso para digitação ou foto inteira do cupom
    } finally {
      if (leitorSessaoRef.current === sessaoId) {
        setBuscandoValor(false);
      }
    }
  };

  const iniciarCamera = async () => {
    setCameraErro(null);
    await pararCamera();

    // Pequeno atraso para garantir que o DOM do Modal montou o elemento
    setTimeout(async () => {
      const el = document.getElementById(READER_ELEMENT_ID);
      if (!el) return;

      try {
        const html5QrCode = new Html5Qrcode(READER_ELEMENT_ID);
        scannerRef.current = html5QrCode;
        await html5QrCode.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decodedText) => {
            const parsed = decodificarQrCodeFiscal(decodedText);
            if (parsed) {
              const sessaoId = ++leitorSessaoRef.current;
              void (async () => {
                const frameFile = await capturarFrameCameraComoFile();
                await pararCamera();
                setFotoCapturada(frameFile);
                message.success(`QR Code ${parsed.modelo} lido com sucesso!`);
                await enriquecerDadosComValor(
                  { ...parsed, fotoFile: frameFile || undefined },
                  frameFile,
                  sessaoId
                );
              })();
            } else {
              message.warning('QR Code lido, mas não contém uma chave fiscal de 44 dígitos.');
            }
          },
          () => {
            // frame sem QR Code — comportamento normal
          }
        );
        setCameraAtiva(true);
      } catch {
        setCameraErro(
          'Não foi possível acessar a câmera (verifique a permissão do navegador ou use a aba "Ler de uma Foto").'
        );
      }
    }, 200);
  };

  useEffect(() => {
    if (open && abaAtiva === 'camera' && !dadosLidos) {
      void iniciarCamera();
    } else {
      void pararCamera();
    }
    return () => {
      void pararCamera();
    };
  }, [open, abaAtiva, dadosLidos]);

  const handleLerImagem = async (file: File) => {
    await pararCamera();
    message.loading({ content: 'Lendo QR Code e dados fiscais da imagem...', key: 'qr-img-msg' });

    try {
      const parsed = await lerQrCodeDeArquivoImagem(file);
      if (!parsed) {
        message.error({
          content: 'Não foi possível localizar um QR Code fiscal nítido nesta imagem.',
          key: 'qr-img-msg',
        });
        return false;
      }

      const sessaoId = ++leitorSessaoRef.current;
      setFotoCapturada(file);
      message.success({
        content: `QR Code ${parsed.modelo} (${parsed.numeroDocumento}) extraído com sucesso!`,
        key: 'qr-img-msg',
      });
      await enriquecerDadosComValor({ ...parsed, fotoFile: file }, file, sessaoId);
    } catch {
      message.error({
        content: 'Erro ao processar a imagem enviada.',
        key: 'qr-img-msg',
      });
    }
    return false;
  };

  const handleLerValorDeFoto = async (file: File) => {
    setLendoFotoValor(true);
    message.loading({ content: 'Lendo valor total na foto do cupom...', key: 'qr-val-ocr' });
    try {
      const extra = await analisarDocumentoTransporte(file, 'CUPOM_FISCAL');
      setFotoCapturada(file);
      if (extra.valor_total && extra.valor_total > 0) {
        setValorInformado(extra.valor_total);
        setDadosLidos((prev) =>
          prev
            ? {
                ...prev,
                valorTotal: extra.valor_total,
                origemValor: 'OCR',
                dataEmissao: extra.data_emissao || prev.dataEmissao,
                empresaEmissora: extra.empresa_emissora || prev.empresaEmissora,
                fotoFile: file,
              }
            : prev
        );
        message.success({
          content: `Valor R$ ${extra.valor_total.toFixed(2)} preenchido pela foto do cupom!`,
          key: 'qr-val-ocr',
        });
      } else {
        message.warning({
          content: 'Não foi possível localizar o valor total na foto. Confira ou digite no campo abaixo.',
          key: 'qr-val-ocr',
        });
      }
    } catch {
      message.error({ content: 'Erro ao ler a foto do cupom.', key: 'qr-val-ocr' });
    } finally {
      setLendoFotoValor(false);
    }
    return false;
  };

  const handleConfirmar = () => {
    if (!dadosLidos) return;
    if (exigirValor && (!valorInformado || valorInformado <= 0)) {
      message.warning('Informe o valor total do cupom/bilhete em Reais.');
      return;
    }

    onDecoded({
      ...dadosLidos,
      valorTotal: valorInformado ?? dadosLidos.valorTotal,
      origemValor: dadosLidos.origemValor ?? (valorInformado ? 'MANUAL' : undefined),
      fotoFile: fotoCapturada ?? dadosLidos.fotoFile,
    });
    handleFechar();
  };

  const handleFechar = () => {
    leitorSessaoRef.current += 1;
    void pararCamera();
    setDadosLidos(null);
    setValorInformado(null);
    setBuscandoValor(false);
    setLendoFotoValor(false);
    setFotoCapturada(null);
    setCameraErro(null);
    onClose();
  };

  return (
    <Modal
      title={
        <Space>
          <QrcodeOutlined style={{ color: '#1B5E3A' }} />
          <span style={{ fontFamily: "'Merriweather', serif", fontWeight: 700 }}>
            Leitor de QR Code Fiscal (NF-e / NFC-e / SAT / BP-e)
          </span>
        </Space>
      }
      open={open}
      onCancel={handleFechar}
      footer={
        dadosLidos ? (
          <Space>
            <Button
              onClick={() => {
                leitorSessaoRef.current += 1;
                setDadosLidos(null);
                setValorInformado(null);
                setBuscandoValor(false);
                setFotoCapturada(null);
              }}
            >
              Ler Outro
            </Button>
            <Button
              type="primary"
              icon={<CheckCircleOutlined />}
              disabled={buscandoValor || lendoFotoValor}
              loading={buscandoValor}
              style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
              onClick={handleConfirmar}
            >
              Usar Dados Lidos
            </Button>
          </Space>
        ) : (
          <Button onClick={handleFechar}>Fechar</Button>
        )
      }
      width={520}
      destroyOnClose
    >
      {dadosLidos ? (
        <div>
          <Alert
            type="success"
            showIcon
            message={`Documento ${dadosLidos.modelo} decodificado!`}
            description="Os dados abaixo foram extraídos diretamente da chave de acesso de 44 dígitos do QR Code."
            style={{ marginBottom: 16, borderRadius: 6 }}
          />

          <div
            style={{
              background: '#F9F7F2',
              border: '1px solid #E6E0D4',
              borderRadius: 6,
              padding: 14,
              marginBottom: 16,
              fontSize: 13,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div>
              <Text type="secondary">Tipo / Número:</Text>{' '}
              <strong>{dadosLidos.numeroDocumento}</strong>{' '}
              <Tag color="green">Série {dadosLidos.serie}</Tag>
            </div>
            <div>
              <Text type="secondary">CNPJ Emissor:</Text>{' '}
              <strong>{dadosLidos.cnpjEmissor}</strong>
              {dadosLidos.empresaEmissora ? ` (${dadosLidos.empresaEmissora})` : ''}
            </div>
            <div>
              <Text type="secondary">Competência / Emissão:</Text>{' '}
              <strong>{dadosLidos.dataEmissao || dadosLidos.anoMes}</strong>
            </div>
            <div>
              <Text type="secondary">Chave de Acesso (44 dígitos):</Text>
              <div style={{ fontFamily: 'monospace', fontSize: 11, wordBreak: 'break-all', marginTop: 2 }}>
                {dadosLidos.chaveAcesso}
              </div>
            </div>
          </div>

          {exigirValor && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text strong>Valor Total do Documento (R$):</Text>
                {buscandoValor ? (
                  <Space size={6}>
                    <Spin indicator={<LoadingOutlined spin />} size="small" />
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      Buscando valor da nota automaticamente...
                    </Text>
                  </Space>
                ) : valorInformado && dadosLidos.origemValor === 'QR_CODE' ? (
                  <Tag color="success" style={{ margin: 0 }}>
                    Lido do QR Code
                  </Tag>
                ) : valorInformado && dadosLidos.origemValor === 'SEFAZ' ? (
                  <Tag color="success" style={{ margin: 0 }}>
                    Puxado da SEFAZ
                  </Tag>
                ) : valorInformado && dadosLidos.origemValor === 'OCR' ? (
                  <Tag color="success" style={{ margin: 0 }}>
                    Lido automaticamente do cupom
                  </Tag>
                ) : null}
              </div>

              <InputNumber
                value={valorInformado}
                onChange={(v) => setValorInformado(v)}
                prefix="R$"
                min={0.01}
                step={0.5}
                precision={2}
                size="large"
                style={{ width: '100%', marginTop: 6 }}
                placeholder="Ex: 9,40"
              />

              {!buscandoValor && (!valorInformado || valorInformado <= 0) && (
                <div
                  style={{
                    marginTop: 10,
                    padding: '10px 12px',
                    background: '#FFFDF8',
                    border: '1px solid #E5DFD0',
                    borderRadius: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Este QR Code ({dadosLidos.modelo}) traz apenas a chave e o link oficial da SEFAZ. Você pode tirar uma foto do cupom inteiro para ler o valor automaticamente ou conferir na SEFAZ:
                  </Text>
                  <Space wrap size={8}>
                    <Upload
                      beforeUpload={handleLerValorDeFoto}
                      showUploadList={false}
                      accept="image/*,.pdf,application/pdf"
                    >
                      <Button size="small" icon={<CameraOutlined />} loading={lendoFotoValor}>
                        Fotografar cupom inteiro (ler valor)
                      </Button>
                    </Upload>
                    <Button
                      size="small"
                      icon={<ExportOutlined />}
                      href={dadosLidos.urlVerificacao}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir na SEFAZ
                    </Button>
                  </Space>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <Tabs
          activeKey={abaAtiva}
          onChange={(k) => setAbaAtiva(k as 'camera' | 'imagem')}
          items={[
            {
              key: 'camera',
              label: (
                <span>
                  <CameraOutlined /> Usar Câmera
                </span>
              ),
              children: (
                <div>
                  {cameraErro ? (
                    <Alert type="warning" showIcon message={cameraErro} style={{ marginBottom: 12 }} />
                  ) : (
                    <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 10 }}>
                      Aponte a câmera enquadrando o cupom fiscal/bilhete e o QR Code para capturar chave e valor juntos.
                    </Text>
                  )}
                  <div
                    id={READER_ELEMENT_ID}
                    style={{
                      width: '100%',
                      minHeight: 260,
                      background: '#111',
                      borderRadius: 6,
                      overflow: 'hidden',
                    }}
                  />
                  {!cameraAtiva && !cameraErro && (
                    <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 8, textAlign: 'center' }}>
                      Iniciando câmera...
                    </Text>
                  )}
                </div>
              ),
            },
            {
              key: 'imagem',
              label: (
                <span>
                  <PictureOutlined /> Ler de uma Foto
                </span>
              ),
              children: (
                <div style={{ padding: '12px 0' }}>
                  <Upload.Dragger
                    beforeUpload={handleLerImagem}
                    showUploadList={false}
                    accept="image/*,.pdf,application/pdf"
                    style={{ padding: 24, background: '#F9F7F2', borderColor: '#E6E0D4', borderRadius: 6 }}
                  >
                    <p className="ant-upload-drag-icon">
                      <QrcodeOutlined style={{ color: '#1B5E3A', fontSize: 40 }} />
                    </p>
                    <p className="ant-upload-text" style={{ fontWeight: 600 }}>
                      Clique ou arraste a foto do Cupom / BP-e / Nota Fiscal
                    </p>
                    <p className="ant-upload-hint" style={{ fontSize: 12 }}>
                      Extrai Chave de 44 dígitos, CNPJ, Número e Valor automaticamente do QR Code e da foto do cupom.
                    </p>
                  </Upload.Dragger>
                </div>
              ),
            },
          ]}
        />
      )}
    </Modal>
  );
};
