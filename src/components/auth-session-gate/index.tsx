import { useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { isAxiosError } from "axios";
import api from "@/services/api";
import { AUTH_SESSION_INVALIDATED, clearAuthSession, getStoredUser, notifyAuthSessionInvalidated } from "@/services/auth-token";
import { clearClienteFinalSession } from "@/services/cliente-final-auth-token";
import { getRoleDashboardPath, normalizeRole } from "@/routes/role-paths";
import LoadingState from "@/components/loading-state";
import { useLanguage } from "@/context/LanguageContext";

type Identity = { Id: number; Papel?: string; TipoUsuario?: string };
type Validation = "checking" | "valid" | "invalid" | "error";

export default function AuthSessionGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { lang } = useLanguage();
  const [state, setState] = useState<Validation>("checking");
  const [attempt, setAttempt] = useState(0);
  const user = getStoredUser<Identity>();
  const userId = user?.Id;
  const role = normalizeRole(user?.Papel || user?.TipoUsuario);
  const routeRole = normalizeRole(location.pathname.split("/")[1]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const onInvalidated = () => setState("invalid");
    window.addEventListener(AUTH_SESSION_INVALIDATED, onInvalidated);
    if (!userId || !role) setState("invalid");
    else {
      setState("checking");
      api.get<{ Id?: number; id?: number; Papel?: string; papel?: string }>("/Auth/Sessao", { signal: controller.signal })
        .then(({data}) => {
          if (!active) return;
          if ((data.Id ?? data.id) !== userId || normalizeRole(data.Papel ?? data.papel) !== role) {
            clearAuthSession();
            clearClienteFinalSession();
            notifyAuthSessionInvalidated();
            setState("invalid");
          } else setState("valid");
        })
        .catch(error => {
          if (!active || controller.signal.aborted) return;
          if (isAxiosError(error) && error.response?.status === 401) setState("invalid");
          else setState("error");
        });
    }
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener(AUTH_SESSION_INVALIDATED, onInvalidated);
    };
  }, [userId, role, attempt]);

  if (!userId || !role || state === "invalid") return <Navigate to="/global/login" replace />;
  if (routeRole && routeRole !== role) return <Navigate to={getRoleDashboardPath(role)} replace />;
  if (state === "checking") return <LoadingState label={lang === "pt" ? "Verificando sessão" : "Checking session"} />;
  if (state === "error") return <main role="status" style={{padding:24,display:"grid",gap:12,justifyItems:"start"}}>
    <p>{lang === "pt" ? "Não foi possível validar sua sessão. Verifique a conexão e tente novamente." : "Unable to verify your session. Check your connection and try again."}</p>
    <button type="button" onClick={() => setAttempt(value => value + 1)}>{lang === "pt" ? "Tentar novamente" : "Try again"}</button>
  </main>;
  return <>{children}</>;
}
