import FilterDropdown from "@/components/filter-dropdown";
import PeriodFilter,{usePeriodFilter,dataLocal} from "@/components/period-filter";
import { useLocation, useNavigate } from "react-router-dom";
import api from "@/services/api";
import { formatPersonName } from "@/context/UserContext";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FaChartLine, FaUsers, FaCalendarAlt, FaDollarSign, FaLayerGroup, FaChevronDown, FaChevronRight, FaRegCalendarTimes, FaWallet, FaStar, FaCheckCircle, FaBullseye, FaCog, FaUserPlus, FaSyncAlt, FaUserClock, FaTrophy, FaCrown, FaHeart, FaReceipt, FaCalendarCheck, FaClock, FaHandHoldingUsd, FaMoneyCheckAlt, FaUserCheck, FaUserTimes, FaChartPie, FaChartBar, FaCalendarWeek, FaExclamationTriangle } from "react-icons/fa";
import { useTheme } from "@/context/ThemeContext";
import { useUser } from "@/context/UserContext";
import { listarHistoricoAgendamentos } from "@/services/agendamento-service";
import { listarProfissionaisEmpresa } from "@/services/profissional-service";
import type { Profissional } from "@/types/profissional";
import type { Agendamento } from "@/types/agendamento";
import LoadingState from "@/components/loading-state";
import Modal from "@/components/modal";
import { useNotification } from "@/context/NotificationContext";
import { createPortal } from "react-dom";
import styles from "./style.module.css";
import { useLanguage } from "@/context/LanguageContext";
import { usePageRevalidation } from "@/hooks/usePageRevalidation";

type SegmentKey = "recurring" | "fresh" | "inactive";
type SegmentClient = { clienteId:number; nome:string; atendimentosPeriodo:number; atendimentosAnteriores:number; ultimoAtendimento:string };
type MetricsLinePoint = { label:string; title:string; value:number; details:string[] };
function MetricsLineChart({label,points,resetKey,showAllLabels=false}:{label:string;points:MetricsLinePoint[];resetKey:string;showAllLabels?:boolean}) {
  const [selected,setSelected] = useState<number|null>(null);
  const host = useRef<HTMLDivElement>(null);
  useEffect(()=>{setSelected(null);},[resetKey]);
  useEffect(()=>{
    if(selected===null)return;
    const outside=(event:PointerEvent)=>{if(!host.current?.contains(event.target as Node))setSelected(null);};
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")setSelected(null);};
    document.addEventListener("pointerdown",outside);
    document.addEventListener("keydown",escape);
    return ()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};
  },[selected]);
  const max=Math.max(1,...points.map(p=>p.value));
  const x=(i:number)=>points.length===1?50:i/Math.max(1,points.length-1)*100;
  const y=(i:number)=>100-points[i].value/max*88;
  const coordinates=points.map((_,i)=>`${x(i)},${y(i)}`).join(" ");
  const active=selected===null?null:points[selected];
  const labelIndices=showAllLabels?points.map((_,i)=>i):[...new Set([0,Math.max(0,Math.ceil(points.length/2)-1),points.length-1])];
  return <div ref={host} className={styles.lineChart} role="group" aria-label={label}>
    <div className={styles.lineGrid}/>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,100 ${coordinates} 100,100`} fill="rgba(31,126,243,.18)"/>
      <polyline points={coordinates} fill="none" stroke="#2186ff" strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round"/>
    </svg>
    <div style={{position:"absolute",inset:"0 0 22px"}} onPointerLeave={event=>{if(event.pointerType==="mouse")setSelected(null);}}>
      {points.map((point,i)=>{
        const left=i===0?0:(x(i-1)+x(i))/2;
        const right=i===points.length-1?100:(x(i)+x(i+1))/2;
        return <button key={i} type="button" aria-label={point.title+": "+point.details.join(", ")} aria-pressed={selected===i} style={{position:"absolute",left:left+"%",width:(right-left)+"%",height:"100%",padding:0,border:0,background:"transparent",cursor:"pointer",touchAction:"pan-y"}} onPointerEnter={event=>{if(event.pointerType==="mouse")setSelected(i);}} onFocus={()=>setSelected(i)} onBlur={()=>setSelected(current=>current===i?null:current)} onClick={()=>setSelected(i)}/>;
      })}
      {active && selected!==null && <>
        <span aria-hidden="true" style={{position:"absolute",left:x(selected)+"%",top:y(selected)+"%",width:9,height:9,borderRadius:"50%",background:"#2186ff",border:"2px solid var(--analysis-panel)",transform:"translate(-50%,-50%)",pointerEvents:"none"}}/>
        <div role="tooltip" style={{position:"absolute",left:x(selected)+"%",top:y(selected)+"%",transform:`translate(${x(selected)<25?"0":x(selected)>75?"-100%":"-50%"},${y(selected)<45?"12px":"calc(-100% - 12px)"})`,padding:"8px 11px",border:"1px solid var(--analysis-border)",borderRadius:8,background:"var(--analysis-panel)",color:"var(--analysis-text)",boxShadow:"0 4px 16px #0005",fontSize:11,whiteSpace:"nowrap",pointerEvents:"none",zIndex:4}}><strong>{active.title}</strong>{active.details.map((detail,i)=><div key={i}>{detail}</div>)}</div>
      </>}
    </div>
    <div className={styles.lineLabels}>{labelIndices.map(i=>points[i]&&<span key={i}>{points[i].label}</span>)}</div>
  </div>;
}

function FixedScrollableMetricPanel({title,children,compact=false}:{title:string;children:ReactNode;compact?:boolean}) {
  return <section className={`${styles.dashboardPanel} ${styles.fixedScrollablePanel}${compact?" "+styles.latestAppointmentsPanel:""}`} tabIndex={0} aria-label={title}>
    <div className={styles.fixedScrollableContent}>{children}</div>
  </section>;
}

function useMetricSubcardExpansion<Key extends string|number>(resetKey:string) {
  const [expanded,setExpanded]=useState<Key|null>(null);
  useEffect(()=>setExpanded(null),[resetKey]);
  const toggle=(key:Key)=>setExpanded(current=>current===key?null:key);
  return {expanded,toggle};
}

function ExpandableMetricSubcard({identity,state,open,disabled=false,onToggle,children}:{identity:ReactNode;state:ReactNode;open:boolean;disabled?:boolean;onToggle:()=>void;children:ReactNode}) {
  return <article className={styles.latestCard}>
    <button type="button" className={styles.latestCardToggle} disabled={disabled} style={disabled?{cursor:"default"}:undefined} aria-expanded={open} onClick={onToggle}>
      {identity}
      <span className={styles.latestCardState}>{state}{!disabled&&<FaChevronDown aria-hidden="true" style={{transform:open?"rotate(180deg)":undefined}}/>}</span>
    </button>
    {open&&<div className={styles.latestCardDetails}>{children}</div>}
  </article>;
}

function LatestAppointmentCards({items,pt,resetKey}:{items:{id:number|string;name:string;date:string;service:string;value:string;status:string;statusKey:string}[];pt:boolean;resetKey:string}) {
  const {expanded,toggle}=useMetricSubcardExpansion<number|string>(resetKey);
  return <div className={styles.latestCards}>{items.map(item=>{
    const open=expanded===item.id;
    const color=item.statusKey==="CONCLUIDO"?"#38d59d":item.statusKey==="CANCELADO"?"#fb7185":"#439eff";
    return <ExpandableMetricSubcard key={item.id} open={open} onToggle={()=>toggle(item.id)}
      identity={<span className={styles.latestCardIdentity}><strong>{item.name}</strong><time>{item.date}</time></span>}
      state={<span style={{color}}>{item.status}</span>}>
        <span>{pt?"Serviço":"Service"}</span>
        <strong>{item.service||"—"}</strong>
        <div><span>{pt?"Valor do serviço":"Service value"}</span><strong>{item.value}</strong></div>
    </ExpandableMetricSubcard>;
  })}</div>;
}

function ServiceRanking({rows,total,pt,financial=false}:{rows:{name:string;count:number;value?:number}[];total:number;pt:boolean;financial?:boolean}) {
  const money=new Intl.NumberFormat(pt?"pt-BR":"en-US",{style:"currency",currency:"BRL"});
  return <div className={styles.serviceRanking}>{rows.map((item,index)=>{
    const value=financial?(item.value??0):item.count;
    const percent=total>0?value/total:0;
    const percentage=Math.max(0,Math.min(100,percent*100));
    return <div className={styles.serviceRankingItem} key={index}>
      <div className={styles.serviceRankingHeading}><span title={financial?(pt?"Quantidade de agendamentos concluídos":"Completed appointment count"):undefined}>{String(financial?item.count:index+1).padStart(2,"0")}</span><strong>{item.name}</strong><b>{financial?money.format(value):value}</b></div>
      <div className={styles.popularTrack} style={financial?{background:"rgba(16,185,129,.14)"}:undefined} role="progressbar" aria-label={item.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percentage)}><span style={{width:`${percentage}%`,...(financial?{background:"#10b981"}:{})}}/></div>
      <small>{new Intl.NumberFormat(pt?"pt-BR":"en-US",{style:"percent",maximumFractionDigits:1}).format(percent)} {financial?(pt?"do valor concluído":"of completed value"):(pt?"dos serviços contabilizados":"of recorded services")}</small>
    </div>;
  })}</div>;
}

function StatusAppointmentsDetail({items,title,pt,onClose}:{items:Agendamento[];title:string;pt:boolean;onClose:()=>void}) {
  const [service,setService]=useState<number|null>(null);
  const groups=new Map<number,{id:number;name:string;items:Agendamento[];total:number}>();
  const amount=(item:Agendamento)=>Number(item.ValorServico??item.Valor??0)||0;
  const money=(value:number)=>new Intl.NumberFormat(pt?"pt-BR":"en-US",{style:"currency",currency:"BRL"}).format(value);
  for(const item of items){const group=groups.get(item.ServicoId)??{id:item.ServicoId,name:item.ServicoNome,items:[],total:0};group.items.push(item);group.total+=amount(item);groups.set(item.ServicoId,group);}
  const rows=[...groups.values()].sort((a,b)=>b.items.length-a.items.length);
  const selected=service===null?undefined:groups.get(service);
  return <Modal open={true} title={selected?.name??title} onClose={onClose} onBack={selected?()=>setService(null):undefined} backLabel={pt?"Voltar aos serviços":"Back to services"}>
    <div className={styles.detailTotals}>
      <div><span>{pt?"Serviços diferentes":"Different services"}</span><strong>{selected?1:rows.length}</strong></div>
      <div><span>{pt?"Total de agendamentos":"Total appointments"}</span><strong>{selected?selected.items.length:items.length}</strong></div>
      <div><span>{pt?"Valor dos agendamentos":"Appointment value"}</span><strong>{money(selected?selected.total:items.reduce((sum,item)=>sum+amount(item),0))}</strong></div>
    </div>
    {selected?<><div className={styles.detailList}>{selected.items.map(item=><div key={item.Id} className={styles.detailService}><span><strong>{formatPersonName(item.ClienteNome)||"Cliente #"+item.ClienteId}</strong><small>{new Intl.DateTimeFormat(pt?"pt-BR":"en-GB",{dateStyle:"short",timeStyle:"short"}).format(new Date(item.DataAgendamento))}</small></span><strong>{money(amount(item))}</strong></div>)}</div></>:<><p className={styles.detailHint}>{pt?"Selecione um serviço para consultar os clientes, horários e valores.":"Select a service to view customers, times and values."}</p><div className={styles.detailList}>{rows.map(row=><button type="button" key={row.id} className={styles.detailService} onClick={()=>setService(row.id)}><span><strong>{row.name||"—"}</strong><small>{row.items.length} {pt?"agendamentos":"appointments"}</small></span><strong>{money(row.total)}</strong><FaChevronRight aria-hidden="true"/></button>)}</div></>}
  </Modal>;
}

function DonutRing<K extends string>({title,rows,total,centerLabel,pt,available=true,onSelect,formatValue=String,large=false}:{title:string;rows:{key:K;label:string;count:number;color:string}[];total:number;centerLabel:string;pt:boolean;available?:boolean;onSelect?:(key:K)=>void;formatValue?:(value:number)=>string;large?:boolean}) {
  let offset=0;
  const segments=rows.map(row=>{const start=offset;offset+=total?100*row.count/total:0;return {...row,start,end:offset};});
  const background=available&&total?`conic-gradient(${segments.map(row=>`${row.color} ${row.start}% ${row.end}%`).join(", ")})`:"var(--analysis-border)";
  return <div className={styles.customerDonut} role="group" aria-label={available?rows.map(row=>row.label+": "+formatValue(row.count)).join(", "):pt?"Dados ainda indisponíveis":"Data not available yet"} style={{position:"relative",width:"100%",maxWidth:large?230:190,aspectRatio:"1",justifySelf:"center",borderRadius:"50%",background}}>
          {available&&onSelect&&total>0&&<svg viewBox="0 0 100 100" style={{position:"absolute",inset:0,width:"100%",height:"100%",overflow:"visible"}} aria-label={title}>
            {segments.map(row=>{const fraction=row.count/total;if(!fraction)return null;return <circle key={row.key} cx="50" cy="50" r="40.5" fill="none" stroke="transparent" strokeWidth="19" strokeLinecap="butt" pathLength="100" strokeDasharray={fraction===1?"100 0":`${fraction*100} ${100-fraction*100}`} strokeDashoffset={-row.start} transform="rotate(-90 50 50)" role="button" tabIndex={0} aria-label={row.label+": "+formatValue(row.count)} style={{cursor:"pointer",pointerEvents:"stroke",stroke:"transparent",strokeLinecap:"butt"}} onClick={()=>onSelect(row.key)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();onSelect(row.key);}}}/>;})}
          </svg>}
          <div style={{position:"absolute",pointerEvents:"none",inset:"19%",borderRadius:"50%",background:"var(--analysis-panel)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",textAlign:"center"}}>
            <strong style={{fontSize:large?Math.min(25,220/Math.max(9,formatValue(total).length)): "clamp(20px, 5vw, 32px)",lineHeight:1.1,fontVariantNumeric:"tabular-nums",maxWidth:"95%",overflowWrap:"anywhere"}}>{available?formatValue(total):"—"}</strong>
            <span style={{fontSize:11,color:"var(--analysis-muted)"}}>{centerLabel}</span>
          </div>
        </div>;
}

function StatusDonut<K extends string>({title,icon,rows,total,centerLabel,pt,available=true,busy=false,onSelect,flush=false}:{title:string;icon:ReactNode;rows:{key:K;label:string;count:number;color:string;percent?:number}[];total:number;centerLabel:string;pt:boolean;available?:boolean;busy?:boolean;flush?:boolean;onSelect?:(key:K)=>void}) {
  return <section className={`${styles.dashboardPanel} ${styles.customerProfile}`} style={{marginBottom:flush?0:16}}>
    <h2>{icon}{title}</h2>
    <div aria-busy={busy} aria-live="polite">
      <div className={styles.customerProfileChart} style={{display:"grid",gridTemplateColumns:"minmax(0, 1fr) minmax(0, 1.2fr)",alignItems:"center",gap:"clamp(8px, 3vw, 28px)",maxWidth:560,margin:"12px auto 0"}}>
        <DonutRing title={title} rows={rows} total={total} centerLabel={centerLabel} pt={pt} available={available} onSelect={onSelect}/>
        <div style={{display:"grid",gap:12,minWidth:0}}>
          {rows.map(row=><div key={row.key} role={onSelect&&row.count>0?"button":undefined} tabIndex={onSelect&&row.count>0?0:undefined} onClick={()=>{if(row.count>0)onSelect?.(row.key);}} onKeyDown={event=>{if(onSelect&&row.count>0&&(event.key==="Enter"||event.key===" ")){event.preventDefault();onSelect(row.key);}}} style={{display:"grid",gridTemplateColumns:"10px minmax(0,1fr) auto",alignItems:"center",gap:7,fontSize:"clamp(10px, 2.9vw, 13px)",cursor:onSelect&&row.count>0?"pointer":"default"}}>
            <span aria-hidden="true" style={{width:10,height:10,borderRadius:"50%",background:row.color}}/>
            <span style={{overflowWrap:"anywhere"}}>{row.label}</span>
            <strong style={{textAlign:"right",fontVariantNumeric:"tabular-nums"}}>{available?row.count:"—"}<small style={{display:"block",color:"var(--analysis-muted)",fontWeight:400}}>{available?(row.percent??(total?100*row.count/total:0)).toLocaleString(pt?"pt-BR":"en-US",{maximumFractionDigits:1})+"%":"—"}</small></strong>
          </div>)}
        </div>
      </div>
    </div>
  </section>;
}

type PaymentGroupKey = "received" | "pending" | "unknown" | "other";
type PaymentGroup = {key:PaymentGroupKey;label:string;color:string;items:Agendamento[];value:number};
function PaymentStatusCard({groups,total,pt,available,money,amount,resetKey}:{groups:PaymentGroup[];total:number;pt:boolean;available:boolean;money:(value:number)=>string;amount:(item:Agendamento)=>number;resetKey:string}) {
  const {expanded,toggle}=useMetricSubcardExpansion<PaymentGroupKey>(resetKey);
  const title=pt?"Situação dos pagamentos":"Payment status";
  return <FixedScrollableMetricPanel title={title}>
    <h2><FaWallet aria-hidden="true"/>{title}</h2>
    <div style={{display:"grid",justifyItems:"center",margin:"12px 0 20px",minWidth:0}}>
      <DonutRing title={title} rows={groups.map(group=>({key:group.key,label:group.label,color:group.color,count:group.value}))} total={total} centerLabel={pt?"Total concluído":"Total completed"} pt={pt} available={available} formatValue={money} large onSelect={toggle}/>
    </div>
    <div className={styles.latestCards}>
      {groups.map(group=>{
        const open=available&&expanded===group.key&&group.items.length>0;
        const count=group.items.length;
        const countLabel=group.key==="unknown"||group.key==="other"?(pt?(count===1?"registro":"registros"):(count===1?"record":"records")):(pt?(count===1?"pagamento":"pagamentos"):(count===1?"payment":"payments"));
        return <ExpandableMetricSubcard key={group.key} open={open} disabled={!available||count===0} onToggle={()=>toggle(group.key)}
          identity={<span style={{display:"flex",alignItems:"center",gap:9,minWidth:0}}>
              <span aria-hidden="true" style={{width:10,height:10,borderRadius:"50%",background:group.color,flexShrink:0}}/>
              <span className={styles.latestCardIdentity}><strong style={{color:group.color}}>{group.label}</strong><time>{available?count+" "+countLabel:"—"}</time></span>
            </span>}
          state={<strong style={{fontSize:13,fontVariantNumeric:"tabular-nums"}}>{available?money(group.value):"—"}</strong>}>
            {[...group.items].sort((a,b)=>b.DataAgendamento.localeCompare(a.DataAgendamento)).map(item=><div key={item.Id} style={{borderBottom:"1px solid var(--analysis-border)",paddingBottom:8}}>
              <span style={{display:"grid",gap:4,minWidth:0,flex:1,textAlign:"left",overflowWrap:"anywhere"}}>
                <strong style={{textAlign:"left",color:"var(--analysis-text)"}}>{formatPersonName(item.ClienteNome)||`Cliente #${item.ClienteId}`}</strong>
                <span>{item.ServicoNome||"—"}</span>
                <span>{new Intl.DateTimeFormat(pt?"pt-BR":"en-GB",{dateStyle:"short",timeStyle:"short"}).format(new Date(item.DataAgendamento))}</span>
                {group.key==="other"&&<span>{item.StatusPagamento}</span>}
              </span>
              <strong style={{flexShrink:0}}>{money(amount(item))}</strong>
            </div>)}
        </ExpandableMetricSubcard>;
      })}
    </div>
    <p className={styles.note}>{pt?"Atendimentos concluídos são considerados pagos para fins de análise. A classificação não comprova recebimento pelo Asaas.":"Completed appointments count as paid for analysis. This classification does not confirm receipt via Asaas."}</p>
  </FixedScrollableMetricPanel>;
}

