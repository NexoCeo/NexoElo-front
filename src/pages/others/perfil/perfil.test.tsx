import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { render } from "@/test/render-with-notifications";
import { MemoryRouter } from "react-router-dom";
import { LanguageProvider } from "@/context/LanguageContext";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  setUsuario: vi.fn(),
  obterPerfilUsuario: vi.fn(),
  atualizarPerfilUsuario: vi.fn(),
  obterFotoOriginalUsuario: vi.fn(),
  usuario: {
    Id: 7,
    Nome: "Empresa Teste",
    Email: "empresa@mail.com",
    Telefone: "27999999999",
    FotoPerfil: "SEM_FOTO",
    Papel: "EMPRESA",
    Slug: "empresa-teste",
    UrlPublica: "",
    NomeFantasia: "Empresa Teste",
    RazaoSocial: "Empresa Teste Ltda",
    Cnpj: "12345678000195",
  },
}));

vi.mock("@/context/ThemeContext", () => ({
  useTheme: () => ({
    theme: {
      colors: {
        background: "#081223",
        background2: "#111827",
        primary: "#2563eb",
        onPrimary: "#ffffff",
        text: "#f7f8fa",
        inactive: "#6b7280",
      },
    },
  }),
}));

vi.mock("@/context/UserContext", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/context/UserContext")>(),
  useUser: () => ({
    usuario: mocks.usuario,
    setUsuario: mocks.setUsuario,
  }),
}));

vi.mock("@/services/usuario-service", () => ({
  obterPerfilUsuario: mocks.obterPerfilUsuario,
  atualizarPerfilUsuario: mocks.atualizarPerfilUsuario,
  obterFotoOriginalUsuario: mocks.obterFotoOriginalUsuario,
}));

vi.mock("../servicos/service-image-crop", () => ({
  default: ({ onApply, onCancel }: { onApply: (file: File) => void; onCancel: () => void }) => (
    <div>
      <button type="button" onClick={() => onApply(new File(["recortada"], "perfil-recortada.webp", { type: "image/webp" }))}>Aplicar recorte</button>
      <button type="button" onClick={onCancel}>Cancelar recorte</button>
    </div>
  ),
}));

import Perfil from "./index";

