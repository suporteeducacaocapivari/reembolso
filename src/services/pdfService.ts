import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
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
 * Gera o Requerimento Oficial (Anexo I para 75% ou Anexo II + III para 100%)
 * preenchendo diretamente sobre o PDF original da Prefeitura de Capivari.
 */
export async function gerarPdfRequerimento(aluno: AlunoCadastro): Promise<void> {
  const is100 = aluno.faixaReembolso === '100%';
  const templateUrl = is100
    ? '/templates/requerimento-100-anexo-ii-iii.pdf'
    : '/templates/requerimento-75-anexo-i.pdf';

  const existingPdfBytes = await fetch(templateUrl).then((res) => {
    if (!res.ok) throw new Error(`Não foi possível carregar o modelo: ${templateUrl}`);
    return res.arrayBuffer();
  });

  const pdfDoc = await PDFDocument.load(existingPdfBytes);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  // Cor azul caneta institucional para todos os campos digitados
  const textColor = rgb(0.05, 0.24, 0.65);

  const carimboFacial = aluno.assinaturaFacial
    ? `Assinado facialmente | ${aluno.assinaturaFacial.hashAssinatura} | ${dayjs(aluno.assinaturaFacial.dataHora).format('DD/MM/YYYY HH:mm')}`
    : undefined;

  const pages = pdfDoc.getPages();
  const page1 = pages[0];

  const drawText = (
    page: typeof page1,
    text: string | undefined,
    x: number,
    yFromTop: number,
    size = 10,
    bold = false
  ) => {
    if (!text) return;
    const { height } = page.getSize();
    page.drawText(String(text), {
      x,
      y: height - yFromTop,
      size,
      font: bold ? fontBold : font,
      color: textColor,
    });
  };

  const agora = dayjs();
  const dia = agora.format('DD');
  const mesNome = MESES_PT[agora.month()];
  const ano = agora.format('YYYY');
  const dataFormatada = agora.format('DD/MM/YYYY');

  if (!is100) {
    // ================= PÁGINA 1: ANEXO I (75%) =================
    if (aluno.tipoSolicitacao === 'CADASTRO') {
      drawText(page1, 'X', 79, 80, 11, true);
    } else {
      drawText(page1, 'X', 79, 98, 11, true);
    }

    drawText(page1, aluno.nome, 100, 199, 10.5, true);
    drawText(page1, aluno.rg, 102, 219, 10);
    drawText(page1, aluno.cpf, 305, 219, 10);
    drawText(page1, aluno.endereco, 170, 239, 10);
    drawText(page1, aluno.numero, 502, 239, 10);
    drawText(page1, aluno.bairro, 102, 259, 10);
    drawText(page1, aluno.curso, 102, 279, 10);
    drawText(page1, aluno.instituicao, 86, 299, 10);
    drawText(page1, aluno.cidadeInstituicao, 102, 320, 10);

    drawText(page1, aluno.agencia, 355, 389, 10);
    drawText(page1, aluno.conta, 128, 408, 10);

    drawText(page1, dia, 138, 585, 10);
    drawText(page1, mesNome, 195, 585, 10);
    drawText(page1, ano, 310, 585, 10);

    if (carimboFacial) {
      drawText(page1, carimboFacial, 128, 616, 7.5, true);
    }

    drawText(page1, aluno.telefone, 165, 646, 10);
    drawText(page1, aluno.email, 165, 661, 10);

    // ================= PÁGINA 2: TERMO DE CIÊNCIA (75%) =================
    if (pages.length >= 2) {
      if (carimboFacial) {
        drawText(pages[1], carimboFacial, 92, 684, 7.0, true);
      }
      drawText(pages[1], dataFormatada, 455, 684, 10);
    }
  } else {
    // ================= PÁGINA 1: ANEXO II (100%) =================
    if (aluno.tipoSolicitacao === 'CADASTRO') {
      drawText(page1, 'X', 74, 65, 11, true);
    } else {
      drawText(page1, 'X', 74, 83, 11, true);
    }

    drawText(page1, aluno.nome, 100, 186, 10.5, true);
    drawText(page1, aluno.rg, 102, 206, 10);
    drawText(page1, aluno.cpf, 305, 206, 10);
    drawText(page1, aluno.endereco, 170, 226, 10);
    drawText(page1, aluno.numero, 502, 226, 10);
    drawText(page1, aluno.bairro, 102, 246, 10);
    drawText(page1, aluno.curso, 102, 266, 10);
    drawText(page1, aluno.instituicao, 86, 286, 10);
    drawText(page1, aluno.cidadeInstituicao, 102, 307, 10);

    drawText(page1, aluno.agencia, 355, 376, 10);
    drawText(page1, aluno.conta, 128, 395, 10);

    drawText(page1, dia, 138, 597, 10);
    drawText(page1, mesNome, 195, 597, 10);
    drawText(page1, ano, 310, 597, 10);

    if (carimboFacial) {
      drawText(page1, carimboFacial, 128, 628, 7.5, true);
    }

    drawText(page1, aluno.telefone, 165, 659, 10);
    drawText(page1, aluno.email, 165, 674, 10);

    // ================= PÁGINA 2: TERMO DE CIÊNCIA (100%) =================
    if (pages.length >= 2) {
      if (carimboFacial) {
        drawText(pages[1], carimboFacial, 92, 695, 7.0, true);
      }
      drawText(pages[1], dataFormatada, 455, 695, 10);
    }

    // ================= PÁGINA 3: ANEXO III (DECLARAÇÃO MEMBROS E RENDA) =================
    if (pages.length >= 3) {
      const page3 = pages[2];
      drawText(page3, aluno.nome, 86, 142, 10, true);
      drawText(page3, aluno.rg, 86, 155, 10);
      drawText(page3, aluno.curso, 75, 169, 10);
      drawText(page3, aluno.cidadeInstituicao, 345, 169, 10);

      const membros = aluno.membrosFamilia || [];
      const startY = 246;
      const rowHeight = 12.9;

      membros.slice(0, 16).forEach((m, index) => {
        const y = startY + index * rowHeight;
        drawText(page3, m.nomeCompleto, 70, y, 8.2);
        drawText(page3, m.dataNasc, 210, y, 8.2);
        drawText(page3, m.parentesco, 263, y, 8.2);
        drawText(page3, m.profissao, 353, y, 8.2);
        drawText(page3, `R$ ${formatCurrency(m.renda)}`, 448, y, 8.2);
      });

      drawText(page3, 'X', 74, 482, 10, true);
      drawText(page3, dia, 132, 544, 10);
      drawText(page3, mesNome, 190, 544, 10);
      drawText(page3, ano, 308, 544, 10);
      drawText(page3, aluno.rg, 96, 595, 10);
      drawText(page3, aluno.cpf, 96, 620, 10);
      if (carimboFacial) {
        drawText(page3, carimboFacial, 96, 645, 7.0, true);
      }
    }
  }

  const pdfBytes = await pdfDoc.save();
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
