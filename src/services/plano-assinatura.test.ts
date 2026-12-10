import { describe, expect, it } from "vitest";
import { normalizarPlanoAssinatura, planoPagoDaUrl } from "./plano-assinatura";

describe("nomenclatura de assinaturas", () => {
  it.each([
    ["BASICO", "ESSENCIAL"],
    ["ESSENCIAL", "ESSENCIAL"],
    ["INTERMEDIARIO", "INTERMEDIARIO"],
    ["intermediário", "INTERMEDIARIO"],
    ["AVANCADO", "PREMIUM"],
    ["PREMIUM", "PREMIUM"],
  ])("normaliza %s para %s", (entrada, esperado) => {
    expect(planoPagoDaUrl(entrada)).toBe(esperado);
    expect(normalizarPlanoAssinatura(entrada)).toBe(esperado);
  });

  it("não trata perfil profissional ou estado gratuito como plano pago", () => {
    expect(planoPagoDaUrl("PROFISSIONAL")).toBeNull();
    expect(planoPagoDaUrl("GRATIS")).toBeNull();
    expect(normalizarPlanoAssinatura("GRATIS")).toBe("GRATIS");
    expect(normalizarPlanoAssinatura("DESCONHECIDO")).toBe("SEM_PLANO");
  });
});
