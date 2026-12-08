/**
 * Serviço de Reconhecimento Facial com Prova de Vida (Liveness 3D) e Redes Neurais
 *
 * Arquitetura híbrida de alta precisão:
 * 1. Navegador (Offline/Local): `@vladmandic/human` usando BlazeFace + FaceMesh 3D (468 pontos)
 *    + FaceRes (embedding biométrico de 1024 dimensões) + AntiSpoof + Liveness, com modelos
 *    hospedados localmente em `/models/human/`.
 * 2. Backend opcional Python (`uniface-service`): `yakhyo/uniface` com RetinaFace + ArcFace (512-D).
 *
 * Recursos principais:
 * - Telemetria em tempo real (yaw, pitch, roll, enquadramento, brilho e nitidez no rosto).
 * - Validação multi-frame por centroide de embeddings (reduz falsa rejeição do mesmo usuário).
 * - Comparação tolerante a orientação normal/espelhada da foto de referência do perfil.
 */

import type Human from '@vladmandic/human';
import type { Config, FaceResult } from '@vladmandic/human';

export type DesafioProvaVida =
  | 'CENTRALIZAR'
  | 'ESQUERDA'
  | 'DIREITA'
  | 'CIMA'
  | 'BAIXO'
  | 'APROXIMAR'
  | 'CAPTURA_FINAL';

export interface ResultadoAssinaturaFacial {
  fotoBase64: string;
  hashAssinatura: string;
  dataHora: string;
  scoreConfianca: number;
  motor: 'UNIFACE_API' | 'BIOMETRIA_NAVEGADOR';
  leuLeiEDecreto: boolean;
  provaVidaValidada?: boolean;
  desafiosConcluidos?: string[];
  scoreProvaVida?: number;
}

export interface FrameFrontalCandidato {
  fotoBase64: string;
  embedding: number[];
  sharpness: number;
  score: number;
  brightness: number;
  realScore: number | null;
  liveScore: number | null;
}

export interface AnaliseFrameAoVivo {
  faceDetected: boolean;
  facesCount: number;
  confidence: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  faceWidthRatio: number;
  centerX: number;
  centerY: number;
  isCentered: boolean;
  isFrontal: boolean;
  brightness: number;
  sharpness: number;
  realScore: number | null;
  liveScore: number | null;
  embedding: number[] | null;
  oculosEscurosDetectados?: boolean;
  avisoQualidade: string | null;
}

export interface OpcoesValidacaoFacial {
  framesFrontais?: FrameFrontalCandidato[];
  provaVidaValidada?: boolean;
  desafiosConcluidos?: string[];
  scoreProvaVida?: number;
}

const LIMIAR_MATCH_HUMAN = 0.48;
const LIMIAR_CONTINUIDADE_LIVENESS = 0.44;
const RAD_TO_DEG = 180 / Math.PI;
const MODEL_BASE_PATH = '/models/human/';

let humanInstance: Human | null = null;
let carregamentoPromise: Promise<Human> | null = null;
const cacheReferenciaEmbeddings = new Map<string, number[][]>();

function criarConfigHuman(backend: Config['backend'], comAntiSpoof: boolean): Partial<Config> {
  return {
    backend,
    debug: false,
    async: true,
    warmup: 'none',
    modelBasePath: MODEL_BASE_PATH,
    cacheModels: true,
    validateModels: false,
    cacheSensitivity: 0,
    deallocate: false,
    filter: {
      enabled: true,
      equalization: false,
      flip: false,
      autoBrightness: false,
      brightness: 0,
      contrast: 0,
      sharpness: 0,
      blur: 0,
      saturation: 0,
      hue: 0,
      negative: false,
      sepia: false,
      vintage: false,
      kodachrome: false,
      technicolor: false,
      polaroid: false,
      pixelate: 0,
    },
    face: {
      enabled: true,
      detector: {
        enabled: true,
        modelPath: 'blazeface.json',
        rotation: true,
        maxDetected: 3,
        skipFrames: 0,
        skipTime: 0,
        minConfidence: 0.48,
        minSize: 40,
        iouThreshold: 0.3,
        scale: 1.4,
        mask: false,
        return: false,
      },
      mesh: {
        enabled: true,
        modelPath: 'facemesh.json',
        keepInvalid: false,
        skipFrames: 0,
        skipTime: 0,
      },
      attention: { enabled: false },
      iris: { enabled: false },
      emotion: { enabled: false },
      description: {
        enabled: true,
        modelPath: 'faceres.json',
        skipFrames: 0,
        skipTime: 0,
        minConfidence: 0.1,
      },
      antispoof: {
        enabled: comAntiSpoof,
        modelPath: 'antispoof.json',
        skipFrames: 0,
        skipTime: 0,
      },
      liveness: {
        enabled: comAntiSpoof,
        modelPath: 'liveness.json',
        skipFrames: 0,
        skipTime: 0,
      },
    },
    body: { enabled: false },
    hand: { enabled: false },
    object: { enabled: false },
    gesture: { enabled: false },
    segmentation: { enabled: false },
  };
}

