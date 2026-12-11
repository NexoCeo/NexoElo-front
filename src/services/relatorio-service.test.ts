import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
}));

vi.mock("./api", () => ({
  default: {
    get: mocks.get,
  },
}));

import { gerarRelatorioPdf, nomeArquivoRelatorio, relatorioPermitido, tiposRelatorio } from "./relatorio-service";

describe("relatorio-service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("solicita o PDF mensal autenticado ao backend", async () => {
    const pdf = new Blob(["%PDF"], { type: "application/pdf" });
    mocks.get.mockResolvedValue({ data: pdf });

    const result = await gerarRelatorioPdf("financeiro", 2026, 8);

    expect(mocks.get).toHaveBeenCalledWith("Relatorios/financeiro", {
      params: { ano: 2026, mes: 8, idioma: "pt" },
      responseType: "blob",
      timeout: 20_000,
    });
    expect(result).toBe(pdf);
  });

  it("restringe os seis relatórios por plano", () => {
    expect(tiposRelatorio.filter(tipo=>relatorioPermitido(tipo,"ESSENCIAL",true,true))).toEqual([]);
    expect(tiposRelatorio.filter(tipo=>relatorioPermitido(tipo,"INTERMEDIARIO",true,true))).toEqual(["financeiro","servicos"]);
    expect(tiposRelatorio.filter(tipo=>relatorioPermitido(tipo,"PREMIUM",true,true))).toHaveLength(6);
    expect(tiposRelatorio.filter(tipo=>relatorioPermitido(tipo,"GRATIS",true,true))).toHaveLength(6);
    expect(tiposRelatorio.filter(tipo=>relatorioPermitido(tipo,"PREMIUM",false,true))).toEqual([]);
  });

  it("monta o mesmo nome de arquivo usado pelo backend", () => {
    expect(nomeArquivoRelatorio("agenda-e-ocupacao", 2026, 8)).toBe(
      "agenda-e-ocupacao-2026-08.pdf",
    );
  });
});
