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
  TarifaPixBps?: number;
  TarifaPixMinimaCentavos?: number;
  TarifaPixMaximaCentavos?: number | null;
};

// Mesmo arredondamento do backend. Esta é uma prévia; o backend define o valor final.
export type MeioOnline = "PIX" | "CREDIT_CARD";
export type CadastroAsaas = {
  Nome: string; Email: string; CpfCnpj: string; Nascimento: string; TipoEmpresa: string;
  Celular: string; RendaMensal: number; Rua: string; Numero: string; Bairro: string; Cep: string; Complemento: string;
};
export type DocumentoAsaas = { id?:string; tipo?: string; status?: string; descricao?: string; url?: string | null; envioApi?:boolean };
export function calcularTotalOnline(valorServico: number, config: ConfiguracaoPagamento, meio: MeioOnline = "CREDIT_CARD") {
  const centavos = Math.round(valorServico * 100);
  const percentual = meio === "PIX" ? (config.TarifaPixBps ?? 0) : (config.TarifaCartaoBps ?? 299);
  const fixa = meio === "PIX" ? (config.TarifaPixCentavos ?? 199) : (config.TarifaCartaoFixaCentavos ?? 49);
  if (!Number.isSafeInteger(centavos) || centavos <= 0 ||
      !Number.isSafeInteger(percentual) || percentual < 0 || percentual >= 10000 ||
      !Number.isSafeInteger(fixa) || fixa < 0) return null;
  let totalCentavos = Math.ceil((centavos + fixa) * 10000 / (10000 - percentual));
  if (meio === "PIX" && percentual > 0) {
    const minimo=config.TarifaPixMinimaCentavos ?? 0;
    const maximo=config.TarifaPixMaximaCentavos ?? Number.MAX_SAFE_INTEGER;
    if (!Number.isSafeInteger(minimo) || !Number.isSafeInteger(maximo) || minimo < 0 || maximo < minimo || fixa !== 0) return null;
    const taxa=(total:number)=>Math.min(maximo,Math.max(minimo,Math.ceil(total*percentual/10000)));
    let low=centavos,high=Math.ceil((centavos+minimo)*10000/(10000-percentual));
    while(low<high){const mid=low+Math.floor((high-low)/2);if(mid-taxa(mid)>=centavos)high=mid;else low=mid+1;}
    totalCentavos=low;
  }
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
export async function lerSituacaoContaAsaas() {
  const {data}=await api.get<ConfiguracaoPagamento>("/pagamentos-agendamento/minha-configuracao");
  return data;
}
export async function enviarDocumentoAsaas(id:string,arquivo:File) {
  const form=new FormData();
  form.append("arquivo",arquivo);
  await api.post(`/pagamentos-agendamento/documentos-asaas/${encodeURIComponent(id)}`,form);
}
export async function consultarDocumentosAsaas() {
  const { data } = await api.get<DocumentoAsaas[]>("/pagamentos-agendamento/documentos-asaas");
  return data;
}
export async function registrarPagamentoPresencial(agendamentoId: number) {
  await api.post(`/pagamentos-agendamento/agendamento/${agendamentoId}/presencial`);
}
export async function iniciarPagamentoOnline(agendamentoId: number, meio?: MeioOnline, totalEsperado?: number) {
  const path=`/pagamentos-agendamento/agendamento/${agendamentoId}/checkout`;
  const body={ ...(meio ? { Meio: meio } : {}), ...(totalEsperado !== undefined ? {TotalEsperadoCentavos: Math.round(totalEsperado * 100)} : {}) };
  let data:{url:string};
  try { ({data}=await api.post<{url:string}>(path,body)); }
  catch(error) {
    const novo=(error as {response?:{status?:number;data?:{codigo?:string;valorServico?:number;tarifa?:number;total?:number}}}).response;
    if(novo?.status!==409 || novo.data?.codigo!=="TOTAL_ALTERADO" || typeof novo.data.total!=="number" || typeof novo.data.valorServico!=="number" || typeof novo.data.tarifa!=="number")throw error;
    const moeda=(v:number)=>v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
    if(!window.confirm(`O valor foi atualizado. Confira antes de pagar:\nAgendamento: ${moeda(novo.data.valorServico)}\nTarifa Asaas: ${moeda(novo.data.tarifa)}\nTotal: ${moeda(novo.data.total)}\n\nDeseja continuar com este valor?`))throw error;
    ({data}=await api.post<{url:string}>(path,{...body,TotalEsperadoCentavos:Math.round(novo.data.total*100)}));
  }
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
