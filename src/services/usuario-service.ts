import { carregarImagemOriginal } from "./imagem-original-service";
import { normalizeUsuario as normalizeContextUsuario, formatPersonName, formatEmailDisplay, type Usuario } from "@/context/UserContext";
import api from "./api";

type ApiRecord = Record<string, unknown>;

export type UpdatePerfilPayload = {
  Nome: string;
  NomeFantasia?: string;
  RazaoSocial?: string;
  Email: string;
  Telefone?: string;
  CpfCnpj?: string;
  Cnpj?: string;
  FotoPerfil?: File | null;
  FotoOriginal?: File | null;
};

function pickString(data: ApiRecord, keys: string[]) {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string") {
      return value;
    }
  }

  return "";
}

function pickNumber(data: ApiRecord, keys: string[]) {
  for (const key of keys) {
    const value = data[key];
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return 0;
}

function normalizeUsuario(data: ApiRecord): Usuario {
  return normalizeContextUsuario({
    Id: pickNumber(data, ["Id", "id"]),
    Nome: pickString(data, ["Nome", "nome"]),
    Email: pickString(data, ["Email", "email"]),
    Telefone: pickString(data, ["Telefone", "telefone"]),
    FotoPerfil: pickString(data, ["FotoPerfil", "fotoPerfil"]),
    Papel: pickString(data, ["Papel", "papel", "TipoUsuario", "tipoUsuario"]).toUpperCase(),
    Slug: pickString(data, ["Slug", "slug"]),
    UrlPublica: pickString(data, ["UrlPublica", "urlPublica"]),
    NomeFantasia: pickString(data, ["NomeFantasia", "nomeFantasia"]),
    RazaoSocial: pickString(data, ["RazaoSocial", "razaoSocial"]),
    CpfCnpj: pickString(data, ["CpfCnpj", "cpfCnpj", "Cnpj", "cnpj", "CNPJ"]) ?? "",
    Cnpj: pickString(data, ["Cnpj", "cnpj", "CNPJ"]),
  });
}

export async function obterPerfilUsuario(id: number) {
  const response = await api.get<ApiRecord>(`/Usuario/${id}`);
  return normalizeUsuario(response.data);
}

export async function atualizarPerfilUsuario(id: number, payload: UpdatePerfilPayload) {
  const formData = new FormData();
  formData.append("Nome", formatPersonName(payload.Nome));
  if (payload.NomeFantasia !== undefined) formData.append("NomeFantasia", payload.NomeFantasia.trim());
  if (payload.RazaoSocial !== undefined) formData.append("RazaoSocial", payload.RazaoSocial.trim());
  formData.append("Email", formatEmailDisplay(payload.Email));
  formData.append("Telefone", payload.Telefone ?? "");
  if (payload.CpfCnpj !== undefined) formData.append("CpfCnpj", payload.CpfCnpj);
  else if (payload.Cnpj !== undefined) formData.append("Cnpj", payload.Cnpj);

  if (payload.FotoPerfil) {
    formData.append("FotoPerfil", payload.FotoPerfil);
    if (payload.FotoOriginal) {
      formData.append("FotoOriginal", payload.FotoOriginal);
    }
  }

  const response = await api.put<ApiRecord>(`/Usuario/${id}/perfil`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

  return normalizeUsuario(response.data);
}

export const obterFotoOriginalUsuario = (id: number) =>
  carregarImagemOriginal(`/Usuario/${id}/foto-original`);

export type AlterarSenhaClientePayload = {
  SenhaAtual: string;
  ConfirmarSenhaAtual: string;
  NovaSenha: string;
};

export async function alterarSenhaCliente(payload: AlterarSenhaClientePayload) {
  await api.post("/Usuario/cliente/alterar-senha", payload);
}
