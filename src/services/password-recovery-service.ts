import api from "./api";

export type CanalRecuperacao = "EMAIL" | "WHATSAPP";
export type DestinoRecuperacao = { canal: CanalRecuperacao; valor: string };

export function normalizarCelularRecuperacao(value: string): string | null {
  if (value.length > 32 || /[^0-9+()\- ]/.test(value)) return null;
  let digits = value.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("55")) digits = digits.slice(2);
  return /^[1-9]{2}9\d{8}$/.test(digits) ? digits : null;
}

export function payloadRecuperacao(destino: DestinoRecuperacao) {
  return destino.canal === "WHATSAPP"
    ? { canal: destino.canal, telefone: destino.valor }
    : { canal: destino.canal, email: destino.valor };
}

export async function consultarCanaisRecuperacao() {
  const { data } = await api.get<{ email: boolean; whatsapp: boolean }>("/RecuperacaoSenha/canais");
  return data;
}

export async function enviarCodigoRecuperacao(destino: DestinoRecuperacao) {
  await api.post("/RecuperacaoSenha/enviar-codigo", payloadRecuperacao(destino));
}

export async function validarCodigoRecuperacao(destino: DestinoRecuperacao, codigo: string) {
  const { data } = await api.post<{ tokenTemporario: string }>("/RecuperacaoSenha/validar-codigo", {
    ...payloadRecuperacao(destino), codigo,
  });
  if (!data.tokenTemporario) throw new Error("Token de recuperação ausente.");
  return data.tokenTemporario;
}

export async function consultarConfirmacaoTelefone() {
  const { data } = await api.get<{ disponivel: boolean; temTelefone: boolean; confirmado: boolean }>("/Auth/recuperacao-telefone");
  return data;
}

export async function enviarConfirmacaoTelefone(senha: string) {
  await api.post("/Auth/recuperacao-telefone/enviar-codigo", { senha });
}

export async function confirmarTelefone(codigo: string) {
  await api.post("/Auth/recuperacao-telefone/confirmar", { codigo });
}
