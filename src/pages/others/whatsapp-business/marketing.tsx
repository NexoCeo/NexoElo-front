import { FaChartLine, FaEnvelope, FaUsers } from "react-icons/fa";
import { useTheme } from "@/context/ThemeContext";
import { useLanguage } from "@/context/LanguageContext";
import { useEffect, useState, type CSSProperties } from "react";
import api from "@/services/api";
import { AUTH_SESSION_CHANGED } from "@/services/auth-token";
import styles from "../analise-dados/style.module.css";

type Preview = { dias:number; marketingPermitido:boolean; lembretes24h:number; inativosPotenciais:number|null; exemplosLembrete:{cliente:string;servico:string;estabelecimento:string;data:string;hora:string}[]; enviosDisponiveis:boolean };
export default function MarketingAutomations() {
  const {theme}=useTheme();
  const {t,lang}=useLanguage();
  const pt=lang==="pt";
  const [days,setDays]=useState(90);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [error,setError]=useState(false);
  const [loading,setLoading]=useState(true);
  const [sessionValid,setSessionValid]=useState(true);
  useEffect(()=>{
    if(!sessionValid)return;
    const controller=new AbortController();
    setPreview(null);setLoading(true);setError(false);
    const clear=()=>{controller.abort();setPreview(null);setSessionValid(false);setLoading(false);};
    window.addEventListener(AUTH_SESSION_CHANGED,clear);
    void api.get<Preview>("WhatsappBusiness/automacoes/previa",{params:{dias:days},signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setPreview(data);})
      .catch(()=>{if(!controller.signal.aborted)setError(true);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>{controller.abort();window.removeEventListener(AUTH_SESSION_CHANGED,clear);};
  },[days,sessionValid]);
  const vars={"--analysis-panel":theme.colors.background2,"--analysis-text":theme.colors.text,"--analysis-muted":theme.colors.inactive,"--analysis-border":theme.colors.bottom,"--analysis-primary":theme.colors.primary} as CSSProperties;
  return <main className={styles.container} style={vars}>
    <section className={`${styles.section} ${styles.marketingSection}`}>
      <div className={styles.sectionHead}><div className={styles.sectionName}><FaChartLine aria-hidden="true"/><span>{t("analytics.marketing")}</span></div><p>{t("analytics.marketingDescription")}</p></div>
      <p className={styles.note}>{pt?"Simulação com dados reais. Nenhuma mensagem será enviada e nenhum token será descontado. Consentimento e demais regras ainda precisam ser validados.":"Preview with actual data. No messages or token deductions. Consent and other rules still need validation."}</p>
      {loading&&<p role="status">{pt?"Consultando agendamentos...":"Loading appointments..."}</p>}
      {error&&<p role="alert">{pt?"Não foi possível consultar as automações. Verifique o plano e tente atualizar a página.":"Unable to load automations. Check your plan and refresh."}</p>}
      {preview&&<>
        <div className={styles.automation}><FaEnvelope aria-hidden="true"/><div><strong>{pt?"Lembretes de atendimento":"Appointment reminders"}</strong><span>{pt?"Agendamentos nas próximas 24 horas com telefone válido":"Bookings in the next 24 hours with a valid phone"}</span></div><strong>{preview.lembretes24h}</strong></div>
        {preview.exemplosLembrete.map((item,i)=><div className={styles.automation} key={i}><div><strong>{pt?"Prévia individual":"Individual preview"}</strong><span>{`Olá, ${item.cliente}. Lembramos do seu agendamento de ${item.servico} em ${item.estabelecimento}, no dia ${item.data} às ${item.hora}. Até breve.`}</span></div></div>)}
        {preview.marketingPermitido&&<>
          <div className={styles.automation}><FaUsers aria-hidden="true"/><div><strong>{pt?"Recuperação de clientes":"Customer reactivation"}</strong><span>{pt?"Clientes potencialmente inativos · 10 tokens por mensagem":"Potentially inactive customers · 10 tokens per message"}</span></div><strong>{preview.inativosPotenciais??"—"}</strong></div>
          <label>{pt?"Período de inatividade (simulação)":"Inactivity period (preview)"} <select value={days} onChange={e=>setDays(Number(e.target.value))} style={{background:theme.colors.background2,color:theme.colors.text,border:"1px solid "+theme.colors.bottom,padding:8,borderRadius:8}}>{[30,60,90,120,180,365].map(d=><option key={d} value={d}>{d} {pt?"dias":"days"}</option>)}</select></label>
        </>}
        {!preview.marketingPermitido&&<p className={styles.note}>{pt?"Recuperação de clientes exclusiva do Premium.":"Customer reactivation is Premium only."}</p>}
      </>}
    </section>
  </main>;
}
