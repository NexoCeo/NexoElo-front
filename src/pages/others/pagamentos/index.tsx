import { useEffect, useState } from "react";
import { useNotification } from "@/context/NotificationContext";
import { useUser } from "@/context/UserContext";
import { useTheme } from "@/context/ThemeContext";
import { conectarContaRecebedora, consultarMinhaConfiguracaoPagamento, salvarModalidadePagamento, continuarCadastroSeguroStripe, habilitarPixStripe,
  type ConfiguracaoPagamento, type ModalidadePagamento } from "@/services/pagamentos-agendamento-service";
import ConfigBlock, { ConfigBlocksSkeleton } from "@/components/config-block";
import { FaWallet, FaCreditCard, FaExchangeAlt, FaIdCard, FaCheckCircle, FaExclamationCircle, FaClock, FaSyncAlt } from "react-icons/fa";
import { inicializarStripeConnect, StripeEmbedded, aparenciaStripe, type ConnectInstance } from "./stripe-embedded";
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
  const {themeName}=useTheme();
  const documento=(usuario?.CpfCnpj??usuario?.Cnpj??"").replace(/[^a-z0-9]/gi,"");
  const tipoPerfil=documento.length===14?"PJ":documento.length===11?"PF":null;
  const [config,setConfig]=useState<ConfiguracaoPagamento|null>(null);
  const [modo,setModo]=useState<ModalidadePagamento>("PRESENCIAL");
  const [loading,setLoading]=useState(true);
  const [erroConfig,setErroConfig]=useState<string|null>(null);
  const [reload,setReload]=useState(0);
  const [busy,setBusy]=useState(false);
  const [retornoStripe]=useState(()=>new URLSearchParams(window.location.search).get("stripe"));
  const [expanded,setExpanded]=useState<Bloco|null>(()=>retornoStripe==="retorno"||retornoStripe==="renovar"?"cadastro":null);
  const [abrindoCadastroSeguro,setAbrindoCadastroSeguro]=useState(false);
  const [tipoPessoa,setTipoPessoa]=useState<"PF"|"PJ">(()=>tipoPerfil??(usuario?.Papel==="EMPRESA"?"PJ":"PF"));
  const [autorizou,setAutorizou]=useState(false);
  const [instance,setInstance]=useState<ConnectInstance|null>(null);
  const [embedErro,setEmbedErro]=useState(false);
  const [retry,setRetry]=useState(0);
  const [atualizando,setAtualizando]=useState(false);
  const [solicitandoPix,setSolicitandoPix]=useState(false);
  const [erroPix,setErroPix]=useState<string|null>(null);
  const [falhaConsulta,setFalhaConsulta]=useState(false);
  const [verFormulario,setVerFormulario]=useState(false);
  const [formularioTipo,setFormularioTipo]=useState<"account-onboarding"|"account-management">("account-onboarding");
  const mensagem=(e:unknown)=>(e as {response?:{data?:{erro?:string}}})?.response?.data?.erro||"Não foi possível concluir a operação. Tente novamente.";
  const toggle=(key:Bloco)=>setExpanded(v=>v===key?null:key);
  async function atualizar(){
    const data=await consultarMinhaConfiguracaoPagamento();
    setConfig(data);setModo(data.Modalidade);setFalhaConsulta(false);return data;
  }
  useEffect(()=>{
    let active=true;
    setLoading(true);setErroConfig(null);
    void consultarMinhaConfiguracaoPagamento().then(data=>{if(active){setConfig(data);setModo(data.Modalidade);}}).catch(e=>{if(active){setConfig(null);setErroConfig(mensagem(e));}}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[reload]);
  useEffect(()=>{
    if(!config?.ContaStripe||!usuario?.Id)return;
    let active=true;
    setEmbedErro(false);
    void inicializarStripeConnect(usuario.Id,config.ContaStripe).then(value=>{if(active)setInstance(value);}).catch(()=>{if(active)setEmbedErro(true);});
    return()=>{active=false;};
  },[config?.ContaStripe,usuario?.Id,retry]);
  useEffect(()=>{if(instance)instance.update({appearance:{overlays:"dialog",variables:aparenciaStripe(themeName==="dark")}});},[instance,themeName]);
  useEffect(()=>{
    if(!config?.ContaStripe)return;
    let active=true;
    let consultando=false;
    const verificar=async()=>{if(consultando)return;consultando=true;try{const data=await consultarMinhaConfiguracaoPagamento();if(active){setConfig(data);setFalhaConsulta(false);}}catch{if(active)setFalhaConsulta(true);}finally{consultando=false;}};
    const timer=window.setInterval(()=>void verificar(),30000);
    window.addEventListener("focus",verificar);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",verificar);};
  },[config?.ContaStripe]);
  async function conectar(){
    if(busy||!autorizou)return;setBusy(true);
    try{await conectarContaRecebedora(tipoPerfil??tipoPessoa);await atualizar();setExpanded("cadastro");setVerFormulario(true);}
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
  async function abrirCadastroSeguro(){
    if(abrindoCadastroSeguro)return;
    setAbrindoCadastroSeguro(true);
    try{await continuarCadastroSeguroStripe();}
    catch(e){showNotification({type:"error",title:"Cadastro seguro Stripe",message:mensagem(e)});setAbrindoCadastroSeguro(false);}
  }
  async function solicitarPix(){
    if(solicitandoPix||!config?.ContaStripe)return;
    setSolicitandoPix(true);setErroPix(null);
    try{
      const data=await habilitarPixStripe();
      setConfig(data.Configuracao);setFalhaConsulta(false);
      const ativo=data.Configuracao.PixDisponivel;
      showNotification({type:ativo?"success":"warning",title:"Pix Stripe",message:ativo?"Pix liberado. Seus clientes já podem escolher essa forma de pagamento quando o pagamento online estiver ativo.":data.PixEstado==="ACAO_NECESSARIA"?"A Stripe solicitou uma ação adicional. Confira a situação do Pix e as pendências.":"Situação do Pix consultada. A liberação depende da confirmação da Stripe."});
    }catch(e){const texto=mensagem(e);setErroPix(texto);showNotification({type:"error",title:"Habilitar Pix",message:texto});}
    finally{setSolicitandoPix(false);}
  }
  async function atualizarSituacao(){
    if(atualizando)return;setAtualizando(true);
    try{const data=await atualizar();showNotification({type:data.ContaConectada?"success":"warning",title:"Situação Stripe",message:data.ContaConectada?"Recebimentos habilitados.":"Situação cadastral consultada. Confira as orientações abaixo."});}
    catch(e){setFalhaConsulta(true);showNotification({type:"error",title:"Situação Stripe",message:mensagem(e)});}
    finally{setAtualizando(false);}
  }
  const situacao=config?.Situacao;
  const estado=falhaConsulta?"CONSULTA_INDISPONIVEL":situacao?.Estado??(config?.ContaConectada?"HABILITADA":config?.ContaStripe?"PENDENTE":"NAO_CADASTRADA");
  const estados:Record<string,{titulo:string;texto:string;tom:string}>={
    NAO_CADASTRADA:{titulo:"Recebimentos ainda não configurados",texto:"Autorize o uso dos dados do perfil e inicie o cadastro.",tom:"neutral"},
    CONFIGURACAO_INDISPONIVEL:{titulo:"Recebimentos temporariamente indisponíveis",texto:"A configuração da plataforma precisa ser concluída. Não é uma reprovação do seu cadastro.",tom:"warning"},
    CONSULTA_INDISPONIVEL:{titulo:"Não foi possível confirmar a situação",texto:"Atualize a situação para consultar a Stripe. Isso não significa que sua conta foi reprovada.",tom:"warning"},
    ACAO_NECESSARIA:{titulo:"Informações pendentes",texto:"Clique em Revisar pendências para abrir a verificação segura da Stripe e completar somente os requisitos solicitados.",tom:"warning"},
    EM_ANALISE:{titulo:"Cadastro em análise",texto:"A Stripe está verificando as informações enviadas. Acompanhe a situação; só envie novos dados se houver uma solicitação.",tom:"neutral"},
    HABILITADA:{titulo:"Recebimentos habilitados",texto:"Sua conta possui meios de pagamento e repasses liberados. Escolha as formas de pagamento aceitas no bloco seguinte.",tom:"success"},
    RESTRITA:{titulo:"Conta com restrição",texto:"Confira as pendências exibidas pela Stripe. Se não houver opção de correção, entre em contato com o suporte.",tom:"error"},
    PENDENTE:{titulo:"Cadastro ainda não concluído",texto:"Clique em Revisar pendências e complete os campos solicitados pela Stripe.",tom:"warning"}
  };
  const resumo=estados[estado]??estados.PENDENTE;
  const pixEstado=situacao?.PixEstado??(situacao?.PixAtivo?"ATIVO":"NAO_SOLICITADO");
  const precisaRevisar=!config?.ContaConectada||estado==="ACAO_NECESSARIA"||estado==="RESTRITA";
  const embedded=(name:Parameters<typeof StripeEmbedded>[0]["name"])=>instance?<StripeEmbedded instance={instance} name={name} onExit={()=>{setVerFormulario(false);void atualizar().catch(()=>{});}}/>:embedErro?<div><p>Os componentes da Stripe não estão disponíveis neste momento.</p><button type="button" className={styles.secondary} onClick={()=>setRetry(v=>v+1)}>Tentar novamente</button></div>:<p>Carregando interface da Stripe...</p>;
  return <main className={styles.page}>
    {loading?<ConfigBlocksSkeleton count={4} label="Carregando pagamentos"/>:erroConfig?<section className={styles.panel} role="alert"><strong>Não foi possível carregar os pagamentos</strong><p>{erroConfig}</p><button type="button" className={styles.secondary} onClick={()=>setReload(v=>v+1)}>Tentar novamente</button></section>:<>
      <ConfigBlock title="Recebimentos pela Stripe" icon={<FaIdCard aria-hidden="true"/>} open={expanded==="cadastro"} onToggle={()=>toggle("cadastro")} disabled={busy} bodyClassName={styles.panel}>
        <p>Os pagamentos dos atendimentos serão processados na sua conta Stripe e repassados à sua conta bancária. Eles não fazem parte da assinatura do NexoElo.</p>
        <section className={styles.statusCard} data-tone={resumo.tom} aria-live="polite">
          <div className={styles.statusTitle}>{resumo.tom==="success"?<FaCheckCircle/>:resumo.tom==="warning"||resumo.tom==="error"?<FaExclamationCircle/>:<FaClock/>}<strong>{resumo.titulo}</strong></div>
          <p>{resumo.texto}</p>
          {situacao?.RequisitosConsultados&&situacao.PendenciasTitular>0&&<p><strong>{situacao.PendenciasTitular} requisito(s) aguardando sua ação.</strong> A lista exata está no formulário seguro da Stripe.</p>}
          {situacao?.RequisitosConsultados&&situacao.EmVerificacao>0&&<p>{situacao.EmVerificacao} requisito(s) em verificação.</p>}
          {config?.ContaStripe&&estado!=="CONSULTA_INDISPONIVEL"&&estado!=="CONFIGURACAO_INDISPONIVEL"&&<div className={styles.capabilities}>
            <div><span>Cartão de crédito</span><strong data-active={Boolean(situacao?.CartaoAtivo??config.CartaoDisponivel)}>{(situacao?.CartaoAtivo??config.CartaoDisponivel)?"Liberado":"Não liberado"}</strong></div>
            <div><span>Pix</span><strong data-active={pixEstado==="ATIVO"}>{pixEstado==="ATIVO"?"Liberado":pixEstado==="EM_ANALISE"?"Em análise":pixEstado==="ACAO_NECESSARIA"?"Ação necessária":pixEstado==="CONSULTA_INDISPONIVEL"?"Consulta indisponível":"Não liberado"}</strong>
              {(pixEstado==="NAO_SOLICITADO"||pixEstado==="CONSULTA_INDISPONIVEL")&&<button className={styles.secondary} type="button" disabled={solicitandoPix||busy} onClick={()=>void solicitarPix()}>{solicitandoPix?"Solicitando...":"Habilitar Pix"}</button>}
              {pixEstado==="ACAO_NECESSARIA"&&<small>Confira as notificações da Stripe e as formas de pagamento da conta conectada.</small>}
              {pixEstado==="EM_ANALISE"&&<small>Aguardando liberação pela Stripe.</small>}
            </div>
            <div><span>Repasses bancários</span><strong data-active={Boolean(situacao?.RepassesAtivos??config.ContaConectada)}>{(situacao?.RepassesAtivos??config.ContaConectada)?"Liberado":"Não liberado"}</strong></div>
          </div>}
          {erroPix&&<p role="alert" className={styles.pixError}>{erroPix}</p>}
        </section>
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
          <div className={styles.nextSteps}>
            {retornoStripe==="retorno"&&<p role="status">Você retornou da verificação Stripe. Confira a situação atualizada acima; o retorno não significa aprovação automática.</p>}
            {retornoStripe==="renovar"&&<p role="status">O link anterior expirou ou já foi utilizado. Clique em Revisar pendências para gerar um novo link seguro.</p>}
            <strong>Como prosseguir</strong>
            <p>{precisaRevisar?"Revise os requisitos no ambiente seguro da Stripe. Se for solicitada confirmação de e-mail, abra a mensagem enviada ao titular e confirme o endereço. Depois, retorne ao NexoElo e consulte a situação.":"Gerencie seu cadastro e confira a situação dos recebimentos."}</p>
            <p>A aprovação é consultada automaticamente a cada 30 segundos enquanto esta página estiver aberta e ao retornar à janela.</p>
            <div className={styles.statusActions}>
              {precisaRevisar&&<button type="button" className={styles.primary} disabled={abrindoCadastroSeguro||busy} onClick={()=>void abrirCadastroSeguro()}>{abrindoCadastroSeguro?"Abrindo verificação...":"Revisar pendências"}</button>}
              <button type="button" className={precisaRevisar?styles.secondary:styles.primary} onClick={()=>{if(!verFormulario)setFormularioTipo(config.ContaConectada?"account-management":"account-onboarding");setVerFormulario(v=>!v);}}>{verFormulario?"Ocultar formulário":config.ContaConectada?"Gerenciar cadastro":"Cadastro incorporado"}</button>
              <button type="button" className={styles.secondary} disabled={busy||atualizando} onClick={()=>void atualizarSituacao()}><FaSyncAlt aria-hidden="true"/> {atualizando?"Consultando...":"Atualizar situação"}</button>
            </div>
          </div>
          {!verFormulario&&embedded("notification-banner")}
          {precisaRevisar&&<div className={styles.contingencia}>
            <strong>Como resolver as notificações da Stripe</strong>
            <p>Se os botões Revisar ou Adicionar dados não abrirem, utilize Revisar pendências acima. O NexoElo gera um novo link seguro para a mesma conta e você retorna ao sistema ao concluir o fluxo.</p>
            <p>Se o cadastro seguro não apresentar mais campos, mas houver uma solicitação de confirmação de e-mail, use Enviar e-mail no aviso da Stripe e confira a caixa de entrada e o spam do titular. Outras restrições podem exigir atendimento da Stripe.</p>
          </div>}
          {verFormulario&&<section className={styles.stripeForm} aria-label="Formulário seguro da Stripe">
            <p>Ao clicar em Adicionar dados, a Stripe poderá abrir uma janela segura para autenticação. Permita pop-ups deste site e mantenha esta página aberta. Após autenticar, continue o preenchimento aqui.</p>
            {embedded(formularioTipo)}
          </section>}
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