async function inicializarMotorHuman(): Promise<Human> {
  if (humanInstance) return humanInstance;
  const mod = await import('@vladmandic/human');
  const HumanCtor = mod.Human || mod.default;

  const tentativas: Array<{ backend: Config['backend']; comAntiSpoof: boolean }> = [
    { backend: 'webgl', comAntiSpoof: true },
    { backend: 'webgl', comAntiSpoof: false },
    { backend: 'cpu', comAntiSpoof: false },
  ];

  let ultimoErro: unknown = null;
  for (const tentativa of tentativas) {
    try {
      const instancia = new HumanCtor(criarConfigHuman(tentativa.backend, tentativa.comAntiSpoof));
      await instancia.load();
      // Warmup leve com canvas 128x128 para compilar shaders WebGL antes do loop da câmera
      const warmupCanvas = document.createElement('canvas');
      warmupCanvas.width = 128;
      warmupCanvas.height = 128;
      const ctx = warmupCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, 128, 128);
        await instancia.detect(warmupCanvas);
      }
      humanInstance = instancia;
      return instancia;
    } catch (err) {
      ultimoErro = err;
      console.warn(
        `[faceAuthService] Falha ao iniciar Human (${tentativa.backend}, antispoof=${tentativa.comAntiSpoof}):`,
        err
      );
    }
  }

  throw new Error(
    `Não foi possível carregar o motor de reconhecimento facial no navegador.${
      ultimoErro instanceof Error ? ` (${ultimoErro.message})` : ''
    }`
  );
}

/**
 * Pré-carrega os modelos neurais locais em memória (pode ser chamado enquanto o usuário lê o pop-up).
 */
export async function carregarMotorFacial(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (humanInstance) return;
  if (!carregamentoPromise) {
    carregamentoPromise = inicializarMotorHuman().catch((err) => {
      carregamentoPromise = null;
      throw err;
    });
  }
  await carregamentoPromise;
}

export function isMotorFacialCarregado(): boolean {
  return humanInstance !== null;
}

async function gerarSha256Hex(mensagem: string): Promise<string> {
  const msgUint8 = new TextEncoder().encode(mensagem);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function carregarImagemDeDataUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível decodificar a imagem facial.'));
    img.src = src;
  });
}

function criarCanvasImagem(
  fonte: HTMLImageElement | HTMLVideoElement,
  espelhar = false,
  maxDim = 640
): HTMLCanvasElement {
  const srcW = fonte instanceof HTMLVideoElement ? fonte.videoWidth : fonte.naturalWidth || fonte.width;
  const srcH = fonte instanceof HTMLVideoElement ? fonte.videoHeight : fonte.naturalHeight || fonte.height;
  const escala = Math.min(1, maxDim / Math.max(srcW || 1, srcH || 1));
  const w = Math.max(1, Math.round((srcW || 640) * escala));
  const h = Math.max(1, Math.round((srcH || 480) * escala));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Falha ao criar contexto gráfico para processamento facial.');

  if (espelhar) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(fonte, 0, 0, w, h);
  return canvas;
}

/**
 * Captura um frame limpo da câmera sem espelhamento e em resolução adequada para foto de perfil.
 */
export function capturarFotoFrontalLimpa(video: HTMLVideoElement): string {
  const canvas = criarCanvasImagem(video, false, 640);
  return canvas.toDataURL('image/jpeg', 0.9);
}

