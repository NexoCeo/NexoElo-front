import { describe, expect, it } from "vitest";
import { calcularTotalOnline, type ConfiguracaoPagamento } from "./pagamentos-agendamento-service";

const config: ConfiguracaoPagamento = {
  Modalidade: "AMBOS", OnlineDisponivel: true, ContaConectada: true,
  TarifaCartaoBps: 299, TarifaCartaoFixaCentavos: 49, TarifaPixCentavos: 199
};

describe("tarifas do Asaas", () => {
  it("acrescenta apenas a tarifa fixa para Pix", () => {
    expect(calcularTotalOnline(50, config, "PIX")).toEqual({valorServico:50, tarifa:1.99, total:51.99});
  });
  it("calcula o gross-up para cartão nacional à vista", () => {
    expect(calcularTotalOnline(50, config, "CREDIT_CARD")).toEqual({valorServico:50, tarifa:2.05, total:52.05});
  });
  it("não aceita valor inválido ou percentual impossível", () => {
    expect(calcularTotalOnline(0,config,"PIX")).toBeNull();
    expect(calcularTotalOnline(50,{...config,TarifaCartaoBps:10000})).toBeNull();
  });
});