describe("Perfil", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "languages", { configurable: true, value: ["pt-BR"] });
    mocks.usuario.Papel = "EMPRESA";
    mocks.usuario.FotoPerfil = "SEM_FOTO";
    mocks.usuario.NomeFantasia = "Empresa Teste";
    mocks.usuario.RazaoSocial = "Empresa Teste Ltda";
    mocks.usuario.Cnpj = "12345678000195";
    mocks.obterFotoOriginalUsuario.mockResolvedValue(null);
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:perfil-original") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    mocks.obterPerfilUsuario.mockResolvedValue(mocks.usuario);
    mocks.atualizarPerfilUsuario.mockResolvedValue({
      ...mocks.usuario,
      Nome: "Empresa Teste Ltda",
      NomeFantasia: "Empresa Renovada",
      Email: "renovada@mail.com",
    });
  });

  it("carrega e apresenta os dados do usuario", async () => {
    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);

    expect(await screen.findByRole("heading", { name: "Empresa Teste" })).toBeInTheDocument();
    expect(mocks.obterPerfilUsuario).toHaveBeenCalledWith(7);
  });

  it("edita o perfil e atualiza o contexto imediatamente", async () => {
    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
    await screen.findByRole("heading", { name: "Empresa Teste" });
    fireEvent.click(screen.getByRole("button", { name: "Editar perfil" }));

    const dialog = screen.getByRole("dialog", { name: "Editar perfil" });
    fireEvent.change(within(dialog).getByLabelText("Nome fantasia"), {
      target: { value: "Empresa Renovada" },
    });
    fireEvent.change(within(dialog).getByLabelText("E-mail"), {
      target: { value: "renovada@mail.com" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => {
      expect(mocks.atualizarPerfilUsuario).toHaveBeenCalledWith(7, {
        Nome: "Empresa Teste Ltda",
        NomeFantasia: "Empresa Renovada",
        Email: "renovada@mail.com",
        Telefone: "27999999999",
        FotoPerfil: null,
        FotoOriginal: null,
      });
    });
    expect(mocks.setUsuario).toHaveBeenLastCalledWith(
      expect.objectContaining({ Nome: "Empresa Teste Ltda", NomeFantasia: "Empresa Renovada", Email: "renovada@mail.com" }),
    );
    // A confirmação pertence ao toast global, não à página de perfil.
    const toast = await screen.findByRole("status");
    expect(within(toast).getByText("Perfil atualizado")).toBeInTheDocument();
    expect(within(toast).getByText("Seus novos dados já estão visíveis no sistema.")).toBeInTheDocument();
    expect(screen.queryByText("Perfil atualizado com sucesso.")).not.toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("mostra falha de salvamento somente no componente global de notificações", async () => {
    mocks.atualizarPerfilUsuario.mockRejectedValueOnce(new Error("Falha na API"));

    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
    await screen.findByRole("heading", { name: "Empresa Teste" });
    fireEvent.click(screen.getByRole("button", { name: "Editar perfil" }));
    const dialog = screen.getByRole("dialog", { name: "Editar perfil" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar alterações" }));

    const toast = await screen.findByRole("alert");
    expect(within(toast).getByText("Perfil não salvo")).toBeInTheDocument();
    expect(within(toast).getByText("Não foi possível salvar as alterações do perfil.")).toBeInTheDocument();
    // Sem outro alerta repetido dentro do modal ou na página.
    expect(within(dialog).queryByText("Não foi possível salvar as alterações do perfil.")).not.toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it.each(["EMPRESA", "AUTONOMO", "PROFISSIONAL"])(
    "usa o mesmo modal compartilhado de perfil para o papel %s",
    async (papel) => {
      mocks.usuario.Papel = papel;
      render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
      await screen.findByRole("heading", { name: "Empresa Teste" });
      fireEvent.click(screen.getByRole("button", { name: "Editar perfil" }));

      const dialog = screen.getByRole("dialog", { name: "Editar perfil" });
      expect(dialog).toHaveAttribute("data-variant", "profile");
      expect(within(dialog).getByLabelText(papel === "PROFISSIONAL" ? "Nome" : "Nome fantasia")).toBeInTheDocument();
      if (papel === "EMPRESA") expect(within(dialog).getByLabelText("Razão social")).toHaveValue("Empresa Teste Ltda");
      else expect(within(dialog).queryByLabelText("Razão social")).not.toBeInTheDocument();
      expect(within(dialog).getByLabelText("E-mail")).toBeInTheDocument();
      expect(within(dialog).getByLabelText("Telefone")).toBeInTheDocument();
      expect(within(dialog).getByLabelText("Foto de perfil")).toBeInTheDocument();
      if (papel === "EMPRESA" || papel === "AUTONOMO") {
        expect(within(dialog).getByLabelText("CPF/CNPJ")).toHaveValue("12.345.678/0001-95");
      } else {
        expect(within(dialog).queryByLabelText("CPF/CNPJ")).not.toBeInTheDocument();
      }
      expect(within(dialog).getByRole("button", { name: "Salvar alterações" })).toBeInTheDocument();
    },
  );

  it.each(["EMPRESA", "AUTONOMO", "PROFISSIONAL"])(
    "permite editar foto pelo avatar e preserva o original para o papel %s",
    async (papel) => {
      mocks.usuario.Papel = papel;
      render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
      await screen.findByRole("heading", { name: "Empresa Teste" });

      const original = new File(["imagem original"], "original.jpg", { type: "image/jpeg" });
      fireEvent.change(screen.getByLabelText("Escolher nova foto"), { target: { files: [original] } });
      const dialog = screen.getByRole("dialog", { name: "Editar perfil" });
      expect(within(dialog).getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
      fireEvent.click(within(dialog).getByRole("button", { name: "Aplicar recorte" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Salvar alterações" }));

      await waitFor(() => expect(mocks.atualizarPerfilUsuario).toHaveBeenCalledWith(7, {
        Nome: papel === "EMPRESA" ? "Empresa Teste Ltda" : "Empresa Teste",
        Email: "empresa@mail.com",
        Telefone: "27999999999",
        FotoPerfil: expect.objectContaining({ name: "perfil-recortada.webp", type: "image/webp" }),
        FotoOriginal: original,
      }));
    },
  );

  it("abre novamente a foto integral armazenada, nao o recorte do servidor", async () => {
    mocks.usuario.FotoPerfil = "uploads/foto-recortada.webp";
    const original = new File(["foto integral"], "foto-original.png", { type: "image/png" });
    mocks.obterFotoOriginalUsuario.mockResolvedValue(original);

    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
    await screen.findByRole("heading", { name: "Empresa Teste" });
    fireEvent.click(screen.getByRole("button", { name: "Editar perfil" }));
    const dialog = screen.getByRole("dialog", { name: "Editar perfil" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Ajustar recorte" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Aplicar recorte" }));
    expect(mocks.obterFotoOriginalUsuario).toHaveBeenCalledWith(7);
    expect(vi.mocked(URL.createObjectURL)).toHaveBeenLastCalledWith(original);
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(mocks.atualizarPerfilUsuario).toHaveBeenCalledWith(7,
      expect.objectContaining({ FotoOriginal: original })));
  });
  it.each(["EMPRESA","AUTONOMO"])("exibe o mesmo bloco de contatos e documento para %s", async papel=>{
    mocks.usuario.Papel=papel;
    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
    await screen.findByRole("heading",{name:"Empresa Teste"});
    expect(Array.from(document.querySelectorAll("dt")).map(el=>el.textContent?.trim())).toEqual(["Nome fantasia","CPF/CNPJ","E-mail","Telefone"]);
    expect(screen.getByText("CPF/CNPJ")).toBeInTheDocument();
    expect(screen.getByText("12.345.678/0001-95")).toBeInTheDocument();
  });
  it("edita razão social sem alterar nome fantasia",async()=>{
    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
    await screen.findByRole("heading",{name:"Empresa Teste"});
    fireEvent.click(screen.getByRole("button",{name:"Editar perfil"}));
    const dialog=screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Razão social"),{target:{value:"Outra Razão Ltda"}});
    fireEvent.click(within(dialog).getByRole("button",{name:"Salvar alterações"}));
    await waitFor(()=>expect(mocks.atualizarPerfilUsuario).toHaveBeenCalledWith(7,expect.objectContaining({Nome:"Outra Razão Ltda",RazaoSocial:"Outra Razão Ltda"})));
    expect(mocks.atualizarPerfilUsuario.mock.calls[0][1]).not.toHaveProperty("NomeFantasia");
  });
  it("identifica documento ausente sem inventar valor",async()=>{
    mocks.usuario.Cnpj="";
    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
    await screen.findByRole("heading",{name:"Empresa Teste"});
    expect(screen.getByText("CPF/CNPJ")).toBeInTheDocument();
    expect(screen.getByText("Não informado")).toBeInTheDocument();
  });
  it("permite CPF no perfil de autônomo",async()=>{
    mocks.usuario.Papel="AUTONOMO";
    mocks.usuario.Cnpj="";
    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
    await screen.findByRole("heading",{name:"Empresa Teste"});
    fireEvent.click(screen.getByRole("button",{name:"Editar perfil"}));
    const dialog=screen.getByRole("dialog");
    const input=within(dialog).getByLabelText("CPF/CNPJ");
    fireEvent.change(input,{target:{value:"52998224725"}});
    fireEvent.blur(input);
    expect(input).toHaveValue("529.982.247-25");
    fireEvent.click(within(dialog).getByRole("button",{name:"Salvar alterações"}));
    await waitFor(()=>expect(mocks.atualizarPerfilUsuario).toHaveBeenCalledWith(7,expect.objectContaining({CpfCnpj:"52998224725"})));
  });

  it("permite alterar o CNPJ da empresa e envia a alteracao ao backend", async () => {
    mocks.atualizarPerfilUsuario.mockResolvedValueOnce({
      ...mocks.usuario,
      Cnpj: "11.222.333/0001-81",
    });

    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
    await screen.findByRole("heading", { name: "Empresa Teste" });
    fireEvent.click(screen.getByRole("button", { name: "Editar perfil" }));
    const dialog = screen.getByRole("dialog", { name: "Editar perfil" });
    const cnpjInput = within(dialog).getByLabelText("CPF/CNPJ");
    expect(cnpjInput).toHaveValue("12.345.678/0001-95");

    fireEvent.change(cnpjInput, { target: { value: "11222333000181" } });
    fireEvent.blur(cnpjInput);
    expect(cnpjInput).toHaveValue("11.222.333/0001-81");
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(mocks.atualizarPerfilUsuario).toHaveBeenCalledWith(7,
      expect.objectContaining({ CpfCnpj: "11222333000181" })));
    expect(mocks.setUsuario).toHaveBeenLastCalledWith(
      expect.objectContaining({ Cnpj: "11.222.333/0001-81" }),
    );
  });

  it("aceita CNPJ alfanumerico com digitos verificadores validos", async () => {
    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
    await screen.findByRole("heading", { name: "Empresa Teste" });
    fireEvent.click(screen.getByRole("button", { name: "Editar perfil" }));
    const dialog = screen.getByRole("dialog", { name: "Editar perfil" });
    const input = within(dialog).getByLabelText("CPF/CNPJ");

    fireEvent.change(input, { target: { value: "12abc34501de35" } });
    fireEvent.blur(input);
    expect(input).toHaveValue("12.ABC.345/01DE-35");
    expect(within(dialog).getByRole("button", { name: "Salvar alterações" })).toBeEnabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(mocks.atualizarPerfilUsuario).toHaveBeenCalledWith(7,
      expect.objectContaining({ CpfCnpj: "12ABC34501DE35" })));
  });

  it("impede o envio de um CNPJ alterado com digitos verificadores invalidos", async () => {
    render(<MemoryRouter><LanguageProvider><Perfil /></LanguageProvider></MemoryRouter>);
    await screen.findByRole("heading", { name: "Empresa Teste" });
    fireEvent.click(screen.getByRole("button", { name: "Editar perfil" }));
    const dialog = screen.getByRole("dialog", { name: "Editar perfil" });

    fireEvent.change(within(dialog).getByLabelText("CPF/CNPJ"), {
      target: { value: "11.111.111/1111-11" },
    });
    expect(within(dialog).getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
    expect(within(dialog).getByText(/dígitos verificadores corretos/)).toBeInTheDocument();
    expect(mocks.atualizarPerfilUsuario).not.toHaveBeenCalled();
  });

});