/**
 * Mede brilho médio e nitidez (variância do Laplaciano) dentro da região do rosto detectado.
 */
function medirRegiaoFacial(
  video: HTMLVideoElement,
  canvasAux: HTMLCanvasElement,
  boxRaw: [number, number, number, number]
): { brightness: number; sharpness: number; oculosEscurosDetectados: boolean } {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const size = 64;
  if (canvasAux.width !== size) canvasAux.width = size;
  if (canvasAux.height !== size) canvasAux.height = size;

  const ctx = canvasAux.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { brightness: 128, sharpness: 30, oculosEscurosDetectados: false };

  const sx = Math.max(0, Math.floor(boxRaw[0] * vw));
  const sy = Math.max(0, Math.floor(boxRaw[1] * vh));
  const sw = Math.max(16, Math.min(vw - sx, Math.ceil(boxRaw[2] * vw)));
  const sh = Math.max(16, Math.min(vh - sy, Math.ceil(boxRaw[3] * vh)));

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  const lum = new Float32Array(size * size);
  let soma = 0;
  for (let i = 0; i < lum.length; i++) {
    const p = i * 4;
    const v = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    lum[i] = v;
    soma += v;
  }
  const brightness = soma / lum.length;

  let somaLap = 0;
  let countLap = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x;
      const lap = Math.abs(
        4 * lum[idx] - lum[idx - 1] - lum[idx + 1] - lum[idx - size] - lum[idx + size]
      );
      somaLap += lap;
      countLap++;
    }
  }
  const sharpness = countLap > 0 ? somaLap / countLap : 30;

  // Heurística conservadora: detecta lentes escuras/óculos de sol comparando região dos olhos
  // com a iluminação das bochechas, permitindo óculos de grau com lentes transparentes.
  let somaEsq = 0;
  let darkEsq = 0;
  let countEsq = 0;
  let somaDir = 0;
  let darkDir = 0;
  let countDir = 0;
  let somaBochecha = 0;
  let countBochecha = 0;

  for (let y = 17; y <= 28; y++) {
    for (let x = 12; x <= 27; x++) {
      const v = lum[y * size + x];
      somaEsq += v;
      if (v < 58) darkEsq++;
      countEsq++;
    }
    for (let x = 36; x <= 51; x++) {
      const v = lum[y * size + x];
      somaDir += v;
      if (v < 58) darkDir++;
      countDir++;
    }
  }

  for (let y = 36; y <= 47; y++) {
    for (let x = 15; x <= 49; x++) {
      somaBochecha += lum[y * size + x];
      countBochecha++;
    }
  }

  const mediaOlhoEsq = countEsq > 0 ? somaEsq / countEsq : brightness;
  const mediaOlhoDir = countDir > 0 ? somaDir / countDir : brightness;
  const fracEscuraEsq = countEsq > 0 ? darkEsq / countEsq : 0;
  const fracEscuraDir = countDir > 0 ? darkDir / countDir : 0;
  const mediaBochecha = countBochecha > 0 ? somaBochecha / countBochecha : brightness;

  const oculosEscurosDetectados =
    mediaBochecha >= 78 &&
    mediaOlhoEsq < 56 &&
    mediaOlhoDir < 56 &&
    mediaOlhoEsq < mediaBochecha * 0.46 &&
    mediaOlhoDir < mediaBochecha * 0.46 &&
    fracEscuraEsq >= 0.65 &&
    fracEscuraDir >= 0.65;

  return { brightness, sharpness, oculosEscurosDetectados };
}

function selecionarMaiorRosto(faces: FaceResult[]): FaceResult {
  return faces.reduce((melhor, atual) => {
    const areaMelhor = (melhor.boxRaw?.[2] || 0) * (melhor.boxRaw?.[3] || 0);
    const areaAtual = (atual.boxRaw?.[2] || 0) * (atual.boxRaw?.[3] || 0);
    return areaAtual > areaMelhor ? atual : melhor;
  });
}

/**
 * Analisa um frame ao vivo da webcam retornando pose 3D, enquadramento, qualidade e embedding.
 */
