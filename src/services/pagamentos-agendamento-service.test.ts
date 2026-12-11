import { describe, expect, it, vi } from "vitest";
import api from "./api";
import { calcularTotalOnline, consultarMinhaConfiguracaoPagamento, salvarModalidadePagamento, consultarDadosCadastraisAsaas, salvarDadosCadastraisAsaas, conectarContaRecebedora, type CadastroAsaas, type ConfiguracaoPagamento } from "./pagamentos-agendamento-service";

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

describe("dados cadastrais do Asaas", () => {
  const cadastro: CadastroAsaas = { Nome:"Titular Teste", Email:"titular@example.com", CpfCnpj:"",
    Nascimento:"", TipoEmpresa:"", Celular:"", RendaMensal:0, Rua:"", Numero:"",
    Bairro:"", Cep:"", Complemento:"" };
  it("consulta somente os dados do usuário autenticado sem depender da sessão local", async () => {
    vi.mocked(api.get).mockResolvedValue({data:{...cadastro, Nome:"  TITULAR TESTE  ", Email:"  TITULAR@EXAMPLE.COM  "}});
    expect(await consultarDadosCadastraisAsaas()).toEqual(cadastro);
    expect(api.get).toHaveBeenCalledWith("/pagamentos-agendamento/dados-cadastrais");
  });
  it("corrige o nome legado em maiúsculas e preserva a grafia intencional das marcas", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({data:{...cadastro, Nome:"BELEZA +"}});
    expect((await consultarDadosCadastraisAsaas()).Nome).toBe("Beleza +");
    vi.mocked(api.get).mockResolvedValueOnce({data:{...cadastro, Nome:"NexoCeo"}});
    expect((await consultarDadosCadastraisAsaas()).Nome).toBe("NexoCeo");
  });
  it("salva os complementos no banco sem criar subconta", async () => {
    vi.mocked(api.put).mockResolvedValue({data:undefined});
    const atualizado = {...cadastro,Rua:"Rua de teste",Numero:"10"};
    await salvarDadosCadastraisAsaas({...atualizado, Nome:"TITULAR TESTE", Email:"TITULAR@EXAMPLE.COM"});
    expect(api.put).toHaveBeenCalledWith("/pagamentos-agendamento/dados-cadastrais",atualizado);
  });
  it("normaliza nome e e-mail também ao criar a conta recebedora", async () => {
    vi.mocked(api.post).mockResolvedValue({data:undefined});
    await conectarContaRecebedora({...cadastro, Nome:"TITULAR TESTE", Email:" TITULAR@EXAMPLE.COM "});
    expect(api.post).toHaveBeenCalledWith("/pagamentos-agendamento/conectar-asaas", cadastro);
  });
});

  describe("sincronização Asaas", () => {
    it("sincroniza automaticamente a conta e preserva o diagnóstico retornado pelo backend", async () => {
      const data = {...config, ContaConectada:false, OnlineDisponivel:false, Diagnostico:{Codigo:"ASAAS_HTTP",Mensagem:"Chave API recusada",HttpAsaas:401}};
      vi.mocked(api.post).mockResolvedValueOnce({data});
      expect(await consultarMinhaConfiguracaoPagamento()).toEqual(data);
      expect(api.post).toHaveBeenCalledWith("/pagamentos-agendamento/minha-configuracao");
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
