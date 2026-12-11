import { describe, expect, it, vi } from "vitest";
import api from "./api";
import { habilitarPixStripe, validarLinkOnboardingStripe, calcularTotalOnline, consultarMinhaConfiguracaoPagamento, salvarModalidadePagamento, criarSessaoStripeConnect, conectarContaRecebedora, type ConfiguracaoPagamento } from "./pagamentos-agendamento-service";

const config: ConfiguracaoPagamento = {
  Modalidade: "AMBOS", OnlineDisponivel: true, ContaConectada: true,
  TarifaCartaoBps: 399, TarifaCartaoFixaCentavos: 39, TarifaPixCentavos: 0, TarifaPixBps: 119
};

describe("tarifas do Stripe", () => {
  it("calcula a tarifa percentual do Pix", () => {
    expect(calcularTotalOnline(50, config, "PIX")).toEqual({valorServico:50, tarifa:.61, total:50.61});
  });
  it("calcula o gross-up para cartão nacional à vista", () => {
    expect(calcularTotalOnline(50, config, "CREDIT_CARD")).toEqual({valorServico:50, tarifa:2.49, total:52.49});
  });
  it("aplica percentual Pix com mínimo e teto da subconta", () => {
    const pix={...config,TarifaPixCentavos:0,TarifaPixBps:99,TarifaPixMinimaCentavos:29,TarifaPixMaximaCentavos:199};
    expect(calcularTotalOnline(10,pix,"PIX")).toEqual({valorServico:10,tarifa:.29,total:10.29});
    expect(calcularTotalOnline(500,pix,"PIX")).toEqual({valorServico:500,tarifa:1.99,total:501.99});
  });
  it("não aceita valor inválido ou percentual impossível", () => {
    expect(calcularTotalOnline(0,config,"PIX")).toBeNull();
    expect(calcularTotalOnline(50,{...config,TarifaCartaoBps:10000})).toBeNull();
  });
});

vi.mock("./api", () => ({ default: { get: vi.fn(), put: vi.fn(), post: vi.fn() } }));

describe("Stripe Connect",()=>{
  it("cria conta conectada com autorização de prefill",async()=>{
    vi.mocked(api.post).mockResolvedValueOnce({data:{contaStripe:"acct_teste"}});
    expect(await conectarContaRecebedora("PJ")).toBe("acct_teste");
    expect(api.post).toHaveBeenCalledWith("/pagamentos-agendamento/conectar-stripe",{TipoPessoa:"PJ",AutorizaDados:true});
  });
  it("solicita sessão efêmera para a conta autenticada",async()=>{
    const data={clientSecret:"secret_test",publishableKey:"pk_test_fake"};
    vi.mocked(api.post).mockResolvedValueOnce({data});
    expect(await criarSessaoStripeConnect()).toEqual(data);
    expect(api.post).toHaveBeenCalledWith("/pagamentos-agendamento/sessao-connect");
  });
  it("consulta situação sem criar conta ou cobrar",async()=>{
    vi.mocked(api.get).mockResolvedValueOnce({data:config});
    expect(await consultarMinhaConfiguracaoPagamento()).toEqual(config);
    expect(api.get).toHaveBeenCalledWith("/pagamentos-agendamento/minha-configuracao");
  });
});

describe("salvamento da modalidade de pagamento", () => {
  it("devolve a configuração persistida no PUT sem nova consulta", async () => {
    vi.clearAllMocks();
    vi.mocked(api.put).mockResolvedValueOnce({status:200,data:config});
    expect(await salvarModalidadePagamento("AMBOS")).toEqual(config);
    expect(api.put).toHaveBeenCalledWith("/pagamentos-agendamento/minha-configuracao",{Modalidade:"AMBOS"});
    expect(api.get).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });
  it("retorna imediatamente a disponibilidade desabilitada ao salvar presencial", async () => {
    const presencial={...config,Modalidade:"PRESENCIAL",OnlineDisponivel:false};
    vi.mocked(api.put).mockResolvedValueOnce({status:200,data:presencial});
    expect(await salvarModalidadePagamento("PRESENCIAL")).toEqual(presencial);
  });
  it("consulta o estado salvo se o backend antigo ainda responder 204", async () => {
    vi.clearAllMocks();
    vi.mocked(api.put).mockResolvedValueOnce({status:204});
    vi.mocked(api.get).mockResolvedValueOnce({data:config});
    expect(await salvarModalidadePagamento("AMBOS")).toEqual(config);
    expect(api.get).toHaveBeenCalledWith("/pagamentos-agendamento/minha-configuracao");
  });
  it("não confirma alterações quando o servidor recusa o salvamento", async () => {
    const erro=new Error("409");
    vi.mocked(api.put).mockRejectedValueOnce(erro);
    await expect(salvarModalidadePagamento("AMBOS")).rejects.toThrow("409");
  });
});

describe("links oficiais de onboarding Stripe", () => {
  it.each(["https://accounts.stripe.com/r/acct_teste#alu_test_exemplo","https://connect.stripe.com/setup/c/acct_teste/exemplo"])("aceita %s", link => {
    expect(validarLinkOnboardingStripe(link).href).toBe(link);
  });
  it.each(["http://accounts.stripe.com/r/teste","https://connect.stripe.com.evil.example/setup","https://accounts.stripe.com@evil.example/r/teste","https://user@connect.stripe.com/setup","https://connect.stripe.com:8443/setup"])("bloqueia %s", link => {
    expect(() => validarLinkOnboardingStripe(link)).toThrow();
  });
});

describe("solicitação de Pix",()=>{
  it("solicita apenas para a conta do prestador autenticado",async()=>{
    const resultado={Configuracao:{Modalidade:"AMBOS",OnlineDisponivel:true,ContaConectada:true,PixDisponivel:false},PixEstado:"EM_ANALISE"};
    vi.mocked(api.post).mockResolvedValueOnce({data:resultado});
    expect(await habilitarPixStripe()).toEqual(resultado);
    expect(api.post).toHaveBeenCalledWith("/pagamentos-agendamento/habilitar-pix");
  });
});
