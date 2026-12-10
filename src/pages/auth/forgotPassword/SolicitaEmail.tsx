import { useLanguage } from "@/context/LanguageContext";
import { useState, type FormEvent } from "react";
import styles from "./step.module.css";
import { useTheme } from "@/context/ThemeContext";
import { InputGeneric } from "@/components/inputGeneric";
import { FaEnvelope } from "react-icons/fa";
import { enviarCodigoRecuperacao } from "@/services/password-recovery-service";

interface SolicitaEmailProps {
  onSuccess: (email: string) => void;
  onFailure: () => void;
}

export default function SolicitaEmail({ onSuccess, onFailure }: SolicitaEmailProps) {
  const { t } = useLanguage();
  const { theme } = useTheme();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const valido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valido || loading) return;
    const endereco = email.trim().toLowerCase();
    try {
      setLoading(true);
      await enviarCodigoRecuperacao(endereco);
      onSuccess(endereco);
    } catch { onFailure(); }
    finally { setLoading(false); }
  }

  return (
    <form onSubmit={onSubmit} className={styles.container}>
      <div className={styles.inputGroup} style={{ backgroundColor: theme.colors.background }}>
        <InputGeneric type="email" name="email" placeholder={t("auth.enterEmail")} icon={<FaEnvelope size={20} />} value={email} onChange={setEmail} />
      </div>
      <button type="submit" disabled={!valido || loading} className={styles.button} style={{ color: theme.colors.onPrimary }}>
        {loading ? <span className={styles.spinner} /> : t("password.sendCode")}
      </button>
    </form>
  );
}
