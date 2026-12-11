import {useEffect,useRef,useState} from "react";
import {loadConnectAndInitialize} from "@stripe/connect-js/pure";
import {criarSessaoStripeConnect} from "@/services/pagamentos-agendamento-service";
export type StripeComponent = "account-onboarding"|"account-management"|"notification-banner"|"balances"|"payouts"|"payments";
export type ConnectInstance=ReturnType<typeof loadConnectAndInitialize>;
export function aparenciaStripe(dark:boolean){return {colorPrimary:"#2563eb",colorBackground:dark?"#111827":"#ffffff",colorText:dark?"#f7f8fa":"#111827",colorSecondaryText:dark?"#a7b0be":"#4b5563",colorBorder:dark?"#3b4a60":"#cbd5e1",actionPrimaryColorText:dark?"#93b4ff":"#1d4ed8",buttonPrimaryColorText:"#ffffff",colorDanger:dark?"#fca5a5":"#b91c1c",borderRadius:"8px",fontSizeBase:"14px"};}
export async function inicializarStripeConnect():Promise<ConnectInstance>{
  const session=await criarSessaoStripeConnect();
  let first:string|null=session.clientSecret;
  return loadConnectAndInitialize({publishableKey:session.publishableKey,fetchClientSecret:async()=>{
    if(first){const secret=first;first=null;return secret;}
    return (await criarSessaoStripeConnect()).clientSecret;
  },locale:"pt-BR",appearance:{overlays:"dialog",variables:aparenciaStripe(document.body.classList.contains("dark"))}});
}
export function StripeEmbedded({instance,name,onExit}:{instance:ConnectInstance;name:StripeComponent;onExit?:()=>void}){
  const host=useRef<HTMLDivElement>(null);
  const exit=useRef(onExit);exit.current=onExit;
  const [error,setError]=useState(false);
  useEffect(()=>{
    const target=host.current;if(!target)return;
    setError(false);
    try{
      if(name==="account-onboarding"){
        const el=instance.create("account-onboarding");
        el.setCollectionOptions({fields:"currently_due",futureRequirements:"omit"});
        el.setOnExit(()=>exit.current?.());
        el.setOnLoadError(()=>setError(true));
        target.appendChild(el);return()=>{el.remove();};
      }
      const el=instance.create(name);
      el.setOnLoadError(()=>setError(true));
      target.appendChild(el);return()=>{el.remove();};
    }catch{setError(true);}
  },[instance,name]);
  return <div style={{minWidth:0}}>{error&&<p role="alert">Não foi possível exibir o componente Stripe. Atualize a situação ou tente novamente.</p>}<div ref={host}/></div>;
}