type CustomerEvolutionPoint = { key:string; label:string; range:string; fresh:number; recurring:number };

// Classifica cada cliente uma unica vez por intervalo, com a mesma regra da recorrencia.
function buildCustomerEvolution(history:Agendamento[],inicio:string,fim:string,professional:string,pt:boolean):CustomerEvolutionPoint[] {
  const start=new Date(inicio+"T12:00:00"),end=new Date(fim+"T12:00:00");
  const duration=Math.round((Date.parse(fim)-Date.parse(inicio))/86400000)+1;
  if(!Number.isFinite(duration)||duration<1||duration>732)return [];
  const locale=pt?"pt-BR":"en-GB";
  const shortDate=(date:Date)=>new Intl.DateTimeFormat(locale,{day:"2-digit",month:"2-digit"}).format(date);
  const points:CustomerEvolutionPoint[]=[];
  const dayToBucket=new Map<string,number>();
  for(let cursor=new Date(start);cursor<=end;){
    const last=new Date(cursor);
    if(duration>31){last.setMonth(last.getMonth()+1,0);}
    else if(duration>7){last.setDate(last.getDate()+6);}
    if(last>end)last.setTime(end.getTime());
    const index=points.length;
    const label=duration>31?new Intl.DateTimeFormat(locale,{month:"short",year:"2-digit"}).format(cursor):duration>7?(pt?"Sem ":"Wk ")+(index+1):shortDate(cursor);
    points.push({key:dataLocal(cursor),label,range:shortDate(cursor)+(dataLocal(cursor)===dataLocal(last)?"":" – "+shortDate(last)),fresh:0,recurring:0});
    for(let day=new Date(cursor);day<=last;day.setDate(day.getDate()+1))dayToBucket.set(dataLocal(day),index);
    cursor=new Date(last);cursor.setDate(cursor.getDate()+1);
  }
  const firstVisit=new Map<number,string>();
  const byBucket=points.map(()=>new Map<number,number>());
  const seen=new Set<number>();
  for(const item of history){
    if(item.Status?.toUpperCase()!=="CONCLUIDO"||!(item.ClienteId>0))continue;
    if(professional!=="TODOS"&&String(item.ProfissionalId??"")!==professional&&!item.Profissionais?.some(person=>String(person.Id)===professional))continue;
    const date=new Date(item.DataAgendamento);
    if(!Number.isFinite(date.getTime()))continue;
    const day=dataLocal(date);
    if(day>fim||seen.has(item.Id))continue;
    seen.add(item.Id);
    const first=firstVisit.get(item.ClienteId);
    if(!first||day<first)firstVisit.set(item.ClienteId,day);
    const index=dayToBucket.get(day);
    if(index!==undefined){const group=byBucket[index];group.set(item.ClienteId,(group.get(item.ClienteId)??0)+1);}
  }
  points.forEach((point,index)=>{
    for(const [client,count] of byBucket[index]){
      if(count>=2||(firstVisit.get(client)??point.key)<point.key)point.recurring++;
      else point.fresh++;
    }
  });
  return points;
}

function CustomerEvolutionCard({points,pt,available,resetKey}:{points:CustomerEvolutionPoint[];pt:boolean;available:boolean;resetKey:string}) {
  const [selected,setSelected]=useState<string|null>(null);
  useEffect(()=>setSelected(null),[resetKey]);
  const maximum=Math.max(1,...points.map(point=>Math.max(point.fresh,point.recurring)));
  const rawStep=maximum/4;
  const magnitude=Math.pow(10,Math.floor(Math.log10(rawStep)));
  const step=Math.max(1,([1,2,5,10].find(value=>value*magnitude>=rawStep)??10)*magnitude);
  const axisMax=step*4;
  const active=points.find(point=>point.key===selected);
  const title=pt?"Evolução de clientes":"Customer evolution";
  const freshLabel=pt?"Novos":"New";
  const recurringLabel=pt?"Recorrentes":"Returning";
  return <section className={`${styles.dashboardPanel} ${styles.customerEvolution}`}>
    <h2><FaChartLine aria-hidden="true"/>{title}</h2>
    <div className={styles.evolutionLegend}>
      <span><i aria-hidden="true" style={{background:"#3b82f6"}}/>{freshLabel}</span>
      <span><i aria-hidden="true" style={{background:"#22c55e"}}/>{recurringLabel}</span>
    </div>
    {available&&points.length>0?<div className={styles.evolutionChart}>
      <div className={styles.evolutionAxis} aria-hidden="true">{[4,3,2,1,0].map(tick=><span key={tick}>{tick*step}</span>)}</div>
      <div className={styles.evolutionScroll}>
        <div className={styles.evolutionPlot} style={{gridTemplateColumns:`repeat(${points.length}, minmax(48px, 1fr))`}} role="group" aria-label={title}>
          {points.map(point=><div key={point.key} className={styles.weekBarColumn}>
            <button type="button" className={`${styles.weekBarTrack} ${styles.evolutionTrack}`} aria-pressed={selected===point.key} aria-label={point.range+": "+freshLabel+" "+point.fresh+", "+recurringLabel+" "+point.recurring} onPointerEnter={event=>{if(event.pointerType==="mouse")setSelected(point.key);}} onPointerLeave={event=>{if(event.pointerType==="mouse")setSelected(current=>current===point.key?null:current);}} onFocus={()=>setSelected(point.key)} onBlur={()=>setSelected(current=>current===point.key?null:current)} onClick={()=>setSelected(point.key)}>
              <span className={`${styles.weekBar} ${styles.evolutionFresh}`} style={{height:(point.fresh/axisMax*100)+"%"}}/>
              <span className={styles.weekBar} style={{height:(point.recurring/axisMax*100)+"%"}}/>
            </button>
            <span>{point.label}</span>
          </div>)}
        </div>
      </div>
    </div>:<p className={styles.dashboardEmpty}>{pt?"Dados indisponíveis para o período.":"Data unavailable for the period."}</p>}
    {available&&points.length>0&&<div className={styles.evolutionDetail} aria-live="polite">{active?<>{active.range} · {freshLabel}: <strong>{active.fresh}</strong> · {recurringLabel}: <strong>{active.recurring}</strong></>:<>{pt?"Clientes únicos por intervalo, conforme os filtros.":"Unique customers per interval, according to the filters."}</>}</div>}
  </section>;
}

type ReturnCustomer = {id:number;visits:Agendamento[];last:Agendamento;days:number;name:string};

