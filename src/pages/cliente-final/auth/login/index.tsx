import { useLanguage } from "@/context/LanguageContext";
import { FaEye, FaEyeSlash, FaUser } from "react-icons/fa";
import { Link } from "react-router-dom";
import { useClienteFinalLoginForm } from "@/hooks/useClienteFinalLoginForm";
import { useTheme } from '@/context/ThemeContext';
import styles from "../style.module.css";

export default function ClienteFinalLogin() {
  const { t, lang } = useLanguage();
  const { theme } = useTheme();
  const {
    login,
    senha,
    showPassword,
    loading,
    redirectTo,
    setLogin,
    setSenha,
    setShowPassword,
    isFormValid,
    handleLogin,
  } = useClienteFinalLoginForm();
  const registerPath = redirectTo
    ? `/cliente-final/register?redirectTo=${encodeURIComponent(redirectTo)}`
    : "/cliente-final/register";

  return (
    <main className={styles.container}>
      <form className={styles.panel} onSubmit={handleLogin}>
        <div className={styles.heading}>
          <span className={styles.mark}>CF</span>
          <h1>{t("auth.customerSignIn")}</h1>
        </div>

        <label className={styles.field}>
          {t("auth.emailOrPhone")}
          <div className={styles.inputWrap}>
            <input
              type="text"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={login}
              onChange={(event) => setLogin(event.target.value)}
              placeholder="exemplo@mail.com ou 28993337212"
            />
            <span><FaUser /></span>
          </div>
        </label>

        <label className={styles.field}>
          {t("auth.password")}
          <div className={styles.inputWrap}>
            <input
              type={showPassword ? "text" : "password"}
              value={senha}
              onChange={(event) => setSenha(event.target.value)}
              placeholder={t("auth.enterPassword")}
            />
            <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={t("auth.showPassword")}>
              {showPassword ? <FaEyeSlash /> : <FaEye />}
            </button>
          </div>
        </label>

        <button className={styles.submit} type="submit" disabled={!isFormValid() || loading} style={{ backgroundColor: theme.colors.primary, color: theme.colors.onPrimary }}>
          {loading ? t("auth.signingIn") : t("auth.login")}
        </button>

        <Link className={styles.link} to="/global/recuperarSenha?origem=cliente">{lang === "pt" ? "Esqueci minha senha" : "Forgot my password"}</Link>

        <Link className={styles.link} to={registerPath}>
          {t("auth.customerAccount")}
        </Link>
      </form>
    </main>
  );
}