export async function analisarFrameAoVivo(
  video: HTMLVideoElement,
  canvasAux: HTMLCanvasElement
): Promise<AnaliseFrameAoVivo> {
  if (!humanInstance) {
    await carregarMotorFacial();
  }
  const human = humanInstance!;

  const result = await human.detect(video);
  const faces = result.face || [];
  const facesCount = faces.length;

  if (facesCount === 0) {
    return {
      faceDetected: false,
      facesCount: 0,
      confidence: 0,
      yawDeg: 0,
      pitchDeg: 0,
      rollDeg: 0,
      faceWidthRatio: 0,
      centerX: 0.5,
      centerY: 0.5,
      isCentered: false,
      isFrontal: false,
      brightness: 0,
      sharpness: 0,
      realScore: null,
      liveScore: null,
      embedding: null,
      oculosEscurosDetectados: false,
      avisoQualidade: 'Nenhum rosto detectado. Centralize seu rosto dentro do guia oval.',
    };
  }

  if (facesCount > 1) {
    return {
      faceDetected: true,
      facesCount,
      confidence: 0,
      yawDeg: 0,
      pitchDeg: 0,
      rollDeg: 0,
      faceWidthRatio: 0,
      centerX: 0.5,
      centerY: 0.5,
      isCentered: false,
      isFrontal: false,
      brightness: 128,
      sharpness: 30,
      realScore: null,
      liveScore: null,
      embedding: null,
      oculosEscurosDetectados: false,
      avisoQualidade: 'Detectamos mais de uma pessoa na câmera. Apenas você deve aparecer no quadro.',
    };
  }

  const face = selecionarMaiorRosto(faces);
  const boxRaw: [number, number, number, number] = face.boxRaw || [0.25, 0.2, 0.4, 0.5];
  const confidence = Number(face.boxScore ?? face.score ?? 0);
  const yawDeg = (face.rotation?.angle?.yaw ?? 0) * RAD_TO_DEG;
  const pitchDeg = (face.rotation?.angle?.pitch ?? 0) * RAD_TO_DEG;
  const rollDeg = (face.rotation?.angle?.roll ?? 0) * RAD_TO_DEG;

  const faceWidthRatio = boxRaw[2];
  const centerX = boxRaw[0] + boxRaw[2] / 2;
  const centerY = boxRaw[1] + boxRaw[3] / 2;
  const isCentered = centerX >= 0.26 && centerX <= 0.74 && centerY >= 0.22 && centerY <= 0.76;
  const isFrontal = Math.abs(yawDeg) <= 13 && Math.abs(pitchDeg) <= 13 && Math.abs(rollDeg) <= 16;

  const { brightness, sharpness, oculosEscurosDetectados } = medirRegiaoFacial(video, canvasAux, boxRaw);
  const embedding = Array.isArray(face.embedding) && face.embedding.length >= 128 ? face.embedding : null;
  const realScore = typeof face.real === 'number' ? face.real : null;
  const liveScore = typeof face.live === 'number' ? face.live : null;
  const oculosEscuros = isFrontal && isCentered && oculosEscurosDetectados;

  let avisoQualidade: string | null = null;
  if (brightness < 42) {
    avisoQualidade = 'Ambiente escuro. Ilumine melhor o rosto de frente para evitar falhas.';
  } else if (brightness > 238) {
    avisoQualidade = 'Excesso de luz ou contra-luz. Evite janelas ou lâmpadas atrás de você.';
  } else if (oculosEscuros) {
    avisoQualidade =
      'Óculos escuros detectados. Retire óculos de sol (óculos de grau com lentes transparentes são aceitos).';
  } else if (confidence < 0.62) {
    avisoQualidade =
      'Rosto pouco visível. Retire óculos escuros, máscara ou boné (óculos de grau transparentes são aceitos).';
  } else if (sharpness < 11) {
    avisoQualidade = 'Imagem levemente borrada. Mantenha o dispositivo e o rosto firmes.';
  } else if (faceWidthRatio < 0.16) {
    avisoQualidade = 'Você está um pouco distante. Aproxime-se levemente da câmera.';
  } else if (!isCentered) {
    avisoQualidade = 'Centralize seu rosto dentro do contorno oval.';
  }

  return {
    faceDetected: true,
    facesCount,
    confidence,
    yawDeg,
    pitchDeg,
    rollDeg,
    faceWidthRatio,
    centerX,
    centerY,
    isCentered,
    isFrontal,
    brightness,
    sharpness,
    realScore,
    liveScore,
    embedding,
    oculosEscurosDetectados: oculosEscuros,
    avisoQualidade,
  };
}