function groupReturnCustomers(history:Agendamento[],professional:string,today:string):ReturnCustomer[] {
    const grouped=new Map<number,Agendamento[]>();
    const seen=new Set<number>();
    for(const item of history){
      if(item.Status?.trim().toUpperCase()!=="CONCLUIDO"||!Number.isInteger(item.ClienteId)||item.ClienteId<=0||seen.has(item.Id))continue;
      if(professional!=="TODOS"&&String(item.ProfissionalId??"")!==professional&&!item.Profissionais?.some(person=>String(person.Id)===professional))continue;
      const date=new Date(item.DataAgendamento);
      if(!Number.isFinite(date.getTime())||dataLocal(date)>today)continue;
      seen.add(item.Id);
      const visits=grouped.get(item.ClienteId)??[];
      visits.push(item);grouped.set(item.ClienteId,visits);
    }
    return [...grouped.entries()].map(([id,visits])=>{
      visits.sort((a,b)=>new Date(b.DataAgendamento).getTime()-new Date(a.DataAgendamento).getTime());
      const last=visits[0];
      const days=Math.round((Date.parse(today)-Date.parse(dataLocal(new Date(last.DataAgendamento))))/86400000);
      return {id,visits,last,days,name:formatPersonName(last.ClienteNome)||"#"+id};
    }).sort((a,b)=>b.days-a.days||a.id-b.id);

}

function returnPattern(customer:ReturnCustomer) {
  const dates=[...new Set(customer.visits.map(item=>dataLocal(new Date(item.DataAgendamento))))].sort();
  if(dates.length<3)return null;
  const intervals=dates.slice(1).map((date,index)=>(Date.parse(date)-Date.parse(dates[index]))/86400000);
  const sum=intervals.reduce((total,days)=>total+days,0);
  const usual=sum/intervals.length;
  if(!Number.isFinite(usual)||usual<=0)return null;
  const status=customer.days>usual?"late":customer.days>=usual*0.8?"near":"expected";
  return {sum,count:intervals.length,status};
}

function RecurrenceIntelligence({customers,pt,available}:{customers:ReturnCustomer[];pt:boolean;available:boolean}) {
  const stats=useMemo(()=>{
    let intervalSum=0,intervalCount=0,eligible=0,expected=0,near=0,late=0;
    for(const customer of customers){
      const pattern=returnPattern(customer);
      if(!pattern)continue;
      const {sum,count,status}=pattern;
      intervalSum+=sum;intervalCount+=count;eligible++;
      if(status==="late")late++;
      else if(status==="near")near++;
      else expected++;
    }
    return {eligible,average:intervalCount?intervalSum/intervalCount:null,expected,near,late};
  },[customers]);
  const ready=available&&stats.eligible>0;
  const locale=pt?"pt-BR":"en-US";
  const percent=(count:number)=>ready?count/stats.eligible*100:0;
  const percentLabel=(count:number)=>ready?new Intl.NumberFormat(locale,{style:"percent",maximumFractionDigits:1}).format(count/stats.eligible):"—";
  const rows=[
    {key:"expected",label:pt?"Retorno dentro do esperado":"Within expected interval",count:stats.expected,color:"#10b981"},
    {key:"near",label:pt?"Próximos do retorno":"Approaching return",count:stats.near,color:"#38bdf8"},
    {key:"late",label:pt?"Retorno atrasado":"Overdue return",count:stats.late,color:"#f59e0b"}
  ];
  return <section className={`${styles.dashboardPanel} ${styles.recurrenceIntelligence}`}>
    <h2><FaSyncAlt aria-hidden="true"/>{pt?"Inteligência de recorrência":"Recurrence intelligence"}</h2>
    <div className={styles.recurrenceAverage}>
      <span>{pt?"Intervalo médio entre atendimentos":"Average interval between appointments"}</span>
      <strong>{ready&&stats.average!==null?new Intl.NumberFormat(locale,{style:"unit",unit:"day",unitDisplay:"long",maximumFractionDigits:1}).format(stats.average):"—"}</strong>
    </div>
    <div className={styles.recurrenceBars}>
      {rows.map(row=><div className={styles.recurrenceBar} key={row.key}>
        <div><span>{row.label}</span><strong title={ready?String(row.count)+" / "+stats.eligible:undefined}>{percentLabel(row.count)}</strong></div>
        <div className={styles.popularTrack} role={ready?"progressbar":undefined} aria-label={row.label} aria-valuemin={ready?0:undefined} aria-valuemax={ready?100:undefined} aria-valuenow={ready?percent(row.count):undefined}><span style={{width:percent(row.count)+"%",background:row.color}}/></div>
      </div>)}
    </div>
    <div className={styles.recurrenceInsight}>
      <strong><FaBullseye aria-hidden="true"/>{pt?"Oportunidade de retorno":"Return opportunity"}</strong>
      <p>{!available?(pt?"Histórico indisponível.":"History unavailable."):!ready?(pt?"Ainda não há clientes com histórico suficiente para estimar o retorno habitual.":"There are not enough customer visits to estimate a usual return interval."):(pt?percentLabel(stats.late)+" dos clientes com histórico suficiente ultrapassaram seu intervalo habitual de retorno.":percentLabel(stats.late)+" of customers with sufficient history have exceeded their usual return interval.")}</p>
    </div>
    <p className={styles.note}>{pt?"Base: "+(available?stats.eligible:"—")+" clientes com pelo menos 3 datas de atendimento concluído. Próximos: de 80% a 100% do intervalo habitual; atrasados: acima de 100%. Considera o histórico disponível até hoje e o profissional selecionado.":"Base: "+(available?stats.eligible:"—")+" customers with at least 3 distinct completed visit dates. Approaching: 80% to 100% of usual interval; overdue: above 100%. Uses available history up to today and the selected professional."}</p>
  </section>;
}

function CustomerHistoryModal({selected,pt,money,formatDate,onClose,showReturn=false}:{selected:ReturnCustomer;pt:boolean;money:(value:number)=>string;formatDate:(value:string)=>string;onClose:()=>void;showReturn?:boolean}) {
  const amount=(item:Agendamento)=>Number(item.ValorServico??item.Valor??0)||0;
  return createPortal(<Modal open title={selected.name} onClose={onClose}>
      <div style={{display:"grid",gap:12}}>
        {showReturn&&<p>{pt?`Há ${selected.days} dias sem retornar`:`${selected.days} days without returning`}</p>}
        <p>{pt?"Atendimentos concluídos":"Completed appointments"}: <strong>{selected.visits.length}</strong></p>
        <p>{pt?"Valor total concluído":"Total completed value"}: <strong>{money(selected.visits.reduce((sum,item)=>sum+amount(item),0))}</strong></p>
        <div className={styles.profileHistory}>
          {selected.visits.map(item=><article key={item.Id} style={{border:"1px solid var(--theme-bottom)",borderRadius:10,padding:12,display:"grid",gap:5,overflowWrap:"anywhere"}}>
            <strong>{item.ServicoNome||"—"}</strong>
            <span>{formatDate(item.DataAgendamento)}</span>
            <strong>{money(amount(item))}</strong>
          </article>)}
        </div>
      </div>
    </Modal>,document.body);
}

function ReturnOpportunities({customers,professional,pt,available,money,formatDate}:{customers:ReturnCustomer[];professional:string;pt:boolean;available:boolean;money:(value:number)=>string;formatDate:(value:string)=>string}) {
  const [threshold,setThreshold]=useState(30);
  const [expanded,setExpanded]=useState<number|null>(null);
  const [profile,setProfile]=useState<number|null>(null);
  const listRef=useRef<HTMLDivElement>(null);
  const rows=customers.filter(customer=>customer.days>=threshold);
  const selected=available?rows.find(customer=>customer.id===profile):undefined;
  const amount=(item:Agendamento)=>Number(item.ValorServico??item.Valor??0)||0;
  useEffect(()=>{setExpanded(null);setProfile(null);listRef.current?.scrollTo({top:0});},[threshold,professional]);
  const title=pt?"Oportunidades de retorno":"Return opportunities";
  return <section className={`${styles.dashboardPanel} ${styles.returnOpportunitiesPanel}`} aria-label={title}>
    <h2><FaUserClock aria-hidden="true"/>{title}</h2>
    <p className={styles.returnLabel}>{pt?"Clientes sem atendimento concluído há:":"Customers without a completed visit for:"}</p>
    <div className={styles.returnFilters} role="group" aria-label={pt?"Dias sem retorno":"Days without return"}>
      {[30,45,60,90].map(days=><button key={days} type="button" aria-pressed={threshold===days} onClick={()=>setThreshold(days)}>{days} {pt?"dias":"days"}</button>)}
    </div>
    <div className={`${styles.dashboardMetric} ${styles.returnTotal}`}>
      <span className={styles.dashboardIcon}><FaUsers aria-hidden="true"/></span>
      <div><span>{pt?"Clientes identificados":"Customers identified"}</span><strong aria-live="polite">{available?rows.length:"—"}</strong></div>
    </div>
    {available&&rows.length>0?<div ref={listRef} className={`${styles.latestCards} ${styles.returnList}`} tabIndex={0} role="region" aria-label={title}>
      {rows.map(customer=>{
        const open=expanded===customer.id;
        return <article className={styles.latestCard} key={customer.id}>
          <button type="button" className={styles.latestCardToggle} aria-expanded={open} onClick={()=>setExpanded(current=>current===customer.id?null:customer.id)}>
            <span className={styles.returnIdentity}>
              <span className={styles.returnAvatar}><FaUsers aria-hidden="true"/></span>
              <span className={styles.latestCardIdentity}><strong title={customer.name}>{customer.name}</strong><time className={styles.returnDays}>{pt?`Há ${customer.days} dias sem retornar`:`${customer.days} days without returning`}</time></span>
            </span>
            <span className={styles.latestCardState}><FaChevronDown aria-hidden="true" style={{transform:open?"rotate(180deg)":undefined}}/></span>
          </button>
          {open&&<div className={styles.latestCardDetails}>
            <span>{pt?"Último serviço":"Last service"}</span>
            <strong>{customer.last.ServicoNome||"—"}</strong>
            <div><span>{pt?"Último atendimento":"Last appointment"}<br/>{formatDate(customer.last.DataAgendamento)}</span><strong>{money(amount(customer.last))}</strong></div>
            <button className={styles.returnProfileButton} type="button" onClick={()=>setProfile(customer.id)}>{pt?"Consultar perfil":"View profile"}</button>
          </div>}
        </article>;
      })}
    </div>:<p className={styles.dashboardEmpty}>{available?(pt?"Nenhum cliente identificado para este intervalo.":"No customers identified for this interval."):(pt?"Histórico indisponível.":"History unavailable.")}</p>}
    <p className={styles.note}>{pt?"Considera o último atendimento concluído até hoje no histórico disponível, conforme o profissional selecionado. Este indicador não é limitado pelo filtro de período.":"Uses the latest completed visit up to today in the available history, for the selected professional. This indicator is not restricted by the period filter."}</p>
    {selected&&<CustomerHistoryModal selected={selected} pt={pt} money={money} formatDate={formatDate} onClose={()=>setProfile(null)} showReturn/>}
  </section>;
}

function CustomerRankingCard({customers,pt,available,money,formatDate,resetKey}:{customers:ReturnCustomer[];pt:boolean;available:boolean;money:(value:number)=>string;formatDate:(value:string)=>string;resetKey:string}) {
  const [mode,setMode]=useState<"value"|"count">("value");
  const [selectedId,setSelectedId]=useState<number|null>(null);
  const listRef=useRef<HTMLDivElement>(null);
  const rows=useMemo(()=>customers.map(customer=>({customer,count:customer.visits.length,value:customer.visits.reduce((sum,item)=>sum+(Number(item.ValorServico??item.Valor??0)||0),0)})).sort((a,b)=>(mode==="value"?b.value-a.value||b.count-a.count:b.count-a.count||b.value-a.value)||a.customer.id-b.customer.id),[customers,mode]);
  const maximum=rows.reduce((max,row)=>Math.max(max,mode==="value"?row.value:row.count),0);
  const selected=available?rows.find(row=>row.customer.id===selectedId)?.customer:undefined;
  useEffect(()=>{setSelectedId(null);listRef.current?.scrollTo({top:0});},[resetKey,mode]);
  return <section className={styles.dashboardPanel}>
    <h2><FaTrophy aria-hidden="true"/>{pt?"Ranking de clientes":"Customer ranking"}</h2>
    <div className={styles.returnFilters} role="group" aria-label={pt?"Ordenar ranking":"Rank by"}>
      <button type="button" aria-pressed={mode==="value"} onClick={()=>setMode("value")}>{pt?"Valor concluído":"Completed value"}</button>
      <button type="button" aria-pressed={mode==="count"} onClick={()=>setMode("count")}>{pt?"Atendimentos":"Appointments"}</button>
    </div>
    {available&&rows.length>0?<div ref={listRef} className={`${styles.serviceRanking} ${styles.returnList} ${styles.customerRankingList}`} tabIndex={0} role="region" aria-label={pt?"Clientes classificados":"Ranked customers"}>
      {rows.map((row,index)=>{
        const value=mode==="value"?row.value:row.count;
        const percentage=maximum>0?Math.max(0,Math.min(100,value/maximum*100)):0;
        return <button type="button" key={row.customer.id} className={`${styles.serviceRankingItem} ${styles.customerRankingItem}`} onClick={()=>setSelectedId(row.customer.id)}>
          <div className={styles.customerRankingHeading}>
            <span className={styles.customerRankPosition}>{String(index+1).padStart(2,"0")}</span>
            <span className={styles.latestCardIdentity}><strong>{row.customer.name}</strong><small>{mode==="value"?row.count+" "+(pt?"atendimentos":"appointments"):money(row.value)}</small></span>
            <strong>{mode==="value"?money(row.value):row.count}</strong><FaChevronRight aria-hidden="true"/>
          </div>
          <div className={styles.popularTrack} aria-hidden="true"><span style={{width:percentage+"%",background:mode==="value"?"#10b981":undefined}}/></div>
        </button>;
      })}
    </div>:<p className={styles.dashboardEmpty}>{available?(pt?"Sem dados no período.":"No data for this period."):(pt?"Dados indisponíveis.":"Data unavailable.")}</p>}
    {selected&&<CustomerHistoryModal selected={selected} pt={pt} money={money} formatDate={formatDate} onClose={()=>setSelectedId(null)}/>}
  </section>;
}

