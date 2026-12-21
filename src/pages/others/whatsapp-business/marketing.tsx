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
  const {range,periodoValido,consultandoDias}=filter;
  const [preview,setPreview]=useState<Preview|null>(null);
  const [error,setError]=useState(false);
  const [loading,setLoading]=useState(true);
  const [marketingAllowed,setMarketingAllowed]=useState(false);
  const [sessionValid,setSessionValid]=useState(true);
  const [queue,setQueue]=useState<{evento:string;estado:string;quantidade:number}[]>([]);
  const [queueError,setQueueError]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [months,setMonths]=useState<number|null>(null);
  const [savedMonths,setSavedMonths]=useState<number|null>(null);
  const [periodMessage,setPeriodMessage]=useState("");
  const [savingPeriod,setSavingPeriod]=useState(false);
  const [page,setPage]=useState(1);
  const [history,setHistory]=useState<{id:number;evento:string;estado:string;tokens:number;cliente:string;criadoEm:string;motivo:string|null}[]>([]);
  const [more,setMore]=useState(false);
  const [historyError,setHistoryError]=useState(false);
  useEffect(()=>{if(!sessionValid||!marketingAllowed)return;const controller=new AbortController();void api.get<{meses:number}>("WhatsappBusiness/fila/periodo-recuperacao",{signal:controller.signal}).then(r=>{if(!controller.signal.aborted){setMonths(r.data.meses);setSavedMonths(r.data.meses);}}).catch(()=>{if(!controller.signal.aborted)setPeriodMessage(pt?"Configuração indisponível. Verifique a conexão e a migration.":"Configuration unavailable. Check connection and migration.");});return ()=>controller.abort();},[sessionValid,marketingAllowed,pt]);
  useEffect(()=>{if(!sessionValid)return;const controller=new AbortController();setHistory([]);setHistoryError(false);void api.get<{itens:typeof history;temMais:boolean}>("WhatsappBusiness/fila/historico",{params:{pagina:page},signal:controller.signal}).then(r=>{if(!controller.signal.aborted){setHistory(r.data.itens);setMore(r.data.temMais);}}).catch(()=>{if(!controller.signal.aborted)setHistoryError(true);});return ()=>controller.abort();},[sessionValid,page,refresh]);
  async function savePeriod(){if(!sessionValid||months===null||savingPeriod)return;setSavingPeriod(true);setPeriodMessage("");try{await api.put("WhatsappBusiness/fila/periodo-recuperacao",{meses:months});setSavedMonths(months);setPeriodMessage(pt?"Período salvo.":"Period saved.");}catch{setPeriodMessage(pt?"Não foi possível salvar.":"Unable to save.");}finally{setSavingPeriod(false);}}
  useEffect(()=>{if(!sessionValid)return;const controller=new AbortController();void api.get<{itens:{evento:string;estado:string;quantidade:number}[]}>("WhatsappBusiness/fila",{signal:controller.signal}).then(r=>{if(!controller.signal.aborted){setQueue(r.data.itens);setQueueError(false);}}).catch(()=>{if(!controller.signal.aborted)setQueueError(true);});return ()=>controller.abort();},[refresh,sessionValid]);
  useEffect(()=>{
    if(!sessionValid)return;
    const controller=new AbortController();
    setPreview(null);setLoading(true);setError(false);
    const clear=()=>{controller.abort();setPreview(null);setQueue([]);setHistory([]);setMonths(null);setSavedMonths(null);setMarketingAllowed(false);setSessionValid(false);setLoading(false);};
    window.addEventListener(AUTH_SESSION_CHANGED,clear);
    const cleanup=()=>{controller.abort();window.removeEventListener(AUTH_SESSION_CHANGED,clear);};
    // Wait for the shared period filter to restore its selection before requesting a preview.
    if(consultandoDias)return cleanup;
    if(!periodoValido){setLoading(false);return cleanup;}
    const start=new Date(range.inicio+"T00:00:00");
    const end=new Date(range.fim+"T00:00:00");end.setDate(end.getDate()+1);
    if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start){
      setLoading(false);return cleanup;
    }
    const params={inicioPeriodo:start.toISOString(),fimPeriodo:end.toISOString()};
    void api.get<Preview>("WhatsappBusiness/automacoes/previa",{params,signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted){setPreview(data);setMarketingAllowed(data.marketingPermitido);}})
      .catch(()=>{if(!controller.signal.aborted)setError(true);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return cleanup;
  },[range.inicio,range.fim,periodoValido,consultandoDias,sessionValid]);
  const vars={"--analysis-panel":theme.colors.background2,"--analysis-text":theme.colors.text,"--analysis-muted":theme.colors.inactive,"--analysis-border":theme.colors.bottom,"--analysis-primary":theme.colors.primary} as CSSProperties;
  return <main className={styles.container} style={vars}>
    <section className={`${styles.section} ${styles.marketingSection}`}>
      <div className={styles.sectionHead}><div className={styles.sectionName}><FaChartLine aria-hidden="true"/><span>{t("analytics.marketing")}</span></div><p>{t("analytics.marketingDescription")}</p></div>
      <p className={styles.note}>{pt?"Simulação com dados reais. Nenhuma mensagem será enviada e nenhum token será descontado. Consentimento e demais regras ainda precisam ser validados.":"Preview with actual data. No messages or token deductions. Consent and other rules still need validation."}</p>
      {(marketingAllowed||(!preview&&!consultandoDias&&!periodoValido&&sessionValid))&&<div className={styles.sharedPeriodFilters}><PeriodFilter filter={filter}/></div>}
      {marketingAllowed&&<><div className={styles.automation}><div><strong>{pt?"Período da recuperação automática":"Automatic recovery period"}</strong><span>{pt?"Configuração persistida, independente do filtro de consulta acima.":"Saved setting, independent of the preview filter above."}</span></div><select aria-label={pt?"Período automático":"Automatic period"} value={months??""} disabled={months===null||savingPeriod} onChange={e=>setMonths(Number(e.target.value))}>{months===null&&<option value="">—</option>}{[3,6,12,24].map(n=><option value={n} key={n}>{n} {pt?"meses":"months"}</option>)}</select><button type="button" disabled={months===null||months===savedMonths||savingPeriod} onClick={()=>void savePeriod()}>{pt?"Salvar":"Save"}</button></div>{periodMessage&&<p role="status">{periodMessage}</p>}</>}
      {!loading&&!periodoValido&&sessionValid&&<p role="status">{pt?"Selecione um período válido para consultar as automações.":"Select a valid period to view automations."}</p>}
      {loading&&<p role="status">{pt?"Consultando agendamentos...":"Loading appointments..."}</p>}
      {error&&<p role="alert">{pt?"Não foi possível consultar as automações. Verifique o plano e tente atualizar a página.":"Unable to load automations. Check your plan and refresh."}</p>}
      {preview&&<>
        <div className={styles.automation}><FaEnvelope aria-hidden="true"/><div><strong>{pt?"Lembretes de atendimento":"Appointment reminders"}</strong><span>{pt?"Agendamentos nas próximas 24 horas com telefone válido; lembretes programados 2 horas antes":"Bookings in the next 24 hours with a valid phone; reminders scheduled 2 hours before"}</span></div><strong>{preview.lembretes24h}</strong></div>
        {preview.exemplosLembrete.map((item,i)=><div className={styles.automation} key={i}><div><strong>{pt?"Prévia individual":"Individual preview"}</strong><span>{`Olá, ${item.cliente}. Lembramos do seu agendamento de ${item.servico} em ${item.estabelecimento}, no dia ${item.data} às ${item.hora}. Até breve.`}</span></div></div>)}
        {preview.marketingPermitido&&<>
          <div className={styles.automation}><FaUsers aria-hidden="true"/><div><strong>{pt?"Recuperação de clientes":"Customer reactivation"}</strong><span>{pt?"Clientes potencialmente inativos · 10 tokens por mensagem":"Potentially inactive customers · 10 tokens per message"}</span></div><strong>{preview.inativosPotenciais??"—"}</strong></div>
          <p className={styles.note}>{pt?"Não recorrentes nas métricas (todos os profissionais):":"Non-returning in metrics (all professionals):"} {preview.inativosMetricas??"—"}. {pt?"A recuperação exclui clientes sem telefone válido, que já retornaram ou têm retorno agendado.":"Reactivation excludes customers without a valid phone, who have already returned or have an upcoming booking."}</p>
        </>}
        {!preview.marketingPermitido&&<p className={styles.note}>{pt?"Recuperação de clientes exclusiva do Premium.":"Customer reactivation is Premium only."}</p>}
      </>}
    </section>
    <section className={styles.section}><div className={styles.sectionHead}><div className={styles.sectionName}><FaEnvelope/><span>{pt?"Histórico de processamento":"Processing history"}</span></div><button type="button" onClick={()=>setRefresh(n=>n+1)}>{pt?"Atualizar":"Refresh"}</button></div>{queueError?<p role="alert">{pt?"Histórico indisponível.":"History unavailable."}</p>:queue.length===0?<p>{pt?"Nenhuma mensagem registrada.":"No recorded messages."}</p>:queue.map(x=><div className={styles.automation} key={x.evento+":"+x.estado}><div><strong>{x.evento}</strong><span>{x.estado}</span></div><strong>{x.quantidade}</strong></div>)}</section>
    <section className={styles.section}><div className={styles.sectionHead}><div className={styles.sectionName}><FaEnvelope/><span>{pt?"Histórico detalhado":"Detailed history"}</span></div></div>{historyError?<p role="alert">{pt?"Não foi possível carregar o histórico.":"Unable to load history."}</p>:history.map(x=><div className={styles.automation} key={x.id}><div><strong>{x.cliente} · {x.evento}</strong><span>{new Date(x.criadoEm).toLocaleString(pt?"pt-BR":"en-US")} · {x.estado}{x.motivo?" · "+x.motivo:""}</span></div><strong>{x.tokens} tokens</strong></div>)}<div><button type="button" disabled={page===1} onClick={()=>setPage(p=>p-1)}>{pt?"Anterior":"Previous"}</button> {page} <button type="button" disabled={!more||historyError} onClick={()=>setPage(p=>p+1)}>{pt?"Próxima":"Next"}</button></div></section>
  </main>;
}
