import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import dayjs from 'dayjs';
import 'dayjs/locale/pt-br';
import type { AlunoCadastro, ProtocoloMensal } from '../types';

dayjs.locale('pt-br');

const MESES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function formatCurrency(val?: number): string {
  if (val === undefined || val === null || isNaN(val)) return '0,00';
  return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function downloadBlob(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Reduz o tamanho da fonte até o texto caber na largura máxima (até minSize).
 * Se ainda assim exceder no tamanho mínimo, trunca com "..." para não invadir outros campos.
 */
function fitTextToWidth(
  text: string,
  font: PDFFont,
  maxWidth: number,
  preferredSize: number,
  minSize = 5.5
): { text: string; size: number; width: number } {
  let clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return { text: '', size: preferredSize, width: 0 };

  let size = preferredSize;
  while (size > minSize && font.widthOfTextAtSize(clean, size) > maxWidth) {
    size = Number((size - 0.35).toFixed(2));
  }

  let width = font.widthOfTextAtSize(clean, size);
  if (width > maxWidth && clean.length > 4) {
    while (clean.length > 3 && font.widthOfTextAtSize(`${clean}...`, size) > maxWidth) {
      clean = clean.slice(0, -1).trimEnd();
    }
    clean = `${clean}...`;
    width = font.widthOfTextAtSize(clean, size);
  }

  return { text: clean, size, width };
}

function drawFittedText(
  page: PDFPage,
  text: string | undefined,
  x: number,
  yFromTop: number,
  options: {
    font: PDFFont;
    color: ReturnType<typeof rgb>;
    size?: number;
    minSize?: number;
    maxWidth?: number;
    align?: 'left' | 'center';
  }
) {
  if (!text) return;
  const { height } = page.getSize();
  const preferredSize = options.size ?? 10;
  const maxWidth = options.maxWidth;

  let finalStr = String(text);
  let finalSize = preferredSize;
  let finalWidth = options.font.widthOfTextAtSize(finalStr, finalSize);

  if (maxWidth && maxWidth > 0) {
    const fitted = fitTextToWidth(
      finalStr,
      options.font,
      maxWidth,
      preferredSize,
      options.minSize ?? 5.5
    );
    finalStr = fitted.text;
    finalSize = fitted.size;
    finalWidth = fitted.width;
  }

  if (!finalStr) return;

  const drawX =
    options.align === 'center' && maxWidth
      ? x + Math.max(0, (maxWidth - finalWidth) / 2)
      : x;

  page.drawText(finalStr, {
    x: drawX,
    y: height - yFromTop,
    size: finalSize,
    font: options.font,
    color: options.color,
  });
}

function drawAssinaturaFacial(
  page: PDFPage,
  aluno: AlunoCadastro,
  box: { x: number; w: number; line1Y: number; line2Y: number; maxSize?: number; minSize?: number },
  fontBold: PDFFont,
  font: PDFFont,
  color: ReturnType<typeof rgb>
) {
  if (!aluno.assinaturaFacial) return;
  const dataAssinatura = dayjs(aluno.assinaturaFacial.dataHora).format('DD/MM/YYYY [às] HH:mm');
  const hashLabel = `Assinatura Facial: ${aluno.assinaturaFacial.hashAssinatura}`;
  const dateLabel = `Validado em ${dataAssinatura} | CPF ${aluno.cpf}`;

  drawFittedText(page, hashLabel, box.x, box.line1Y, {
    font: fontBold,
    color,
    size: box.maxSize ?? 6.8,
    minSize: box.minSize ?? 4.6,
    maxWidth: box.w,
    align: 'center',
  });
  drawFittedText(page, dateLabel, box.x, box.line2Y, {
    font,
    color,
    size: (box.maxSize ?? 6.8) - 0.4,
    minSize: (box.minSize ?? 4.6) - 0.2,
    maxWidth: box.w,
    align: 'center',
  });
}

function drawProtocoloBox(
  page: PDFPage,
  aluno: AlunoCadastro,
  carimboImg: PDFImage | null,
  layout: {
    mode: 'VERTICAL' | 'HORIZONTAL';
    x: number;
    yTop: number;
    w: number;
    h: number;
  },
  font: PDFFont,
  fontBold: PDFFont
) {
  const { height } = page.getSize();
  const navy = rgb(0.08, 0.22, 0.5);
  const muted = rgb(0.24, 0.3, 0.42);
  const green = rgb(0.08, 0.38, 0.2);

  const dataEnvioStr = dayjs(
    aluno.dataEnvio || aluno.assinaturaFacial?.dataHora || aluno.dataAtualizacao
  ).format('DD/MM/YYYY HH:mm');

  const isDeferido = aluno.status === 'APROVADO';
  const deferidoEmStr = aluno.deferidoEm
    ? dayjs(aluno.deferidoEm).format('DD/MM/YYYY')
    : isDeferido
    ? dayjs(aluno.dataAtualizacao).format('DD/MM/YYYY')
    : '';
  const deferidoNome = aluno.deferidoPorNome || (isDeferido ? 'Equipe SEMEC' : '');

  if (layout.mode === 'VERTICAL') {
    // Caixa vertical (Anexo I / II - pág. 1): reserva 16pt no topo para o rótulo impresso "protocolo"
    const contentTop = layout.yTop + 17;
    const padX = 5;
    const innerW = layout.w - padX * 2;
    const innerX = layout.x + padX;

    if (isDeferido && carimboImg) {
      const stampSize = Math.min(54, layout.h - 54);
      const stampX = layout.x + (layout.w - stampSize) / 2;
      const stampBottomY = height - (contentTop + stampSize);
      page.drawImage(carimboImg, {
        x: stampX,
        y: stampBottomY,
        width: stampSize,
        height: stampSize,
        opacity: 0.9,
      });

      const textStart = contentTop + stampSize + 8;
      drawFittedText(page, `Envio: ${dataEnvioStr}`, innerX, textStart, {
        font,
        color: muted,
        size: 6.2,
        minSize: 5.0,
        maxWidth: innerW,
        align: 'center',
      });
      drawFittedText(page, `DEFERIDO EM ${deferidoEmStr}`, innerX, textStart + 9, {
        font: fontBold,
        color: green,
        size: 6.5,
        minSize: 5.2,
        maxWidth: innerW,
        align: 'center',
      });
      drawFittedText(page, `Ass. Digital: ${deferidoNome}`, innerX, textStart + 18, {
        font: fontBold,
        color: navy,
        size: 6.2,
        minSize: 4.8,
        maxWidth: innerW,
        align: 'center',
      });
    } else {
      const midY = contentTop + 26;
      drawFittedText(page, 'PROTOCOLO DIGITAL', innerX, midY, {
        font: fontBold,
        color: navy,
        size: 7.5,
        minSize: 6.0,
        maxWidth: innerW,
        align: 'center',
      });
      drawFittedText(page, `Envio: ${dataEnvioStr}`, innerX, midY + 13, {
        font,
        color: muted,
        size: 6.5,
        minSize: 5.2,
        maxWidth: innerW,
        align: 'center',
      });
      drawFittedText(
        page,
        aluno.status === 'REPROVADO'
          ? 'Indeferido pela SEMEC'
          : aluno.status === 'PENDENTE_CORRECAO'
          ? 'Pendente de Correção'
          : 'Aguardando deferimento',
        innerX,
        midY + 26,
        {
          font: fontBold,
          color: muted,
          size: 6.3,
          minSize: 5.0,
          maxWidth: innerW,
          align: 'center',
        }
      );
    }
    return;
  }

  // Caixa horizontal (Anexo III - pág. 3): rótulo "Protocolo:" ocupa topo esquerdo (yTop..+15)
  const bodyTop = layout.yTop + 17;
  const bodyH = layout.h - 20;

  if (isDeferido && carimboImg) {
    const stampSize = Math.min(58, bodyH - 4);
    const stampX = layout.x + 8;
    const stampBottomY = height - (bodyTop + (bodyH - stampSize) / 2 + stampSize);
    page.drawImage(carimboImg, {
      x: stampX,
      y: stampBottomY,
      width: stampSize,
      height: stampSize,
      opacity: 0.9,
    });

    const textX = stampX + stampSize + 7;
    const textW = layout.x + layout.w - textX - 5;
    const base = bodyTop + 13;

    drawFittedText(page, 'RECEBIDO DIGITALMENTE', textX, base, {
      font: fontBold,
      color: navy,
      size: 6.5,
      minSize: 5.0,
      maxWidth: textW,
    });
    drawFittedText(page, `Envio aluno: ${dataEnvioStr}`, textX, base + 11, {
      font,
      color: muted,
      size: 6.2,
      minSize: 4.8,
      maxWidth: textW,
    });
    drawFittedText(page, `Deferido em: ${deferidoEmStr}`, textX, base + 22, {
      font: fontBold,
      color: green,
      size: 6.5,
      minSize: 5.0,
      maxWidth: textW,
    });
    drawFittedText(page, `Por: ${deferidoNome}`, textX, base + 33, {
      font: fontBold,
      color: navy,
      size: 6.4,
      minSize: 4.8,
      maxWidth: textW,
    });
  } else {
    const innerX = layout.x + 8;
    const innerW = layout.w - 16;
    const midY = bodyTop + 18;
    drawFittedText(page, `Envio do estudante: ${dataEnvioStr}`, innerX, midY, {
      font,
      color: muted,
      size: 7.2,
      minSize: 5.5,
      maxWidth: innerW,
      align: 'center',
    });
    drawFittedText(
      page,
      aluno.status === 'REPROVADO'
        ? 'Indeferido pela SEMEC'
        : aluno.status === 'PENDENTE_CORRECAO'
        ? 'Pendente de Correção'
        : 'Aguardando deferimento da SEMEC',
      innerX,
      midY + 14,
      {
        font: fontBold,
        color: navy,
        size: 7.0,
        minSize: 5.5,
        maxWidth: innerW,
        align: 'center',
      }
    );
  }
}

async function defaultAssetLoader(path: string): Promise<ArrayBuffer> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Não foi possível carregar o recurso: ${path}`);
  return res.arrayBuffer();
}

/**
 * Monta os bytes do PDF oficial (Anexo I para 75% ou Anexo II + III para 100%).
 * Aceita `assetLoader` opcional para permitir testes automatizados em Node.
 */
export async function buildPdfRequerimentoBytes(
  aluno: AlunoCadastro,
  assetLoader: (path: string) => Promise<ArrayBuffer> = defaultAssetLoader
): Promise<Uint8Array> {
  const is100 = aluno.faixaReembolso === '100%';
  const templateUrl = is100
    ? '/templates/requerimento-100-anexo-ii-iii.pdf'
    : '/templates/requerimento-75-anexo-i.pdf';

  const existingPdfBytes = await assetLoader(templateUrl);
  const pdfDoc = await PDFDocument.load(existingPdfBytes);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const textColor = rgb(0.05, 0.24, 0.65);

  let carimboImg: PDFImage | null = null;
  try {
    const carimboBytes = await assetLoader('/carimbo-semec.png');
    carimboImg = await pdfDoc.embedPng(carimboBytes);
  } catch {
    carimboImg = null;
  }

  const pages = pdfDoc.getPages();
  const page1 = pages[0];

  const drawText = (
    page: PDFPage,
    text: string | undefined,
    x: number,
    yFromTop: number,
    size = 10,
    bold = false,
    maxWidth?: number
  ) => {
    drawFittedText(page, text, x, yFromTop, {
      font: bold ? fontBold : font,
      color: textColor,
      size,
      minSize: 6.0,
      maxWidth,
    });
  };

  const dataRef = dayjs(
    aluno.dataEnvio || aluno.assinaturaFacial?.dataHora || aluno.dataAtualizacao || undefined
  );
  const dia = dataRef.format('DD');
  const mesNome = MESES_PT[dataRef.month()];
  const ano = dataRef.format('YYYY');
  const dataFormatada = dataRef.format('DD/MM/YYYY');

  if (!is100) {
    // ================= PÁGINA 1: ANEXO I (75%) =================
    if (aluno.tipoSolicitacao === 'CADASTRO') {
      drawText(page1, 'X', 79, 80, 11, true);
    } else {
      drawText(page1, 'X', 79, 98, 11, true);
    }

    drawText(page1, aluno.nome, 100, 199, 10.5, true, 415);
    drawText(page1, aluno.rg, 102, 219, 10, false, 150);
    drawText(page1, aluno.cpf, 305, 219, 10, false, 180);
    drawText(page1, aluno.endereco, 170, 239, 10, false, 315);
    drawText(page1, aluno.numero, 502, 239, 10, false, 40);
    drawText(page1, aluno.bairro, 102, 259, 10, false, 195);
    drawText(page1, aluno.curso, 102, 279, 10, false, 295);
    drawText(page1, aluno.instituicao, 86, 299, 10, false, 395);
    drawText(page1, aluno.cidadeInstituicao, 102, 320, 10, false, 260);

    drawText(page1, aluno.agencia, 355, 389, 10, false, 165);
    drawText(page1, aluno.conta, 128, 408, 10, false, 260);

    drawText(page1, dia, 138, 585, 10);
    drawText(page1, mesNome, 195, 585, 10);
    drawText(page1, ano, 310, 585, 10);

    drawAssinaturaFacial(
      page1,
      aluno,
      { x: 124, w: 226, line1Y: 604, line2Y: 612, maxSize: 6.8, minSize: 4.8 },
      fontBold,
      font,
      textColor
    );

    drawText(page1, aluno.telefone, 165, 646, 10, false, 215);
    drawText(page1, aluno.email, 165, 661, 10, false, 215);

    // Caixa Protocolo (Anexo I - Pág 1)
    drawProtocoloBox(
      page1,
      aluno,
      carimboImg,
      { mode: 'VERTICAL', x: 395.3, yTop: 551, w: 132.5, h: 114 },
      font,
      fontBold
    );

    // ================= PÁGINA 2: TERMO DE CIÊNCIA (75%) =================
    if (pages.length >= 2) {
      drawAssinaturaFacial(
        pages[1],
        aluno,
        { x: 99, w: 161, line1Y: 680.2, line2Y: 686.0, maxSize: 5.2, minSize: 4.3 },
        fontBold,
        font,
        textColor
      );
      drawFittedText(pages[1], dataFormatada, 443, 684, {
        font,
        color: textColor,
        size: 10,
        maxWidth: 83,
        align: 'center',
      });
    }
  } else {
    // ================= PÁGINA 1: ANEXO II (100%) =================
    if (aluno.tipoSolicitacao === 'CADASTRO') {
      drawText(page1, 'X', 74, 65, 11, true);
    } else {
      drawText(page1, 'X', 74, 83, 11, true);
    }

    drawText(page1, aluno.nome, 100, 186, 10.5, true, 415);
    drawText(page1, aluno.rg, 102, 206, 10, false, 150);
    drawText(page1, aluno.cpf, 305, 206, 10, false, 180);
    drawText(page1, aluno.endereco, 170, 226, 10, false, 315);
    drawText(page1, aluno.numero, 502, 226, 10, false, 40);
    drawText(page1, aluno.bairro, 102, 246, 10, false, 195);
    drawText(page1, aluno.curso, 102, 266, 10, false, 295);
    drawText(page1, aluno.instituicao, 86, 286, 10, false, 395);
    drawText(page1, aluno.cidadeInstituicao, 102, 307, 10, false, 260);

    drawText(page1, aluno.agencia, 355, 376, 10, false, 165);
    drawText(page1, aluno.conta, 128, 395, 10, false, 260);

    drawText(page1, dia, 138, 597, 10);
    drawText(page1, mesNome, 195, 597, 10);
    drawText(page1, ano, 310, 597, 10);

    // Linha de assinatura fica em yTop = 623.0 — desenha acima sem cruzar a linha
    drawAssinaturaFacial(
      page1,
      aluno,
      { x: 115, w: 235, line1Y: 611.5, line2Y: 619.5, maxSize: 6.8, minSize: 4.8 },
      fontBold,
      font,
      textColor
    );

    drawText(page1, aluno.telefone, 165, 659, 10, false, 220);
    drawText(page1, aluno.email, 165, 674, 10, false, 220);

    // Caixa Protocolo (Anexo II - Pág 1)
    drawProtocoloBox(
      page1,
      aluno,
      carimboImg,
      { mode: 'VERTICAL', x: 397.4, yTop: 562.8, w: 133.9, h: 113.3 },
      font,
      fontBold
    );

    // ================= PÁGINA 2: TERMO DE CIÊNCIA (100%) =================
    if (pages.length >= 2) {
      drawAssinaturaFacial(
        pages[1],
        aluno,
        { x: 91, w: 166, line1Y: 692.4, line2Y: 698.3, maxSize: 5.2, minSize: 4.3 },
        fontBold,
        font,
        textColor
      );
      drawFittedText(pages[1], dataFormatada, 445, 695.5, {
        font,
        color: textColor,
        size: 10,
        maxWidth: 84,
        align: 'center',
      });
    }

    // ================= PÁGINA 3: ANEXO III (DECLARAÇÃO MEMBROS E RENDA) =================
    if (pages.length >= 3) {
      const page3 = pages[2];
      drawText(page3, aluno.nome, 86, 142, 10, true, 434);
      drawText(page3, aluno.rg, 86, 155, 10, false, 114);
      drawText(page3, aluno.curso, 75, 169, 10, false, 202);
      drawText(page3, aluno.cidadeInstituicao, 345, 169, 10, false, 158);

      const membrosLista =
        aluno.membrosFamilia && aluno.membrosFamilia.length > 0
          ? aluno.membrosFamilia
          : [
              {
                nomeCompleto: `${aluno.nome} (sem outros membros declarados)`,
                dataNasc: '-',
                parentesco: 'Requerente',
                profissao: 'Estudante',
                renda: 0,
              },
            ];

      const startY = 246;
      const rowHeight = 12.9;

      membrosLista.slice(0, 16).forEach((m, index) => {
        const y = startY + index * rowHeight;
        drawText(page3, m.nomeCompleto, 69, y, 8.0, false, 134);
        drawText(page3, m.dataNasc, 210, y, 8.0, false, 47);
        drawText(page3, m.parentesco, 263, y, 8.0, false, 84);
        drawText(page3, m.profissao, 353, y, 8.0, false, 88);
        drawText(page3, `R$ ${formatCurrency(m.renda)}`, 448, y, 8.0, false, 80);
      });

      drawText(page3, 'X', 74, 480.5, 10, true);
      drawText(page3, dia, 132, 544, 10);
      drawText(page3, mesNome, 190, 544, 10);
      drawText(page3, ano, 308, 544, 10);
      drawText(page3, aluno.rg, 96, 595, 10, false, 155);
      drawText(page3, aluno.cpf, 96, 620, 10, false, 155);

      // Linha de assinatura Anexo III em yTop = 651.6 (x=66.5..259.0)
      drawAssinaturaFacial(
        page3,
        aluno,
        { x: 67, w: 191, line1Y: 640.5, line2Y: 648.5, maxSize: 6.2, minSize: 4.5 },
        fontBold,
        font,
        textColor
      );

      // Caixa Protocolo (Anexo III - Pág 3)
      drawProtocoloBox(
        page3,
        aluno,
        carimboImg,
        { mode: 'HORIZONTAL', x: 351.4, yTop: 560.9, w: 180.0, h: 91.4 },
        font,
        fontBold
      );
    }
  }

  return pdfDoc.save();
}

/**
 * Gera o Requerimento Oficial (Anexo I para 75% ou Anexo II + III para 100%)
 * preenchendo diretamente sobre o PDF original da Prefeitura de Capivari.
 */
export async function gerarPdfRequerimento(aluno: AlunoCadastro): Promise<void> {
  const pdfBytes = await buildPdfRequerimentoBytes(aluno);
  const is100 = aluno.faixaReembolso === '100%';
  const sufixo = is100 ? 'Anexo_II_III_100porcento' : 'Anexo_I_75porcento';
  const nomeLimpo = aluno.nome.replace(/[^a-zA-Z0-9]/g, '_');
  downloadBlob(pdfBytes, `Requerimento_${sufixo}_${nomeLimpo}.pdf`);
}

/**
 * Gera o Anexo IV (Protocolo da Nota Fiscal de Transporte Mensal + Recibo)
 * preenchendo diretamente sobre o PDF original da Prefeitura de Capivari.
 */
export async function gerarPdfAnexoIV(
  protocolo: ProtocoloMensal,
  aluno?: AlunoCadastro
): Promise<void> {
  const existingPdfBytes = await fetch('/templates/anexo-iv-protocolo.pdf').then((res) => {
    if (!res.ok) throw new Error('Não foi possível carregar o modelo Anexo IV.');
    return res.arrayBuffer();
  });

  const pdfDoc = await PDFDocument.load(existingPdfBytes);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  // Cor azul caneta institucional para todos os campos digitados
  const textColor = rgb(0.05, 0.24, 0.65);

  const page = pdfDoc.getPages()[0];
  const { height } = page.getSize();

  const drawText = (text: string | undefined, x: number, yFromTop: number, size = 10, bold = false) => {
    if (!text) return;
    page.drawText(String(text), {
      x,
      y: height - yFromTop,
      size,
      font: bold ? fontBold : font,
      color: textColor,
    });
  };

  const nome = protocolo.alunoNome || aluno?.nome || '';
  const rg = protocolo.alunoRg || aluno?.rg || '';
  const cpf = protocolo.alunoCpf || aluno?.cpf || '';
  const curso = protocolo.alunoCurso || aluno?.curso || '';
  const instituicao = protocolo.alunoInstituicao || aluno?.instituicao || '';
  const cidade = protocolo.alunoCidadeInstituicao || aluno?.cidadeInstituicao || '';
  const empresa =
    protocolo.empresaTransporte ||
    (protocolo.tipoTransporte === 'FRETADO' ? 'Empresa de Transporte Fretado' : 'Linha Circular / Regular');
  const numNf =
    protocolo.nfNumero ||
    (protocolo.cupons ? `Lote (${protocolo.cupons.length} cupons)` : '');

  const [anoRef, mesRefNum] = (protocolo.mesReferencia || '2026-11').split('-');
  const mesRefNome = MESES_PT[Math.max(0, Number(mesRefNum) - 1)] || mesRefNum;

  const valTotal = formatCurrency(protocolo.valorTotalComprovado);
  const valIndividual = formatCurrency(protocolo.valorIndividualNf ?? protocolo.valorTotalComprovado);
  const dataEnvio = dayjs(protocolo.dataEnvio);

  // ================= PARTE SUPERIOR: ANEXO IV =================
  // Caixa Protocolo (topo direito)
  drawText(protocolo.codigoHash, 434, 52, 9.5, true);
  drawText(dataEnvio.format('DD/MM/YYYY HH:mm'), 434, 67, 8.5);

  // Eu, [NOME COMPLETO]
  drawText(nome, 62, 160, 10.5, true);
  // RG nº [RG], CPF nº [CPF]
  drawText(rg, 78, 198, 10);
  drawText(cpf, 282, 198, 10);
  // curso de [CURSO]
  drawText(curso, 265, 223, 10);
  // Instituição de Ensino [INSTITUICAO]
  drawText(instituicao, 182, 248, 10);
  // na cidade de [CIDADE]
  drawText(cidade, 45, 273, 10);

  // Empresa de transporte: [EMPRESA]
  drawText(empresa, 178, 335, 10);
  // N° da NF: [NF]   Ref. Mês: [MES] / [ANO]
  drawText(numNf, 98, 370, 10);
  drawText(mesRefNome, 278, 370, 10);
  drawText(anoRef, 425, 370, 10);
  // Valor TOTAL NF R$: [TOTAL]   Valor INDIVIDUAL NF R$: [INDIVIDUAL]
  drawText(valTotal, 155, 405, 10, true);
  drawText(valIndividual, 438, 405, 10, true);

  // Data: [DD] / [MM] / [AAAA]
  drawText(dataEnvio.format('DD'), 80, 440, 10);
  drawText(dataEnvio.format('MM'), 134, 440, 10);
  drawText(dataEnvio.format('YYYY'), 184, 440, 10);

  // ================= PARTE INFERIOR: RECIBO PROTOCOLO =================
  // Estudante: [NOME]
  drawText(nome, 108, 567, 10, true);
  // Empresa de Transporte: [EMPRESA]
  drawText(empresa, 180, 603, 10);
  // N° da NF: [NF]   Ref. Mês: [MES] / [ANO]
  drawText(numNf, 98, 639, 10);
  drawText(mesRefNome, 318, 639, 10);
  drawText(anoRef, 465, 639, 10);
  // Valor TOTAL NF R$: [TOTAL]
  drawText(valTotal, 158, 675, 10, true);
  // Valor INDIVIDUAL NF R$: [INDIVIDUAL]
  drawText(valIndividual, 188, 710, 10, true);

  // Caixa Protocolo (inferior direito)
  drawText(protocolo.codigoHash, 402, 705, 9.5, true);
  drawText(dataEnvio.format('DD/MM/YYYY HH:mm'), 402, 720, 8.5);

  const pdfBytes = await pdfDoc.save();
  downloadBlob(pdfBytes, `Anexo_IV_Protocolo_${protocolo.codigoHash}.pdf`);
}
