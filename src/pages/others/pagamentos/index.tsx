import { useEffect, useRef, useState } from "react";
import { useNotification } from "@/context/NotificationContext";
import { useUser } from "@/context/UserContext";
import { conectarContaRecebedora, consultarMinhaConfiguracaoPagamento, salvarModalidadePagamento,
  type ConfiguracaoPagamento, type ModalidadePagamento } from "@/services/pagamentos-agendamento-service";
import ConfigBlock, { ConfigBlocksSkeleton } from "@/components/config-block";
import { FaWallet, FaCreditCard, FaExchangeAlt, FaIdCard } from "react-icons/fa";
import { inicializarStripeConnect, StripeEmbedded, type ConnectInstance } from "./stripe-embedded";
import styles from "./style.module.css";

const MODALIDADES: { value: ModalidadePagamento; title: string; description: string }[] = [
  { value: "PRESENCIAL", title: "Pagamento presencial", description: "O cliente paga no estabelecimento após o atendimento." },
  { value: "ONLINE", title: "Pagamento online", description: "O cliente paga antecipadamente pela Stripe." },
  { value: "AMBOS", title: "Ambos", description: "O cliente escolhe entre pagar online ou no estabelecimento." },
];
type Bloco="cadastro"|"modalidade"|"conta"|"repasses";
export default function ConfiguracaoPagamentos(){
  const {showNotification}=useNotification();
  const {usuario}=useUser();
  const documento=(usuario?.CpfCnpj??usuario?.Cnpj??"").replace(/[^a-z0-9]/gi,"");
  const tipoPerfil=documento.length===14?"PJ":documento.length===11?"PF":null;
  const [config,setConfig]=useState<ConfiguracaoPagamento|null>(null);
  const [modo,setModo]=useState<ModalidadePagamento>("PRESENCIAL");
  const [loading,setLoading]=useState(true);
  const [erroConfig,setErroConfig]=useState<string|null>(null);
  const [reload,setReload]=useState(0);
  const [busy,setBusy]=useState(false);
  const [expanded,setExpanded]=useState<Bloco|null>(null);
  const [tipoPessoa,setTipoPessoa]=useState<"PF"|"PJ">(()=>tipoPerfil??(usuario?.Papel==="EMPRESA"?"PJ":"PF"));
  const [autorizou,setAutorizou]=useState(false);
  const [instance,setInstance]=useState<ConnectInstance|null>(null);
  const [embedErro,setEmbedErro]=useState(false);
  const [retry,setRetry]=useState(0);
  const instanceRef=useRef<ConnectInstance|null>(null);
  const mensagem=(e:unknown)=>(e as {response?:{data?:{erro?:string}}})?.response?.data?.erro||"Não foi possível concluir a operação. Tente novamente.";
  const toggle=(key:Bloco)=>setExpanded(v=>v===key?null:key);
  async function atualizar(){
    const data=await consultarMinhaConfiguracaoPagamento();
    setConfig(data);setModo(data.Modalidade);return data;
  }
  useEffect(()=>{
    let active=true;
    setLoading(true);setErroConfig(null);
    void consultarMinhaConfiguracaoPagamento().then(data=>{if(active){setConfig(data);setModo(data.Modalidade);}}).catch(e=>{if(active){setConfig(null);setErroConfig(mensagem(e));}}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[reload]);
  useEffect(()=>{
    if(!config?.ContaStripe)return;
    let active=true;
    setEmbedErro(false);
    void inicializarStripeConnect().then(value=>{if(active){instanceRef.current=value;setInstance(value);}else void value.logout().catch(()=>{});}).catch(()=>{if(active)setEmbedErro(true);});
    return()=>{active=false;const atual=instanceRef.current;instanceRef.current=null;if(atual)void atual.logout().catch(()=>{});setInstance(null);};
  },[config?.ContaStripe,retry]);
  useEffect(()=>{
    if(!config?.ContaStripe)return;
    let active=true;
    const verificar=async()=>{try{const data=await consultarMinhaConfiguracaoPagamento();if(active)setConfig(data);}catch{/* mantém estado anterior */}};
    const timer=window.setInterval(()=>void verificar(),30000);
    window.addEventListener("focus",verificar);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",verificar);};
  },[config?.ContaStripe]);
  async function conectar(){
    if(busy||!autorizou)return;setBusy(true);
    try{await conectarContaRecebedora(tipoPerfil??tipoPessoa);await atualizar();setExpanded("cadastro");}
    catch(e){showNotification({type:"error",title:"Cadastro Stripe",message:mensagem(e)});}
    finally{setBusy(false);}
  }
  async function salvar(){
    if(!config||busy||modo===config.Modalidade)return;setBusy(true);
    try{const data=await salvarModalidadePagamento(modo);setConfig(data);setModo(data.Modalidade);setExpanded(null);
      showNotification({type:"success",title:"Pagamento configurado",message:"As opções foram atualizadas."});}
    catch(e){showNotification({type:"error",title:"Pagamento",message:mensagem(e)});}
    finally{setBusy(false);}
  }
  const embedded=(name:Parameters<typeof StripeEmbedded>[0]["name"])=>instance?<StripeEmbedded instance={instance} name={name} onExit={()=>void atualizar().catch(()=>{})}/>:embedErro?<div><p>Os componentes da Stripe não estão disponíveis neste momento.</p><button type="button" className={styles.secondary} onClick={()=>setRetry(v=>v+1)}>Tentar novamente</button></div>:<p>Carregando interface da Stripe...</p>;
  return <main className={styles.page}>
    {loading?<ConfigBlocksSkeleton count={4} label="Carregando pagamentos"/>:erroConfig?<section className={styles.panel} role="alert"><strong>Não foi possível carregar os pagamentos</strong><p>{erroConfig}</p><button type="button" className={styles.secondary} onClick={()=>setReload(v=>v+1)}>Tentar novamente</button></section>:<>
      <ConfigBlock title="Recebimentos pela Stripe" icon={<FaIdCard aria-hidden="true"/>} open={expanded==="cadastro"} onToggle={()=>toggle("cadastro")} disabled={busy} bodyClassName={styles.panel}>
        <p>Os pagamentos dos atendimentos serão processados na sua conta Stripe e repassados à sua conta bancária. Eles não fazem parte da assinatura do NexoElo.</p>
        <p className={styles.state}>{config?.ContaConectada?"Conta recebedora habilitada":config?.ContaStripe?"Cadastro pendente de aprovação":"Nenhuma conta recebedora cadastrada"}</p>
        {!config?.ContaStripe&&config&&<div className={styles.options}>
          <p>Utilizaremos os dados já cadastrados no seu perfil e verificaremos se existe uma conta Stripe anteriormente vinculada. Complete somente o que a Stripe solicitar.</p>
          <p><strong>{usuario?.NomeFantasia||usuario?.Nome}</strong> · {usuario?.Email}</p>
          {tipoPerfil?<p>Cadastro como {tipoPerfil==="PF"?"pessoa física":"pessoa jurídica"} · documento terminado em {documento.slice(-4)}.</p>:<>
          <label className={styles.option}><input type="radio" name="tipoPessoa" checked={tipoPessoa==="PF"} onChange={()=>setTipoPessoa("PF")} disabled={busy}/><span><strong>Pessoa física</strong><small>Recebimentos vinculados ao CPF.</small></span></label>
          <label className={styles.option}><input type="radio" name="tipoPessoa" checked={tipoPessoa==="PJ"} onChange={()=>setTipoPessoa("PJ")} disabled={busy}/><span><strong>Pessoa jurídica (incluindo MEI)</strong><small>Recebimentos vinculados ao CNPJ.</small></span></label>
          </>}
          <label className={styles.option}><input type="checkbox" checked={autorizou} onChange={e=>setAutorizou(e.target.checked)} disabled={busy}/><span>Autorizo o envio dos dados do meu perfil à Stripe para configurar recebimentos.</span></label>
          <button type="button" className={styles.primary} disabled={busy||!autorizou} onClick={()=>void conectar()}>{busy?"Criando conta...":"Configurar recebimentos"}</button>
        </div>}
        {config?.ContaStripe&&expanded==="cadastro"&&<>
          {embedded("notification-banner")}
          {config.ContaConectada?embedded("account-management"):embedded("account-onboarding")}
          <button type="button" className={styles.secondary} disabled={busy} onClick={()=>void atualizar().catch(e=>showNotification({type:"error",title:"Situação Stripe",message:mensagem(e)}))}>Atualizar situação cadastral</button>
        </>}
      </ConfigBlock>
      <ConfigBlock title="Quais pagamentos deseja aceitar?" icon={<FaCreditCard aria-hidden="true"/>} open={expanded==="modalidade"} onToggle={()=>toggle("modalidade")} disabled={busy} bodyClassName={styles.panel}>
        <p>O cliente final verá o valor do agendamento, a tarifa de processamento estimada da Stripe e o total. Pix e cartão só serão oferecidos se estiverem habilitados na sua conta.</p>
        {config?.ContaConectada&&<p>Cartão: {config.CartaoDisponivel?"habilitado":"indisponível"} · Pix: {config.PixDisponivel?"habilitado":"indisponível"}</p>}
        <div className={styles.options}>{MODALIDADES.map(item=><label key={item.value} className={styles.option}>
          <input type="radio" name="modalidade" value={item.value} checked={modo===item.value} onChange={()=>setModo(item.value)} disabled={busy||!config||(item.value!=="PRESENCIAL"&&!config.ContaConectada)}/>
          <span><strong>{item.title}</strong><small>{item.description}</small></span>
        </label>)}</div>
        <button type="button" className={styles.primary} disabled={busy||!config||modo===config.Modalidade} onClick={()=>void salvar()}>{busy?"Salvando...":"Salvar configuração"}</button>
      </ConfigBlock>
      <ConfigBlock title="Saldo e recebimentos" icon={<FaWallet aria-hidden="true"/>} open={expanded==="conta"} onToggle={()=>toggle("conta")} disabled={busy} bodyClassName={styles.panel}>
        {config?.ContaStripe&&expanded==="conta"? <>{embedded("balances")}{embedded("payments")}</>:<p>Configure sua conta recebedora primeiro.</p>}
      </ConfigBlock>
      <ConfigBlock title="Repasses bancários" icon={<FaExchangeAlt aria-hidden="true"/>} open={expanded==="repasses"} onToggle={()=>toggle("repasses")} disabled={busy} bodyClassName={styles.panel}>
        <p>A Stripe realiza os repasses conforme a disponibilidade de saldo e a programação da conta conectada. Confira o banco cadastrado e os repasses.</p>
        {config?.ContaStripe&&expanded==="repasses"?embedded("payouts"):<p>Configure sua conta recebedora primeiro.</p>}
      </ConfigBlock>
    </>}
  </main>;
}
