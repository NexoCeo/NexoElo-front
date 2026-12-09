import FilterDropdown from "@/components/filter-dropdown";
import {FaCalendarAlt,FaCalendarWeek} from "react-icons/fa";
import {useState,useMemo,useEffect,useRef} from "react";
import {useLanguage} from "@/context/LanguageContext";
import {useUser} from "@/context/UserContext";
import {useNotification} from "@/context/NotificationContext";
import {obterDiasComMovimento,type PeriodoRelatorio} from "@/services/relatorio-service";
import styles from "@/pages/others/relatorios/style.module.css";
function dataLocal(date:Date) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; }
function periodoRapido(tipo:string, ano:number):PeriodoRelatorio {
  const fim=new Date(); const inicio=new Date(fim);
  if(tipo==="annual") return {inicio:`${ano}-01-01`,fim:`${ano}-12-31`};
  if(tipo==="week") inicio.setDate(inicio.getDate()-6);
  else if(tipo!=="today"){const dia=inicio.getDate();inicio.setDate(1);inicio.setMonth(inicio.getMonth()-Number(tipo));inicio.setDate(Math.min(dia,new Date(inicio.getFullYear(),inicio.getMonth()+1,0).getDate()));inicio.setDate(inicio.getDate()+1);}
  return {inicio:dataLocal(inicio),fim:dataLocal(fim)};
}

function formatarDataDigitada(value:string) {
  const digits=value.replace(/\D/g,"").slice(0,8);
  return [digits.slice(0,2),digits.slice(2,4),digits.slice(4,8)].filter(Boolean).join("/");
}
function dataDigitadaParaIso(value:string):string {
  const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if(!match)return "";
  const [,day,month,year]=match;
  const iso=`${year}-${month}-${day}`;
  const date=new Date(iso+"T12:00:00");
  return Number(year)>=2000 && Number(year)<=2100 && Number.isFinite(date.getTime()) && dataLocal(date)===iso?iso:"";
}

