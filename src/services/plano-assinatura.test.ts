import { describe, expect, it } from "vitest";
import { normalizarPlanoAssinatura, planoPagoDaUrl, limiteTokensWhatsApp, permissoesPlano } from "./plano-assinatura";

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

describe("franquia WhatsApp", () => {
  it.each([
    ["INTERMEDIARIO",true,1000],
    ["PREMIUM",true,2200],
    ["ESSENCIAL",true,0],
    ["GRATIS",true,0],
    ["PREMIUM",false,0],
    ["INTERMEDIARIO",false,0],
    ["SEM_PLANO",true,0],
  ] as const)("calcula limite de %s (ativo=%s)", (plano,ativo,limite) => {
    expect(limiteTokensWhatsApp(plano,ativo)).toBe(limite);
  });
});

describe("permissões de menus e rotas", () => {
  it.each([
    ["GRATIS", true, true, [true,true,false,false]],
    ["ESSENCIAL", true, false, [false,false,false,true]],
    ["INTERMEDIARIO", true, true, [true,false,true,true]],
    ["PREMIUM", true, true, [true,true,true,true]],
    ["GRATIS", false, true, [false,false,false,false]],
    ["SEM_PLANO", false, false, [false,false,false,false]],
  ] as const)("aplica as permissões de %s (ativo=%s)", (plano, ativo, relatorios, esperado) => {
    const a = permissoesPlano(plano, ativo, relatorios);
    expect([a.reports,a.analytics,a.whatsapp,a.payments]).toEqual(esperado);
  });
});