function CustomerReturnPanels({customers,professional,pt,available,money,formatDate}:{customers:ReturnCustomer[];professional:string;pt:boolean;available:boolean;money:(value:number)=>string;formatDate:(value:string)=>string}) {
  return <div className={styles.dashboardCharts}>
    <ReturnOpportunities customers={customers} professional={professional} pt={pt} available={available} money={money} formatDate={formatDate}/>
    <RecurrenceIntelligence customers={customers} pt={pt} available={available}/>
  </div>;
}

function FinancialGoal({legacyKey,inicio,fim,professionalId,revenue,monthly,pt,valid,money}:{legacyKey:string;inicio:string;fim:string;professionalId:number;revenue:number;monthly:boolean;pt:boolean;valid:boolean;money:(value:number)=>string}) {
  const {showNotification}=useNotification();
  const [goal,setGoal]=useState(0);
  const [draft,setDraft]=useState("");
  const [editing,setEditing]=useState(false);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState(false);
  const [saving,setSaving]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!valid){setLoading(false);setEditing(false);return;}
    const controller=new AbortController();
    setLoading(true);setLoadError(false);
    api.get<{Valor:number|null}>("/MetaFinanceira",{params:{inicio,fim,profissionalId:professionalId},signal:controller.signal})
      .then(({data})=>{
        if(controller.signal.aborted)return;
        const value=data.Valor===null?0:Number(data.Valor);
        if(!Number.isFinite(value)||value<0)throw new Error("Invalid goal response");
        setGoal(value);setDraft(value>0?String(value):"");
      })
      .catch(()=>{
        if(controller.signal.aborted)return;
        setLoadError(true);
        showNotification({type:"error",title:pt?"Meta indisponível":"Goal unavailable",message:pt?"Não foi possível consultar a meta financeira. Tente novamente pela engrenagem.":"Could not load the financial goal. Retry using the settings icon."});
      })
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[inicio,fim,professionalId,valid,retry,pt,showNotification]);
  const openEditor=()=>{
    if(loadError){setRetry(value=>value+1);return;}
    let value=goal>0?String(goal):"";
    // Offer a legacy browser-only value for explicit confirmation, never overwrite a server goal.
    if(!value){try{const old=Number(window.localStorage.getItem(legacyKey));if(Number.isFinite(old)&&old>=0.01&&old<=999999999.99)value=String(old);}catch{/* Storage is optional. */}}
    setDraft(value);setEditing(true);
  };
  const settingsButton=useRef<HTMLButtonElement>(null);
  const closeEditor=()=>{if(saving)return;setEditing(false);setDraft(goal>0?String(goal):"");settingsButton.current?.focus();};
  const parsed=Number(draft);
  const ready=valid&&!loading&&!loadError;
  const canSave=ready&&!saving&&draft.trim()!==""&&Number.isFinite(parsed)&&parsed>=0.01&&parsed<=999999999.99&&Math.round(parsed*100)/100!==goal;
  const percent=goal>0&&ready?Math.max(0,revenue/goal*100):0;
  const filled=Math.min(100,percent);
  const remaining=Math.max(0,goal-revenue);
  const percentLabel=goal>0&&ready?new Intl.NumberFormat(pt?"pt-BR":"en-US",{style:"percent",minimumFractionDigits:1,maximumFractionDigits:1}).format(percent/100):"—";
  return <section className={`${styles.dashboardPanel} ${styles.financialGoal}`}>
    <div className={styles.goalHeader}>
      <h2><FaBullseye aria-hidden="true"/>{pt?"Meta financeira":"Financial goal"}</h2>
      <button ref={settingsButton} type="button" className={styles.goalSettings} aria-label={pt?"Configurar meta financeira":"Configure financial goal"} title={pt?"Configurar meta financeira":"Configure financial goal"} disabled={!valid||loading||saving} aria-haspopup="dialog" onClick={openEditor}><FaCog aria-hidden="true"/></button>
    </div>
    <div className={styles.goalTarget}><span>{monthly?(pt?"Meta mensal":"Monthly goal"):(pt?"Meta do período":"Period goal")}</span><strong>{ready&&goal>0?money(goal):"—"}</strong></div>
    {editing&&valid&&createPortal(<Modal open busy={saving} title={pt?"Configurar meta financeira":"Configure financial goal"} onClose={closeEditor}>
    <form className={styles.goalForm} onSubmit={async event=>{
      event.preventDefault();
      if(!canSave)return;
      const next=Math.round(parsed*100)/100;
      if(next<=0)return;
      setSaving(true);
      try{
        const {data}=await api.put<{Valor:number}>("/MetaFinanceira",{Valor:next},{params:{inicio,fim,profissionalId:professionalId}});
        const saved=Number(data.Valor);
        if(!Number.isFinite(saved)||saved<=0)throw new Error("Invalid goal response");
        setGoal(saved);setDraft(String(saved));setEditing(false);
        try{window.localStorage.removeItem(legacyKey);}catch{/* The database is authoritative. */}
        showNotification({type:"success",title:pt?"Meta salva":"Goal saved",message:pt?"Meta financeira atualizada com sucesso.":"Financial goal updated successfully."});
      }catch{
        showNotification({type:"error",title:pt?"Não foi possível salvar":"Could not save",message:pt?"Não foi possível gravar a meta financeira. Tente novamente.":"Could not persist the financial goal. Try again."});
      }finally{setSaving(false);}

    }}>
      <label>
        <span>{monthly?(pt?"Meta mensal (R$)":"Monthly goal (BRL)"):(pt?"Meta do período (R$)":"Period goal (BRL)")}</span>
        <input autoFocus type="number" inputMode="decimal" min="0.01" max="999999999.99" step="0.01" placeholder={pt?"Informe sua meta":"Enter your goal"} value={draft} disabled={!ready||saving} onChange={event=>setDraft(event.target.value)}/>
      </label>
      <div className={styles.goalActions}>
        <button type="button" className={styles.goalCancel} disabled={saving} onClick={closeEditor}>{pt?"Cancelar":"Cancel"}</button>
        <button type="submit" disabled={!canSave}>{pt?"Salvar":"Save"}</button>
      </div>
    </form>
    </Modal>,document.body)}
    <div className={styles.goalGauge} role="img" aria-label={pt?"Meta atingida: "+percentLabel:"Goal achieved: "+percentLabel}>
      <svg viewBox="0 0 240 132" aria-hidden="true">
        <path d="M 20 116 A 100 100 0 0 1 220 116" fill="none" stroke="var(--analysis-border)" strokeWidth="14" strokeLinecap="round"/>
        {filled>0&&<path d="M 20 116 A 100 100 0 0 1 220 116" fill="none" stroke="#10b981" strokeWidth="14" strokeLinecap="round" pathLength="100" strokeDasharray={filled+" 100"}/>}
        <text x="120" y="89" textAnchor="middle" className={styles.goalPercent}>{percentLabel}</text>
        <text x="120" y="109" textAnchor="middle" className={styles.goalCaption}>{pt?"Meta atingida":"Goal achieved"}</text>
      </svg>
    </div>
    <div className={styles.goalTotals}>
      <div><span>{pt?"Valor concluído":"Completed value"}</span><strong>{valid?money(revenue):"—"}</strong></div>
      <div><span>{pt?"Falta atingir":"Remaining"}</span><strong>{goal>0&&ready?money(remaining):"—"}</strong></div>
    </div>
    <p className={styles.note}>{!valid?(pt?"Selecione um período válido.":"Select a valid period."):!ready?"":goal<=0?(pt?"Defina uma meta para acompanhar o progresso.":"Set a goal to track progress."):pt?"Meta do período e profissional selecionados.":"Goal for the selected period and professional."}</p>
  </section>;
}

