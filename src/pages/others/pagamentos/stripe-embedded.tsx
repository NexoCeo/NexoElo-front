import {useEffect,useRef,useState} from "react";
import {loadConnectAndInitialize} from "@stripe/connect-js/pure";
import {criarSessaoStripeConnect} from "@/services/pagamentos-agendamento-service";
import {AUTH_SESSION_CHANGED, AUTH_SESSION_INVALIDATED, getAuthSessionGeneration} from "@/services/auth-token";
export type StripeComponent = "account-onboarding"|"account-management"|"notification-banner"|"balances"|"payouts"|"payments";
export type ConnectInstance=ReturnType<typeof loadConnectAndInitialize>;
export function aparenciaStripe(dark:boolean){return {colorPrimary:"#2563eb",colorBackground:dark?"#111827":"#ffffff",colorText:dark?"#f7f8fa":"#111827",colorSecondaryText:dark?"#a7b0be":"#4b5563",colorBorder:dark?"#3b4a60":"#cbd5e1",actionPrimaryColorText:dark?"#93b4ff":"#1d4ed8",buttonPrimaryColorText:"#ffffff",colorDanger:dark?"#fca5a5":"#b91c1c",borderRadius:"8px",fontSizeBase:"14px"};}
// A sessão pertence ao login, não ao ciclo de vida de um card React.
let atual: {usuarioId:number; conta:string; geracao:number; promise:Promise<ConnectInstance>}|null=null;
function encerrarSessao(){
  const anterior=atual;atual=null;
  if(anterior)void anterior.promise.then(instance=>instance.logout()).catch(()=>{});
}
if(typeof window!=="undefined"){
  window.addEventListener(AUTH_SESSION_CHANGED,encerrarSessao);
  window.addEventListener(AUTH_SESSION_INVALIDATED,encerrarSessao);
}
export function inicializarStripeConnect(usuarioId:number,conta:string):Promise<ConnectInstance>{
  const geracao=getAuthSessionGeneration();
  if(atual?.usuarioId===usuarioId&&atual.conta===conta&&atual.geracao===geracao)return atual.promise;
  if(atual)encerrarSessao();
  const promise=(async()=>{
    const session=await criarSessaoStripeConnect();
    if(geracao!==getAuthSessionGeneration())throw new Error("Sessão de usuário alterada.");
    let first:string|null=session.clientSecret;
    return loadConnectAndInitialize({publishableKey:session.publishableKey,fetchClientSecret:async()=>{
      if(geracao!==getAuthSessionGeneration())throw new Error("Sessão de usuário alterada.");
      if(first){const secret=first;first=null;return secret;}
      const dados=await criarSessaoStripeConnect();
      if(geracao!==getAuthSessionGeneration())throw new Error("Sessão de usuário alterada.");
      return dados.clientSecret;
    },locale:"pt-BR",appearance:{overlays:"dialog",variables:aparenciaStripe(document.body.classList.contains("dark"))}});
  })();
  atual={usuarioId,conta,geracao,promise};
  void promise.catch(()=>{if(atual?.promise===promise)atual=null;});
  return promise;
}
export function StripeEmbedded({instance,name,onExit}:{instance:ConnectInstance;name:StripeComponent;onExit?:()=>void}){
  const host=useRef<HTMLDivElement>(null);
  const exit=useRef(onExit);exit.current=onExit;
  const [error,setError]=useState<string|null>(null);
  const [carregando,setCarregando]=useState(true);
  useEffect(()=>{
    const target=host.current;if(!target)return;
    setError(null);setCarregando(true);
    const falha=(evento:{error:{type:string}})=>{
      const tipo=evento.error.type;
      setError(tipo);setCarregando(false);
      console.warn("[Stripe Connect] Falha do componente:",name,tipo);
    };
    try{
      if(name==="account-onboarding"){
        const el=instance.create("account-onboarding");
        el.setCollectionOptions({fields:"currently_due",futureRequirements:"omit"});
        el.setOnExit(()=>exit.current?.());
        el.setOnLoadError(falha);
        el.setOnLoaderStart(()=>setCarregando(false));
        target.appendChild(el);return()=>{el.remove();};
      }
      const el=instance.create(name);
      el.setOnLoadError(falha);
        el.setOnLoaderStart(()=>setCarregando(false));
      target.appendChild(el);return()=>{el.remove();};
    }catch{setError("render_error");setCarregando(false);}
  },[instance,name]);
  return <div style={{minWidth:0}}>{carregando&&<p role="status">Carregando formulário seguro...</p>}{error&&<p role="alert">{error==="authentication_error"?"A autenticação da Stripe não foi concluída. Permita pop-ups para o NexoElo e tente novamente.":"Não foi possível carregar a interface Stripe. Tente abrir o formulário novamente."}</p>}<div ref={host}/></div>;
}