function mesAtual() {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}`;
}


export {dataLocal};
type StoredPeriodFilter = { periodo:string; modoPeriodo:string; datas:PeriodoRelatorio; semanaSelecionada:string };

function readPeriodSelection(key:string):StoredPeriodFilter|null {
  try {
    const value=JSON.parse(window.localStorage.getItem(key)??"null") as StoredPeriodFilter|null;
    if(!value||typeof value.periodo!=="string"||!/^\d{4}-(0[1-9]|1[0-2])$/.test(value.periodo)||
      !["month","week","day","calendarWeek","3","6","12","24","annual","custom"].includes(value.modoPeriodo)||
      typeof value.datas?.inicio!=="string"||typeof value.datas?.fim!=="string"||typeof value.semanaSelecionada!=="string")return null;
    return value;
  }catch{return null;}
}

export function usePeriodFilter(historyDays?:string[], historyLoading=false, persistenceScope?:string) {
  const {t}=useLanguage();
  const {usuario}=useUser();
  const {showNotification}=useNotification();
  const storageKey=persistenceScope&&usuario?.Id?`nexoelo:period-filter:v1:${persistenceScope}:${usuario.Papel}:${usuario.Id}`:"";
  const [hydratedKey,setHydratedKey]=useState("");
  const [editedKey,setEditedKey]=useState("");
  const [periodo, setPeriodoState] = useState(mesAtual);
  const [modoPeriodo,setModoPeriodoState]=useState("month");
  const [dias,setDias]=useState<string[]>([]);
  const [consultandoDias,setConsultandoDias]=useState(true);
  const anos = useMemo(()=>[...new Set(dias.map(d=>Number(d.slice(0,4))))], [dias]);
  const [datas,setDatasState]=useState<PeriodoRelatorio>(()=>{const hoje=dataLocal(new Date()).split("-").reverse().join("/");return {inicio:hoje,fim:hoje};});
  const [ano, mes] = useMemo(
    () => periodo.split("-").map((value) => Number(value)),
    [periodo],
  );
  const semanas=useMemo(()=>[...new Set(dias.map(d=>{const date=new Date(d+"T12:00:00");date.setDate(date.getDate()-(date.getDay()+6)%7);return dataLocal(date);} ))], [dias]);
  const [semanaSelecionada,setSemanaSelecionadaState]=useState("");
  const setPeriodo=(value:string)=>{setPeriodoState(value);setEditedKey(storageKey);};
  const setModoPeriodo=(value:string)=>{setModoPeriodoState(value);setEditedKey(storageKey);};
  const setDatas=(value:PeriodoRelatorio)=>{setDatasState(value);setEditedKey(storageKey);};
  const setSemanaSelecionada=(value:string)=>{setSemanaSelecionadaState(value);setEditedKey(storageKey);};
  const semanaFim=(inicio:string)=>{const date=new Date(inicio+"T12:00:00");date.setDate(date.getDate()+6);return dataLocal(date);};
  const intervalo = modoPeriodo==="month"?undefined:modoPeriodo==="custom"?{inicio:dataDigitadaParaIso(datas.inicio),fim:dataDigitadaParaIso(datas.fim)}:modoPeriodo==="day"?periodoRapido("today",ano):modoPeriodo==="calendarWeek"?{inicio:semanaSelecionada,fim:semanaSelecionada?semanaFim(semanaSelecionada):""}:periodoRapido(modoPeriodo,ano);
  const temMovimento=(range:PeriodoRelatorio)=>dias.some(d=>d>=range.inicio&&d<=range.fim);
  const anoSelecionado=usuario?.Papel;
  const initializedUser=useRef<string|undefined>(undefined);
  useEffect(()=>{
    const controller=new AbortController();
    setConsultandoDias(true);setDias([]);
    if(anoSelecionado!=="EMPRESA"&&anoSelecionado!=="AUTONOMO"){setConsultandoDias(false);return;}
    if(historyDays!==undefined && historyLoading)return ()=>controller.abort();
    (historyDays!==undefined?Promise.resolve(historyDays):obterDiasComMovimento(controller.signal)).then(values=>{
      if(controller.signal.aborted)return;
      setDias(values);
      const identity=usuario?.Id?`${usuario.Papel}:${usuario.Id}:${persistenceScope??""}`:undefined;
      if(!identity||initializedUser.current===identity)return;
      initializedUser.current=identity;
      const ordered=[...values].sort().reverse();
      const latest=ordered[0]??dataLocal(new Date());
      const defaultMonth=latest.slice(0,7);
      const formatted=latest.split("-").reverse().join("/");
      const monday=new Date(latest+"T12:00:00");monday.setDate(monday.getDate()-(monday.getDay()+6)%7);
      const defaultWeek=dataLocal(monday);
      const saved=storageKey?readPeriodSelection(storageKey):null;
      const validMonth=saved&&values.some(day=>day.startsWith(saved.periodo));
      const validYear=saved&&values.some(day=>day.startsWith(saved.periodo.slice(0,4)+"-"));
      const validWeek=saved&&values.some(day=>{const date=new Date(day+"T12:00:00");date.setDate(date.getDate()-(date.getDay()+6)%7);return dataLocal(date)===saved.semanaSelecionada;});
      const customStart=saved?dataDigitadaParaIso(saved.datas.inicio):"";
      const customEnd=saved?dataDigitadaParaIso(saved.datas.fim):"";
      const validCustom=Boolean(customStart&&customEnd&&customStart<=customEnd&&(Date.parse(customEnd)-Date.parse(customStart))/86400000<=731);
      let mode=values.length?"month":"custom";
      if(saved){
        if(saved.modoPeriodo==="day"||(saved.modoPeriodo==="custom"&&validCustom)||(saved.modoPeriodo==="month"&&validMonth)||(saved.modoPeriodo==="annual"&&validYear)||(saved.modoPeriodo==="calendarWeek"&&validWeek))mode=saved.modoPeriodo;
        else if(["week","3","6","12","24"].includes(saved.modoPeriodo)){
          const candidate=periodoRapido(saved.modoPeriodo,Number(saved.periodo.slice(0,4)));
          if(values.some(day=>day>=candidate.inicio&&day<=candidate.fim))mode=saved.modoPeriodo;
        }
      }
      setPeriodoState(saved&&(validMonth||(mode==="annual"&&validYear))?saved.periodo:defaultMonth);
      setDatasState(saved&&validCustom?saved.datas:{inicio:formatted,fim:formatted});
      setSemanaSelecionadaState(saved&&validWeek?saved.semanaSelecionada:defaultWeek);
      setModoPeriodoState(mode);
      setEditedKey("");
      setHydratedKey(storageKey);
    }).catch(()=>{if(!controller.signal.aborted)showNotification({type:"error",title:t("reports.failed"),message:t("reports.error")});}).finally(()=>{if(!controller.signal.aborted)setConsultandoDias(false);});
    return ()=>controller.abort();
  },[usuario?.Id,anoSelecionado,historyDays,historyLoading,storageKey,persistenceScope]);
  const periodoValido = !consultandoDias && (intervalo ? (modoPeriodo==="custom" || modoPeriodo==="day" || temMovimento(intervalo)) && Boolean(intervalo.inicio && intervalo.fim && intervalo.inicio<=intervalo.fim && (Date.parse(intervalo.fim)-Date.parse(intervalo.inicio))/86400000<=731) : dias.some(d=>d.startsWith(periodo)));
  const range=intervalo??{inicio:periodo+"-01",fim:dataLocal(new Date(ano,mes,0))};
  useEffect(()=>{
    if(!storageKey||hydratedKey!==storageKey||editedKey!==storageKey||!periodoValido)return;
    try{window.localStorage.setItem(storageKey,JSON.stringify({periodo,modoPeriodo,datas,semanaSelecionada}));}catch{/* Storage is optional. */}
  },[storageKey,hydratedKey,editedKey,periodoValido,periodo,modoPeriodo,datas,semanaSelecionada]);
  return {periodo,setPeriodo,modoPeriodo,setModoPeriodo,dias,consultandoDias,anos,datas,setDatas,ano,mes,semanas,semanaSelecionada,setSemanaSelecionada,semanaFim,intervalo,temMovimento,periodoValido,range};
}
export default function PeriodFilter({filter,disabled=false}:{filter:ReturnType<typeof usePeriodFilter>;disabled?:boolean}) {
 const {t,lang}=useLanguage();
 const {periodo,setPeriodo,modoPeriodo,setModoPeriodo,dias,consultandoDias,anos,datas,setDatas,ano,semanas,semanaSelecionada,setSemanaSelecionada,semanaFim,temMovimento}=filter;
 const blocked=disabled||consultandoDias;
 return <>
 <FilterDropdown className={styles.periodField} label={lang==="pt"?"Período":"Period"} icon={<FaCalendarAlt/>} value={modoPeriodo} disabled={blocked} onChange={value=>{setModoPeriodo(value);if(value==="month"&&!dias.some(d=>d.startsWith(periodo)))setPeriodo((dias[0]??mesAtual()).slice(0,7));}} options={([["month","Mês de referência","Reference month"],["week","Últimos 7 dias","Last 7 days"],["day","Diário","Daily"],["calendarWeek","Semanal","Weekly"],["3","Últimos 3 meses","Last 3 months"],["6","Últimos 6 meses","Last 6 months"],["12","Últimos 12 meses","Last 12 months"],["24","Últimos 24 meses","Last 24 months"],["annual","Anual","Annual"],["custom","Personalizado","Custom"]] as const).filter(([v])=>(v==="custom"||v==="day")||(dias.length>0&&(["month","annual","calendarWeek"].includes(v)||temMovimento(periodoRapido(v,ano))))).map(([value,pt,en])=>({value,label:lang==="pt"?pt:en}))}/>
 {modoPeriodo==="annual"&&<FilterDropdown className={styles.periodField} label={lang==="pt"?"Ano":"Year"} icon={<FaCalendarAlt/>} value={String(ano)} disabled={blocked} onChange={value=>{const date=dias.find(d=>d.startsWith(value+"-"));if(date)setPeriodo(date.slice(0,7));}} options={anos.map(y=>({value:String(y),label:String(y)}))}/>}
 {modoPeriodo==="calendarWeek"&&<FilterDropdown className={styles.periodField} label={lang==="pt"?"Semana":"Week"} icon={<FaCalendarWeek/>} value={semanaSelecionada} disabled={blocked} onChange={setSemanaSelecionada} options={semanas.map(d=>({value:d,label:d.split("-").reverse().join("/")+" – "+semanaFim(d).split("-").reverse().join("/")}))}/>}
 {modoPeriodo==="custom"&&<div className={styles.dateRange}><label>{lang==="pt"?"Início":"Start"}<input type="text" inputMode="numeric" placeholder="DD/MM/AAAA" maxLength={10} className={styles.periodControl} value={datas.inicio} onChange={e=>setDatas({...datas,inicio:formatarDataDigitada(e.target.value)})} aria-invalid={Boolean(datas.inicio && !dataDigitadaParaIso(datas.inicio))}/></label><label>{lang==="pt"?"Fim":"End"}<input type="text" inputMode="numeric" placeholder="DD/MM/AAAA" maxLength={10} className={styles.periodControl} value={datas.fim} onChange={e=>setDatas({...datas,fim:formatarDataDigitada(e.target.value)})} aria-invalid={Boolean(datas.fim && !dataDigitadaParaIso(datas.fim))}/></label></div>}
        
 {modoPeriodo==="month"&&<FilterDropdown className={styles.periodField} label={t("reports.reference")} icon={<FaCalendarAlt/>} value={periodo} disabled={blocked||!dias.length} onChange={setPeriodo} options={[...new Set(dias.map(d=>d.slice(0,7)))].sort().reverse().map(value=>{const [year,month]=value.split("-").map(Number);return {value,label:new Intl.DateTimeFormat(lang==="pt"?"pt-BR":"en-US",{month:"long",year:"numeric"}).format(new Date(year,month-1,1))};})}/>}
 </>;
}
