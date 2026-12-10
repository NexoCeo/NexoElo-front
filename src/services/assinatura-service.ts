import api from "./api";
import { normalizarPlanoAssinatura } from "./plano-assinatura";

export type PlanoNome = "GRATIS" | "ESSENCIAL" | "INTERMEDIARIO" | "PREMIUM" | "SEM_PLANO";

export interface AssinaturaAtual {
  Plano: PlanoNome;
  AcessoAtivo: boolean;
  RelatoriosLiberados: boolean;
  LimiteServicos: number;
  LimiteProfissionais: number;
  DataFim: string | null;
  Status: string;
  ServicosCadastrados: number;
  ProfissionaisVinculados: number;
}

export const planos = [
  { id: "ESSENCIAL", nome: "Essencial", valor: 59.90, servicos: "4 serviços", profissionais: "2 profissionais", relatorios: false },
  { id: "INTERMEDIARIO", nome: "Intermediário", valor: 149.90, servicos: "8 serviços", profissionais: "4 profissionais", relatorios: true },
  { id: "PREMIUM", nome: "Premium", valor: 249.90, servicos: "Serviços ilimitados", profissionais: "Profissionais ilimitados", relatorios: true },
] as const;

export async function consultarAssinatura() {
  const response = await api.get<AssinaturaAtual>("Assinatura/minha");
  const data = response.data;
  return { ...data, Plano: normalizarPlanoAssinatura(data.Plano) };
}

// Recupera uma assinatura já paga diretamente na Stripe, sem criar cobrança.
export async function sincronizarAssinatura(): Promise<AssinaturaAtual> {
  const { data } = await api.post<AssinaturaAtual>("Assinatura/sincronizar");
  return { ...data, Plano: normalizarPlanoAssinatura(data.Plano) };
}

export async function iniciarCheckout(usuarioId: number, plano: "ESSENCIAL" | "INTERMEDIARIO" | "PREMIUM") {
  const response = await api.post<{ Url: string }>("Assinatura/checkout", { UsuarioId: usuarioId, Plano: plano });
  if (!response.data.Url) throw new Error("O checkout nao retornou uma URL.");
  window.location.assign(response.data.Url);
}

export async function abrirPortal(usuarioId: number) {
  const response = await api.post<{ Url: string }>("Assinatura/portal", { UsuarioId: usuarioId });
  if (!response.data.Url) throw new Error("O portal de cobranca nao retornou uma URL.");
  window.location.assign(response.data.Url);
}

export async function alterarPlano(usuarioId: number, plano: "ESSENCIAL" | "INTERMEDIARIO" | "PREMIUM", servicosAtivos?: number[], profissionaisAtivos?: number[], reativarRenovacao = false) {
  await api.post("Assinatura/alterar-plano", { UsuarioId: usuarioId, Plano: plano, ServicosAtivos: servicosAtivos, ProfissionaisAtivos: profissionaisAtivos, ReativarRenovacao: reativarRenovacao });
}

export interface RecursoPlano { Tipo: "SERVICO" | "PROFISSIONAL"; Id: number; Nome: string; Ativo: boolean; }
export async function listarRecursosPlano() {
  const { data } = await api.get<RecursoPlano[]>("Assinatura/recursos");
  return data;
}

export async function atualizarRecursosAtivos(usuarioId: number, plano: "ESSENCIAL" | "INTERMEDIARIO" | "PREMIUM", servicosAtivos?: number[], profissionaisAtivos?: number[]) {
  await api.put("Assinatura/recursos", { UsuarioId: usuarioId, Plano: plano, ServicosAtivos: servicosAtivos, ProfissionaisAtivos: profissionaisAtivos });
}
