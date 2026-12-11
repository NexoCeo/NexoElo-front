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

export function limiteTokensWhatsApp(plano: unknown, acessoAtivo = true): number {
  if (!acessoAtivo) return 0;
  switch (normalizarPlanoAssinatura(plano)) {
    case "INTERMEDIARIO": return 1000;
    case "PREMIUM": return 2200;
    default: return 0;
  }
}

export function permissoesPlano(plano: unknown, acessoAtivo: boolean, relatoriosLiberados: boolean) {
  const atual = normalizarPlanoAssinatura(plano);
  const teste = acessoAtivo && atual === "GRATIS";
  return {
    reports: acessoAtivo && (teste || ((atual === "INTERMEDIARIO" || atual === "PREMIUM") && relatoriosLiberados)),
    analytics: acessoAtivo && (teste || atual === "PREMIUM"),
    whatsapp: limiteTokensWhatsApp(atual, acessoAtivo) > 0,
    payments: acessoAtivo && planoPagoDaUrl(atual) !== null,
  };
}
