import api from "./api";

export type TipoRelatorio =
  | "resumo-financeiro"
  | "servicos-mais-realizados"
  | "agenda-mensal"
  | "comparativo-financeiro"
  | "recorrencia-clientes"
  | "clientes-sem-retorno"
  | "perdas-financeiras"
  | "projecao-faturamento"
  | "ranking-clientes"
  | "faturamento-servico"
  | "horarios-demanda"
  | "desempenho-geral"
  | "nexo-insights"
  | "situacao-pagamentos";

export type PeriodoRelatorio = { inicio: string; fim: string };

export async function gerarRelatorioPdf(
  tipo: TipoRelatorio,
  ano: number,
  mes: number,
  idioma: "pt" | "en" = "pt",
  periodo?: PeriodoRelatorio,
) {
  const response = await api.get<Blob>(`Relatorios/${tipo}`, {
    params: { ano, mes, idioma, ...periodo },
    responseType: "blob",
    timeout: 20_000,
  });

  return response.data;
}

export function nomeArquivoRelatorio(
  tipo: TipoRelatorio,
  ano: number,
  mes: number,
  periodo?: PeriodoRelatorio,
) {
  if (periodo) return `${tipo}-${periodo.inicio}_${periodo.fim}.pdf`;
  return `${tipo}-${ano.toString().padStart(4, "0")}-${mes
    .toString()
    .padStart(2, "0")}.pdf`;
}

export async function obterDiasComMovimento(signal?: AbortSignal): Promise<string[]> {
  const response = await api.get<string[]>("Relatorios/periodos-disponiveis", {signal});
  if (!Array.isArray(response.data)) throw new Error("Resposta inválida de períodos");
  return [...new Set(response.data.filter(d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort().reverse();
}
