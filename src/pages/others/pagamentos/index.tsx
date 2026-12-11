import { useEffect, useState } from "react";
import { useNotification } from "@/context/NotificationContext";
import { formatEmailDisplay, formatPersonName } from "@/context/UserContext";
import {
  conectarContaRecebedora, consultarMinhaConfiguracaoPagamento, consultarDocumentosAsaas,
  consultarDadosCadastraisAsaas, salvarDadosCadastraisAsaas,
  salvarModalidadePagamento, type ConfiguracaoPagamento,
  type ModalidadePagamento, type CadastroAsaas, type DocumentoAsaas
} from "@/services/pagamentos-agendamento-service";
import styles from "./style.module.css";
import ConfigBlock, { ConfigBlocksSkeleton } from "@/components/config-block";
import { FaWallet, FaCreditCard } from "react-icons/fa";

const MODALIDADES: { value: ModalidadePagamento; title: string; description: string }[] = [
  { value: "PRESENCIAL", title: "Pagamento presencial", description: "O cliente paga no estabelecimento após o atendimento." },
  { value: "ONLINE", title: "Pagamento online", description: "O cliente paga antecipadamente pelo Asaas." },
  { value: "AMBOS", title: "Ambos", description: "O cliente escolhe entre pagar online ou no estabelecimento." },
];

