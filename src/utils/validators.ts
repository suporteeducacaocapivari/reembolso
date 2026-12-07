import dayjs from 'dayjs';

/** Salário mínimo nacional de referência (atualizável via env) */
export const SALARIO_MINIMO_ATUAL = Number(import.meta.env.VITE_SALARIO_MINIMO || 1518);
export const TETO_RENDA_FAIXA_100 = Number((SALARIO_MINIMO_ATUAL * 2.5).toFixed(2));

export function limparDigitos(valor: string): string {
  return (valor || '').replace(/\D/g, '');
}

export function formatarCpf(valor: string): string {
  const d = limparDigitos(valor).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

export function formatarTelefone(valor: string): string {
  const d = limparDigitos(valor).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7, 11)}`;
}

export function formatarCnpj(valor: string): string {
  const d = limparDigitos(valor).slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12, 14)}`;
}

export function formatarCep(valor: string): string {
  const d = limparDigitos(valor).slice(0, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

export interface ResultadoCep {
  ok: boolean;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  error?: string;
}

/**
 * Consulta gratuita de CEP via ViaCEP com fallback automático para BrasilAPI.
 * Não exige API Key e não possui custos.
 */
export async function buscarEnderecoPorCep(cep: string): Promise<ResultadoCep> {
  const digits = limparDigitos(cep);
  if (digits.length !== 8) {
    return { ok: false, error: 'Informe um CEP válido com 8 dígitos.' };
  }

  // 1. ViaCEP (gratuito)
  try {
    const resp = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
    if (resp.ok) {
      const json = await resp.json();
      if (json.erro) {
        return { ok: false, error: 'CEP não encontrado.' };
      }
      return {
        ok: true,
        logradouro: json.logradouro || '',
        bairro: json.bairro || '',
        localidade: json.localidade || '',
        uf: json.uf || '',
      };
    }
  } catch {
    // tenta fallback
  }

  // 2. Fallback BrasilAPI (gratuito)
  try {
    const resp = await fetch(`https://brasilapi.com.br/api/cep/v1/${digits}`);
    if (resp.ok) {
      const json = await resp.json();
      return {
        ok: true,
        logradouro: json.street || '',
        bairro: json.neighborhood || '',
        localidade: json.city || '',
        uf: json.state || '',
      };
    }
  } catch {
    // falha de rede
  }

  return { ok: false, error: 'Não foi possível consultar o CEP agora. Preencha o endereço manualmente.' };
}

/**
 * Gera link direto do WhatsApp (wa.me) com DDI 55 e mensagem pré-preenchida.
 */
export function gerarLinkWhatsApp(telefone?: string, mensagem?: string): string | null {
  const digits = limparDigitos(telefone || '');
  if (digits.length < 10) return null;
  const comDdi = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  const query = mensagem ? `?text=${encodeURIComponent(mensagem)}` : '';
  return `https://wa.me/${comDdi}${query}`;
}

export function validarCpf(cpf: string): boolean {
  const digits = limparDigitos(cpf);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let soma = 0;
  for (let i = 0; i < 9; i++) {
    soma += Number(digits[i]) * (10 - i);
  }
  let resto = (soma * 10) % 11;
  if (resto === 10 || resto === 11) resto = 0;
  if (resto !== Number(digits[9])) return false;

  soma = 0;
  for (let i = 0; i < 10; i++) {
    soma += Number(digits[i]) * (11 - i);
  }
  resto = (soma * 10) % 11;
  if (resto === 10 || resto === 11) resto = 0;
  return resto === Number(digits[10]);
}

const MESES_LABELS = [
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

export interface OpcaoMesReferencia {
  value: string; // YYYY-MM
  label: string; // Ex: "Dezembro / 2026"
}

/**
 * Gera dinamicamente os meses de referência disponíveis (mês atual + últimos 3 meses = 90 dias,
 * conforme Art. 4º §4º da Lei Municipal nº 5.103/2017).
 */
export function gerarMesesReferenciaDisponiveis(quantidade = 4): OpcaoMesReferencia[] {
  const hoje = dayjs();
  const lista: OpcaoMesReferencia[] = [];
  for (let i = 0; i < quantidade; i++) {
    const d = hoje.subtract(i, 'month');
    lista.push({
      value: d.format('YYYY-MM'),
      label: `${MESES_LABELS[d.month()]} / ${d.year()}`,
    });
  }
  return lista;
}

export function formatarMesReferencia(mesRef: string): string {
  const [ano, mes] = (mesRef || '').split('-');
  const idx = Number(mes) - 1;
  if (!ano || isNaN(idx) || idx < 0 || idx > 11) return mesRef;
  return `${MESES_LABELS[idx]} / ${ano}`;
}

export function isUuid(value?: string): boolean {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export interface StatusJanela {
  aberta: boolean;
  motivo?: string;
}

export function avaliarJanelaRecadastro(config: {
  recadastroAtivo: boolean;
  recadastroInicio: string;
  recadastroFim: string;
  mensagemBloqueioRecadastro?: string;
}): StatusJanela {
  if (!config.recadastroAtivo) {
    return {
      aberta: false,
      motivo:
        config.mensagemBloqueioRecadastro ||
        'O período de Cadastro e Recadastro está temporariamente fechado pela SEMEC Capivari.',
    };
  }
  const hoje = dayjs().format('YYYY-MM-DD');
  if (config.recadastroInicio && hoje < config.recadastroInicio) {
    return {
      aberta: false,
      motivo: `O período de Cadastro/Recadastro iniciará em ${dayjs(config.recadastroInicio).format('DD/MM/YYYY')}.`,
    };
  }
  if (config.recadastroFim && hoje > config.recadastroFim) {
    return {
      aberta: false,
      motivo:
        config.mensagemBloqueioRecadastro ||
        `O prazo de Cadastro/Recadastro encerrou em ${dayjs(config.recadastroFim).format('DD/MM/YYYY')}.`,
    };
  }
  return { aberta: true };
}

export function avaliarJanelaPrestacao(
  config: {
    prestacaoAtiva: boolean;
    prestacaoDiaInicio: number;
    prestacaoDiaLimite: number;
    janelasMensais?: Record<string, { ativo: boolean; dataInicio: string; dataFim: string }>;
    mensagemBloqueioPrestacao?: string;
  },
  mesReferencia?: string
): StatusJanela {
  if (!config.prestacaoAtiva) {
    return {
      aberta: false,
      motivo:
        config.mensagemBloqueioPrestacao ||
        'O envio mensal de Notas Fiscais e Cupons está temporariamente pausado pela SEMEC Capivari.',
    };
  }

  // Se houver regra específica configurada no Accordion Mensal para o mês selecionado, ela tem prioridade
  const janelaMes = mesReferencia ? config.janelasMensais?.[mesReferencia] : undefined;
  if (janelaMes) {
    const labelMes = mesReferencia ? formatarMesReferencia(mesReferencia) : '';
    if (!janelaMes.ativo) {
      return {
        aberta: false,
        motivo:
          config.mensagemBloqueioPrestacao ||
          `O envio de comprovantes para ${labelMes} está bloqueado pela SEMEC Capivari.`,
      };
    }
    const hoje = dayjs().format('YYYY-MM-DD');
    if (janelaMes.dataInicio && hoje < janelaMes.dataInicio) {
      return {
        aberta: false,
        motivo: `O envio para ${labelMes} abrirá em ${dayjs(janelaMes.dataInicio).format('DD/MM/YYYY')}.`,
      };
    }
    if (janelaMes.dataFim && hoje > janelaMes.dataFim) {
      return {
        aberta: false,
        motivo:
          config.mensagemBloqueioPrestacao ||
          `O prazo de envio para ${labelMes} encerrou em ${dayjs(janelaMes.dataFim).format('DD/MM/YYYY')}.`,
      };
    }
    return { aberta: true };
  }

  const diaHoje = dayjs().date();
  if (diaHoje < config.prestacaoDiaInicio || diaHoje > config.prestacaoDiaLimite) {
    return {
      aberta: false,
      motivo:
        config.mensagemBloqueioPrestacao ||
        `Envio permitido somente entre o dia ${config.prestacaoDiaInicio} e o dia ${config.prestacaoDiaLimite} de cada mês (hoje é dia ${diaHoje}).`,
    };
  }
  return { aberta: true };
}
