import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Card, Button, Alert, Space, Typography, Tag, Spin, Progress, Modal, message } from 'antd';
import {
  CameraOutlined,
  CheckCircleOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
  InfoCircleOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
  ZoomInOutlined,
  AimOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  analisarFrameAoVivo,
  capturarFotoFrontalLimpa,
  carregarMotorFacial,
  isMotorFacialCarregado,
  validarEAssinarComRosto,
  type AnaliseFrameAoVivo,
  type DesafioProvaVida,
  type FrameFrontalCandidato,
  type ResultadoAssinaturaFacial,
} from '../services/faceAuthService';
import { ConteudoOrientacoesFaciais } from './ModalOrientacoesFaciais';

const { Text } = Typography;

interface Props {
  cpfAluno: string;
  nomeAluno: string;
  habilitado: boolean;
  fotoReferenciaBase64?: string;
  exigirComparacaoCadastro?: boolean;
  assinaturaAtual?: ResultadoAssinaturaFacial;
  onAssinado: (resultado: ResultadoAssinaturaFacial | undefined) => void;
  modo?: 'CADASTRO' | 'ASSINATURA';
  tituloCustomizado?: string;
  descricaoCustomizada?: string;
  renderTrigger?: (abrirReconhecimento: () => void) => React.ReactNode;
}

interface ConfigDesafio {
  chave: DesafioProvaVida;
  rotuloCurto: string;
  instrucao: string;
  subinstrucao: string;
  holdMs: number;
}

const DESAFIOS_META: Record<DesafioProvaVida, ConfigDesafio> = {
  CENTRALIZAR: {
    chave: 'CENTRALIZAR',
    rotuloCurto: 'Frente',
    instrucao: 'Olhe para frente e centralize o rosto',
    subinstrucao: 'Mantenha o rosto dentro do contorno oval em local iluminado',
    holdMs: 550,
  },
  ESQUERDA: {
    chave: 'ESQUERDA',
    rotuloCurto: 'Esquerda',
    instrucao: 'Vire o rosto para a ESQUERDA',
    subinstrucao: 'Gire suavemente a cabeça para o seu lado esquerdo',
    holdMs: 320,
  },
  DIREITA: {
    chave: 'DIREITA',
    rotuloCurto: 'Direita',
    instrucao: 'Vire o rosto para a DIREITA',
    subinstrucao: 'Gire suavemente a cabeça para o seu lado direito',
    holdMs: 320,
  },
  CIMA: {
    chave: 'CIMA',
    rotuloCurto: 'Cima',
    instrucao: 'Olhe levemente para CIMA',
    subinstrucao: 'Erga o queixo devagar olhando para cima',
    holdMs: 320,
  },
  BAIXO: {
    chave: 'BAIXO',
    rotuloCurto: 'Baixo',
    instrucao: 'Olhe levemente para BAIXO',
    subinstrucao: 'Abaixe o queixo devagar sem sair do oval',
    holdMs: 320,
  },
  APROXIMAR: {
    chave: 'APROXIMAR',
    rotuloCurto: 'Aproximar',
    instrucao: 'APROXIME o rosto da câmera',
    subinstrucao: 'Chegue um pouco mais perto até preencher melhor o oval',
    holdMs: 360,
  },
  CAPTURA_FINAL: {
    chave: 'CAPTURA_FINAL',
    rotuloCurto: 'Confirmar',
    instrucao: 'Olhe para frente e fique parado',
    subinstrucao: 'Capturando frames de alta nitidez para validação biométrica...',
    holdMs: 450,
  },
};

function montarSequenciaDesafios(modo: 'CADASTRO' | 'ASSINATURA'): DesafioProvaVida[] {
  if (modo === 'CADASTRO') {
    return ['CENTRALIZAR', 'ESQUERDA', 'DIREITA', 'CIMA', 'BAIXO', 'APROXIMAR', 'CAPTURA_FINAL'];
  }
  const horizontal: DesafioProvaVida = Math.random() < 0.5 ? 'ESQUERDA' : 'DIREITA';
  const vertical: DesafioProvaVida = Math.random() < 0.5 ? 'CIMA' : 'BAIXO';
  return ['CENTRALIZAR', horizontal, vertical, 'APROXIMAR', 'CAPTURA_FINAL'];
}

function iconeDesafio(chave: DesafioProvaVida) {
  switch (chave) {
    case 'ESQUERDA':
      return <ArrowLeftOutlined />;
    case 'DIREITA':
      return <ArrowRightOutlined />;
    case 'CIMA':
      return <ArrowUpOutlined />;
    case 'BAIXO':
      return <ArrowDownOutlined />;
    case 'APROXIMAR':
      return <ZoomInOutlined />;
    case 'CAPTURA_FINAL':
      return <CheckCircleOutlined />;
    default:
      return <AimOutlined />;
  }
}