function chaveCacheImagem(base64: string): string {
  return `${base64.length}:${base64.slice(0, 64)}:${base64.slice(-32)}`;
}

async function extrairEmbeddingsImagem(
  human: Human,
  imagemBase64: string,
  minConfidence = 0.32
): Promise<number[][]> {
  const chave = chaveCacheImagem(imagemBase64);
  const emCache = cacheReferenciaEmbeddings.get(chave);
  if (emCache && emCache.length > 0) return emCache;

  const img = await carregarImagemDeDataUrl(imagemBase64);
  const canvasNormal = criarCanvasImagem(img, false, 640);
  const canvasEspelhado = criarCanvasImagem(img, true, 640);

  const overrideCfg: Partial<Config> = {
    face: {
      detector: { minConfidence, maxDetected: 2, rotation: true },
      antispoof: { enabled: false },
      liveness: { enabled: false },
    },
  };

  const [resNormal, resEspelhado] = await Promise.all([
    human.detect(canvasNormal, overrideCfg),
    human.detect(canvasEspelhado, overrideCfg),
  ]);

  const embeddings: number[][] = [];
  for (const res of [resNormal, resEspelhado]) {
    if (res.face && res.face.length > 0) {
      const principal = selecionarMaiorRosto(res.face);
      if (Array.isArray(principal.embedding) && principal.embedding.length >= 128) {
        embeddings.push(principal.embedding);
      }
    }
  }

  if (embeddings.length > 0) {
    if (cacheReferenciaEmbeddings.size >= 10) {
      const primeiraChave = cacheReferenciaEmbeddings.keys().next().value;
      if (primeiraChave) cacheReferenciaEmbeddings.delete(primeiraChave);
    }
    cacheReferenciaEmbeddings.set(chave, embeddings);
  }

  return embeddings;
}

function calcularCentroidePonderado(frames: FrameFrontalCandidato[]): number[] {
  const validos = frames.filter((f) => Array.isArray(f.embedding) && f.embedding.length >= 128);
  if (validos.length === 0) return [];
  const dim = validos[0].embedding.length;
  const soma = new Array<number>(dim).fill(0);
  let pesoTotal = 0;

  for (const f of validos) {
    if (f.embedding.length !== dim) continue;
    const peso = Math.max(0.2, f.score * Math.min(2, f.sharpness / 25));
    pesoTotal += peso;
    for (let i = 0; i < dim; i++) {
      soma[i] += f.embedding[i] * peso;
    }
  }

  const divisor = pesoTotal || 1;
  return soma.map((v) => v / divisor);
}

function compararEmbeddingContraCandidatos(
  human: Human,
  emb: number[],
  referencias: number[][]
): number {
  let melhor = 0;
  for (const ref of referencias) {
    if (ref.length !== emb.length) continue;
    const sim = human.match.similarity(emb, ref);
    if (sim > melhor) melhor = sim;
  }
  return melhor;
}

/**
 * Valida se uma imagem enviada manualmente (ex: por perfil administrativo) contém exatamente um rosto nítido.
 */
export async function validarQualidadeFotoReferencia(fotoBase64: string): Promise<{
  ok: boolean;
  motivo?: string;
}> {
  if (typeof window === 'undefined') return { ok: true };
  await carregarMotorFacial();
  const human = humanInstance!;

  const img = await carregarImagemDeDataUrl(fotoBase64);
  const canvas = criarCanvasImagem(img, false, 640);
  const res = await human.detect(canvas, {
    face: {
      detector: { minConfidence: 0.45, maxDetected: 3 },
      antispoof: { enabled: false },
      liveness: { enabled: false },
    },
  });

  if (!res.face || res.face.length === 0) {
    return {
      ok: false,
      motivo: 'Nenhum rosto nítido detectado na imagem. Envie uma foto frontal com boa iluminação.',
    };
  }
  if (res.face.length > 1) {
    return {
      ok: false,
      motivo: 'A imagem contém mais de uma pessoa. A foto do perfil deve mostrar apenas o titular.',
    };
  }
  return { ok: true };
}

