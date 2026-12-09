import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
}));

vi.mock("./api", () => ({
  default: { post: mocks.post },
}));

import { migrateLegacyAuthSession } from "./legacy-auth-migration";

describe("legacy authentication migration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mocks.post.mockResolvedValue({ status: 204 });
  });

  it("moves sanitized user data to sessionStorage and clears localStorage", async () => {
    localStorage.setItem("accessToken", "legacy-token");
    localStorage.setItem("theme", "dark");
    localStorage.setItem("usuario", JSON.stringify({
      Id: 7,
      Nome: "Empresa",
      Papel: "EMPRESA",
      accessToken: "legacy-token",
      qrCode: "legacy-qr",
    }));

    await migrateLegacyAuthSession();

    expect(mocks.post).toHaveBeenCalledWith("/Auth/MigrarSessao", undefined, {
      headers: { Authorization: "Bearer legacy-token" },
    });
    expect(JSON.parse(sessionStorage.getItem("usuario") || "{}")).toEqual({
      Id: 7,
      Nome: "Empresa",
      Papel: "EMPRESA",
    });
    expect(sessionStorage.getItem("theme")).toBe("dark");
    expect(localStorage.length).toBe(0);
  });

  it("preserves account-scoped metric filters on every reload without a legacy token", async () => {
    const periodKey = "nexoelo:period-filter:v1:metrics:AUTONOMO:7";
    const companyPeriodKey = "nexoelo:period-filter:v1:metrics:EMPRESA:8";
    const professionalKey = "nexoelo:metrics:professional:v1:8";
    const selection = JSON.stringify({
      periodo: "2026-10",
      modoPeriodo: "month",
      datas: { inicio: "01/10/2026", fim: "31/10/2026" },
      semanaSelecionada: "2026-10-05",
    });
    localStorage.setItem(periodKey, selection);
    localStorage.setItem(companyPeriodKey, selection);
    localStorage.setItem(professionalKey, "12");
    localStorage.setItem("usuario", JSON.stringify({ accessToken: "stale-token" }));

    await migrateLegacyAuthSession();
    await migrateLegacyAuthSession();

    expect(localStorage.getItem(periodKey)).toBe(selection);
    expect(localStorage.getItem(companyPeriodKey)).toBe(selection);
    expect(localStorage.getItem(professionalKey)).toBe("12");
    expect(localStorage.getItem("usuario")).toBeNull();
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("keeps metric preferences while removing legacy credentials even if migration fails", async () => {
    const key = "nexoelo:period-filter:v1:metrics:EMPRESA:8";
    localStorage.setItem(key, "saved-selection");
    localStorage.setItem("accessToken", "legacy-token");
    localStorage.setItem("clienteFinalAccessToken", "legacy-client-token");
    localStorage.setItem("unknown-legacy-key", "legacy-data");
    mocks.post.mockRejectedValueOnce(new Error("Migration failed"));

    await migrateLegacyAuthSession();

    expect(localStorage.getItem(key)).toBe("saved-selection");
    expect(localStorage.getItem("accessToken")).toBeNull();
    expect(localStorage.getItem("clienteFinalAccessToken")).toBeNull();
    expect(localStorage.getItem("unknown-legacy-key")).toBeNull();
  });
});
