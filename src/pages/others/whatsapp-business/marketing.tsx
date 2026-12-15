import { FaChartLine, FaEnvelope, FaUsers } from "react-icons/fa";
import { useTheme } from "@/context/ThemeContext";
import { useLanguage } from "@/context/LanguageContext";
import { useEffect, useState, type CSSProperties } from "react";
import api from "@/services/api";
import PeriodFilter,{usePeriodFilter} from "@/components/period-filter";
import { AUTH_SESSION_CHANGED } from "@/services/auth-token";
import styles from "../analise-dados/style.module.css";

type Preview = { marketingPermitido:boolean; inativosMetricas:number|null; lembretes24h:number; inativosPotenciais:number|null; exemplosLembrete:{cliente:string;servico:string;estabelecimento:string;data:string;hora:string}[]; enviosDisponiveis:boolean };
export default function MarketingAutomations() {
  const {theme}=useTheme();
  const {t,lang}=useLanguage();
  const pt=lang==="pt";
  const filter=usePeriodFilter(undefined,false,"metrics");
  const {range,periodoValido}=filter;
  const [preview,setPreview]=useState<Preview|null>(null);
  const [error,setError]=useState(false);
  const [loading,setLoading]=useState(true);
  const [marketingAllowed,setMarketingAllowed]=useState(false);
  const [sessionValid,setSessionValid]=useState(true);
  const [queue,setQueue]=useState<{evento:string;estado:string;quantidade:number}[]>([]);
  const [queueError,setQueueError]=useState(false);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{if(!sessionValid)return;const controller=new AbortController();void api.get<{itens:{evento:string;estado:string;quantidade:number}[]}>("WhatsappBusiness/fila",{signal:controller.signal}).then(r=>{if(!controller.signal.aborted){setQueue(r.data.itens);setQueueError(false);}}).catch(()=>{if(!controller.signal.aborted)setQueueError(true);});return ()=>controller.abort();},[refresh,sessionValid]);
  useEffect(()=>{
    if(!sessionValid)return;
    const controller=new AbortController();
    setPreview(null);setLoading(true);setError(false);
    const clear=()=>{controller.abort();setPreview(null);setQueue([]);setMarketingAllowed(false);setSessionValid(false);setLoading(false);};
    window.addEventListener(AUTH_SESSION_CHANGED,clear);
    const start=new Date(range.inicio+"T00:00:00");
    const end=new Date(range.fim+"T00:00:00");end.setDate(end.getDate()+1);
    const params=periodoValido?{inicioPeriodo:start.toISOString(),fimPeriodo:end.toISOString()}:{};
    void api.get<Preview>("WhatsappBusiness/automacoes/previa",{params,signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted){setPreview(data);setMarketingAllowed(data.marketingPermitido);}})
      .catch(()=>{if(!controller.signal.aborted)setError(true);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>{controller.abort();window.removeEventListener(AUTH_SESSION_CHANGED,clear);};
  },[range.inicio,range.fim,periodoValido,sessionValid]);
  const vars={"--analysis-panel":theme.colors.background2,"--analysis-text":theme.colors.text,"--analysis-muted":theme.colors.inactive,"--analysis-border":theme.colors.bottom,"--analysis-primary":theme.colors.primary} as CSSProperties;
  return <main className={styles.container} style={vars}>
    <section className={`${styles.section} ${styles.marketingSection}`}>
      <div className={styles.sectionHead}><div className={styles.sectionName}><FaChartLine aria-hidden="true"/><span>{t("analytics.marketing")}</span></div><p>{t("analytics.marketingDescription")}</p></div>
      <p className={styles.note}>{pt?"Simulação com dados reais. Nenhuma mensagem será enviada e nenhum token será descontado. Consentimento e demais regras ainda precisam ser validados.":"Preview with actual data. No messages or token deductions. Consent and other rules still need validation."}</p>
      {marketingAllowed&&<div className={styles.sharedPeriodFilters}><PeriodFilter filter={filter}/></div>}
      {loading&&<p role="status">{pt?"Consultando agendamentos...":"Loading appointments..."}</p>}
      {error&&<p role="alert">{pt?"Não foi possível consultar as automações. Verifique o plano e tente atualizar a página.":"Unable to load automations. Check your plan and refresh."}</p>}
      {preview&&<>
        <div className={styles.automation}><FaEnvelope aria-hidden="true"/><div><strong>{pt?"Lembretes de atendimento":"Appointment reminders"}</strong><span>{pt?"Agendamentos nas próximas 24 horas com telefone válido":"Bookings in the next 24 hours with a valid phone"}</span></div><strong>{preview.lembretes24h}</strong></div>
        {preview.exemplosLembrete.map((item,i)=><div className={styles.automation} key={i}><div><strong>{pt?"Prévia individual":"Individual preview"}</strong><span>{`Olá, ${item.cliente}. Lembramos do seu agendamento de ${item.servico} em ${item.estabelecimento}, no dia ${item.data} às ${item.hora}. Até breve.`}</span></div></div>)}
        {preview.marketingPermitido&&<>
          <div className={styles.automation}><FaUsers aria-hidden="true"/><div><strong>{pt?"Recuperação de clientes":"Customer reactivation"}</strong><span>{pt?"Clientes potencialmente inativos · 10 tokens por mensagem":"Potentially inactive customers · 10 tokens per message"}</span></div><strong>{preview.inativosPotenciais??"—"}</strong></div>
          <p className={styles.note}>{pt?"Não recorrentes nas métricas (todos os profissionais):":"Non-returning in metrics (all professionals):"} {preview.inativosMetricas??"—"}. {pt?"A recuperação exclui clientes sem telefone válido, que já retornaram ou têm retorno agendado.":"Reactivation excludes customers without a valid phone, who have already returned or have an upcoming booking."}</p>
        </>}
        {!preview.marketingPermitido&&<p className={styles.note}>{pt?"Recuperação de clientes exclusiva do Premium.":"Customer reactivation is Premium only."}</p>}
      </>}
    </section>
    <section className={styles.section}><div className={styles.sectionHead}><div className={styles.sectionName}><FaEnvelope/><span>{pt?"Histórico de processamento":"Processing history"}</span></div><button type="button" onClick={()=>setRefresh(n=>n+1)}>{pt?"Atualizar":"Refresh"}</button></div>{queueError?<p role="alert">{pt?"Histórico indisponível.":"History unavailable."}</p>:queue.length===0?<p>{pt?"Nenhuma mensagem registrada.":"No recorded messages."}</p>:queue.map(x=><div className={styles.automation} key={x.evento+":"+x.estado}><div><strong>{x.evento}</strong><span>{x.estado}</span></div><strong>{x.quantidade}</strong></div>)}</section>
  </main>;
}
