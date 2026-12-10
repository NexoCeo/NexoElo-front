export type PlanoPago = "ESSENCIAL" | "INTERMEDIARIO" | "PREMIUM";
export type PlanoAssinatura = PlanoPago | "GRATIS" | "SEM_PLANO";

// Links antigos e respostas de uma API anterior permanecem reconhecíveis.
export function planoPagoDaUrl(valor: unknown): PlanoPago | null {
  switch (String(valor ?? "").trim().toUpperCase()) {
    case "BASICO":
    case "ESSENCIAL": return "ESSENCIAL";
    case "INTERMEDIÁRIO":
    case "INTERMEDIARIO": return "INTERMEDIARIO";
    case "AVANCADO":
    case "PREMIUM": return "PREMIUM";
    default: return null;
  }
}

export function normalizarPlanoAssinatura(valor: unknown): PlanoAssinatura {
  if (valor === "GRATIS") return "GRATIS";
  return planoPagoDaUrl(valor) ?? "SEM_PLANO";
}