/**
 * Executa a verificação biométrica final (UniFace ArcFace API se disponível, ou Rede Neural local Human).
 * Suporta validação multi-frame de prova de vida para máxima eficiência e redução de falsas rejeições.
 */
export async function validarEAssinarComRosto(
  fotoBase64: string,
  cpfAluno: string,
  nomeAluno: string,
  fotoReferenciaBase64?: string,
  opcoes?: OpcoesValidacaoFacial
): Promise<ResultadoAssinaturaFacial> {
  const unifaceUrl = import.meta.env.VITE_UNIFACE_API_URL || '';
  const dataHora = new Date().toISOString();
  const framesFrontais = opcoes?.framesFrontais || [];
  const provaVidaValidada = Boolean(opcoes?.provaVidaValidada);
  const desafiosConcluidos = opcoes?.desafiosConcluidos || [];

  // 1. Garante que não houve troca de pessoa entre o início e o fim da prova de vida
  if (framesFrontais.length >= 2) {
    await carregarMotorFacial();
    const human = humanInstance!;
    const primeiro = framesFrontais[0];
    const ultimos = framesFrontais.slice(1);
    const centroideFinais = calcularCentroidePonderado(ultimos);
    if (primeiro.embedding.length >= 128 && centroideFinais.length === primeiro.embedding.length) {
      const simContinuidade = human.match.similarity(primeiro.embedding, centroideFinais);
      if (simContinuidade < LIMIAR_CONTINUIDADE_LIVENESS) {
        throw new Error(
          'Detectamos mudança de rosto ou movimentação incompatível durante a prova de vida. Mantenha apenas você na câmera e tente novamente.'
        );
      }
    }
  }

  // 2. Checagem conservadora de anti-spoof (só bloqueia casos extremos se todos os frames indicarem fraude)
  if (framesFrontais.length > 0 && !provaVidaValidada) {
    const scoresReal = framesFrontais
      .map((f) => f.realScore)
      .filter((v): v is number => typeof v === 'number');
    if (scoresReal.length > 0) {
      const mediaReal = scoresReal.reduce((a, b) => a + b, 0) / scoresReal.length;
      if (mediaReal < 0.25) {
        throw new Error(
          'Não foi possível confirmar a autenticidade ao vivo da captura. Evite reflexos na tela ou fotos impressas e tente novamente em local bem iluminado.'
        );
      }
    }
  }

  // 3. Se o microserviço Python yakhyo/uniface (RetinaFace + ArcFace) estiver configurado, envia para validação
  if (unifaceUrl) {
    try {
      const extrasBase64 = framesFrontais
        .map((f) => f.fotoBase64)
        .filter((b64) => b64 && b64 !== fotoBase64)
        .slice(0, 3);

      const resp = await fetch(`${unifaceUrl.replace(/\/$/, '')}/verify-face`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: fotoBase64,
          extra_frames_base64: extrasBase64.length > 0 ? extrasBase64 : null,
          reference_image_base64: fotoReferenciaBase64 || null,
          cpf: cpfAluno,
          nome: nomeAluno,
          liveness_verified: provaVidaValidada,
          liveness_challenges: desafiosConcluidos,
        }),
      });

      if (resp.ok) {
        const json = await resp.json();
        if (json.multiple_faces) {
          throw new Error('Mais de um rosto detectado na captura. Mantenha apenas você enquadrado na câmera.');
        }
        if (json.face_detected === false) {
          throw new Error('Nenhum rosto detectado pelo servidor biométrico. Centralize seu rosto em local iluminado.');
        }
        if (fotoReferenciaBase64 && json.match === false) {
          const pct = Math.round(Number(json.similarity ?? 0) * 100);
          throw new Error(
            `O rosto capturado não conferiu com a foto cadastrada no seu perfil (similaridade ${pct}%). Retire óculos escuros, boné ou máscara (óculos de grau transparentes são aceitos), ilumine o rosto de frente e tente novamente.`
          );
        }

        const sha = await gerarSha256Hex(`${cpfAluno}|${dataHora}|UNIFACE|${fotoBase64.slice(0, 120)}`);
        return {
          fotoBase64,
          hashAssinatura: `FACIAL-${sha.slice(0, 14)}`,
          dataHora,
          scoreConfianca: Number(json.similarity ?? json.confidence ?? 0.99),
          motor: 'UNIFACE_API',
          leuLeiEDecreto: true,
          provaVidaValidada,
          desafiosConcluidos,
          scoreProvaVida: opcoes?.scoreProvaVida,
        };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (
        msg.includes('Nenhum rosto') ||
        msg.includes('não conferiu') ||
        msg.includes('Mais de um rosto')
      ) {
        throw err;
      }
      console.warn('[faceAuthService] API UniFace indisponível, utilizando rede neural local Human:', err);
    }
  }

  // 4. Motor Neural Local no Navegador (@vladmandic/human - BlazeFace + FaceMesh + FaceRes 1024-D)
  await carregarMotorFacial();
  const human = humanInstance!;

  // Garante que temos embeddings válidos da captura atual (ou extrai diretamente da imagem final)
  let framesParaComparar = framesFrontais.filter(
    (f) => Array.isArray(f.embedding) && f.embedding.length >= 128
  );
  let confiancaCaptura = 0.95;

  if (framesParaComparar.length === 0) {
    const embCaptura = await extrairEmbeddingsImagem(human, fotoBase64, 0.45);
    if (embCaptura.length === 0) {
      throw new Error(
        'Não foi possível identificar um rosto nítido na captura. Retire óculos escuros, máscara ou boné (óculos de grau transparentes são aceitos) e tente em local iluminado.'
      );
    }
    framesParaComparar = [
      {
        fotoBase64,
        embedding: embCaptura[0],
        sharpness: 30,
        score: 0.95,
        brightness: 128,
        realScore: null,
        liveScore: null,
      },
    ];
  } else {
    const mediaScore =
      framesParaComparar.reduce((acc, f) => acc + f.score, 0) / framesParaComparar.length;
    confiancaCaptura = Math.min(0.99, Math.max(0.75, mediaScore));
  }

  let scoreFinal = confiancaCaptura;

  if (fotoReferenciaBase64) {
    const embeddingsRef = await extrairEmbeddingsImagem(human, fotoReferenciaBase64, 0.3);
    if (embeddingsRef.length === 0) {
      throw new Error(
        'A foto cadastrada no seu perfil não possui um rosto legível para comparação biométrica. Acesse "Meu Perfil" no topo da tela e refaça a captura facial.'
      );
    }

    const centroide = calcularCentroidePonderado(framesParaComparar);
    const simCentroide = compararEmbeddingContraCandidatos(human, centroide, embeddingsRef);
    const simsIndividuais = framesParaComparar
      .map((f) => compararEmbeddingContraCandidatos(human, f.embedding, embeddingsRef))
      .sort((a, b) => b - a);

    // Multi-frame: usa o maior entre o centroide (estável) e o 2º melhor frame (resistente a 1 frame ruim)
    const segundoMelhor = simsIndividuais.length >= 2 ? simsIndividuais[1] : simsIndividuais[0] ?? 0;
    scoreFinal = Math.max(simCentroide, segundoMelhor);

    if (scoreFinal < LIMIAR_MATCH_HUMAN) {
      const pct = Math.round(scoreFinal * 100);
      throw new Error(
        `O rosto capturado não confere com a foto cadastrada no seu perfil (compatibilidade ${pct}%). Retire óculos escuros, máscara ou boné (óculos de grau transparentes são aceitos), posicione-se com luz de frente para o rosto e tente novamente.`
      );
    }
  }

  const sha = await gerarSha256Hex(`${cpfAluno}|${nomeAluno}|${dataHora}|${fotoBase64.slice(0, 120)}`);
  return {
    fotoBase64,
    hashAssinatura: `FACIAL-${sha.slice(0, 14)}`,
    dataHora,
    scoreConfianca: Number(Math.min(0.99, scoreFinal).toFixed(2)),
    motor: 'BIOMETRIA_NAVEGADOR',
    leuLeiEDecreto: true,
    provaVidaValidada,
    desafiosConcluidos,
    scoreProvaVida: opcoes?.scoreProvaVida,
  };
}
