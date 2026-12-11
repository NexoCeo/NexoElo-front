import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { saveAuthSession, clearAuthSession, notifyAuthSessionInvalidated } from "@/services/auth-token";
const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/services/api", () => ({default:{get:mocks.get}}));
vi.mock("@/context/LanguageContext",()=>({useLanguage:()=>({lang:"pt"})}));
vi.mock("@/components/loading-state",()=>({default:()=> <div>Verificando sessão</div>}));
import AuthSessionGate from "./index";
function open() {
  render(<MemoryRouter initialEntries={["/empresa/dashboard"]}><Routes>
    <Route path="/empresa/dashboard" element={<AuthSessionGate><div>Painel autenticado</div></AuthSessionGate>}/>
    <Route path="/global/login" element={<div>Login</div>}/>
  </Routes></MemoryRouter>);
}
describe("validação de sessão antes do painel",()=>{
  beforeEach(()=>{sessionStorage.clear();mocks.get.mockReset();saveAuthSession({usuario:{Id:20,Papel:"EMPRESA"}});});
  afterEach(()=>cleanup());
  it("aguarda confirmação do cookie antes de montar o painel",async()=>{
    mocks.get.mockResolvedValue({data:{Id:20,Papel:"EMPRESA"}});
    open();
    expect(screen.queryByText("Painel autenticado")).not.toBeInTheDocument();
    expect(await screen.findByText("Painel autenticado")).toBeInTheDocument();
    expect(mocks.get).toHaveBeenCalledWith("/Auth/Sessao",expect.objectContaining({signal:expect.anything()}));
  });
  it("não monta o painel com cookie de outro usuário",async()=>{
    mocks.get.mockResolvedValue({data:{Id:21,Papel:"EMPRESA"}});
    open();
    expect(await screen.findByText("Login")).toBeInTheDocument();
    expect(screen.queryByText("Painel autenticado")).not.toBeInTheDocument();
  });
  it("desmonta o painel ao receber invalidação de sessão",async()=>{
    mocks.get.mockResolvedValue({data:{Id:20,Papel:"EMPRESA"}});
    open();
    await screen.findByText("Painel autenticado");
    act(()=>{clearAuthSession();notifyAuthSessionInvalidated();});
    expect(await screen.findByText("Login")).toBeInTheDocument();
  });
  it("permite tentar novamente após falha de conexão",async()=>{
    mocks.get.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({data:{Id:20,Papel:"EMPRESA"}});
    open();
    fireEvent.click(await screen.findByRole("button",{name:"Tentar novamente"}));
    expect(await screen.findByText("Painel autenticado")).toBeInTheDocument();
  });
});