export default function AnaliseDados() {
  const { theme } = useTheme();
  const { t, lang } = useLanguage();
  const pt = lang === "pt";
  const { showNotification } = useNotification();
  const { usuario } = useUser();
  const location = useLocation();
  const navigate = useNavigate();
  const tabPaths = { overview:"visao-geral", finance:"financeiro", customers:"clientes", team:"equipe", occupancy:"ocupacao" } as const;
  type MetricTab = keyof typeof tabPaths;
  const metricsBase = location.pathname.split("/metricas")[0] + "/metricas";
  const activeTab: MetricTab = (Object.keys(tabPaths) as MetricTab[]).find(key => location.pathname === `${metricsBase}/${tabPaths[key]}`) ?? "overview";
  const [chartDetail, setChartDetail] = useState<{ kind: "day" | "week"; index: number } | null>(null);
  const interactiveChartsRef = useRef<HTMLDivElement>(null);
  const [showAllServices,setShowAllServices]=useState(false);
  const [insightDetail, setInsightDetail] = useState(false);
  const [teamDetail, setTeamDetail] = useState<{ id:number; completedOnly:boolean } | null>(null);
  const [appointmentStatusDetail,setAppointmentStatusDetail]=useState<"scheduled"|"completed"|"cancelled"|null>(null);
  const [segmentDetail, setSegmentDetail] = useState<SegmentKey | null>(null);
  const [recurrence, setRecurrence] = useState<{ recurring:number; fresh:number; inactive:number; total:number; recurringPercent:number; freshPercent:number; inactivePercent:number; averageReturnDays?:number|null; clients?: Record<SegmentKey,SegmentClient[]> } | null>(null);
  const [recurrenceError, setRecurrenceError] = useState(false);
  useEffect(() => { if (recurrenceError) showNotification({type:"error",title:lang === "pt" ? "Recorrência indisponível" : "Recurrence unavailable",message:lang === "pt" ? "Não foi possível consultar a recorrência." : "Could not load recurrence."}); }, [recurrenceError, showNotification, lang]);
  const [historico, setHistorico] = useState<Agendamento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  useEffect(() => { if (erro) showNotification({type:"error",title:t("analytics.error"),message:erro}); }, [erro, showNotification, t]);
  const [profissionais, setProfissionais] = useState<Profissional[]>([]);
  const professionalStorageKey=usuario?.Id&&usuario.Papel==="EMPRESA"?`nexoelo:metrics:professional:v1:${usuario.Id}`:"";
  const storedProfessional=useMemo(()=>{
    if(!professionalStorageKey)return "TODOS";
    try{const value=window.localStorage.getItem(professionalStorageKey);return value&&/^\d+$/.test(value)?value:"TODOS";}catch{return "TODOS";}
  },[professionalStorageKey]);
  const [professionalSelection,setProfessionalSelection]=useState<{key:string;value:string}|null>(null);
  const professionalFilter=professionalStorageKey?(professionalSelection?.key===professionalStorageKey?professionalSelection.value:storedProfessional):"TODOS";
  const setProfessionalFilter=useCallback((value:string)=>{
    if(!professionalStorageKey)return;
    setProfessionalSelection({key:professionalStorageKey,value});
    try{window.localStorage.setItem(professionalStorageKey,value);}catch{/* Storage is optional. */}
  },[professionalStorageKey]);
  const [professionalOptionsOwner,setProfessionalOptionsOwner]=useState("");
  useEffect(()=>{
    if(professionalStorageKey&&professionalOptionsOwner===professionalStorageKey&&professionalFilter!=="TODOS"&&!profissionais.some(item=>String(item.Id)===professionalFilter))setProfessionalFilter("TODOS");
  },[professionalStorageKey,professionalOptionsOwner,professionalFilter,profissionais,setProfessionalFilter]);
  const movementDays=useMemo(()=>[...new Set(historico.map(item=>new Date(item.DataAgendamento)).filter(date=>Number.isFinite(date.getTime())).map(dataLocal))].sort().reverse(),[historico]);
  const filter=usePeriodFilter(movementDays,carregando,"metrics");
  const {range,periodoValido}=filter;
  const periodFilter=range.inicio+":"+range.fim;
  const rangeLabel=range.inicio&&range.fim?range.inicio.split("-").reverse().join("/")+" – "+range.fim.split("-").reverse().join("/"):"—";
  useEffect(() => { setChartDetail(null); }, [activeTab, periodFilter, professionalFilter]);
  useEffect(() => {
    if (!chartDetail) return;
    const onOutside = (event: PointerEvent) => {
      if (!interactiveChartsRef.current?.contains(event.target as Node)) setChartDetail(null);
    };
    const onEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setChartDetail(null); };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => { document.removeEventListener("pointerdown", onOutside); document.removeEventListener("keydown", onEscape); };
  }, [chartDetail]);
  const permitido = usuario?.Papel === "EMPRESA" || usuario?.Papel === "AUTONOMO";
  useEffect(() => {
    if (!usuario?.Id || !permitido) { setCarregando(false); return; }
    let ativo = true;
    setCarregando(true);
    listarHistoricoAgendamentos(usuario.Id)
      .then(items => { if (ativo) { setHistorico(items); setErro(""); } })
      .catch(() => { if (ativo) setErro(t("analytics.error")); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [usuario?.Id, permitido]);

  useEffect(() => {
    setProfessionalOptionsOwner("");
    if (!usuario?.Id || usuario.Papel !== "EMPRESA") { setProfissionais([]); return; }
    let active = true;
    listarProfissionaisEmpresa(usuario.Id)
      .then(items => { if (active) { setProfissionais(items); setProfessionalOptionsOwner(professionalStorageKey); } })
      .catch(() => { if (active) setProfissionais([]); });
    return () => { active = false; };
  }, [usuario?.Id, usuario?.Papel, professionalStorageKey]);

  usePageRevalidation(async () => {
    if (!usuario?.Id || !permitido) return;
    try {
      const history = await listarHistoricoAgendamentos(usuario.Id);
      setHistorico(history);
      setErro("");
      if (usuario.Papel === "EMPRESA") {
        try { setProfissionais(await listarProfissionaisEmpresa(usuario.Id)); setProfessionalOptionsOwner(professionalStorageKey); } catch { /* retain options */ }
      }
    } catch { /* retain the last good data during temporary network failures */ }
  }, { enabled: Boolean(usuario?.Id) && permitido });

  // O filtro do painel usa registros reais; o restante das análises existentes permanece preservado.
  const metricsHistory = useMemo(() => historico.filter(item => {
    const date = new Date(item.DataAgendamento);
    return periodoValido && Number.isFinite(date.getTime()) &&
      dataLocal(date)>=range.inicio && dataLocal(date)<=range.fim &&
      (professionalFilter === "TODOS" || (String(item.ProfissionalId ?? "") === professionalFilter || item.Profissionais?.some(person => String(person.Id) === professionalFilter)));
  }), [historico, range.inicio,range.fim,periodoValido, professionalFilter]);
  const concludedHistory = useMemo(() =>
    metricsHistory.filter(item => item.Status?.toUpperCase() === "CONCLUIDO"), [metricsHistory]);
  const recordedRevenue = concludedHistory.reduce((sum, item) => sum + (Number(item.ValorServico ?? item.Valor ?? 0) || 0), 0);
  const distinctCustomers = new Set(concludedHistory.map(item => item.ClienteId).filter(id => id > 0)).size;
  const averageTicket = concludedHistory.length ? recordedRevenue / concludedHistory.length : 0;
  const dailyCounts = useMemo(() => {
    if(!periodoValido)return [];
    const start=new Date(range.inicio+"T12:00:00"),end=new Date(range.fim+"T12:00:00");
    const days:{date:string;count:number;revenue:number}[]=[];
    for(let date=new Date(start);date<=end;date.setDate(date.getDate()+1))days.push({date:dataLocal(date),count:0,revenue:0});
    const lookup=new Map(days.map(day=>[day.date,day]));
    for(const item of metricsHistory){const entry=lookup.get(dataLocal(new Date(item.DataAgendamento)));if(!entry)continue;entry.count++;if(item.Status?.toUpperCase()==="CONCLUIDO")entry.revenue+=Number(item.ValorServico??item.Valor??0)||0;}
    return days;
  },[metricsHistory,range.inicio,range.fim,periodoValido]);
  const weeklyRevenue = useMemo(()=>{
    const weeks:{label:string;value:number;range:string}[]=[];
    for(let i=0;i<dailyCounts.length;i+=7){const chunk=dailyCounts.slice(i,i+7);weeks.push({label:"Sem "+(weeks.length+1),value:chunk.reduce((sum,d)=>sum+d.revenue,0),range:chunk[0].date.split("-").reverse().join("/")+" – "+chunk[chunk.length-1].date.split("-").reverse().join("/")});}
    return weeks;
  },[dailyCounts]);
  const topServices = useMemo(() => {
    const map = new Map<number,{name:string,count:number}>();
    for (const item of concludedHistory) {
      const old = map.get(item.ServicoId);
      map.set(item.ServicoId,{name:item.ServicoNome || "Serviço",count:(old?.count ?? 0)+1});
    }
    return [...map.values()].sort((a,b)=>b.count-a.count);
  },[concludedHistory]);
  const financialServices = useMemo(() => {
    const map = new Map<string,{name:string;count:number;value:number}>();
    for (const item of concludedHistory) {
      const name=item.ServicoNome || (pt?"Serviço":"Service");
      const key=String(item.ServicoId)+":"+name;
      const old=map.get(key);
      map.set(key,{name,count:(old?.count??0)+1,value:(old?.value??0)+(Number(item.ValorServico??item.Valor??0)||0)});
    }
    return [...map.values()].sort((a,b)=>b.value-a.value);
  },[concludedHistory,pt]);
  const [showFinancialServices,setShowFinancialServices]=useState(false);
  useEffect(()=>setShowFinancialServices(false),[activeTab,periodFilter,professionalFilter]);
  const latestBookings = useMemo(() => [...metricsHistory]
    .sort((a,b)=>new Date(b.DataAgendamento).getTime()-new Date(a.DataAgendamento).getTime())
    .slice(0,4),[metricsHistory]);
  const maxWeeklyRevenue = Math.max(1,...weeklyRevenue.map(item=>item.value));
  const dashboardMoney = (value:number) => new Intl.NumberFormat(lang === "pt" ? "pt-BR" : "en-US",{style:"currency",currency:"BRL"}).format(value);
  const formatarHorario = (value: string) => {
    const data = new Date(value);
    return Number.isFinite(data.getTime())
      ? new Intl.DateTimeFormat(lang === "pt" ? "pt-BR" : "en-US", { dateStyle: "short", timeStyle: "short" }).format(data)
      : value;
  };
  const nomeStatus = (status: string) => {
    const key = status.toUpperCase();
    if (lang === "pt") return key === "CONCLUIDO" ? "Concluído" : key === "CANCELADO" ? "Cancelado" : key === "AGENDADO" ? "Agendado" : key;
    return key === "CONCLUIDO" ? "Completed" : key === "CANCELADO" ? "Cancelled" : key === "AGENDADO" ? "Scheduled" : key;
  };
  const cssVars = {
    "--reports-panel":theme.colors.background2,"--reports-text":theme.colors.text,"--reports-muted":theme.colors.inactive,"--reports-border":theme.colors.bottom,"--reports-primary":theme.colors.primary,
    "--analysis-panel": theme.colors.background2,
    "--analysis-text": theme.colors.text,
    "--analysis-muted": theme.colors.inactive,
    "--analysis-border": theme.colors.bottom,
    "--analysis-primary": theme.colors.primary,
  } as CSSProperties;

  const tabs = [
    { id: "overview", label: pt ? "Visão geral" : "Overview" },
    { id: "customers", label: pt ? "Clientes" : "Customers" },
    ...(usuario?.Papel === "EMPRESA" ? [{ id: "team", label: pt ? "Equipe" : "Team" }] : []),
    { id: "finance", label: pt ? "Financeiro" : "Financial" },
    { id: "occupancy", label: pt ? "Ocupação" : "Occupancy" },
  ] as { id: typeof activeTab; label: string }[];
  const amount = (item: Agendamento) => Number(item.ValorServico ?? item.Valor ?? 0) || 0;
  const scheduled = metricsHistory.filter(item => item.Status?.toUpperCase() === "AGENDADO");
  const projectionFuture = scheduled.filter(item => new Date(item.DataAgendamento).getTime() >= Date.now()).reduce((sum,item)=>sum+amount(item),0);
  const projectionTotal = recordedRevenue + projectionFuture;
  const projectionShare = projectionTotal > 0 ? Math.max(0,Math.min(100,100*recordedRevenue/projectionTotal)) : 0;
  const cancelled = metricsHistory.filter(item => item.Status?.toUpperCase() === "CANCELADO");
  const paymentStatus = (item: Agendamento) => item.Status?.trim().toUpperCase()==="CONCLUIDO" ? "PAGO" : (item.StatusPagamento ?? "").trim().toUpperCase();
  const paidBookings = concludedHistory.filter(item => ["PAGO","PAID","CONFIRMADO","SUCCEEDED","RECEBIDO"].includes(paymentStatus(item)));
  const pendingBookings = concludedHistory.filter(item => paymentStatus(item)==="PENDENTE");
  const receivedValue = paidBookings.reduce((sum,item)=>sum+amount(item),0);
  const pendingValue = pendingBookings.reduce((sum,item)=>sum+amount(item),0);
  const unknownBookings = concludedHistory.filter(item => ["","NAO_INFORMADO","NÃO INFORMADO","NAO INFORMADO","UNKNOWN","NÃO_INFORMADO"].includes(paymentStatus(item)));
  const knownPaymentIds = new Set([...paidBookings,...pendingBookings,...unknownBookings].map(item=>item.Id));
  const otherPayments = concludedHistory.filter(item=>!knownPaymentIds.has(item.Id));
  const paymentGroups:PaymentGroup[] = [
    {key:"received",label:pt?"Recebidos":"Received",color:"#10b981",items:paidBookings,value:receivedValue},
    {key:"pending",label:pt?"Pendentes":"Pending",color:"#f59e0b",items:pendingBookings,value:pendingValue},
    {key:"unknown",label:pt?"Não informados":"Not specified",color:"#94a3b8",items:unknownBookings,value:unknownBookings.reduce((sum,item)=>sum+amount(item),0)},
  ];
  if(otherPayments.length)paymentGroups.push({key:"other",label:pt?"Outras situações":"Other statuses",color:"#a78bfa",items:otherPayments,value:otherPayments.reduce((sum,item)=>sum+amount(item),0)});
  const previousCompleted = (() => {
    if (!periodoValido) return [];
    const start = new Date(range.inicio+"T12:00:00");
    const end = new Date(range.fim+"T12:00:00");
    const days = Math.round((end.getTime()-start.getTime())/86400000)+1;
    const previousEnd = new Date(start); previousEnd.setDate(previousEnd.getDate()-1);
    const previousStart = new Date(start);
    if (range.inicio.endsWith("-01") && end.getDate()===new Date(end.getFullYear(),end.getMonth()+1,0).getDate()) {
      const months=(end.getFullYear()-start.getFullYear())*12+end.getMonth()-start.getMonth()+1;
      previousStart.setMonth(previousStart.getMonth()-months);
    } else previousStart.setDate(previousStart.getDate()-days);
    return historico.filter(item => {
      const date=dataLocal(new Date(item.DataAgendamento));
      return item.Status?.toUpperCase()==="CONCLUIDO" && date>=dataLocal(previousStart) && date<=dataLocal(previousEnd) && (professionalFilter==="TODOS" || String(item.ProfissionalId??"")===professionalFilter || item.Profissionais?.some(person=>String(person.Id)===professionalFilter));
    });
  })();
  const previousRevenue=previousCompleted.reduce((sum,item)=>sum+amount(item),0);
  const previousTicket=previousCompleted.length?previousRevenue/previousCompleted.length:0;
  const comparison=(current:number,previous:number): ReactNode => {
    if(previous<=0)return <span>{pt?"Sem base de comparação":"No comparison baseline"}</span>;
    const change=(current-previous)/previous;
    return <span style={{color:change>0?"#34d399":change<0?"#fb7185":"var(--analysis-muted)"}}>{change>0?"↑ ":change<0?"↓ ":""}{new Intl.NumberFormat(pt?"pt-BR":"en-US",{style:"percent",maximumFractionDigits:1}).format(Math.abs(change))} {pt?"vs. período anterior":"vs. previous period"}</span>;
  };
  const statusItems=appointmentStatusDetail==="scheduled"?scheduled:appointmentStatusDetail==="completed"?concludedHistory:appointmentStatusDetail==="cancelled"?cancelled:[];
  useEffect(()=>setAppointmentStatusDetail(null),[activeTab,periodFilter,professionalFilter]);
  // Insights are deterministic and use the same filtered records as the overview.
  const insightBookings = [...new Map(metricsHistory.map(item => [item.Id,item])).values()];
  const insightCancelled = insightBookings.filter(item => item.Status?.trim().toUpperCase() === "CANCELADO");
  const insightCancelledValue = insightCancelled.reduce((sum,item) => sum + amount(item),0);
  const insightCustomers = new Set(insightBookings.filter(item => item.Status?.trim().toUpperCase() === "CONCLUIDO" && item.ClienteId > 0).map(item => item.ClienteId));
  const monthStart = new Date(range.inicio+"T00:00:00").getTime();
  const previousCustomers = new Set(historico.filter(item => item.Status?.trim().toUpperCase() === "CONCLUIDO" && item.ClienteId > 0 && new Date(item.DataAgendamento).getTime() < monthStart).map(item => item.ClienteId));
  const newCustomerCount = [...insightCustomers].filter(id => !previousCustomers.has(id)).length;
  const insights: { id:string; title:string; description:string; action:string; color:string; icon:ReactNode; onClick:()=>void }[] = [];
  if(insightCancelled.length) insights.push({id:"cancelled",title:pt?"Atenção aos cancelamentos":"Cancellation review",description:pt?`${insightCancelled.length} dos ${insightBookings.length} agendamentos foram cancelados neste período (${Math.round(100*insightCancelled.length/insightBookings.length)}%).`:`${insightCancelled.length} of ${insightBookings.length} bookings were cancelled (${Math.round(100*insightCancelled.length/insightBookings.length)}%).`,action:pt?"Analisar cancelamentos":"Review cancellations",color:"#fb7185",icon:<FaRegCalendarTimes/>,onClick:()=>setInsightDetail(true)});
  if(insightCancelledValue>0) insights.push({id:"financial",title:pt?"Oportunidade financeira":"Financial opportunity",description:pt?`${dashboardMoney(insightCancelledValue)} em serviços cancelados. Verifique se os horários foram preenchidos novamente.`:`${dashboardMoney(insightCancelledValue)} in cancelled services. Check whether the slots were booked again.`,action:pt?"Consultar financeiro":"View financials",color:"#f59e0b",icon:<FaWallet/>,onClick:()=>navigate(`${metricsBase}/financeiro`)});
  if(newCustomerCount>0) insights.push({id:"customers",title:pt?"Novos clientes":"New customers",description:pt?`${newCustomerCount} de ${insightCustomers.size} clientes atendidos tiveram seu primeiro atendimento no período. Acompanhe seus próximos retornos.`:`${newCustomerCount} of ${insightCustomers.size} customers had their first completed appointment this period. Follow their future visits.`,action:pt?"Consultar clientes":"View customers",color:"#38bdf8",icon:<FaUsers/>,onClick:()=>navigate(`${metricsBase}/clientes`)});
  if(insightBookings.length && !insightCancelled.length) insights.push({id:"no-cancellations",title:pt?"Sem cancelamentos":"No cancellations",description:pt?"Nenhum agendamento foi cancelado no período selecionado.":"No appointments were cancelled in the selected period.",action:pt?"Consultar ocupação":"View occupancy",color:"#22c55e",icon:<FaCheckCircle/>,onClick:()=>navigate(`${metricsBase}/ocupacao`)});
  useEffect(()=>{setInsightDetail(false);},[activeTab,periodFilter,professionalFilter,usuario?.Id]);
  const customers = new Map<number, { name: string; count: number; value: number }>();
  for (const item of concludedHistory) {
    if (!(item.ClienteId > 0)) continue;
    const row = customers.get(item.ClienteId) ?? { name: formatPersonName(item.ClienteNome) || "#" + item.ClienteId, count: 0, value: 0 };
    row.count++; row.value += amount(item); customers.set(item.ClienteId, row);
  }
  useEffect(() => {
    if (activeTab !== "customers" || !permitido || !usuario?.Id || !periodoValido) { setRecurrence(null); setRecurrenceError(false); return; }
    let active = true;
    setRecurrence(null);
    setRecurrenceError(false);
    const start = new Date(range.inicio+"T00:00:00");
    const end = new Date(range.fim+"T00:00:00");
    end.setDate(end.getDate()+1);
    api.get("/Agendamento/recorrencia-clientes", { params: { inicioPeriodo:start.toISOString(), fimPeriodo:end.toISOString(), ...(professionalFilter==="TODOS"?{}:{profissionalId:Number(professionalFilter)}) } })
      .then(({ data }) => {
        if (!active) return;
        const keys = ["recurring","fresh","inactive","total","recurringPercent","freshPercent","inactivePercent"] as const;
        const result = Object.fromEntries(keys.map(key => [key, data[key] ?? data[key[0].toUpperCase()+key.slice(1)]])) as NonNullable<typeof recurrence>;
        if (!keys.every(key => typeof result[key] === "number" && Number.isFinite(result[key]))) { setRecurrenceError(true); return; }
        const returnDays = data.averageReturnDays ?? data.AverageReturnDays;
        result.averageReturnDays = typeof returnDays === "number" && Number.isFinite(returnDays) && returnDays >= 0 ? returnDays : null;
        const groups = data.clients ?? data.Clients;
        if (groups && ["recurring","fresh","inactive"].every(key => Array.isArray(groups[key]) && groups[key].length === result[key as SegmentKey])) result.clients = groups;
        setRecurrence(result);
      }).catch(() => { if (active) setRecurrenceError(true); });
    return () => { active = false; };
  }, [activeTab, permitido, usuario?.Id, range.inicio, range.fim, periodoValido, professionalFilter]);
  const customerEvolution=useMemo(()=>activeTab==="customers"&&periodoValido&&!erro?buildCustomerEvolution(historico,range.inicio,range.fim,professionalFilter,pt):[],[activeTab,periodoValido,erro,historico,range.inicio,range.fim,professionalFilter,pt]);
  const customerToday=dataLocal(new Date());
  const returnCustomers=useMemo(()=>activeTab==="customers"&&!erro?groupReturnCustomers(historico,professionalFilter,customerToday):[],[activeTab,erro,historico,professionalFilter,customerToday]);
  const rankingCustomers=useMemo(()=>activeTab==="customers"&&periodoValido&&!erro?groupReturnCustomers(concludedHistory,"TODOS",customerToday):[],[activeTab,periodoValido,erro,concludedHistory,customerToday]);
  const customerHighlights=useMemo(()=>{
    const positive=rankingCustomers.map(customer=>customer.visits.reduce((sum,item)=>sum+(Number(item.ValorServico??item.Valor??0)||0),0)).filter(value=>value>0).sort((a,b)=>b-a);
    const vipThreshold=positive[Math.ceil(positive.length*0.2)-1];
    const vip=vipThreshold===undefined?0:positive.filter(value=>value>=vipThreshold).length;
    const loyal=rankingCustomers.filter(customer=>new Set(customer.visits.map(item=>dataLocal(new Date(item.DataAgendamento)))).size>=3).length;
    const patterns=returnCustomers.map(returnPattern).filter(pattern=>pattern!==null);
    return {vip,loyal,risk:patterns.filter(pattern=>pattern?.status==="late").length,eligible:patterns.length};
  },[rankingCustomers,returnCustomers]);
  const customerSegments = recurrence ?? { recurring:0, fresh:0, inactive:0, total:0, recurringPercent:0, freshPercent:0, inactivePercent:0 };
  useEffect(() => { setSegmentDetail(null); }, [activeTab, periodFilter, professionalFilter, usuario?.Id]);
  const segmentRows = [
    { key:"recurring" as const, label: pt ? "Recorrentes" : "Returning", count: customerSegments.recurring, color: "#22c55e" },
    { key:"fresh" as const, label: pt ? "Novos" : "New", count: customerSegments.fresh, color: "#3b82f6" },
    { key:"inactive" as const, label: pt ? "Não recorrentes" : "Non-returning", count: customerSegments.inactive, color: "#f59e0b" },
  ];
  const selectedSegment = segmentRows.find(row => row.key === segmentDetail);
  // Um agendamento pode envolver varios profissionais. Os totais de agendamentos
  // contam IDs unicos; os rankings contam uma participacao por profissional e ID.
  const team = new Map<number, { name: string; count: number; completed: number; appointments: Agendamento[] }>();
  const teamBookings = new Set<number>();
  const teamCompletedBookings = new Set<number>();
  const participationKeys = new Set<string>();
  for (const item of metricsHistory) {
    if (!Number.isInteger(item.Id) || item.Id <= 0) continue;
    const assigned = item.Profissionais?.length ? item.Profissionais : item.ProfissionalId ? [{ Id: item.ProfissionalId, Nome: item.ProfissionalNome }] : [];
    const completed = item.Status?.trim().toUpperCase() === "CONCLUIDO";
    for (const person of new Map(assigned.map(person => [person.Id, person])).values()) {
      if (!Number.isInteger(person.Id) || person.Id <= 0) continue;
      if (professionalFilter !== "TODOS" && String(person.Id) !== professionalFilter) continue;
      const key = `${item.Id}:${person.Id}`;
      if (participationKeys.has(key)) continue;
      participationKeys.add(key);
      teamBookings.add(item.Id);
      if (completed) teamCompletedBookings.add(item.Id);
      const row = team.get(person.Id) ?? { name: formatPersonName(person.Nome) || "#" + person.Id, count: 0, completed: 0, appointments: [] };
      row.count++; if (completed) row.completed++;
      row.appointments.push(item);
      team.set(person.Id, row);
    }
  }
  const selectedTeamMember = teamDetail ? team.get(teamDetail.id) : undefined;
  const selectedTeamAppointments = selectedTeamMember?.appointments.filter(item => !teamDetail?.completedOnly || item.Status?.trim().toUpperCase() === "CONCLUIDO").sort((a,b) => new Date(b.DataAgendamento).getTime() - new Date(a.DataAgendamento).getTime()) ?? [];
  useEffect(() => { setTeamDetail(null); }, [activeTab, periodFilter, professionalFilter, usuario?.Id]);
  const teamParticipationTotal = [...team.values()].reduce((sum, row) => sum + row.count, 0);
  const teamCompletedParticipationTotal = [...team.values()].reduce((sum, row) => sum + row.completed, 0);
  const occupied = metricsHistory.filter(item => ["AGENDADO", "CONCLUIDO"].includes(item.Status?.toUpperCase()));
  const knownDuration = occupied.filter(item => Number(item.DuracaoMinutos) > 0);
  const bookedMinutes = knownDuration.reduce((sum, item) => sum + Number(item.DuracaoMinutos), 0);
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ name: String(hour).padStart(2, "0") + ":00", count: occupied.filter(item => new Date(item.DataAgendamento).getHours() === hour).length })).filter(item => item.count > 0);
  const zeroMetricValues = new Set<string | number>([
    0,
    dashboardMoney(0),
    "0 h",
    new Intl.NumberFormat(pt?"pt-BR":"en-US",{style:"percent",minimumFractionDigits:1,maximumFractionDigits:1}).format(0),
    new Intl.NumberFormat(pt?"pt-BR":"en-US",{maximumFractionDigits:0,style:"unit",unit:"day",unitDisplay:"long"}).format(0),
  ]);
  const zeroAsDash = activeTab === "finance" || activeTab === "customers" || activeTab === "occupancy" || activeTab === "overview";
  const metric = (label: string, value: string | number, icon = <FaChartLine />, detail?: ReactNode) => <div className={styles.dashboardMetric} key={label}><span className={styles.dashboardIcon}>{icon}</span><div><span>{label}</span><strong>{zeroAsDash && zeroMetricValues.has(value) ? "—" : value}</strong>{detail}</div></div>;
  const ranking = (title: string, rows: { name: string; count: number; display?: string; onSelect?: () => void }[], icon:ReactNode = <FaChartLine aria-hidden="true" />) => <section className={styles.dashboardPanel}><h2>{icon}{title}</h2><div className={styles.popularList}>{rows.map((row, index) => {
    const content = <><span title={row.name}>{row.name}</span><div className={styles.popularTrack}><span style={{ width: (100 * row.count / Math.max(1, ...rows.map(r => r.count))) + "%" }} /></div><strong>{row.display ?? row.count}</strong></>;
    return row.onSelect ? <button type="button" key={index} className={styles.popularRow} style={{width:"100%",background:"transparent",borderTop:0,borderLeft:0,borderRight:0,color:"inherit",fontFamily:"inherit",textAlign:"left",padding:"0",cursor:"pointer",boxSizing:"border-box"}} aria-label={(pt ? "Ver agendamentos de " : "View appointments for ") + row.name} onClick={row.onSelect}>{content}</button> : <div className={styles.popularRow} key={index}>{content}</div>;
  })}{!rows.length && <p className={styles.dashboardEmpty}>{pt ? "Sem dados no período." : "No data for this period."}</p>}</div></section>;

  if (!permitido) return <main className={styles.container}>{t("analytics.notAllowed")}</main>;
  if (carregando) return <LoadingState label={t("analytics.loading")} variant="metrics" />;
  return <main className={styles.container} style={cssVars}>
    <nav aria-label={pt ? "Categorias de métricas" : "Metric categories"} style={{display:"flex",gap:8,overflowX:"auto",paddingBottom:5,marginBottom:16}}>
      {tabs.map(tab => <button key={tab.id} type="button" aria-pressed={activeTab === tab.id} onClick={() => { navigate(`${metricsBase}/${tabPaths[tab.id]}`); }} style={{flex:"0 0 auto",whiteSpace:"nowrap",padding:"11px 18px",font:"inherit",fontWeight:activeTab === tab.id ? 700 : 500,cursor:"pointer",border:0,borderBottom:activeTab === tab.id ? "3px solid var(--analysis-primary)" : "3px solid transparent",borderRadius:"9px 9px 5px 5px",background:activeTab === tab.id ? "var(--theme-primary-soft)" : "transparent",color:activeTab === tab.id ? "var(--theme-primary-text)" : "var(--analysis-muted)"}}>{tab.label}</button>)}
    </nav>
    <header className={styles.dashboardFilters} aria-label="Filtros das métricas">
      <div className={styles.sharedPeriodFilters}><PeriodFilter filter={filter}/></div>
      <FilterDropdown className={styles.professionalField} label="Profissional" icon={<FaUsers/>} value={professionalFilter} options={[{value:"TODOS",label:"Todos os profissionais"}, ...profissionais.map(item=>({value:String(item.Id),label:formatPersonName(item.Nome)||item.Email}))]} onChange={setProfessionalFilter}/>
    </header>
    {activeTab === "finance" && <>
      <section className={`${styles.dashboardMetrics} ${styles.financeMetrics}`}>
        {metric(pt ? "Valor concluído" : "Completed value", dashboardMoney(recordedRevenue), <FaDollarSign />, comparison(recordedRevenue,previousRevenue))}
        {metric(pt ? "Ticket médio" : "Average ticket", dashboardMoney(averageTicket), <FaReceipt />, comparison(averageTicket,previousTicket))}
        {metric(pt ? "Valor recebido" : "Received value", dashboardMoney(receivedValue), <FaHandHoldingUsd />, <span>{pt?"Pagamentos confirmados":"Confirmed payments"}</span>)}
        {metric(pt ? "Valor a receber" : "Receivable value", dashboardMoney(pendingValue), <FaMoneyCheckAlt />, <span>{pendingBookings.length} {pt?"pagamentos pendentes":"pending payments"}</span>)}
        {metric(pt ? "Valor agendado" : "Scheduled value", dashboardMoney(scheduled.reduce((sum, item) => sum + amount(item), 0)), <FaCalendarAlt />, <span>{pt?"Agendamentos ativos":"Active appointments"}</span>)}
        {metric(pt ? "Valor cancelado" : "Cancelled value", dashboardMoney(cancelled.reduce((sum, item) => sum + amount(item), 0)), <FaRegCalendarTimes />, <span>{cancelled.length} {pt?"cancelamentos":"cancellations"}</span>)}
      </section>
      <div className={styles.dashboardCharts}>
      <section className={styles.dashboardPanel}>
        <h2><FaChartLine aria-hidden="true" style={{color:"#34d399",background:"rgba(16,185,129,.14)"}}/>{pt?"Projeção financeira":"Financial projection"}</h2>
        <div style={{display:"grid",gap:8}}>
          <span style={{fontSize:12,color:"var(--analysis-muted)"}}>{pt?"Previsão até o final do período":"Forecast through the end of the period"}</span>
          <strong style={{fontSize:"clamp(25px,4vw,36px)",color:"#34d399",overflowWrap:"anywhere"}}>{dashboardMoney(projectionTotal)}</strong>
          <div className={styles.popularTrack} style={{height:12,display:"flex",background:"rgba(16,185,129,.14)"}} role="img" aria-label={(pt?"Valor concluído: ":"Completed value: ")+dashboardMoney(recordedRevenue)+"; "+(pt?"Agendamentos futuros: ":"Future appointments: ")+dashboardMoney(projectionFuture)}>
            <span style={{width:projectionShare+"%",background:"#10b981",borderRadius:0}}/>
            <span style={{width:projectionTotal>0?(100-projectionShare)+"%":"0%",background:"#4fd1c5",borderRadius:0}}/>
          </div>
          {[{label:pt?"Valor concluído":"Completed value",value:recordedRevenue,color:"#10b981"},{label:pt?"Agendamentos futuros":"Future appointments",value:projectionFuture,color:"#4fd1c5"}].map(row=><div key={row.label} style={{display:"flex",alignItems:"center",gap:8,fontSize:12,minWidth:0}}><span aria-hidden="true" style={{width:9,height:9,borderRadius:"50%",background:row.color,flexShrink:0}}/><span style={{flex:1}}>{row.label}</span><strong>{dashboardMoney(row.value)}</strong></div>)}
          <p className={styles.note} style={{borderTop:"1px solid var(--analysis-border)",paddingTop:12,marginTop:6}}>{pt?"Estimativa baseada nos serviços concluídos e nos agendamentos futuros ativos do período selecionado. Sujeita a alterações e cancelamentos. Não representa pagamentos confirmados.":"Estimate based on completed services and active future appointments in the selected period. Subject to changes and cancellations. Does not represent confirmed payments."}</p>
        </div>
      </section>
        <FinancialGoal key={`nexoelo:financial-goal:v1:${usuario?.Papel}:${usuario?.Id}:${periodFilter}:${professionalFilter}`} legacyKey={`nexoelo:financial-goal:v1:${usuario?.Papel}:${usuario?.Id}:${periodFilter}:${professionalFilter}`} inicio={range.inicio} fim={range.fim} professionalId={professionalFilter==="TODOS"?0:Number(professionalFilter)} revenue={recordedRevenue} monthly={filter.modoPeriodo==="month"} pt={pt} valid={periodoValido&&!erro} money={dashboardMoney}/>
      </div>
      <div className={styles.dashboardCharts} ref={interactiveChartsRef}>
      <section className={styles.dashboardPanel}>
        <div className={styles.revenueTitle}><h2><FaChartBar aria-hidden="true" /> Valor concluído por semana</h2><strong>{dashboardMoney(recordedRevenue)}</strong></div>
        <div className={styles.weekChart} role="group" aria-label={`Valores dos agendamentos concluídos por semana: ${dashboardMoney(recordedRevenue)} no período`}>
          {weeklyRevenue.map((week,index) => {
            const selected = chartDetail?.kind === "week" && chartDetail.index === index;
            const range = week.range;
            return <div className={styles.weekBarColumn} key={week.label} style={{position:"relative"}} onPointerLeave={event => {if(event.pointerType === "mouse") setChartDetail(current => current?.kind === "week" ? null : current);}}>
              <button type="button" className={styles.weekBarTrack} aria-label={`${range}: ${dashboardMoney(week.value)}`} aria-pressed={selected} style={{padding:0,borderTop:0,borderLeft:0,borderRight:0,cursor:"pointer",touchAction:"pan-y"}} onPointerEnter={event => {if(event.pointerType === "mouse") setChartDetail({kind:"week",index});}} onFocus={() => setChartDetail({kind:"week",index})} onBlur={() => setChartDetail(current => current?.kind === "week" && current.index === index ? null : current)} onClick={() => setChartDetail({kind:"week",index})}><span className={styles.weekBar} style={{display:"block",height:`${Math.max(week.value>0?2:0,(week.value/maxWeeklyRevenue)*100)}%`}}/></button>
              <span>{week.label}</span>
              {selected && <div role="tooltip" style={{position:"absolute",top:0,left:index===0?"0":index===weeklyRevenue.length-1?"auto":"50%",right:index===weeklyRevenue.length-1?0:"auto",transform:index===0||index===weeklyRevenue.length-1?"none":"translateX(-50%)",padding:"8px 11px",border:"1px solid var(--analysis-border)",borderRadius:8,background:"var(--analysis-panel)",color:"var(--analysis-text)",boxShadow:"0 4px 16px #0005",fontSize:11,whiteSpace:"nowrap",pointerEvents:"none",zIndex:4}}><strong>{range}</strong><div>{pt ? "Valor concluído" : "Completed value"}: {dashboardMoney(week.value)}</div></div>}
            </div>;
          })}
        </div>
      </section>
        <PaymentStatusCard groups={paymentGroups} total={recordedRevenue} pt={pt} available={periodoValido&&!erro} money={dashboardMoney} amount={amount} resetKey={periodFilter+":"+professionalFilter}/>
      </div>
      <section className={styles.dashboardPanel}>
        <div className={styles.revenueTitle}><h2><FaDollarSign aria-hidden="true"/>{pt?"Valor concluído por serviço":"Completed value by service"}</h2><strong>{dashboardMoney(recordedRevenue)}</strong></div>
        <ServiceRanking rows={financialServices.slice(0,4)} total={recordedRevenue} pt={pt} financial/>
        {financialServices.length>0&&<button type="button" className={styles.serviceRankingMore} style={{color:"#10b981"}} onClick={()=>setShowFinancialServices(true)}>{pt?"Ver todos os serviços":"View all services"}<FaChevronRight aria-hidden="true"/></button>}
        {!financialServices.length&&<p className={styles.dashboardEmpty}>{pt?"Nenhum serviço concluído no período.":"No completed services in the period."}</p>}
        {showFinancialServices&&createPortal(<Modal open={true} title={pt?"Valor concluído por serviço":"Completed value by service"} onClose={()=>setShowFinancialServices(false)}><ServiceRanking rows={financialServices} total={recordedRevenue} pt={pt} financial/></Modal>,document.body)}
      </section>
    </>}
    {activeTab === "customers" && <>
      <section className={`${styles.dashboardMetrics} ${styles.customerMetrics}`}>
        {metric(pt ? "Clientes atendidos" : "Customers served", periodoValido&&!erro?distinctCustomers:"—", <FaUserCheck />, <span>{periodoValido&&!erro?concludedHistory.length:"—"} {pt?"atendimentos concluídos":"completed appointments"}</span>)}
        {metric(pt?"Novos clientes":"New customers",recurrence?.fresh??"—",<FaUserPlus/>,<span>{pt?"Primeiro atendimento":"First appointment"}</span>)}
        {metric(pt ? "Clientes recorrentes" : "Returning customers", recurrence?.recurring ?? "—", <FaSyncAlt />)}
        {metric(pt ? "Clientes inativos" : "Inactive customers", recurrence?.inactive ?? "—", <FaUserTimes />)}
        {metric(pt ? "Valor médio por cliente" : "Average value per customer", periodoValido&&!erro?dashboardMoney(distinctCustomers ? recordedRevenue / distinctCustomers : 0):"—", <FaWallet />)}
        {metric(pt ? "Retorno médio" : "Average return interval", recurrence?.averageReturnDays!=null ? new Intl.NumberFormat(pt?"pt-BR":"en-US",{maximumFractionDigits:0,style:"unit",unit:"day",unitDisplay:"long"}).format(Math.round(recurrence.averageReturnDays)) : "—", <FaClock />)}
        {metric(pt?"Clientes VIP":"VIP customers",periodoValido&&!erro?customerHighlights.vip:"—",<FaCrown/>,<span>{pt?"Maior valor acumulado":"Highest accumulated value"}</span>)}
        {metric(pt?"Clientes fiéis":"Loyal customers",periodoValido&&!erro?customerHighlights.loyal:"—",<FaHeart/>,<span>{pt?"Alta frequência de retorno":"High return frequency"}</span>)}
        {metric(pt?"Em risco de inatividade":"At risk of inactivity",!erro&&customerHighlights.eligible>0?customerHighlights.risk:"—",<FaExclamationTriangle/>,<span>{pt?"Retorno habitual atrasado":"Overdue habitual return"}</span>)}
      </section>
      <p className={`${styles.note} ${styles.customerMetricsNote}`}>{pt?"VIP: 20% dos clientes com maior valor concluído positivo (inclui empates). Fiéis: 3 ou mais datas de atendimento concluído no período. Risco: retorno acima do intervalo habitual, com histórico suficiente até hoje. Os grupos podem se sobrepor.":"VIP: top 20% by positive completed value (including ties). Loyal: at least 3 distinct completed visit dates in the period. Risk: beyond usual return interval, with sufficient history up to today. Groups may overlap."}</p>
      <div className={styles.customerLayout}>
      <StatusDonut title={pt?"Perfil dos clientes":"Customer profile"} icon={<FaChartPie aria-hidden="true"/>} rows={segmentRows.map((row,index)=>({...row,percent:[customerSegments.recurringPercent,customerSegments.freshPercent,customerSegments.inactivePercent][index]}))} total={customerSegments.total} centerLabel={pt?"Clientes":"Customers"} pt={pt} available={Boolean(recurrence)} busy={periodoValido&&!recurrence&&!recurrenceError} onSelect={recurrence?.clients?setSegmentDetail:undefined}/>
      {selectedSegment && recurrence?.clients && createPortal(<Modal open={true} title={selectedSegment.label} onClose={()=>setSegmentDetail(null)}>
        <p style={{color:"var(--theme-text-muted)"}}>{selectedSegment.count} {pt?"clientes":"customers"} · {rangeLabel}</p>
        <div style={{display:"grid",gap:10}}>
          {recurrence.clients[selectedSegment.key].map(client=><article key={client.clienteId} style={{border:"1px solid var(--theme-bottom)",borderRadius:10,padding:12,display:"grid",gap:5,overflowWrap:"anywhere"}}>
            <strong>{formatPersonName(client.nome) || "#"+client.clienteId}</strong>
            <span>{pt?"Atendimentos concluídos no período":"Completed appointments in period"}: {client.atendimentosPeriodo}</span>
            <span>{pt?"Atendimentos anteriores":"Previous appointments"}: {client.atendimentosAnteriores}</span>
            <span>{pt?"Último atendimento":"Last appointment"}: {formatarHorario(client.ultimoAtendimento)}</span>
          </article>)}
          {!recurrence.clients[selectedSegment.key].length && <p>{pt?"Nenhum cliente nesta categoria.":"No customers in this category."}</p>}
        </div>
      </Modal>,document.body)}
      <CustomerEvolutionCard points={customerEvolution} pt={pt} available={periodoValido&&!erro} resetKey={periodFilter+":"+professionalFilter}/>
      </div>
      <div className={styles.dashboardCharts}>{ranking(pt ? "Clientes por atendimentos" : "Customers by appointments", [...customers.values()].sort((a,b) => b.count-a.count), <FaUserCheck aria-hidden="true"/>)}{ranking(pt ? "Clientes por valor concluído" : "Customers by completed value", [...customers.values()].sort((a,b) => b.value-a.value).map(row => ({name:row.name,count:row.value,display:dashboardMoney(row.value)})), <FaHandHoldingUsd aria-hidden="true"/>)}</div>
      <CustomerReturnPanels customers={returnCustomers} professional={professionalFilter} pt={pt} available={!erro} money={dashboardMoney} formatDate={formatarHorario}/>
      <CustomerRankingCard customers={rankingCustomers} pt={pt} available={periodoValido&&!erro} money={dashboardMoney} formatDate={formatarHorario} resetKey={periodFilter+":"+professionalFilter}/>
    </>}
    {activeTab === "team" && <>
      <section className={styles.dashboardMetrics}>
        {metric(pt ? "Profissionais com agendamentos" : "Professionals with bookings", team.size, <FaUsers />)}
        {metric(pt ? "Agendamentos únicos da equipe" : "Unique team bookings", teamBookings.size, <FaCalendarAlt />)}
        {metric(pt ? "Agendamentos únicos concluídos" : "Unique completed bookings", teamCompletedBookings.size, <FaCalendarCheck />)}
      </section>
      <div className={styles.dashboardCharts}>
        {ranking(pt ? "Participações por profissional" : "Bookings per professional", [...team.entries()].sort((a,b) => b[1].count-a[1].count).map(([id,row]) => ({name:row.name,count:row.count,onSelect:()=>setTeamDetail({id,completedOnly:false})})), <FaUsers aria-hidden="true"/>)}
        {ranking(pt ? "Participações em agendamentos concluídos" : "Completed bookings per professional", [...team.entries()].sort((a,b) => b[1].completed-a[1].completed).map(([id,row]) => ({name:row.name,count:row.completed,onSelect:()=>setTeamDetail({id,completedOnly:true})})), <FaCalendarCheck aria-hidden="true"/>)}
      </div>
      {teamDetail && selectedTeamMember && createPortal(
        <Modal open={true} title={selectedTeamMember.name} onClose={() => setTeamDetail(null)}>
          <p style={{color:"var(--theme-text-muted)"}}>{teamDetail.completedOnly ? (pt ? "Agendamentos concluídos" : "Completed appointments") : (pt ? "Todos os agendamentos" : "All appointments")} · {rangeLabel} · {selectedTeamAppointments.length}</p>
          <div style={{display:"grid",gap:10}}>
            {selectedTeamAppointments.map(item => {
              const services = item.ServicosDetalhados?.filter(service => service.ProfissionalId === teamDetail.id).map(service => service.Nome).filter(Boolean);
              const status = item.Status?.trim().toUpperCase();
              const color = status === "CONCLUIDO" ? "var(--theme-success,#22c55e)" : status === "CANCELADO" ? "var(--theme-error,#ef4444)" : "var(--theme-primary,#3b82f6)";
              return <article key={item.Id} style={{border:"1px solid var(--theme-bottom)",borderRadius:10,padding:12,display:"grid",gap:5,minWidth:0,overflowWrap:"anywhere"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"start",gap:8,flexWrap:"wrap"}}><strong>{formatPersonName(item.ClienteNome) || "Cliente #" + item.ClienteId}</strong><strong style={{color}}>{nomeStatus(item.Status)}</strong></div>
                <span>{formatarHorario(item.DataAgendamento)}</span>
                <span style={{color:"var(--theme-text-muted)"}}>{services?.length ? services.join(" + ") : item.ServicoNome}</span>
              </article>;
            })}
            {!selectedTeamAppointments.length && <p>{pt ? "Nenhum agendamento neste período." : "No appointments in this period."}</p>}
          </div>
        </Modal>, document.body)}
      <p className={styles.note}>{pt ? `Participações: ${teamParticipationTotal} no total, ${teamCompletedParticipationTotal} em agendamentos concluídos. Um agendamento com mais de um profissional é contado uma vez nos indicadores e uma vez para cada profissional no ranking.` : `Participations: ${teamParticipationTotal} total, ${teamCompletedParticipationTotal} in completed bookings. A booking with multiple professionals counts once in the indicators and once per professional in the rankings.`}</p>
    </>}
    {activeTab === "occupancy" && <>
      <section className={styles.dashboardMetrics}>{metric(pt ? "Agendados e concluídos" : "Scheduled and completed", occupied.length, <FaCalendarCheck />)}{metric(pt ? "Horas reservadas conhecidas" : "Known booked hours", (bookedMinutes/60).toLocaleString(pt ? "pt-BR" : "en-US",{maximumFractionDigits:2})+" h", <FaClock />)}{metric(pt ? "Dias com reservas" : "Days with bookings", new Set(occupied.map(item => new Date(item.DataAgendamento).getDate())).size, <FaCalendarWeek />)}{metric(pt ? "Cancelamentos" : "Cancellations", cancelled.length, <FaRegCalendarTimes />)}</section>
      <div className={styles.dashboardCharts}>{ranking(pt ? "Reservas por horário de início" : "Bookings by start hour", hourly, <FaClock aria-hidden="true"/>)}{ranking(pt ? "Reservas por dia" : "Bookings by day", dailyCounts.map(day => ({name:day.date.slice(5).split("-").reverse().join("/"),count:occupied.filter(item => dataLocal(new Date(item.DataAgendamento)) === day.date).length})).filter(day => day.count > 0), <FaCalendarWeek aria-hidden="true"/>)}</div>
      <p className={styles.note}>{pt ? "Horas calculadas apenas para reservas com duração informada. A taxa de ocupação exige a capacidade disponível da agenda." : "Hours include bookings with known duration only. Occupancy rate requires available calendar capacity."} ({knownDuration.length}/{occupied.length})</p>
    </>}
    {activeTab === "overview" && <>
    <section className={`${styles.dashboardMetrics} ${styles.overviewMetrics}`} aria-label="Indicadores do período">
      {metric("Agendamentos", metricsHistory.length, <FaCalendarAlt />)}
      {metric("Valor concluído", dashboardMoney(recordedRevenue), <FaDollarSign />)}
      {metric("Clientes atendidos", distinctCustomers, <FaUserCheck />)}
      {metric("Ticket médio", dashboardMoney(averageTicket), <FaReceipt />)}
       {metric(pt ? "Taxa de conclusão" : "Completion rate", new Intl.NumberFormat(pt ? "pt-BR" : "en-US",{style:"percent",minimumFractionDigits:1,maximumFractionDigits:1}).format(metricsHistory.length ? concludedHistory.length / metricsHistory.length : 0), <FaCheckCircle />)}
       {metric(pt ? "Taxa de cancelamento" : "Cancellation rate", new Intl.NumberFormat(pt ? "pt-BR" : "en-US",{style:"percent",minimumFractionDigits:1,maximumFractionDigits:1}).format(metricsHistory.length ? cancelled.length / metricsHistory.length : 0), <FaRegCalendarTimes />)}
    </section>
    <div className={styles.dashboardCharts}>
    <StatusDonut<"scheduled"|"completed"|"cancelled"> flush title={pt?"Status dos agendamentos":"Appointment status"} icon={<FaChartPie aria-hidden="true"/>} rows={[{key:"scheduled",label:pt?"Agendados":"Scheduled",count:metricsHistory.filter(item=>item.Status?.toUpperCase()==="AGENDADO").length,color:"#3b82f6"},{key:"completed",label:pt?"Concluídos":"Completed",count:concludedHistory.length,color:"#22c55e"},{key:"cancelled",label:pt?"Cancelados":"Cancelled",count:cancelled.length,color:"#fb7185"}]} total={occupied.length+cancelled.length} centerLabel={pt?"Agendamentos":"Appointments"} pt={pt} onSelect={key=>{if((key==="scheduled"?scheduled:key==="completed"?concludedHistory:cancelled).length)setAppointmentStatusDetail(key);}}/>
    {appointmentStatusDetail&&statusItems.length>0&&createPortal(<StatusAppointmentsDetail items={statusItems} title={appointmentStatusDetail==="scheduled"?(pt?"Agendados":"Scheduled"):appointmentStatusDetail==="completed"?(pt?"Concluídos":"Completed"):(pt?"Cancelados":"Cancelled")} pt={pt} onClose={()=>setAppointmentStatusDetail(null)}/>,document.body)}

      <section className={styles.dashboardPanel}>
        <h2><FaCalendarAlt aria-hidden="true" /> Agendamentos no período</h2>
        <MetricsLineChart label={pt?"Agendamentos no período":"Appointments in period"} points={dailyCounts.map(day => ({ label: day.date.slice(5).split("-").reverse().join("/"), title: day.date.split("-").reverse().join("/"), value:day.count, details:[(pt?"Agendamentos":"Appointments")+": "+day.count,(pt?"Valor concluído":"Completed value")+": "+dashboardMoney(day.revenue)] }))} resetKey={periodFilter+":"+professionalFilter}/>
      </section>

    </div>
    <section className={styles.dashboardPanel} style={{marginBottom:18}} aria-label="Nexo Insights">
      <h2><FaStar aria-hidden="true" style={{color:"#2dd4bf"}}/> Nexo Insights</h2>
      <p style={{color:"var(--analysis-muted)",fontSize:12,margin:"-2px 0 14px"}}>{pt?"Entenda melhor o seu negócio.":"Understand your business better."}</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%, 260px),1fr))",gap:12}}>
        {insights.map(insight=><article key={insight.id} style={{display:"flex",flexDirection:"column",minWidth:0,border:"1px solid var(--analysis-border)",borderRadius:12,padding:14,background:"var(--analysis-panel)"}}>
          <div style={{display:"flex",alignItems:"center",gap:9,fontWeight:600,fontSize:13}}><span aria-hidden="true" style={{color:insight.color,display:"inline-flex",flexShrink:0}}>{insight.icon}</span>{insight.title}</div>
          <p style={{fontSize:12,lineHeight:1.55,color:"var(--analysis-muted)",margin:"9px 0 14px",flex:1}}>{insight.description}</p>
          <button type="button" onClick={insight.onClick} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,border:0,borderTop:"1px solid var(--analysis-border)",padding:"11px 0 0",background:"transparent",color:"var(--theme-primary-text,#60a5fa)",font:"inherit",fontSize:12,textAlign:"left",cursor:"pointer"}}>{insight.action}<FaChevronRight aria-hidden="true"/></button>
        </article>)}
        {!insights.length && <p className={styles.dashboardEmpty}>{pt?"Ainda não há dados suficientes para gerar insights neste período.":"There is not enough data to generate insights for this period."}</p>}
      </div>
    </section>
    {insightDetail && createPortal(<Modal open={true} title={pt?"Agendamentos cancelados":"Cancelled appointments"} onClose={()=>setInsightDetail(false)}>
      <p>{insightCancelled.length} {pt?"agendamentos":"appointments"} · {dashboardMoney(insightCancelledValue)} · {rangeLabel}</p>
      <div style={{display:"grid",gap:10}}>{[...insightCancelled].sort((a,b)=>new Date(b.DataAgendamento).getTime()-new Date(a.DataAgendamento).getTime()).map(item=><article key={item.Id} style={{border:"1px solid var(--theme-bottom)",borderRadius:10,padding:12,display:"grid",gap:5,overflowWrap:"anywhere"}}><strong>{formatPersonName(item.ClienteNome)||"#"+item.ClienteId}</strong><span>{formatarHorario(item.DataAgendamento)}</span><span>{item.ServicoNome}</span><strong style={{color:"var(--theme-error,#ef4444)"}}>{dashboardMoney(amount(item))}</strong>{item.MotivoCancelamento&&<small>{pt?"Motivo":"Reason"}: {item.MotivoCancelamento}</small>}</article>)}</div>
    </Modal>,document.body)}
    <div className={styles.dashboardBottom}>
      <section className={styles.dashboardPanel}>
        <h2><FaLayerGroup aria-hidden="true"/> Serviços mais procurados</h2>
        <div className={styles.popularList}>
          <ServiceRanking rows={topServices.slice(0,4)} total={topServices.reduce((sum,item)=>sum+item.count,0)} pt={pt}/>
          {topServices.length>0&&<button type="button" className={styles.serviceRankingMore} onClick={()=>setShowAllServices(true)}>{pt?"Ver todos os serviços":"View all services"}<FaChevronRight aria-hidden="true"/></button>}
          {showAllServices&&createPortal(<Modal open={true} title={pt?"Serviços mais procurados":"Most requested services"} onClose={()=>setShowAllServices(false)}><ServiceRanking rows={topServices} total={topServices.reduce((sum,item)=>sum+item.count,0)} pt={pt}/></Modal>,document.body)}
          {!topServices.length && <p className={styles.dashboardEmpty}>Nenhum serviço concluído no período.</p>}
        </div>
      </section>
      <FixedScrollableMetricPanel title={pt?"Últimos agendamentos":"Latest appointments"} compact>
        <div className={styles.latestTitle}><h2><FaCalendarAlt aria-hidden="true"/> Últimos agendamentos</h2></div>
        <div className={styles.latestList}>
          <LatestAppointmentCards items={latestBookings.map(item=>({id:item.Id,name:formatPersonName(item.ClienteNome)||`Cliente #${item.ClienteId}`,date:new Intl.DateTimeFormat(pt?"pt-BR":"en-GB",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(item.DataAgendamento)).replace(","," ·"),service:item.ServicoNome,value:dashboardMoney(Number(item.ValorServico??item.Valor??0)||0),status:nomeStatus(item.Status),statusKey:item.Status?.toUpperCase()??""}))} pt={pt} resetKey={periodFilter+":"+professionalFilter}/>
          {!latestBookings.length && <p className={styles.dashboardEmpty}>Nenhum agendamento no período.</p>}
        </div>
      </FixedScrollableMetricPanel>
    </div>
    </>}
  </main>;
}
