import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { render } from "@/test/render-with-notifications";
import { beforeEach, describe, expect, it, vi } from "vitest";

const serviceMocks = vi.hoisted(() => ({
  gerarRelatorioPdf: vi.fn(),
  consultarAssinatura: vi.fn(),
  obterDiasComMovimento: vi.fn(),
  nomeArquivoRelatorio: vi.fn(
    (tipo: string, ano: number, mes: number) => `${tipo}-${ano}-${mes}.pdf`,
  ),
}));

vi.mock("@/context/ThemeContext", () => ({
  useTheme: () => ({
    theme: {
      colors: {
        background: "#212121",
        background2: "#181818",
        primary: "#4169e1",
        bottom: "#303030",
        text: "#ffffff",
        inactive: "#aaaaaa",
      },
    },
  }),
}));

vi.mock("@/context/UserContext", () => ({
  useUser: () => ({ usuario: { Id: 7, Papel: "EMPRESA" } }),
}));

vi.mock("@/services/relatorio-service", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/services/relatorio-service")>(),
  ...serviceMocks,
}));
vi.mock("@/services/assinatura-service", () => ({ consultarAssinatura: serviceMocks.consultarAssinatura }));
vi.mock("@/hooks/usePageRevalidation", () => ({ usePageRevalidation: () => undefined }));
vi.mock("@/components/period-filter", () => ({
  default: () => null,
  usePeriodFilter: () => ({ ano: 2026, mes: 8, intervalo: undefined, periodoValido: true, consultandoDias: false, dias: ["2026-08-01"] }),
}));
vi.mock("@/components/pdf-preview", () => ({
  default: ({ title }: { title: string }) => <div aria-label={`PDF - ${title}`} />,
}));

import Relatorios from "./index";

describe("Relatorios", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    serviceMocks.consultarAssinatura.mockResolvedValue({ Plano: "PREMIUM", AcessoAtivo: true, RelatoriosLiberados: true });
    serviceMocks.gerarRelatorioPdf.mockResolvedValue(
      new Blob(["%PDF"], { type: "application/pdf" }),
    );
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:relatorio-download"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
  });

  it("lista os seis relatórios e abre o PDF no modal", async () => {
    render(<Relatorios />);
    for (const name of ["Financeiro","Serviços","Agenda e ocupação","Clientes","Desempenho geral","Nexo Insights"])
      expect(await screen.findByRole("heading", {name})).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Visualizar" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Financeiro" });
    await waitFor(() => expect(within(dialog).getByLabelText("PDF - Financeiro")).toBeInTheDocument());
    expect(serviceMocks.gerarRelatorioPdf).toHaveBeenCalledWith("financeiro", 2026, 8, expect.any(String), undefined);
  });

  it("exibe apenas Financeiro e Serviços para Intermediário", async () => {
    serviceMocks.consultarAssinatura.mockResolvedValue({ Plano: "INTERMEDIARIO", AcessoAtivo: true, RelatoriosLiberados: true });
    render(<Relatorios />);
    expect(await screen.findByRole("heading", {name:"Financeiro"})).toBeInTheDocument();
    expect(screen.getByRole("heading", {name:"Serviços"})).toBeInTheDocument();
    expect(screen.queryByRole("heading", {name:"Nexo Insights"})).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", {name:"Visualizar"})).toHaveLength(2);
  });

  it("não exibe relatórios para Essencial", async () => {
    serviceMocks.consultarAssinatura.mockResolvedValue({ Plano: "ESSENCIAL", AcessoAtivo: true, RelatoriosLiberados: false });
    render(<Relatorios />);
    await waitFor(() => expect(screen.queryByRole("heading",{name:"Financeiro"})).not.toBeInTheDocument());
    expect(screen.queryByRole("button",{name:"Visualizar"})).not.toBeInTheDocument();
  });

  it("permite baixar diretamente pelo cartao", async () => {
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    render(<Relatorios />);
    fireEvent.click(await screen.findByRole("button", { name: "Baixar Agenda e ocupação" }));

    await waitFor(() => {
      expect(serviceMocks.gerarRelatorioPdf).toHaveBeenCalledWith(
        "agenda-e-ocupacao",
        2026,
        8,
        expect.any(String),
        undefined,
      );
    });
    expect(clickSpy).toHaveBeenCalledOnce();
  });

  it("mostra a referência do erro real dentro da pré-visualização", async () => {
    const body = new Blob([], { type: "application/json" });
    Object.defineProperty(body, "text", { value: async () => JSON.stringify({ referencia: "relatorio-teste-123" }) });
    serviceMocks.gerarRelatorioPdf.mockRejectedValueOnce({ isAxiosError: true, response: { status: 500, data: body } });
    render(<Relatorios />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Visualizar" }))[0]);
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/relatorio-teste-123/)).toBeInTheDocument();
  });

  it("notifica quando o relatorio nao pode ser gerado", async () => {
    serviceMocks.gerarRelatorioPdf.mockRejectedValueOnce(new Error("indisponivel"));

    render(<Relatorios />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Visualizar" }))[0]);
    await waitFor(() => expect(serviceMocks.gerarRelatorioPdf).toHaveBeenCalled());
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });
});
