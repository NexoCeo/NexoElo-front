import {useEffect,useRef,useState} from "react";
import {loadConnectAndInitialize} from "@stripe/connect-js/pure";
import {criarSessaoStripeConnect} from "@/services/pagamentos-agendamento-service";
export type StripeComponent = "account-onboarding"|"account-management"|"notification-banner"|"balances"|"payouts"|"payments";
export type ConnectInstance=ReturnType<typeof loadConnectAndInitialize>;
export async function inicializarStripeConnect():Promise<ConnectInstance>{
  const session=await criarSessaoStripeConnect();
  let first:string|null=session.clientSecret;
  return loadConnectAndInitialize({publishableKey:session.publishableKey,fetchClientSecret:async()=>{
    if(first){const secret=first;first=null;return secret;}
    return (await criarSessaoStripeConnect()).clientSecret;
  },locale:"pt-BR",appearance:{overlays:"dialog",variables:{colorPrimary:"#2563eb"}}});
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
