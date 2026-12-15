import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import { FaPaperPlane, FaShieldAlt } from "react-icons/fa";
import api from "@/services/api";
import { AUTH_SESSION_CHANGED } from "@/services/auth-token";
import styles from "./style.module.css";
import WhatsAppTemplateCard from "./template-card";

type TestStatus = { habilitado: boolean; configurado: boolean; destinatario: string | null };
type SendResult = { aceito: boolean; mensagemId: string; entregaConfirmada: boolean };

export default function WhatsAppTestCard({ lang }: { lang: "pt" | "en" }) {
  const pt = lang === "pt";
  const [status, setStatus] = useState<TestStatus | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const sending = useRef(false);
  const generation = useRef(0);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const clear = () => {
      generation.current++;
      pending.current?.abort();
      controller.abort();
      setStatus(null);
      setText("");
      setFeedback(null);
      setBusy(false);
    };
    window.addEventListener(AUTH_SESSION_CHANGED, clear);
    void api.get<TestStatus>("WhatsappBusiness/test-mode/status", { signal: controller.signal })
      .then(({ data }) => { if (alive && !controller.signal.aborted && data?.habilitado === true) setStatus(data); })
      .catch(() => { if (alive) setStatus(null); });
    return () => {
      alive = false;
      generation.current++;
      controller.abort();
      pending.current?.abort();
      window.removeEventListener(AUTH_SESSION_CHANGED, clear);
    };
  }, []);

  async function send() {
    const message = text.trim();
    if (sending.current || !status?.configurado || !message || message.length > 1000) return;
    sending.current = true;
    setBusy(true);
    setFeedback(null);
    const current = generation.current;
    const controller = new AbortController();
    pending.current = controller;
    try {
      const { data } = await api.post<SendResult>("WhatsappBusiness/test-mode/enviar", { text: message }, { signal: controller.signal, timeout: 25000 });
      if (generation.current !== current) return;
      if (!data?.aceito || !data.mensagemId) throw new Error("Unexpected response");
      setFeedback({ ok: true, message: (pt ? "Mensagem aceita pela Meta. Entrega ainda não confirmada. ID: " : "Message accepted by Meta. Delivery not yet confirmed. ID: ") + data.mensagemId });
    } catch (error) {
      if (generation.current !== current) return;
      const code = isAxiosError(error) ? error.response?.data?.metaCodigo : undefined;
      const detail = isAxiosError(error) ? error.response?.data?.erro : undefined;
      setFeedback({ ok: false, message: (typeof detail === "string" ? detail : pt ? "Não foi possível confirmar o envio. Verifique o WhatsApp antes de tentar novamente." : "Unable to confirm the send. Check WhatsApp before retrying.") + (typeof code === "number" ? " (Meta: " + code + ")" : "") });
      if (isAxiosError(error) && error.response?.status === 404) setStatus(null);
    } finally {
      sending.current = false;
      pending.current = null;
      if (generation.current === current) setBusy(false);
    }
  }

  async function linkAccount() {
    if(sending.current || !status?.configurado)return;
    sending.current=true;setBusy(true);setFeedback(null);
    const current=generation.current;
    const controller=new AbortController();pending.current=controller;
    try {
      const {data}=await api.post<{conectado:boolean}>("WhatsappBusiness/test-mode/vincular",null,{signal:controller.signal,timeout:25000});
      if(generation.current!==current)return;
      if(!data.conectado)throw new Error("Unexpected response");
      setFeedback({ok:true,message:pt?"Conta vinculada. Atualize a página para consultar as preferências.":"Account linked. Refresh to see preferences."});
    } catch(error) {
      if(generation.current!==current)return;
      const detail=isAxiosError(error)?error.response?.data?.erro:null;
      const code=isAxiosError(error)?error.response?.data?.metaCodigo:null;
      setFeedback({ok:false,message:(typeof detail==="string"?detail:pt?"Não foi possível vincular a conta.":"Could not link account.")+(typeof code==="number"?" (Meta: "+code+")":"")});
    } finally {
      sending.current=false;pending.current=null;
      if(generation.current===current)setBusy(false);
    }
  }

  if (!status) return null;
  return <>
  <section className={styles.card + " " + styles.tokenCard} aria-labelledby="wh-test-title">
    <div className={styles.cardTop}>
      <div className={styles.cardTopIcon}><FaShieldAlt aria-hidden="true" /></div>
      <div><span className={styles.sectionKicker}>{pt ? "ACESSO RESTRITO" : "RESTRICTED ACCESS"}</span>
        <h2 id="wh-test-title">{pt ? "Ambiente de testes" : "Test environment"}</h2>
        <p className={styles.muted}>{pt ? "WhatsApp Cloud API oficial · Número da NexoCeo" : "Official WhatsApp Cloud API · NexoCeo number"}</p>
      </div>
    </div>
    {!status.configurado ? <p role="status" className={styles.muted}>{pt ? "Configuração de teste incompleta no servidor." : "Test configuration is incomplete on the server."}</p> : <form className={styles.formFields} onSubmit={e => { e.preventDefault(); void send(); }}>
      <p className={styles.helperText}>{pt?"Vincule a conta existente da NexoCeo a este estabelecimento de homologação. Nenhum disparo comercial será ativado.":"Link the existing NexoCeo account to this test establishment. Commercial sending remains disabled."}</p>
      <button type="button" className={styles.secondary} disabled={busy} onClick={()=>void linkAccount()}><FaShieldAlt aria-hidden="true"/>{pt?"Vincular conta de testes":"Link test account"}</button>
      <label className={styles.label} htmlFor="wh-test-recipient">{pt ? "Destinatário autorizado" : "Authorized recipient"}</label>
      <input id="wh-test-recipient" className={styles.input} value={status.destinatario ? "+" + status.destinatario : ""} readOnly />
      <label className={styles.label} htmlFor="wh-test-text">{pt ? "Mensagem de teste" : "Test message"}</label>
      <textarea id="wh-test-text" className={styles.input} rows={3} maxLength={1000} required value={text} disabled={busy} onChange={e => setText(e.target.value)} />
      <p className={styles.helperText}>{text.length}/1000 · {pt ? "Abra a janela de atendimento de 24 horas enviando uma mensagem do destinatário para a NexoCeo. Este teste não consome créditos do plano." : "Open the 24-hour service window by messaging NexoCeo from the recipient. This test does not consume plan credits."}</p>
      <button type="submit" className={styles.button} disabled={busy || !text.trim()}><FaPaperPlane aria-hidden="true" />{busy ? (pt ? "Enviando..." : "Sending...") : (pt ? "Enviar mensagem de teste" : "Send test message")}</button>
      {feedback && <p role={feedback.ok ? "status" : "alert"} className={styles.inlineNotice} style={{ overflowWrap: "anywhere" }}>{feedback.message}</p>}
    </form>}
  </section>
  {status.configurado && <WhatsAppTemplateCard lang={lang} />}
  </>;
}
