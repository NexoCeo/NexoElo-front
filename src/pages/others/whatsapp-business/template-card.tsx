import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import { FaCheckCircle, FaRegClock } from "react-icons/fa";
import api from "@/services/api";
import { AUTH_SESSION_CHANGED } from "@/services/auth-token";
import styles from "./style.module.css";

type Model = { chave: string; nome: string; titulo: string; categoria: string; texto: string; exemplos: string[]; tokens: number; status: string; categoriaMeta: string | null; compativel: boolean; aprovado: boolean };

const titles: Record<string,string> = {confirmacao:"Booking confirmation",lembrete:"Appointment reminder",cancelamento:"Booking cancellation",reagendamento:"Rescheduling",recuperacao:"Customer reactivation"};
export default function WhatsAppTemplateCard({ lang, commercial=false }: { lang: "pt" | "en"; commercial?: boolean }) {
  const pt = lang === "pt";
  const endpoint = commercial ? "WhatsappBusiness/modelos" : "WhatsappBusiness/test-mode/modelos";
  const [models,setModels] = useState<Model[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [loaded,setLoaded] = useState(false);
  const [active,setActive] = useState(true);
  const lock = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const valid = useRef(true);
  useEffect(() => {
    valid.current = true;
    const clear = () => { valid.current = false; controller.current?.abort(); setModels([]); setActive(false); };
    window.addEventListener(AUTH_SESSION_CHANGED,clear);
    return () => { valid.current = false; controller.current?.abort(); window.removeEventListener(AUTH_SESSION_CHANGED,clear); };
  },[]);
  async function run(key?: string) {
    if(lock.current || !valid.current) return;
    lock.current = true; setBusy(true); setError("");
    const abort = new AbortController(); controller.current = abort;
    const config = { signal: abort.signal, timeout: 25000 };
    try {
      if(key) await api.post(endpoint+"/"+encodeURIComponent(key),null,config);
      const { data } = await api.get<{modelos: Model[]}>(endpoint,config);
      if(valid.current && !abort.signal.aborted) {setModels(data.modelos);setLoaded(true);}
    } catch(e) {
      if(!valid.current || abort.signal.aborted) return;
      const detail = isAxiosError(e) ? e.response?.data?.erro : null;
      const code = isAxiosError(e) ? e.response?.data?.metaCodigo : null;
      const subcode = isAxiosError(e) ? e.response?.data?.metaSubcodigo : null;
      const metaDetail = isAxiosError(e) ? e.response?.data?.metaDetalhe : null;
      setError((typeof detail === "string" ? detail : pt ? "Não foi possível consultar a Meta. Atualize a lista antes de tentar novamente." : "Unable to reach Meta. Refresh before trying again.")+(typeof code==="number" ? " (Meta: "+code+(typeof subcode==="number" ? "/"+subcode : "")+")" : "")+(typeof metaDetail==="string" ? " — "+metaDetail : ""));
      setLoaded(false);
      if(isAxiosError(e) && e.response?.status===404) {setActive(false);setModels([]);}
    } finally {lock.current=false; if(valid.current && !abort.signal.aborted)setBusy(false);}
  }
  if(!active)return null;
  const statusLabel = (s:string) => (({NAO_CRIADO:pt?"Não cadastrado":"Not created",PENDING:pt?"Em análise":"Pending",APPROVED:pt?"Aprovado":"Approved",REJECTED:pt?"Rejeitado":"Rejected",PAUSED:pt?"Pausado":"Paused",DISABLED:pt?"Desativado":"Disabled"} as Record<string,string>)[s]??s);
  return <section className={styles.card + " " + styles.tokenCard} aria-labelledby={commercial?"wh-commercial-title":"wh-template-title"}>
    <div className={styles.sectionHeading}><div><span className={styles.sectionKicker}>{commercial?(pt?"CONTA COMERCIAL":"BUSINESS ACCOUNT"):(pt?"ADMINISTRAÇÃO · TESTES":"ADMINISTRATION · TESTING")}</span><h2 id={commercial?"wh-commercial-title":"wh-template-title"}>{pt?"Modelos padronizados":"Standard templates"}</h2></div><button type="button" className={styles.secondary} disabled={busy} onClick={()=>void run()}>{busy?(pt?"Consultando...":"Loading..."):(pt?"Consultar modelos":"Check templates")}</button></div>
    <p className={styles.helperText}>{commercial?(pt?"Modelos fixos da NexoElo na sua conta comercial. Solicite aprovação uma vez por modelo.":"Standard NexoElo templates in your business account. Request approval once per template."):pt?"Catálogo da NexoElo na conta de testes da NexoCeo. A criação solicita análise à Meta e não envia mensagens. As prévias usam dados fictícios; nos futuros envios automáticos, nome, serviço, estabelecimento, data e hora serão obtidos do cadastro e agendamento de cada cliente.":"NexoElo catalog in NexoCeo's test account. Creation requests Meta review and does not send messages. Previews use fictional data; future automated sends will use each customer's actual booking and profile."}</p>
    {error && <p role="alert" className={styles.inlineNotice}>{error}</p>}
    <div className={styles.automationList}>{models.map(m=><article className={styles.automationRow} key={m.chave} style={{display:"block",cursor:"default"}}>
      <div className={styles.sectionHeading}><div><strong>{pt?m.titulo:titles[m.chave]??m.titulo}</strong><p className={styles.helperText}>{m.categoria==="MARKETING"?(pt?"Marketing · Premium":"Marketing · Premium"):(pt?"Utilidade · Intermediário e Premium":"Utility · Intermediate and Premium")} · {m.tokens} {pt?"token(s) por envio":"token(s) per send"}</p></div><span className={m.aprovado?styles.connected:styles.disconnected}>{m.aprovado?<FaCheckCircle/>:<FaRegClock/>}{statusLabel(m.status)}</span></div>
      <p className={styles.helperText}>{pt?"Prévia com dados fictícios":"Preview with fictional data"}</p>
      <p className={styles.muted}>{m.texto.replace(/\{\{(\d+)\}\}/g,(_,n:string)=>m.exemplos[Number(n)-1]??"")}</p>
      <p className={styles.helperText}>{m.nome} · pt_BR</p>
      {m.status!=="NAO_CRIADO"&&!m.compativel&&<p role="status" className={styles.inlineNotice}>{pt?"Modelo remoto divergente. Não será usado para disparos.":"Remote template differs. It will not be used for sending."}</p>}
      {m.status==="NAO_CRIADO"&&<button type="button" className={styles.button} disabled={busy||!loaded} onClick={()=>void run(m.chave)}>{pt?"Solicitar aprovação":"Request approval"}</button>}
    </article>)}</div>
  </section>;
}
