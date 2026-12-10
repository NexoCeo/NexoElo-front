import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { saveAuthSession } from "@/services/auth-token";
import ProtectedRoute from "./ProtectedRoute";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

function abrir(path: string, Papel?: string) {
  if (Papel) saveAuthSession({ usuario: { Id: 20, Papel } });
  render(<MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/:role/pagamentos" element={
        <ProtectedRoute allowedRoles={["EMPRESA", "AUTONOMO"]}>
          <div>Cadastro financeiro Asaas</div>
        </ProtectedRoute>
      } />
      <Route path="/:role/dashboard" element={<div>Dashboard</div>} />
      <Route path="/global/login" element={<div>Login</div>} />
    </Routes>
  </MemoryRouter>);
}

describe("permissões do gerenciamento de pagamentos", () => {
  it.each([["EMPRESA", "/empresa/pagamentos"], ["AUTONOMO", "/autonomo/pagamentos"]])(
    "permite acesso de %s", (role, path) => {
      abrir(path, role);
      expect(screen.getByText("Cadastro financeiro Asaas")).toBeInTheDocument();
    });
  it.each(["/profissional/pagamentos", "/empresa/pagamentos", "/autonomo/pagamentos"])(
    "bloqueia profissional em %s", path => {
      abrir(path, "PROFISSIONAL");
      expect(screen.queryByText("Cadastro financeiro Asaas")).not.toBeInTheDocument();
      expect(screen.getByText("Dashboard")).toBeInTheDocument();
    });
  it.each(["CLIENTE", "DESCONHECIDO", undefined])(
    "bloqueia papel não autorizado ou visitante (%s)", role => {
      abrir("/empresa/pagamentos", role);
      expect(screen.queryByText("Cadastro financeiro Asaas")).not.toBeInTheDocument();
      expect(screen.getByText("Login")).toBeInTheDocument();
    });
  it("mantém bloqueio entre rotas de papéis distintos", () => {
    abrir("/empresa/pagamentos", "AUTONOMO");
    expect(screen.queryByText("Cadastro financeiro Asaas")).not.toBeInTheDocument();
    expect(screen.getByText("Dashboard")).toBeInTheDocument();
  });
});
