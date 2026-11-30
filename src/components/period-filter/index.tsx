import {useState,useMemo,useEffect,useRef} from "react";
import {FaCalendarAlt,FaChevronLeft,FaChevronRight} from "react-icons/fa";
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
export function usePeriodFilter(historyDays?:string[], historyLoading=false) {
  const {t,lang}=useLanguage();
  const {usuario}=useUser();
  const {showNotification}=useNotification();
  const [periodo, setPeriodo] = useState(mesAtual);
  const [modoPeriodo,setModoPeriodo]=useState("month");
  const [dias,setDias]=useState<string[]>([]);
  const [consultandoDias,setConsultandoDias]=useState(true);
  const anos = useMemo(()=>[...new Set(dias.map(d=>Number(d.slice(0,4))))], [dias]);
  const [datas,setDatas]=useState<PeriodoRelatorio>(()=>{const hoje=dataLocal(new Date()).split("-").reverse().join("/");return {inicio:hoje,fim:hoje};});
  const [pickerAberto, setPickerAberto] = useState(false);
  const [anoVisivel, setAnoVisivel] = useState(() => new Date().getFullYear());
  const pickerRef = useRef<HTMLDivElement>(null);
  const meses = useMemo(() => Array.from({ length: 12 }, (_, index) =>
    new Intl.DateTimeFormat(lang === "pt" ? "pt-BR" : "en-US", { month: "short" }).format(new Date(2024, index, 1))
  ), [lang]);
  const [ano, mes] = useMemo(
    () => periodo.split("-").map((value) => Number(value)),
    [periodo],
  );
  const semanas=useMemo(()=>[...new Set(dias.map(d=>{const date=new Date(d+"T12:00:00");date.setDate(date.getDate()-(date.getDay()+6)%7);return dataLocal(date);} ))], [dias]);
  const [semanaSelecionada,setSemanaSelecionada]=useState("");
  const semanaFim=(inicio:string)=>{const date=new Date(inicio+"T12:00:00");date.setDate(date.getDate()+6);return dataLocal(date);};
  const intervalo = modoPeriodo==="month"?undefined:modoPeriodo==="custom"?{inicio:dataDigitadaParaIso(datas.inicio),fim:dataDigitadaParaIso(datas.fim)}:modoPeriodo==="day"?periodoRapido("today",ano):modoPeriodo==="calendarWeek"?{inicio:semanaSelecionada,fim:semanaSelecionada?semanaFim(semanaSelecionada):""}:periodoRapido(modoPeriodo,ano);
  const temMovimento=(range:PeriodoRelatorio)=>dias.some(d=>d>=range.inicio&&d<=range.fim);
  const anoSelecionado=usuario?.Papel;
  const initializedUser=useRef<number|undefined>(undefined);
  useEffect(()=>{
    const controller=new AbortController();
    setConsultandoDias(true);setDias([]);
    if(anoSelecionado!=="EMPRESA"&&anoSelecionado!=="AUTONOMO"){setConsultandoDias(false);return;}
    if(historyDays!==undefined && historyLoading)return ()=>controller.abort();
    (historyDays!==undefined?Promise.resolve(historyDays):obterDiasComMovimento(controller.signal)).then(values=>{
      if(controller.signal.aborted)return;
      setDias(values);
      if(initializedUser.current===usuario?.Id && initializedUser.current!==undefined)return;
      initializedUser.current=usuario?.Id;
      if(values.length){setPeriodo(values[0].slice(0,7));setAnoVisivel(Number(values[0].slice(0,4)));setDatas({inicio:values[0].split("-").reverse().join("/"),fim:values[0].split("-").reverse().join("/")});const date=new Date(values[0]+"T12:00:00");date.setDate(date.getDate()-(date.getDay()+6)%7);setSemanaSelecionada(dataLocal(date));}
      setModoPeriodo(values.length?"month":"custom");
    }).catch(()=>{if(!controller.signal.aborted)showNotification({type:"error",title:t("reports.failed"),message:t("reports.error")});}).finally(()=>{if(!controller.signal.aborted)setConsultandoDias(false);});
    return ()=>controller.abort();
  },[usuario?.Id,anoSelecionado,historyDays,historyLoading]);
  const periodoValido = !consultandoDias && (intervalo ? (modoPeriodo==="custom" || modoPeriodo==="day" || temMovimento(intervalo)) && Boolean(intervalo.inicio && intervalo.fim && intervalo.inicio<=intervalo.fim && (Date.parse(intervalo.fim)-Date.parse(intervalo.inicio))/86400000<=731) : dias.some(d=>d.startsWith(periodo)));
  useEffect(() => {
    if (!pickerAberto) return;
    const fechar = (event: PointerEvent) => {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) setPickerAberto(false);
    };
    const escapar = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickerAberto(false);
    };
    document.addEventListener("pointerdown", fechar);
    document.addEventListener("keydown", escapar);
    return () => {
      document.removeEventListener("pointerdown", fechar);
      document.removeEventListener("keydown", escapar);
    };
  }, [pickerAberto]);

  const range=intervalo??{inicio:periodo+"-01",fim:dataLocal(new Date(ano,mes,0))};
  return {periodo,setPeriodo,modoPeriodo,setModoPeriodo,dias,consultandoDias,anos,datas,setDatas,pickerAberto,setPickerAberto,anoVisivel,setAnoVisivel,pickerRef,meses,ano,mes,semanas,semanaSelecionada,setSemanaSelecionada,semanaFim,intervalo,temMovimento,periodoValido,range};
}
export default function PeriodFilter({filter,disabled=false}:{filter:ReturnType<typeof usePeriodFilter>;disabled?:boolean}) {
 const {t,lang}=useLanguage();
 const {periodo,setPeriodo,modoPeriodo,setModoPeriodo,dias,consultandoDias,anos,datas,setDatas,pickerAberto,setPickerAberto,anoVisivel,setAnoVisivel,pickerRef,meses,ano,mes,semanas,semanaSelecionada,setSemanaSelecionada,semanaFim,temMovimento}=filter;
 return <>          <label className={styles.periodField}>{lang==="pt"?"Período":"Period"}
            <select className={styles.periodControl} value={modoPeriodo} onChange={e=>{setModoPeriodo(e.target.value);setPickerAberto(false);if(e.target.value==="month"&&!dias.some(d=>d.startsWith(periodo)))setPeriodo((dias[0]??mesAtual()).slice(0,7));}} disabled={disabled||consultandoDias}>
              {([["month","Mês de referência","Reference month"],["week","Últimos 7 dias","Last 7 days"],["day","Diário","Daily"],["calendarWeek","Semanal","Weekly"],["3","Últimos 3 meses","Last 3 months"],["6","Últimos 6 meses","Last 6 months"],["12","Últimos 12 meses","Last 12 months"],["24","Últimos 24 meses","Last 24 months"],["annual","Anual","Annual"],["custom","Personalizado","Custom"]] as const).filter(([v])=>(v==="custom" || v==="day") || (dias.length>0 && (["month","annual","calendarWeek"].includes(v)||temMovimento(periodoRapido(v,ano))))).map(([v,pt,en])=><option key={v} value={v}>{lang==="pt"?pt:en}</option>)}
            </select>
          </label>
          {modoPeriodo==="annual"&&<label className={styles.periodField}>{lang==="pt"?"Ano":"Year"}<select className={styles.periodControl} value={ano} onChange={e=>setPeriodo(dias.find(d=>d.startsWith(e.target.value+"-"))!.slice(0,7))}>{anos.map(y=><option key={y}>{y}</option>)}</select></label>}
          {modoPeriodo==="calendarWeek"&&<label className={styles.periodField}>{lang==="pt"?"Semana":"Week"}<select className={styles.periodControl} value={semanaSelecionada} onChange={e=>setSemanaSelecionada(e.target.value)}>{semanas.map(d=><option key={d} value={d}>{d.split("-").reverse().join("/")} – {semanaFim(d).split("-").reverse().join("/")}</option>)}</select></label>}
          {modoPeriodo==="custom"&&<div className={styles.dateRange}><label>{lang==="pt"?"Início":"Start"}<input type="text" inputMode="numeric" placeholder="DD/MM/AAAA" maxLength={10} className={styles.periodControl} value={datas.inicio} onChange={e=>setDatas({...datas,inicio:formatarDataDigitada(e.target.value)})} aria-invalid={Boolean(datas.inicio && !dataDigitadaParaIso(datas.inicio))}/></label><label>{lang==="pt"?"Fim":"End"}<input type="text" inputMode="numeric" placeholder="DD/MM/AAAA" maxLength={10} className={styles.periodControl} value={datas.fim} onChange={e=>setDatas({...datas,fim:formatarDataDigitada(e.target.value)})} aria-invalid={Boolean(datas.fim && !dataDigitadaParaIso(datas.fim))}/></label></div>}
        {modoPeriodo==="month"&&<div className={styles.periodField} ref={pickerRef}>
          <span>{t("reports.reference")}</span>
          <button type="button" className={styles.periodControl} aria-haspopup="dialog"
            disabled={consultandoDias||!dias.length} aria-expanded={pickerAberto} onClick={() => {
              setAnoVisivel(ano);
              setPickerAberto(value => !value);
            }}>
            <FaCalendarAlt aria-hidden="true" />
            <span>{new Intl.DateTimeFormat(lang === "pt" ? "pt-BR" : "en-US", { month: "long", year: "numeric" }).format(new Date(ano, mes - 1, 1))}</span>
          </button>
          {pickerAberto && (
            <div className={styles.monthPicker} role="dialog" aria-label={t("reports.reference")}>
              <div className={styles.monthPickerHeader}>
                <button type="button" aria-label={lang === "pt" ? "Ano anterior" : "Previous year"}
                  disabled={!anos.some(y=>y<anoVisivel)} onClick={() => setAnoVisivel(value => anos.find(y=>y<value)??value)}><FaChevronLeft /></button>
                <strong>{anoVisivel}</strong>
                <button type="button" aria-label={lang === "pt" ? "Próximo ano" : "Next year"}
                  disabled={!anos.some(y=>y>anoVisivel)} onClick={() => setAnoVisivel(value => [...anos].reverse().find(y=>y>value)??value)}><FaChevronRight /></button>
              </div>
              <div className={styles.monthPickerGrid}>
                {meses.map((nome, index) => dias.some(d=>d.startsWith(`${anoVisivel}-${String(index+1).padStart(2,"0")}`)) ? (
                  <button type="button" key={index} aria-pressed={anoVisivel === ano && index + 1 === mes}
                    className={anoVisivel === ano && index + 1 === mes ? styles.selectedMonth : ""}
                    onClick={() => {
                      setPeriodo(`${anoVisivel}-${String(index + 1).padStart(2, "0")}`);
                      setPickerAberto(false);
                    }}>{nome}</button>
                ) : null)}
              </div>
              {dias.some(d=>d.startsWith(mesAtual()))&&<button type="button" className={styles.currentMonthButton} onClick={() => {
                setPeriodo(mesAtual()); setPickerAberto(false);
              }}>{lang === "pt" ? "Este mês" : "This month"}</button>}
            </div>
          )}
        </div>}
</>;
}
