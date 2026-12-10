import { useEffect, useState, type FormEvent } from "react";
import { FaWhatsapp } from "react-icons/fa";
import { useLanguage } from "@/context/LanguageContext";
import { consultarConfirmacaoTelefone, enviarConfirmacaoTelefone, confirmarTelefone } from "@/services/password-recovery-service";
import styles from "./style.module.css";

type Status = Awaited<ReturnType<typeof consultarConfirmacaoTelefone>>;
export default function RecoveryPhoneVerification({ phone }: { phone?: string | null }) {
  const { lang } = useLanguage();
  const pt = lang === "pt";
  const [status, setStatus] = useState<Status | null>(null);
  const [stage, setStage] = useState<"closed" | "password" | "code">("closed");
  const [senha,setSenha] = useState("");
  const [codigo,setCodigo] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setStatus(null); setStage("closed"); setSenha(""); setCodigo(""); setMessage("");
    void consultarConfirmacaoTelefone().then(data => {
      if (active) setStatus(data);
    }).catch(() => {});
    return () => { active = false; };
  }, [phone]);

  if (!status?.disponivel) return null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      if (stage === "password") {
        await enviarConfirmacaoTelefone(senha);
        setSenha(""); setStage("code");
        setMessage(pt ? "Consulte o código no WhatsApp." : "Check WhatsApp for the code.");
      } else if (stage === "code") {
        await confirmarTelefone(codigo);
        setStatus(old => old ? { ...old, confirmado: true } : old);
        setStage("closed"); setCodigo("");
        setMessage(pt ? "Telefone confirmado." : "Phone verified.");
      }
    } catch {
      setMessage(pt ? "Não foi possível continuar. Confira os dados e aguarde antes de tentar novamente." : "Unable to continue. Check your details and wait before trying again.");
    } finally { setBusy(false); }
  }
  return <section className={styles.card} aria-label={pt ? "Recuperação pelo WhatsApp" : "WhatsApp password recovery"}>
    <h3><FaWhatsapp aria-hidden="true" /> {pt ? "Recuperação pelo WhatsApp" : "WhatsApp password recovery"}</h3>
    <p>{status.confirmado ? (pt ? "Telefone confirmado para recuperar sua senha." : "Phone verified for password recovery.")
      : (pt ? "Confirme o celular do seu cadastro para receber códigos de recuperação." : "Verify your registered mobile number to receive recovery codes.")}</p>
    {!status.confirmado && !status.temTelefone && <p>{pt ? "Cadastre um celular válido no perfil." : "Add a valid mobile number to your profile."}</p>}
    {!status.confirmado && status.temTelefone && stage === "closed" &&
      <button className={styles.button} type="button" onClick={() => {setStage("password");setMessage("");}}>{pt ? "Confirmar telefone" : "Verify phone"}</button>}
    {!status.confirmado && stage !== "closed" && <form onSubmit={submit} className={styles.form}>
      {stage === "password" ? <label>{pt ? "Senha atual" : "Current password"}<input type="password" autoComplete="current-password" required value={senha} onChange={e=>setSenha(e.target.value)} /></label>
        : <label>{pt ? "Código recebido" : "Verification code"}<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={codigo} onChange={e=>setCodigo(e.target.value.replace(/\D/g,""))}/></label>}
      <div className={styles.actions}>
        <button type="submit" className={styles.button} disabled={busy || (stage==="password" ? !senha : codigo.length!==6)}>{stage === "password" ? (pt ? "Enviar código" : "Send code") : (pt ? "Validar código" : "Verify code")}</button>
        <button type="button" className={styles.cancel} disabled={busy} onClick={()=>{setStage("closed");setSenha("");setCodigo("");setMessage("");}}>{pt ? "Cancelar" : "Cancel"}</button>
      </div>
    </form>}
    {message && <p role="status">{message}</p>}
  </section>;
}
