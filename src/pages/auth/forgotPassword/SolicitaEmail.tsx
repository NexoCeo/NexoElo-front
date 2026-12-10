import { useLanguage } from "@/context/LanguageContext";
import { useEffect, useState, type FormEvent } from "react";
import styles from "./step.module.css";
import { useTheme } from "@/context/ThemeContext";
import { InputGeneric } from "@/components/inputGeneric";
import { FaEnvelope, FaWhatsapp } from "react-icons/fa";
import { consultarCanaisRecuperacao, enviarCodigoRecuperacao, normalizarCelularRecuperacao, type CanalRecuperacao, type DestinoRecuperacao } from "@/services/password-recovery-service";

interface SolicitaEmailProps {
  onSuccess: (destino: DestinoRecuperacao) => void;
  onFailure: () => void;
}

export default function SolicitaEmail({ onSuccess, onFailure }: SolicitaEmailProps) {
  const { t } = useLanguage();
  const { theme } = useTheme();
  const [canal, setCanal] = useState<CanalRecuperacao>("EMAIL");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [whatsapp, setWhatsapp] = useState(false);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    void consultarCanaisRecuperacao().then(data => {
      if (active) setWhatsapp(data?.whatsapp === true);
    }).catch(() => {}).finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, []);

  const celular = normalizarCelularRecuperacao(telefone);
  const valido = canal === "EMAIL"
    ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    : whatsapp && celular !== null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valido || loading) return;
    const destino: DestinoRecuperacao = {
      canal, valor: canal === "EMAIL" ? email.trim().toLowerCase() : celular!,
    };
    try {
      setLoading(true);
      await enviarCodigoRecuperacao(destino);
      onSuccess(destino);
    } catch { onFailure(); }
    finally { setLoading(false); }
  }

  return (
    <form onSubmit={onSubmit} className={styles.container}>
      <p className={styles.channelLabel}>{t("password.chooseChannel")}</p>
      <div className={styles.channelOptions} role="group" aria-label={t("password.chooseChannel")}>
        <button type="button" aria-pressed={canal === "EMAIL"} disabled={loading}
          className={styles.channelOption} onClick={() => setCanal("EMAIL")}><FaEnvelope aria-hidden="true" /> E-mail</button>
        <button type="button" aria-pressed={canal === "WHATSAPP"} disabled={loading || checking || !whatsapp}
          className={styles.channelOption} onClick={() => setCanal("WHATSAPP")}><FaWhatsapp aria-hidden="true" /> WhatsApp</button>
      </div>
      {!checking && !whatsapp && <p className={styles.channelHint}>{t("password.whatsappUnavailable")}</p>}
      <div className={styles.inputGroup} style={{ backgroundColor: theme.colors.background }}>
        {canal === "EMAIL" ?
          <InputGeneric type="email" name="email" placeholder={t("auth.enterEmail")} icon={<FaEnvelope size={20} />} value={email} onChange={setEmail} />
          : <InputGeneric type="tel" name="telefone" placeholder={t("password.enterPhone")} icon={<FaWhatsapp size={20} />} value={telefone} onChange={setTelefone} />}
      </div>
      {canal === "WHATSAPP" && <p className={styles.channelHint}>{t("password.verifiedPhoneHint")}</p>}
      <button type="submit" disabled={!valido || loading} className={styles.button} style={{ color: theme.colors.onPrimary }}>
        {loading ? <span className={styles.spinner} /> : t("password.sendCode")}
      </button>
    </form>
  );
}