export const AssinaturaFacialBox: React.FC<Props> = ({
  cpfAluno,
  nomeAluno,
  habilitado,
  fotoReferenciaBase64,
  exigirComparacaoCadastro = false,
  assinaturaAtual,
  onAssinado,
  modo,
  tituloCustomizado,
  descricaoCustomizada,
  renderTrigger,
}) => {
  const modoEfetivo: 'CADASTRO' | 'ASSINATURA' =
    modo || (fotoReferenciaBase64 ? 'ASSINATURA' : 'CADASTRO');
  const maskId = useId();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasAuxRef = useRef<HTMLCanvasElement | null>(null);
  const timerLoopRef = useRef<number | null>(null);
  const loopAtivoRef = useRef(false);
  const sessaoIdRef = useRef(0);
  const finalizandoRef = useRef(false);

  const desafiosRef = useRef<DesafioProvaVida[]>(montarSequenciaDesafios(modoEfetivo));
  const indiceDesafioRef = useRef(0);
  const holdMsAcumuladoRef = useRef(0);
  const ultimoFrameTsRef = useRef(0);
  const inicioEtapaTsRef = useRef(0);
  const baselineRef = useRef<{ yaw: number; pitch: number; widthRatio: number } | null>(null);
  const historicoSuaveRef = useRef<Array<{ yaw: number; pitch: number; widthRatio: number }>>([]);
  const frameInicialRef = useRef<FrameFrontalCandidato | null>(null);
  const framesFinaisRef = useRef<FrameFrontalCandidato[]>([]);
  const ultimoFrameFinalTsRef = useRef(0);

  const [modalAberto, setModalAberto] = useState(false);
  const [etapaModal, setEtapaModal] = useState<'ORIENTACOES' | 'CAMERA'>('ORIENTACOES');
  const [motorPronto, setMotorPronto] = useState<boolean>(() => isMotorFacialCarregado());
  const [carregandoMotor, setCarregandoMotor] = useState(false);
  const [erroMotor, setErroMotor] = useState<string | null>(null);

  const [cameraAberta, setCameraAberta] = useState(false);
  const [processando, setProcessando] = useState(false);
  const [erroCamera, setErroCamera] = useState<string | null>(null);
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);

  const [desafiosUi, setDesafiosUi] = useState<DesafioProvaVida[]>(() =>
    montarSequenciaDesafios(modoEfetivo)
  );
  const [indiceDesafioUi, setIndiceDesafioUi] = useState(0);
  const [progressoHoldUi, setProgressoHoldUi] = useState(0);
  const [noAlvoUi, setNoAlvoUi] = useState(false);
  const [avisoAoVivo, setAvisoAoVivo] = useState<string | null>(null);
  const [dicaDirecaoUi, setDicaDirecaoUi] = useState<string | null>(null);

  const limparTimerLoop = useCallback(() => {
    loopAtivoRef.current = false;
    if (timerLoopRef.current !== null) {
      window.clearTimeout(timerLoopRef.current);
      timerLoopRef.current = null;
    }
  }, []);

  const pararCameraEFecharModal = useCallback(() => {
    sessaoIdRef.current += 1;
    limparTimerLoop();
    finalizandoRef.current = false;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraAberta(false);
    setProcessando(false);
    setModalAberto(false);
    setEtapaModal('ORIENTACOES');
  }, [limparTimerLoop]);

  useEffect(() => {
    return () => {
      sessaoIdRef.current += 1;
      loopAtivoRef.current = false;
      if (timerLoopRef.current !== null) {
        window.clearTimeout(timerLoopRef.current);
        timerLoopRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const prepararMotorEmSegundoPlano = useCallback(async () => {
    if (isMotorFacialCarregado()) {
      setMotorPronto(true);
      setErroMotor(null);
      return;
    }
    setCarregandoMotor(true);
    setErroMotor(null);
    try {
      await carregarMotorFacial();
      setMotorPronto(true);
    } catch (err: unknown) {
      setErroMotor(
        err instanceof Error
          ? err.message
          : 'Não foi possível preparar o leitor facial neste navegador.'
      );
    } finally {
      setCarregandoMotor(false);
    }
  }, []);

  const resetarSequenciaProvaVida = useCallback(() => {
    const novaSeq = montarSequenciaDesafios(modoEfetivo);
    desafiosRef.current = novaSeq;
    indiceDesafioRef.current = 0;
    holdMsAcumuladoRef.current = 0;
    ultimoFrameTsRef.current = performance.now();
    inicioEtapaTsRef.current = performance.now();
    baselineRef.current = null;
    historicoSuaveRef.current = [];
    frameInicialRef.current = null;
    framesFinaisRef.current = [];
    ultimoFrameFinalTsRef.current = 0;
    finalizandoRef.current = false;

    setDesafiosUi(novaSeq);
    setIndiceDesafioUi(0);
    setProgressoHoldUi(0);
    setNoAlvoUi(false);
    setAvisoAoVivo(null);
    setDicaDirecaoUi(null);
    setErroValidacao(null);
  }, [modoEfetivo]);

  const finalizarValidacaoFacial = useCallback(
    async (sessaoId: number) => {
      if (finalizandoRef.current) return;
      finalizandoRef.current = true;
      limparTimerLoop();
      setProcessando(true);
      setErroValidacao(null);

      try {
        const candidatosFinais = framesFinaisRef.current;
        if (candidatosFinais.length === 0) {
          throw new Error('Não foi possível capturar um frame frontal nítido. Tente novamente.');
        }

        const melhorFinal = candidatosFinais.reduce((melhor, atual) => {
          const notaMelhor = melhor.sharpness * melhor.score;
          const notaAtual = atual.sharpness * atual.score;
          return notaAtual > notaMelhor ? atual : melhor;
        });

        const todosFrames = frameInicialRef.current
          ? [frameInicialRef.current, ...candidatosFinais]
          : candidatosFinais;

        const scoresReal = todosFrames
          .map((f) => f.realScore)
          .filter((v): v is number => typeof v === 'number');
        const mediaReal =
          scoresReal.length > 0
            ? Number((scoresReal.reduce((a, b) => a + b, 0) / scoresReal.length).toFixed(2))
            : undefined;

        const resultado = await validarEAssinarComRosto(
          melhorFinal.fotoBase64,
          cpfAluno,
          nomeAluno,
          fotoReferenciaBase64,
          {
            framesFrontais: todosFrames,
            provaVidaValidada: true,
            desafiosConcluidos: desafiosRef.current,
            scoreProvaVida: mediaReal,
          }
        );

        if (sessaoId !== sessaoIdRef.current) return;
        pararCameraEFecharModal();
        onAssinado(resultado);
        message.success(
          modoEfetivo === 'CADASTRO'
            ? 'Reconhecimento facial e prova de vida concluídos! Esta foto será salva no seu perfil.'
            : 'Assinatura digital por reconhecimento facial validada com sucesso!'
        );
      } catch (err: unknown) {
        if (sessaoId !== sessaoIdRef.current) return;
        finalizandoRef.current = false;
        setProcessando(false);
        setErroValidacao(
          err instanceof Error
            ? err.message
            : 'Não foi possível validar sua biometria facial. Tente novamente.'
        );
      }
    },
    [
      cpfAluno,
      fotoReferenciaBase64,
      limparTimerLoop,
      modoEfetivo,
      nomeAluno,
      onAssinado,
      pararCameraEFecharModal,
    ]
  );

  const processarEtapaFrame = useCallback(
    (analise: AnaliseFrameAoVivo, video: HTMLVideoElement, sessaoId: number) => {
      const agora = performance.now();
      const dt = Math.min(250, Math.max(40, agora - (ultimoFrameTsRef.current || agora)));
      ultimoFrameTsRef.current = agora;

      const desafioAtual = desafiosRef.current[indiceDesafioRef.current];
      const meta = DESAFIOS_META[desafioAtual];

      if (!analise.faceDetected || analise.facesCount !== 1) {
        holdMsAcumuladoRef.current = Math.max(0, holdMsAcumuladoRef.current - dt * 0.6);
        setNoAlvoUi(false);
        setProgressoHoldUi(Math.round((holdMsAcumuladoRef.current / meta.holdMs) * 100));
        setAvisoAoVivo(analise.avisoQualidade);
        setDicaDirecaoUi(null);
        return;
      }

      const hist = historicoSuaveRef.current;
      hist.push({
        yaw: analise.yawDeg,
        pitch: analise.pitchDeg,
        widthRatio: analise.faceWidthRatio,
      });
      if (hist.length > 3) hist.shift();

      const yawSuave = hist.reduce((s, item) => s + item.yaw, 0) / hist.length;
      const pitchSuave = hist.reduce((s, item) => s + item.pitch, 0) / hist.length;
      const widthSuave = hist.reduce((s, item) => s + item.widthRatio, 0) / hist.length;

      const base = baselineRef.current || { yaw: 0, pitch: 0, widthRatio: widthSuave };
      const deltaYaw = yawSuave - base.yaw;
      const deltaPitch = pitchSuave - base.pitch;

      let atingiuAlvo = false;
      let dicaDirecao: string | null = null;
      let avisoEfetivo: string | null = analise.avisoQualidade;

      if (desafioAtual === 'CENTRALIZAR') {
        atingiuAlvo =
          analise.isCentered &&
          analise.isFrontal &&
          !analise.oculosEscurosDetectados &&
          analise.brightness >= 40 &&
          analise.brightness <= 238 &&
          analise.confidence >= 0.56 &&
          analise.embedding !== null;

        if (!analise.isFrontal && !avisoEfetivo) {
          dicaDirecao = 'Deixe o rosto reto, olhando diretamente para a câmera.';
        }
      } else if (desafioAtual === 'ESQUERDA') {
        atingiuAlvo = deltaYaw <= -13;
        if (!atingiuAlvo && deltaYaw >= 10) {
          dicaDirecao = 'Você virou para o outro lado — vire suavemente para a sua ESQUERDA.';
        }
        if (avisoEfetivo?.includes('Centralize')) avisoEfetivo = null;
      } else if (desafioAtual === 'DIREITA') {
        atingiuAlvo = deltaYaw >= 13;
        if (!atingiuAlvo && deltaYaw <= -10) {
          dicaDirecao = 'Você virou para o outro lado — vire suavemente para a sua DIREITA.';
        }
        if (avisoEfetivo?.includes('Centralize')) avisoEfetivo = null;
      } else if (desafioAtual === 'CIMA') {
        atingiuAlvo = deltaPitch <= -8.5;
        if (!atingiuAlvo && deltaPitch >= 8) {
          dicaDirecao = 'Você olhou para baixo — erga o queixo olhando para CIMA.';
        }
        if (avisoEfetivo?.includes('Centralize')) avisoEfetivo = null;
      } else if (desafioAtual === 'BAIXO') {
        atingiuAlvo = deltaPitch >= 8.5;
        if (!atingiuAlvo && deltaPitch <= -8) {
          dicaDirecao = 'Você olhou para cima — abaixe o queixo olhando para BAIXO.';
        }
        if (avisoEfetivo?.includes('Centralize')) avisoEfetivo = null;
      } else if (desafioAtual === 'APROXIMAR') {
        const alvoLargura =
          base.widthRatio >= 0.44
            ? Math.min(0.62, base.widthRatio * 1.06)
            : Math.min(0.52, Math.max(base.widthRatio * 1.15, 0.3));
        atingiuAlvo = widthSuave >= alvoLargura && analise.confidence >= 0.52;
        if (!atingiuAlvo && widthSuave < alvoLargura) {
          dicaDirecao = 'Chegue um pouco mais perto da câmera.';
        }
        if (avisoEfetivo?.includes('Centralize')) avisoEfetivo = null;
      } else if (desafioAtual === 'CAPTURA_FINAL') {
        const frontalCaptura =
          Math.abs(yawSuave) <= 14 &&
          Math.abs(pitchSuave) <= 14 &&
          Math.abs(analise.rollDeg) <= 16;

        atingiuAlvo =
          analise.isCentered &&
          frontalCaptura &&
          !analise.oculosEscurosDetectados &&
          analise.brightness >= 38 &&
          analise.brightness <= 240 &&
          analise.confidence >= 0.56 &&
          analise.sharpness >= 10 &&
          analise.embedding !== null;

        if (!frontalCaptura && !avisoEfetivo) {
          dicaDirecao = 'Volte a olhar reto para a câmera e permaneça imóvel.';
        }

        if (atingiuAlvo && analise.embedding && agora - ultimoFrameFinalTsRef.current >= 130) {
          ultimoFrameFinalTsRef.current = agora;
          const fotoBase64 = capturarFotoFrontalLimpa(video);
          framesFinaisRef.current.push({
            fotoBase64,
            embedding: analise.embedding,
            sharpness: analise.sharpness,
            score: analise.confidence,
            brightness: analise.brightness,
            realScore: analise.realScore,
            liveScore: analise.liveScore,
          });
        }
      }

      if (!dicaDirecao && agora - inicioEtapaTsRef.current > 12000 && !atingiuAlvo) {
        dicaDirecao = `Dica: ${meta.subinstrucao}`;
      }

      if (atingiuAlvo) {
        holdMsAcumuladoRef.current = Math.min(meta.holdMs, holdMsAcumuladoRef.current + dt);
      } else {
        holdMsAcumuladoRef.current = Math.max(0, holdMsAcumuladoRef.current - dt * 0.45);
      }

      const pct = Math.min(100, Math.round((holdMsAcumuladoRef.current / meta.holdMs) * 100));
      setNoAlvoUi(atingiuAlvo);
      setProgressoHoldUi(pct);
      setAvisoAoVivo(avisoEfetivo);
      setDicaDirecaoUi(dicaDirecao);

      const completouEtapa =
        desafioAtual === 'CAPTURA_FINAL'
          ? holdMsAcumuladoRef.current >= meta.holdMs && framesFinaisRef.current.length >= 3
          : holdMsAcumuladoRef.current >= meta.holdMs;

      if (!completouEtapa) return;

      if (desafioAtual === 'CENTRALIZAR') {
        baselineRef.current = {
          yaw: yawSuave,
          pitch: pitchSuave,
          widthRatio: widthSuave,
        };
        if (analise.embedding) {
          frameInicialRef.current = {
            fotoBase64: capturarFotoFrontalLimpa(video),
            embedding: analise.embedding,
            sharpness: analise.sharpness,
            score: analise.confidence,
            brightness: analise.brightness,
            realScore: analise.realScore,
            liveScore: analise.liveScore,
          };
        }
      }

      const proximoIndice = indiceDesafioRef.current + 1;
      if (proximoIndice < desafiosRef.current.length) {
        indiceDesafioRef.current = proximoIndice;
        holdMsAcumuladoRef.current = 0;
        inicioEtapaTsRef.current = performance.now();
        setIndiceDesafioUi(proximoIndice);
        setProgressoHoldUi(0);
        setNoAlvoUi(false);
        setDicaDirecaoUi(null);
      } else {
        void finalizarValidacaoFacial(sessaoId);
      }
    },
    [finalizarValidacaoFacial]
  );

  const iniciarLoopDeteccao = useCallback(
    (sessaoId: number) => {
      limparTimerLoop();
      loopAtivoRef.current = true;

      if (!canvasAuxRef.current) {
        canvasAuxRef.current = document.createElement('canvas');
      }

      const executarTick = async () => {
        if (!loopAtivoRef.current || sessaoId !== sessaoIdRef.current) return;

        const video = videoRef.current;
        if (video && video.readyState >= 2 && video.videoWidth > 0 && !finalizandoRef.current) {
          try {
            const analise = await analisarFrameAoVivo(video, canvasAuxRef.current!);
            if (!loopAtivoRef.current || sessaoId !== sessaoIdRef.current) return;
            processarEtapaFrame(analise, video, sessaoId);
          } catch (err) {
            console.warn('[AssinaturaFacialBox] Erro pontual na análise do frame:', err);
          }
        }

        if (loopAtivoRef.current && sessaoId === sessaoIdRef.current && !finalizandoRef.current) {
          timerLoopRef.current = window.setTimeout(() => {
            void executarTick();
          }, 95);
        }
      };

      timerLoopRef.current = window.setTimeout(() => {
        void executarTick();
      }, 200);
    },
    [limparTimerLoop, processarEtapaFrame]
  );

  const solicitarInicioReconhecimento = useCallback(() => {
    if (!habilitado) {
      message.warning(
        'Primeiro conclua os requisitos anteriores para liberar o reconhecimento facial.'
      );
      return;
    }
    if (exigirComparacaoCadastro && !fotoReferenciaBase64) {
      message.warning(
        'Cadastre sua foto em "Meu Perfil" no topo da tela antes de realizar a assinatura facial.'
      );
      return;
    }
    setErroCamera(null);
    setErroValidacao(null);
    setEtapaModal('ORIENTACOES');
    setModalAberto(true);
    void prepararMotorEmSegundoPlano();
  }, [exigirComparacaoCadastro, fotoReferenciaBase64, habilitado, prepararMotorEmSegundoPlano]);

  const confirmarEIniciarCamera = async () => {
    if (cameraAberta && streamRef.current) {
      setEtapaModal('CAMERA');
      return;
    }

    setErroCamera(null);
    setEtapaModal('CAMERA');
    setProcessando(true);

    try {
      await carregarMotorFacial();
      setMotorPronto(true);
    } catch (err: unknown) {
      setProcessando(false);
      setErroCamera(
        err instanceof Error
          ? err.message
          : 'Não foi possível inicializar o leitor de reconhecimento facial.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      const novaSessaoId = sessaoIdRef.current + 1;
      sessaoIdRef.current = novaSessaoId;
      streamRef.current = stream;
      resetarSequenciaProvaVida();
      setCameraAberta(true);
      setProcessando(false);

      window.setTimeout(() => {
        if (sessaoIdRef.current !== novaSessaoId) return;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().then(() => {
            if (sessaoIdRef.current === novaSessaoId) {
              iniciarLoopDeteccao(novaSessaoId);
            }
          });
        }
      }, 100);
    } catch {
      setProcessando(false);
      setErroCamera(
        'Não foi possível acessar a câmera frontal. Verifique a permissão de câmera no navegador e feche outros apps que estejam usando a webcam.'
      );
    }
  };

  const tentarNovamenteNaCamera = () => {
    if (!cameraAberta) {
      void confirmarEIniciarCamera();
      return;
    }
    resetarSequenciaProvaVida();
    iniciarLoopDeteccao(sessaoIdRef.current);
  };

  const desafioAtivo = desafiosUi[indiceDesafioUi] || 'CENTRALIZAR';
  const metaAtiva = DESAFIOS_META[desafioAtivo];
  const percentualGeral = Math.round(
    ((indiceDesafioUi + progressoHoldUi / 100) / Math.max(1, desafiosUi.length)) * 100
  );
  const corArco = avisoAoVivo
    ? '#A83A28'
    : noAlvoUi
    ? '#2E7D32'
    : '#C99B53';

  const rx = 84;
  const ry = 108;
  const perimetroElipse = 2 * Math.PI * Math.sqrt((rx * rx + ry * ry) / 2);
  const dashOffset = perimetroElipse * (1 - Math.min(1, progressoHoldUi / 100));

  return (
    <>
      {renderTrigger ? (
        renderTrigger(solicitarInicioReconhecimento)
      ) : assinaturaAtual ? (
        <Card
          size="small"
          style={{
            background: '#E8F5E9',
            border: '1px solid #C8E6C9',
            borderRadius: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <img
              src={assinaturaAtual.fotoBase64}
              alt="Biometria Facial"
              style={{
                width: 84,
                height: 84,
                borderRadius: '50%',
                objectFit: 'cover',
                border: '3px solid #1B5E3A',
              }}
            />
            <div style={{ flex: 1, minWidth: 220 }}>
              <Space wrap size={6} style={{ marginBottom: 4 }}>
                <CheckCircleOutlined style={{ color: '#1B5E3A', fontSize: 16 }} />
                <Text strong style={{ color: '#1B5E3A', fontSize: 14 }}>
                  {modoEfetivo === 'CADASTRO'
                    ? 'Biometria Facial e Foto de Perfil Validadas'
                    : 'Assinatura Digital por Reconhecimento Facial Validada'}
                </Text>
                <Tag color="green">
                  {assinaturaAtual.motor === 'UNIFACE_API' ? 'UniFace ArcFace' : 'Biometria Neural'} •{' '}
                  {(assinaturaAtual.scoreConfianca * 100).toFixed(0)}%
                </Tag>
                {assinaturaAtual.provaVidaValidada && (
                  <Tag color="cyan">Prova de Vida Confirmada</Tag>
                )}
              </Space>
              <div style={{ fontSize: 12, color: '#1F2421' }}>
                <strong>Código Hash Biométrico:</strong>{' '}
                <Text code>{assinaturaAtual.hashAssinatura}</Text>
              </div>
              <div style={{ fontSize: 12, color: '#59615C' }}>
                Validado para <strong>{nomeAluno}</strong> (CPF: {cpfAluno}) em{' '}
                {dayjs(assinaturaAtual.dataHora).format('DD/MM/YYYY [às] HH:mm:ss')}
              </div>
            </div>
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={solicitarInicioReconhecimento}
            >
              Refazer Captura
            </Button>
          </div>
        </Card>
      ) : (
        <Card
          size="small"
          style={{
            background: '#F9F7F2',
            border: '1px solid #E6E0D4',
            borderRadius: 6,
          }}
        >
          <div style={{ textAlign: 'center', padding: '8px 0' }}>
            {exigirComparacaoCadastro && !fotoReferenciaBase64 && (
              <Alert
                type="warning"
                showIcon
                message="Foto de perfil obrigatória para validar sua assinatura"
                description="Antes de assinar digitalmente, clique em 'Meu Perfil' no topo da tela e conclua seu reconhecimento facial. A assinatura será comparada com a foto cadastrada."
                style={{ marginBottom: 14, textAlign: 'left' }}
              />
            )}

            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: '#FFFFFF',
                border: '2px dashed #1B5E3A',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 12,
              }}
            >
              <UserOutlined style={{ fontSize: 32, color: '#1B5E3A' }} />
            </div>
            <div style={{ fontWeight: 700, color: '#1F2421', marginBottom: 4 }}>
              {tituloCustomizado ||
                (modoEfetivo === 'CADASTRO'
                  ? 'Cadastro Biométrico com Prova de Vida'
                  : 'Assinatura Digital via Reconhecimento Facial')}
            </div>
            <Text
              type="secondary"
              style={{
                fontSize: 12.5,
                display: 'block',
                marginBottom: 14,
                maxWidth: 460,
                marginInline: 'auto',
              }}
            >
              {descricaoCustomizada ||
                (modoEfetivo === 'CADASTRO'
                  ? 'Esta captura com movimentos guiados definirá sua foto oficial de perfil e garantirá a validação segura das suas assinaturas.'
                  : 'Realize os movimentos guiados na câmera em local iluminado para confirmar sua identidade e assinar digitalmente.')}
            </Text>
            <Button
              type="primary"
              size="large"
              icon={<CameraOutlined />}
              disabled={!habilitado || (exigirComparacaoCadastro && !fotoReferenciaBase64)}
              style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
              onClick={solicitarInicioReconhecimento}
            >
              {modoEfetivo === 'CADASTRO'
                ? 'Iniciar Reconhecimento Facial'
                : 'Iniciar Assinatura Facial'}
            </Button>
          </div>
        </Card>
      )}

      {/* Pop-up Único e Responsivo (Orientações + Câmera ao Vivo com Prova de Vida) */}
      <Modal
        className="semec-facial-modal"
        open={modalAberto}
        onCancel={pararCameraEFecharModal}
        footer={null}
        centered
        width={etapaModal === 'ORIENTACOES' ? 500 : 450}
        style={{ maxWidth: 'calc(100vw - 16px)', paddingBottom: 0 }}
        styles={{
          body: {
            padding: '12px 14px',
            maxHeight: '86dvh',
            overflowY: 'auto',
          },
        }}
        maskClosable={false}
        zIndex={1100}
        destroyOnHidden
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SafetyCertificateOutlined style={{ color: '#1B5E3A', fontSize: 19 }} />
            <span
              style={{
                fontFamily: "'Merriweather', serif",
                fontWeight: 700,
                fontSize: 15,
                color: '#1F2421',
              }}
            >
              {etapaModal === 'ORIENTACOES'
                ? 'Orientações para Reconhecimento Facial'
                : modoEfetivo === 'CADASTRO'
                ? 'Reconhecimento Facial — Foto do Perfil'
                : 'Assinatura Digital — Prova de Vida'}
            </span>
          </div>
        }
      >
        {etapaModal === 'ORIENTACOES' ? (
          <ConteudoOrientacoesFaciais
            modo={modoEfetivo}
            motorPronto={motorPronto}
            carregandoMotor={carregandoMotor}
            erroMotor={erroMotor}
            textoConfirmar={cameraAberta ? 'Voltar para Câmera' : 'Entendi, Iniciar Câmera'}
            onCancelar={pararCameraEFecharModal}
            onConfirmar={() => void confirmarEIniciarCamera()}
          />
        ) : (
          <div style={{ textAlign: 'center' }}>
            {erroCamera && (
              <Alert
                type="error"
                showIcon
                message="Não foi possível abrir a câmera"
                description={erroCamera}
                style={{ marginBottom: 12, textAlign: 'left', borderRadius: 6 }}
                action={
                  <Button
                    size="small"
                    type="primary"
                    style={{ background: '#1B5E3A', borderColor: '#1B5E3A' }}
                    onClick={() => void confirmarEIniciarCamera()}
                  >
                    Tentar de Novo
                  </Button>
                }
              />
            )}

            <Spin spinning={processando} tip="Validando biometria facial com rede neural...">
              {/* Banner do passo atual */}
              <div
                style={{
                  margin: '0 auto 8px',
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: noAlvoUi ? '#E8F5E9' : '#F9F7F2',
                  border: `1.5px solid ${noAlvoUi ? '#1B5E3A' : '#C99B53'}`,
                  transition: 'all 0.2s ease',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    color: noAlvoUi ? '#1B5E3A' : '#1F2421',
                    fontWeight: 700,
                    fontSize: 14.5,
                  }}
                >
                  <span style={{ fontSize: 16 }}>{iconeDesafio(desafioAtivo)}</span>
                  <span>{metaAtiva.instrucao}</span>
                </div>
                <div style={{ fontSize: 12, color: '#59615C', marginTop: 2 }}>
                  {dicaDirecaoUi || metaAtiva.subinstrucao}
                </div>
                <Progress
                  percent={percentualGeral}
                  showInfo={false}
                  strokeColor="#1B5E3A"
                  trailColor="#E6E0D4"
                  size="small"
                  style={{ marginTop: 5, marginBottom: 0 }}
                />
              </div>

              {/* Viewport da Câmera dimensionado para caber inteiro no celular */}
              <div
                style={{
                  position: 'relative',
                  display: 'inline-block',
                  width: '100%',
                  maxWidth: 340,
                  aspectRatio: '4 / 3',
                  maxHeight: '44dvh',
                  borderRadius: 10,
                  overflow: 'hidden',
                  border: `2.5px solid ${corArco}`,
                  background: '#000',
                }}
              >
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    display: 'block',
                    transform: 'scaleX(-1)',
                  }}
                />

                <svg
                  viewBox="0 0 340 270"
                  preserveAspectRatio="none"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    pointerEvents: 'none',
                  }}
                >
                  <defs>
                    <mask id={maskId}>
                      <rect width="340" height="270" fill="white" />
                      <ellipse cx="170" cy="135" rx={rx} ry={ry} fill="black" />
                    </mask>
                  </defs>
                  <rect
                    width="340"
                    height="270"
                    fill="rgba(18, 24, 20, 0.45)"
                    mask={`url(#${maskId})`}
                  />
                  <ellipse
                    cx="170"
                    cy="135"
                    rx={rx}
                    ry={ry}
                    fill="none"
                    stroke="rgba(255,255,255,0.45)"
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                  />
                  <ellipse
                    cx="170"
                    cy="135"
                    rx={rx}
                    ry={ry}
                    fill="none"
                    stroke={corArco}
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray={perimetroElipse}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90 170 135)"
                    style={{ transition: 'stroke-dashoffset 0.12s linear, stroke 0.2s ease' }}
                  />
                </svg>

                {desafioAtivo === 'ESQUERDA' && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'rgba(27, 94, 58, 0.9)',
                      color: '#FFF',
                      borderRadius: '50%',
                      width: 36,
                      height: 36,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 17,
                    }}
                  >
                    <ArrowLeftOutlined />
                  </div>
                )}
                {desafioAtivo === 'DIREITA' && (
                  <div
                    style={{
                      position: 'absolute',
                      right: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'rgba(27, 94, 58, 0.9)',
                      color: '#FFF',
                      borderRadius: '50%',
                      width: 36,
                      height: 36,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 17,
                    }}
                  >
                    <ArrowRightOutlined />
                  </div>
                )}
                {desafioAtivo === 'CIMA' && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 10,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      background: 'rgba(27, 94, 58, 0.9)',
                      color: '#FFF',
                      borderRadius: '50%',
                      width: 36,
                      height: 36,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 17,
                    }}
                  >
                    <ArrowUpOutlined />
                  </div>
                )}
                {desafioAtivo === 'BAIXO' && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 10,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      background: 'rgba(27, 94, 58, 0.9)',
                      color: '#FFF',
                      borderRadius: '50%',
                      width: 36,
                      height: 36,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 17,
                    }}
                  >
                    <ArrowDownOutlined />
                  </div>
                )}
                {desafioAtivo === 'APROXIMAR' && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 10,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      background: 'rgba(201, 155, 83, 0.95)',
                      color: '#1F2421',
                      borderRadius: 20,
                      padding: '4px 12px',
                      fontSize: 12,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <ZoomInOutlined /> Aproxime o rosto
                  </div>
                )}
              </div>

              {avisoAoVivo && !erroValidacao && (
                <Alert
                  type="warning"
                  showIcon
                  message={avisoAoVivo}
                  style={{
                    marginTop: 8,
                    textAlign: 'left',
                    borderRadius: 6,
                  }}
                />
              )}

              {erroValidacao && (
                <Alert
                  type="error"
                  showIcon
                  message="Validação Facial Não Concluída"
                  description={erroValidacao}
                  style={{
                    marginTop: 8,
                    textAlign: 'left',
                    borderRadius: 6,
                  }}
                  action={
                    <Button size="small" type="primary" danger onClick={tentarNovamenteNaCamera}>
                      Tentar Novamente
                    </Button>
                  }
                />
              )}

              <div
                style={{
                  marginTop: 8,
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  gap: 4,
                }}
              >
                {desafiosUi.map((passo, idx) => {
                  const concluido = idx < indiceDesafioUi;
                  const ativo = idx === indiceDesafioUi;
                  return (
                    <Tag
                      key={`${passo}-${idx}`}
                      color={concluido ? 'success' : ativo ? 'gold' : 'default'}
                      style={{ margin: 0, fontSize: 11 }}
                    >
                      {concluido ? '✓ ' : ''}
                      {DESAFIOS_META[passo].rotuloCurto}
                    </Tag>
                  );
                })}
              </div>

              <div
                style={{
                  marginTop: 10,
                  display: 'flex',
                  gap: 8,
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                }}
              >
                <Button size="small" onClick={pararCameraEFecharModal}>
                  Cancelar
                </Button>
                <Button
                  size="small"
                  icon={<InfoCircleOutlined />}
                  onClick={() => setEtapaModal('ORIENTACOES')}
                >
                  Orientações
                </Button>
                <Button
                  size="small"
                  icon={<SafetyCertificateOutlined />}
                  onClick={tentarNovamenteNaCamera}
                >
                  Reiniciar
                </Button>
              </div>
            </Spin>
          </div>
        )}
      </Modal>
    </>
  );
};
