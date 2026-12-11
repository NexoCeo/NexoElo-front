import { permissoesPlano } from "@/services/plano-assinatura";
import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import LoadingState from "@/components/loading-state";
import { useLanguage } from "@/context/LanguageContext";
import { consultarAssinatura, type AssinaturaAtual } from "@/services/assinatura-service";
import { formatAgendaDateParam, listarAgendaPorData } from "@/services/agendamento-service";
import { getStoredUser } from "@/services/auth-token";
import { DashboardLoadingShell, type DashboardInitialAgenda } from "@/pages/others/dashboard";

type GateChildren = ReactNode | ((data: DashboardInitialAgenda) => ReactNode);

export default function AssinaturaGate({
  children,
  relatorios = false,
  premium = false,
  whatsappOnly = false,
  paymentsOnly = false,
  preloadDashboard = false,
}: {
  children: GateChildren;
  relatorios?: boolean;
  premium?: boolean;
  whatsappOnly?: boolean;
  paymentsOnly?: boolean;
  preloadDashboard?: boolean;
}) {
  const { t, lang } = useLanguage();
  const location = useLocation();
  const base = location.pathname.startsWith("/empresa/") ? "/empresa" : "/autonomo";
  const [state, setState] = useState<AssinaturaAtual | null>(null);
  const [erro, setErro] = useState(false);
  const [initialAgenda, setInitialAgenda] = useState<DashboardInitialAgenda | null>(null);

  useEffect(() => {
    let active = true;
    const checkAccessAndLoad = async () => {
      try {
        const subscription = await consultarAssinatura();
        if (!active) return;

        // No Dashboard, o gate segura o mesmo skeleton até a primeira
        // consulta terminar. Assim não há dois carregamentos em sequência.
        // Nenhum dado da agenda é buscado antes da autorização de acesso.
        if (preloadDashboard && subscription.AcessoAtivo) {
          const user = getStoredUser<{ Id?: number }>();
          let result: DashboardInitialAgenda = { appointments: [], failed: true };
          if (user?.Id) {
            try {
              const appointments = await listarAgendaPorData(
                user.Id,
                formatAgendaDateParam(new Date()),
              );
              result = { appointments, failed: false };
            } catch {
              // O Dashboard mostrará o erro, sem iniciar outro skeleton.
            }
          }
          if (!active) return;
          setInitialAgenda(result);
        }

        setState(subscription);
      } catch {
        if (active) setErro(true);
      }
    };

    void checkAccessAndLoad();
    return () => { active = false; };
  }, [preloadDashboard]);

  if (!state && !erro) {
    return preloadDashboard
      ? <DashboardLoadingShell />
      : <LoadingState label={t("gate.verifying")} />;
  }
  if (erro || !state) return <p style={{ padding: 24 }}>{t("gate.error")}</p>;
  if (!state.AcessoAtivo && !erro) return <Navigate to={base + "/assinatura/planos"} replace />;
  const permissoes = permissoesPlano(state.Plano, state.AcessoAtivo, state.RelatoriosLiberados);
  if (paymentsOnly && !permissoes.payments) return <main style={{ padding: 32 }}>
    <h1>{lang === "pt" ? "Disponível após contratar um plano" : "Available with a paid plan"}</h1>
    <p>{lang === "pt" ? "A configuração de pagamentos não está disponível durante o período de teste." : "Payment settings are unavailable during the trial."}</p>
    <Link to={base + "/assinatura/planos"}>{t("gate.viewPlans")}</Link>
  </main>;
  if ((relatorios && !permissoes.reports) || (premium && !permissoes.analytics) || (whatsappOnly && !permissoes.whatsapp))
    return <main style={{ padding: 32 }}>
      <h1>{!state.AcessoAtivo ? t("gate.subscriptionNeeded") : (premium && state.Plano !== "PREMIUM" && state.Plano !== "GRATIS") ? t("gate.premiumOnly") : t("gate.intermediateOnly")}</h1>
      <p>{!state.AcessoAtivo
        ? t("gate.trialEnded")
        : (premium && state.Plano !== "PREMIUM" && state.Plano !== "GRATIS") ? t("gate.analyticsOnly") : whatsappOnly ? t("gate.whatsappOnly") : t("gate.reportsOnly")}</p>
      <Link to={base + "/assinatura"}>{t("gate.viewPlans")}</Link>
    </main>;
  if (preloadDashboard && initialAgenda && typeof children === "function") {
    return <>{children(initialAgenda)}</>;
  }
  return <>{typeof children === "function" ? null : children}</>;
}
