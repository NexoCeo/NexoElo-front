import api from "./api";

export async function enviarCodigoRecuperacao(email: string) {
  await api.post("/RecuperacaoSenha/enviar-codigo", { email });
}

export async function validarCodigoRecuperacao(email: string, codigo: string) {
  const { data } = await api.post<{ tokenTemporario: string }>("/RecuperacaoSenha/validar-codigo", { email, codigo });
  if (!data.tokenTemporario) throw new Error("Token de recuperação ausente.");
  return data.tokenTemporario;
}
