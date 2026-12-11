import api from "./api";

export type ModalidadePagamento = "PRESENCIAL" | "ONLINE" | "AMBOS";
export type StripeConnectSituacao = {
  Estado: "NAO_CADASTRADA" | "CONFIGURACAO_INDISPONIVEL" | "CONSULTA_INDISPONIVEL" | "ACAO_NECESSARIA" | "EM_ANALISE" | "HABILITADA" | "RESTRITA" | "PENDENTE";
  CartaoAtivo:boolean; PixAtivo:boolean; RepassesAtivos:boolean;
  PixEstado?: "ATIVO"|"NAO_SOLICITADO"|"EM_ANALISE"|"ACAO_NECESSARIA"|"CONSULTA_INDISPONIVEL";
  PendenciasTitular:number; EmVerificacao:number; RequisitosConsultados:boolean;
};
export type ConfiguracaoPagamento = {
  Modalidade: ModalidadePagamento;
  OnlineDisponivel: boolean;
  ContaConectada: boolean;
  ContaStripe?: string | null;
  Situacao?: StripeConnectSituacao | null;
  PixDisponivel?: boolean;
  CartaoDisponivel?: boolean;
  TarifaCartaoBps?: number;
  TarifaCartaoFixaCentavos?: number;
  TarifaPixCentavos?: number;
  TarifaPixBps?: number;
  TarifaPixMinimaCentavos?: number;
  TarifaPixMaximaCentavos?: number | null;
};

// Mesmo arredondamento do backend. Esta é uma prévia; o backend define o valor final.
export type MeioOnline = "PIX" | "CREDIT_CARD";
export function calcularTotalOnline(valorServico: number, config: ConfiguracaoPagamento, meio: MeioOnline = "CREDIT_CARD") {
  const centavos = Math.round(valorServico * 100);
  const percentual = meio === "PIX" ? (config.TarifaPixBps ?? 119) : (config.TarifaCartaoBps ?? 399);
  const fixa = meio === "PIX" ? (config.TarifaPixCentavos ?? 0) : (config.TarifaCartaoFixaCentavos ?? 39);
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
  const { data } = await api.get<ConfiguracaoPagamento>("/pagamentos-agendamento/minha-configuracao");
  return data;
}
export async function habilitarPixStripe() {
  const {data}=await api.post<{Configuracao:ConfiguracaoPagamento;PixEstado:string}>("/pagamentos-agendamento/habilitar-pix");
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
export async function conectarContaRecebedora(tipoPessoa: "PF"|"PJ") {
  const {data}=await api.post<{contaStripe:string}>("/pagamentos-agendamento/conectar-stripe",{TipoPessoa:tipoPessoa,AutorizaDados:true});
  if(!data.contaStripe)throw new Error("Conta Stripe não retornada.");
  return data.contaStripe;
}
export function validarLinkOnboardingStripe(link: string): URL {
  const url = new URL(link);
  if (url.protocol !== "https:" || !["accounts.stripe.com","connect.stripe.com"].includes(url.hostname)
      || url.port || url.username || url.password)
    throw new Error("Link de cadastro Stripe inválido.");
  return url;
}
// A URL é individual e de uso único; não guardar em storage ou logs.
export async function continuarCadastroSeguroStripe() {
  const {data}=await api.post<{url:string}>("/pagamentos-agendamento/link-onboarding-stripe");
  window.location.assign(validarLinkOnboardingStripe(data.url).href);
}
export async function criarSessaoStripeConnect() {
  const {data}=await api.post<{clientSecret:string;publishableKey:string}>("/pagamentos-agendamento/sessao-connect");
  if(!data.clientSecret||!data.publishableKey?.startsWith("pk_"))throw new Error("Sessão Stripe indisponível.");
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
    if(!window.confirm(`O valor foi atualizado. Confira antes de pagar:\nAgendamento: ${moeda(novo.data.valorServico)}\nTarifa Stripe: ${moeda(novo.data.tarifa)}\nTotal: ${moeda(novo.data.total)}\n\nDeseja continuar com este valor?`))throw error;
    ({data}=await api.post<{url:string}>(path,{...body,TotalEsperadoCentavos:Math.round(novo.data.total*100)}));
  }
  if (!data.url) throw new Error("A Stripe não retornou uma página de pagamento.");
  const url=new URL(data.url);
  if(url.protocol!=="https:"||url.hostname!=="checkout.stripe.com")throw new Error("URL de checkout inválida.");
  window.location.assign(url.href);
}
export type EstadoPagamento = {
  status: "NAO_INICIADO" | "PENDENTE" | "PAGO" | "FALHOU" | "REEMBOLSADO" | "CANCELADO" | "ESTORNO_PENDENTE" | "ESTORNO_FALHOU";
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

