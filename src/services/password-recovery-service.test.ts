import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "./api";
import { enviarCodigoRecuperacao, validarCodigoRecuperacao } from "./password-recovery-service";

vi.mock("./api", () => ({ default: { post: vi.fn() } }));

describe("recuperação exclusivamente por e-mail", () => {
  beforeEach(() => vi.resetAllMocks());

  it("envia apenas o e-mail", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    await enviarCodigoRecuperacao("teste@example.com");
    expect(api.post).toHaveBeenCalledWith("/RecuperacaoSenha/enviar-codigo", { email: "teste@example.com" });
  });

  it("valida o código com o e-mail", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { tokenTemporario: "token-teste" } });
    await expect(validarCodigoRecuperacao("teste@example.com", "123456")).resolves.toBe("token-teste");
    expect(api.post).toHaveBeenCalledWith("/RecuperacaoSenha/validar-codigo", { email: "teste@example.com", codigo: "123456" });
  });

  it("rejeita uma resposta sem token de recuperação", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    await expect(validarCodigoRecuperacao("teste@example.com", "123456")).rejects.toThrow();
  });
});
