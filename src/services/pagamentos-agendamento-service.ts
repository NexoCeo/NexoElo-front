import api from "./api";
import { normalizeUserData } from "@/context/UserContext";

export type ModalidadePagamento = "PRESENCIAL" | "ONLINE" | "AMBOS";
export type ConfiguracaoPagamento = {
  Modalidade: ModalidadePagamento;
  OnlineDisponivel: boolean;
  ContaConectada: boolean;
  ContaAsaas?: string | null;
  Diagnostico?: { Codigo: string; Mensagem: string; Etapa?: string; HttpAsaas?: number; CodigoAsaas?: string; Situacao?: { General?: string; CommercialInfo?: string; BankAccountInfo?: string; Documentation?: string } } | null;
  TarifaCartaoBps?: number;
  TarifaCartaoFixaCentavos?: number;
  TarifaPixCentavos?: number;
};

// Mesmo arredondamento do backend. Esta é uma prévia; o backend define o valor final.
export type MeioOnline = "PIX" | "CREDIT_CARD";
export type CadastroAsaas = {
  Nome: string; Email: string; CpfCnpj: string; Nascimento: string; TipoEmpresa: string;
  Celular: string; RendaMensal: number; Rua: string; Numero: string; Bairro: string; Cep: string; Complemento: string;
};
export type DocumentoAsaas = { tipo?: string; status?: string; descricao?: string; url?: string | null };
export function calcularTotalOnline(valorServico: number, config: ConfiguracaoPagamento, meio: MeioOnline = "CREDIT_CARD") {
  const centavos = Math.round(valorServico * 100);
  const percentual = meio === "PIX" ? 0 : (config.TarifaCartaoBps ?? 299);
  const fixa = meio === "PIX" ? (config.TarifaPixCentavos ?? 199) : (config.TarifaCartaoFixaCentavos ?? 49);
  if (!Number.isSafeInteger(centavos) || centavos <= 0 ||
      !Number.isSafeInteger(percentual) || percentual < 0 || percentual >= 10000 ||
      !Number.isSafeInteger(fixa) || fixa < 0) return null;
  const totalCentavos = Math.ceil((centavos + fixa) * 10000 / (10000 - percentual));
  return {
    valorServico: centavos / 100,
    tarifa: (totalCentavos - centavos) / 100,
    total: totalCentavos / 100,
  };
}

export async function consultarPagamentoPublico(recebedorId: number) {
  const { data } = await api.get<ConfiguracaoPagamento>(`/pagamentos-agendamento/configuracao/${recebedorId}`);
  return data;
}
export async function consultarMinhaConfiguracaoPagamento() {
  const { data } = await api.post<ConfiguracaoPagamento>("/pagamentos-agendamento/minha-configuracao");
  return data;
}
export async function salvarModalidadePagamento(modalidade: ModalidadePagamento): Promise<ConfiguracaoPagamento> {
  const response = await api.put<ConfiguracaoPagamento>("/pagamentos-agendamento/minha-configuracao", { Modalidade: modalidade });
  // Compatibilidade durante a implantação: o backend anterior respondia 204.
  if (response.status === 204) {
    const { data } = await api.get<ConfiguracaoPagamento>("/pagamentos-agendamento/minha-configuracao");
    return data;
  }
  return response.data;
}
export async function consultarDadosCadastraisAsaas(): Promise<CadastroAsaas> {
  const { data } = await api.get<CadastroAsaas>("/pagamentos-agendamento/dados-cadastrais");
  return normalizeUserData(data);
}
export async function salvarDadosCadastraisAsaas(cadastro: CadastroAsaas) {
  await api.put("/pagamentos-agendamento/dados-cadastrais", normalizeUserData(cadastro));
}
export async function conectarContaRecebedora(cadastro: CadastroAsaas) {
  await api.post("/pagamentos-agendamento/conectar-asaas", normalizeUserData(cadastro));
}
export async function consultarDocumentosAsaas() {
  const { data } = await api.get<DocumentoAsaas[]>("/pagamentos-agendamento/documentos-asaas");
  return data;
}
export async function registrarPagamentoPresencial(agendamentoId: number) {
  await api.post(`/pagamentos-agendamento/agendamento/${agendamentoId}/presencial`);
}
export async function iniciarPagamentoOnline(agendamentoId: number, meio?: MeioOnline, totalEsperado?: number) {
  const { data } = await api.post<{url: string}>(`/pagamentos-agendamento/agendamento/${agendamentoId}/checkout`, { ...(meio ? { Meio: meio } : {}), ...(totalEsperado !== undefined ? {TotalEsperadoCentavos: Math.round(totalEsperado * 100)} : {}) });
  if (!data.url) throw new Error("O Asaas não retornou uma página de pagamento.");
  window.location.assign(data.url);
}
export type EstadoPagamento = {
  status: "NAO_INICIADO" | "PENDENTE" | "PAGO" | "FALHOU" | "REEMBOLSADO";
  metodo?: "PRESENCIAL" | "ONLINE";
  valor: number;
};
export async function consultarPagamentoAgendamento(id: number) {
  const { data } = await api.get<EstadoPagamento>(`/pagamentos-agendamento/agendamento/${id}`);
  return data;
}

export type PagamentoPresencialPendente = {
  AgendamentoId: number;
  Cliente: string;
  Valor: number;
  DataAgendamento: string;
};
export async function listarPagamentosPresenciaisPendentes() {
  const { data } = await api.get<PagamentoPresencialPendente[]>("/pagamentos-agendamento/pendentes");
  return data;
}
export async function confirmarRecebimentoPresencial(agendamentoId: number) {
  await api.patch(`/pagamentos-agendamento/agendamento/${agendamentoId}/confirmar-presencial`);
}

export type RepasseAsaas = {
  Habilitado: boolean; ContaDisponivel: boolean; Ativo: boolean; Elegivel?: boolean;
  Saldo?: number | null; TipoChave?: string; ChaveMascarada?: string;
  UltimoStatus?: string | null; UltimoValor?: number | null;
};
export async function consultarRepassesAsaas() {
  const {data} = await api.get<RepasseAsaas>("/pagamentos-agendamento/repasses");
  return data;
}
export async function configurarRepassesAsaas(ativo: boolean, autorizou: boolean) {
  const {data} = await api.put<RepasseAsaas>("/pagamentos-agendamento/repasses",{Ativo:ativo,Autorizou:autorizou});
  return data;
}