export default function ConfiguracaoPagamentos() {
  const { showNotification } = useNotification();
  const [config, setConfig] = useState<ConfiguracaoPagamento | null>(null);
  const [modo, setModo] = useState<ModalidadePagamento>("PRESENCIAL");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [criando, setCriando] = useState(false);
  const [documentos, setDocumentos] = useState<DocumentoAsaas[] | null>(null);
  const [consultando, setConsultando] = useState(false);
  const [cadastro, setCadastro] = useState<CadastroAsaas | null>(null);
  const [salvandoCadastro,setSalvandoCadastro] = useState(false);
  const [carregandoCadastro,setCarregandoCadastro] = useState(false);
  const pj = (cadastro?.CpfCnpj ?? "").replace(/\D/g,"").length > 11;
  const alterar = (campo: keyof CadastroAsaas, valor: string | number) => setCadastro(prev => prev ? {...prev,[campo]:valor} : prev);
  const mensagemErro = (error: unknown) => (error as {response?:{data?:{erro?:string}}})?.response?.data?.erro || "Não foi possível concluir a operação. Consulte o suporte.";
  async function atualizarConta() {
    const data = await consultarMinhaConfiguracaoPagamento();
    setConfig(data); setModo(data.Modalidade);
    return data;
  }
  const [expanded, setExpanded] = useState<"asaas" | "modalidade" | null>(null);
  const toggle = (key: "asaas" | "modalidade") => setExpanded(current => current === key ? null : key);

  useEffect(() => {
    let active = true;
    void consultarMinhaConfiguracaoPagamento().then(async data => {
      if (!active) return;
      setConfig(data);
      setModo(data.Modalidade);
      if (!data.ContaAsaas) {
        const dados = await consultarDadosCadastraisAsaas();
        if (active) setCadastro(dados);
      }
    }).catch((error) => {
      if (active) showNotification({type:"error",title:"Configuração indisponível",message:mensagemErro(error)});
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [showNotification]);

  async function salvar() {
    if (saving || consultando || !config || modo === config.Modalidade) return;
    try {
      setSaving(true);
      const data = await salvarModalidadePagamento(modo);
      setConfig(data);
      setModo(data.Modalidade);
      setExpanded(null);
      showNotification({type:"success",title:"Pagamento configurado",message:"As opções foram atualizadas para os próximos agendamentos."});
    } catch(error) {
      showNotification({type:"error",title:"Não foi possível salvar",message:mensagemErro(error)});
    } finally { setSaving(false); }
  }

  async function recarregarCadastro() {
    setCarregandoCadastro(true);
    try { setCadastro(await consultarDadosCadastraisAsaas()); }
    catch(error) { showNotification({type:"error",title:"Dados cadastrais",message:mensagemErro(error)}); }
    finally { setCarregandoCadastro(false); }
  }

  async function salvarCadastro() {
    if (!cadastro) return;
    setSalvandoCadastro(true);
    try {
      await salvarDadosCadastraisAsaas(cadastro);
      showNotification({type:"success",title:"Dados salvos",message:"Seus dados cadastrais foram salvos e estarão disponíveis no próximo acesso."});
    } catch(error) {
      showNotification({type:"error",title:"Não foi possível salvar os dados",message:mensagemErro(error)});
    } finally {setSalvandoCadastro(false);}
  }

  async function conectar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cadastro || salvandoCadastro) return;
    setCriando(true);
    try {
      await conectarContaRecebedora(cadastro);
      const data=await atualizarConta();
      showNotification({type:"success",title:"Conta Asaas criada",message:data.ContaConectada?"Conta aprovada pelo Asaas. Você já pode habilitar os pagamentos online.":data.Diagnostico?.Mensagem || "Conta criada; aprovação ainda não confirmada."});
    } catch (error) {
      showNotification({type:"error",title:"Cadastro Asaas",message:mensagemErro(error)});
    } finally { setCriando(false); }
  }
  async function consultarSituacao() {
    if (saving || consultando) return;
    setConsultando(true);
    try {
      const data = await atualizarConta();
      if (!data.ContaConectada && data.ContaAsaas) setDocumentos(await consultarDocumentosAsaas());
      else setDocumentos(null);
    } catch(error) {
      showNotification({type:"error",title:"Situação cadastral",message:mensagemErro(error)});
    } finally {setConsultando(false);}
  }

  return (
    <main className={styles.page}>
      {loading ? <ConfigBlocksSkeleton count={2} label="Carregando formas de pagamento"/> : <>
        <ConfigBlock title="Recebimentos pelo Asaas" icon={<FaWallet aria-hidden="true"/>} open={expanded==="asaas"} onToggle={()=>toggle("asaas")} disabled={criando||salvandoCadastro||consultando||saving} bodyClassName={styles.panel}>
          <p>O dinheiro dos atendimentos online será direcionado à sua conta de recebimento, não à conta usada na assinatura do NexoElo.</p>
          <p className={styles.state}>{config?.ContaConectada ? "Conta recebedora aprovada pelo Asaas" :
            config?.ContaAsaas ? "Conta cadastrada, aprovação ainda não confirmada" : "Nenhuma conta recebedora cadastrada"}</p>
          {config?.ContaAsaas && !config.ContaConectada && config.Diagnostico && <div role="status" className={styles.cadastroAsaas}>
            <p>{config.Diagnostico.Mensagem}</p>
            {config.Diagnostico.Situacao && <small>Geral: {config.Diagnostico.Situacao.General || "—"} · Comercial: {config.Diagnostico.Situacao.CommercialInfo || "—"} · Bancário: {config.Diagnostico.Situacao.BankAccountInfo || "—"} · Documentação: {config.Diagnostico.Situacao.Documentation || "—"}</small>}
            <small>{config.Diagnostico.Codigo}{config.Diagnostico.Etapa ? ` · ${config.Diagnostico.Etapa}` : ""}{config.Diagnostico.HttpAsaas ? ` · HTTP ${config.Diagnostico.HttpAsaas}` : ""}{config.Diagnostico.CodigoAsaas ? ` · ${config.Diagnostico.CodigoAsaas}` : ""}</small>
          </div>}
          {config && !config.ContaAsaas && !cadastro && <div className={styles.cadastroAsaas}>
            <p>Não foi possível carregar seus dados cadastrais do banco.</p>
            <button type="button" className={styles.secondary} disabled={carregandoCadastro} onClick={()=>void recarregarCadastro()}>{carregandoCadastro?"Carregando...":"Tentar novamente"}</button>
          </div>}
          {!config?.ContaAsaas && config && cadastro && <form className={styles.cadastroAsaas} onSubmit={conectar}>
            <p>Os dados foram carregados do seu cadastro no NexoElo. O endereço pode ser sugerido a partir da localização cadastrada. Confira o nome civil ou razão social e o endereço antes de enviar. Complete apenas os dados faltantes.</p>
            {([
              ["Nome","Nome completo ou razão social","text"],["Email","E-mail","email"],["CpfCnpj","CPF ou CNPJ","text"],
              ["Celular","Celular com DDD","tel"],["Cep","CEP","text"],["Rua","Logradouro","text"],
              ["Numero","Número","text"],["Bairro","Bairro","text"],["Complemento","Complemento","text"]
            ] as const).map(([campo,label,tipo])=><label key={campo}>{label}
              <input type={tipo} value={cadastro[campo]} required={campo!=="Complemento"} onChange={e=>alterar(campo,e.target.value)} onBlur={campo==="Email"?e=>alterar(campo,formatEmailDisplay(e.target.value)):campo==="Nome"?e=>alterar(campo,formatPersonName(e.target.value)):undefined}/>
            </label>)}
            <small>Endereço sugerido por geocodificação reversa. Confira especialmente o número e o CEP. Dados de localização © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>.</small>
            {pj ? <label>Tipo de empresa<select required value={cadastro.TipoEmpresa} onChange={e=>alterar("TipoEmpresa",e.target.value)}>
              <option value="">Selecione o tipo de empresa</option><option value="MEI">MEI</option><option value="LIMITED">Sociedade limitada</option>
              <option value="INDIVIDUAL">Empresário individual</option><option value="ASSOCIATION">Associação</option>
            </select></label> : <label>Data de nascimento<input type="date" required value={cadastro.Nascimento} onChange={e=>alterar("Nascimento",e.target.value)}/></label>}
            <label>{pj?"Faturamento mensal (R$)":"Renda mensal (R$)"}
              <input type="number" min="0.01" step="0.01" required value={cadastro.RendaMensal||""} onChange={e=>alterar("RendaMensal",Number(e.target.value))}/>
            </label>
            <p>Os dados serão enviados ao Asaas para abertura da conta de recebimento. <a href="https://www.asaas.com/termos-de-uso" target="_blank" rel="noreferrer">Consulte os termos do Asaas.</a></p>
            <button className={styles.secondary} type="button" disabled={criando||salvandoCadastro} onClick={()=>void salvarCadastro()}>{salvandoCadastro?"Salvando...":"Salvar dados cadastrais"}</button>
            <button className={styles.primary} type="submit" disabled={criando||salvandoCadastro}>{criando?"Criando conta...":"Criar conta recebedora Asaas"}</button>
          </form>}
          {config?.ContaAsaas && <button type="button" disabled={consultando || saving} onClick={()=>void consultarSituacao()} className={styles.secondary}>
            {consultando?"Consultando...":"Atualizar situação cadastral"}
          </button>}
          {documentos && <div className={styles.cadastroAsaas}>
            {documentos.length===0?<p>Nenhuma pendência documental retornada. Consulte a situação novamente mais tarde.</p>:documentos.map((doc,i)=><div key={i}>
              <strong>{doc.descricao||doc.tipo||"Documento"}</strong><p>{doc.status}</p>
              {doc.url?<a href={doc.url} target="_blank" rel="noreferrer">Enviar documento pelo Asaas</a>:
                doc.status!=="APPROVED"&&<small>Se for exigido envio sem link, contate o suporte.</small>}
            </div>)}
          </div>}
        </ConfigBlock>
        <ConfigBlock title="Quais pagamentos deseja aceitar?" icon={<FaCreditCard aria-hidden="true"/>} open={expanded==="modalidade"} onToggle={()=>toggle("modalidade")} disabled={saving||consultando||criando||salvandoCadastro} bodyClassName={styles.panel}>
          <p>Defina como seus clientes poderão pagar pelos agendamentos. A assinatura do NexoElo não é afetada.</p>
          <div className={styles.options}>
            {MODALIDADES.map(item => (
              <label key={item.value} className={styles.option}>
                <input type="radio" name="modalidade" value={item.value}
                  checked={modo === item.value}
                  onChange={() => setModo(item.value)}
                  disabled={saving || consultando || !config || (item.value !== "PRESENCIAL" && !config.ContaConectada)}/>
                <span><strong>{item.title}</strong><small>{item.description}</small></span>
              </label>
            ))}
          </div>
          <button type="button" className={styles.primary} disabled={saving || consultando || !config || modo === config.Modalidade}
            onClick={() => void salvar()}>{saving ? "Salvando..." : "Salvar configuração"}</button>
        </ConfigBlock>
      </>}
    </main>
  );
}
