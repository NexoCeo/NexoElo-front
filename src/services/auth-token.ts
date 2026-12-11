export type AuthSession = {
  qrCode?: string;
  usuario?: unknown;
};

const QR_CODE_KEY = "qrCode";
const USER_KEY = "usuario";

export const AUTH_SESSION_INVALIDATED = "nexoelo:auth-session-invalidated";
let sessionGeneration = 0;
export function getAuthSessionGeneration() { return sessionGeneration; }
export const AUTH_SESSION_CHANGED = "nexoelo:auth-session-changed";
export function advanceAuthSessionGeneration() {
  sessionGeneration++;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTH_SESSION_CHANGED));
}
export function notifyAuthSessionInvalidated() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTH_SESSION_INVALIDATED));
}

export function saveAuthSession({ qrCode, usuario }: AuthSession) {
  advanceAuthSessionGeneration();
  if (qrCode) sessionStorage.setItem(QR_CODE_KEY, qrCode);
  if (usuario) sessionStorage.setItem(USER_KEY, JSON.stringify(usuario));
}

export function getStoredQrCode() {
  return sessionStorage.getItem(QR_CODE_KEY);
}

export function getStoredUser<T = unknown>() {
  const storedUser = sessionStorage.getItem(USER_KEY);
  if (!storedUser) return null;

  try {
    return JSON.parse(storedUser) as T;
  } catch {
    sessionStorage.removeItem(USER_KEY);
    return null;
  }
}

export function clearAuthSession() {
  advanceAuthSessionGeneration();
  sessionStorage.removeItem(QR_CODE_KEY);
  sessionStorage.removeItem(USER_KEY);
}
