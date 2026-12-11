import axios from "axios";
import { clearAuthSession, getAuthSessionGeneration, notifyAuthSessionInvalidated } from "./auth-token";
import { clearClienteFinalSession } from "./cliente-final-auth-token";

/*
 * As chamadas do navegador usam o mesmo domínio do frontend.
 *
 * Produção:
 * https://nexoelo.nexoceo.com.br/api/...
 *
 * A Vercel encaminha internamente para:
 * https://nexoelo.onrender.com/api/...
 */
export const API_ORIGIN = "";

const api = axios.create({
  baseURL: "/api/",
  timeout: 20_000,
  withCredentials: true,
});

// Bind responses to the session that issued them. A delayed 401 from an old
// session must not sign out a user who has just authenticated again.
const requestGenerations = new WeakMap<object, number>();
api.interceptors.request.use(config => {
  requestGenerations.set(config, getAuthSessionGeneration());
  return config;
});

api.interceptors.response.use(
  (response) => response,

  (error) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      error.config &&
      requestGenerations.get(error.config) === getAuthSessionGeneration() &&
      !/(?:^|\/)Auth\/AutenticarUsuario\/?(?:\?|$)/i.test(error.config.url ?? "")
    ) {
      clearAuthSession();
      clearClienteFinalSession();
      notifyAuthSessionInvalidated();
    }

    return Promise.reject(error);
  },
);

export default api;
