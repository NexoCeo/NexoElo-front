import { planoPagoDaUrl, limiteTokensWhatsApp } from "@/services/plano-assinatura";
import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { FaCheck, FaShieldAlt } from "react-icons/fa";
import { LuCalendarDays, LuZap, LuCrown } from "react-icons/lu";
import { useUser } from "@/context/UserContext";
import { useNotification } from "@/context/NotificationContext";
import { consultarAssinatura, sincronizarAssinatura, assinaturaPagaAtiva, avisarAssinaturaAtualizada, iniciarCheckout, alterarPlano, atualizarRecursosAtivos, listarRecursosPlano, abrirPortal, planos, type AssinaturaAtual, type RecursoPlano } from "@/services/assinatura-service";
import styles from "./style.module.css";
import Modal from "@/components/modal";
import LoadingState from "@/components/loading-state";
import { useLanguage } from "@/context/LanguageContext";
import { usePageRevalidation } from "@/hooks/usePageRevalidation";


export default function MinhaAssinatura({ publicView = false }: { publicView?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const internalPlans = !publicView && /\/assinatura\/planos\/?$/i.test(location.pathname);
  const requestedPlan = planoPagoDaUrl(new URLSearchParams(location.search).get("plano"));
  const validRequestedPlan = requestedPlan && ["ESSENCIAL", "INTERMEDIARIO", "PREMIUM"].includes(requestedPlan) ? requestedPlan : null;
  const checkoutConcluido = new URLSearchParams(location.search).get("assinatura") === "sucesso";
  const { usuario } = useUser();
  const roleBase = usuario?.Papel === "EMPRESA" || location.pathname.startsWith("/empresa/") ? "/empresa" : "/autonomo";
  const { lang, t } = useLanguage();
  const reais = new Intl.NumberFormat(lang === "pt" ? "pt-BR" : "en-US", { style: "currency", currency: "BRL" });
  const nomes: Record<string,string> = { GRATIS:t("subscription.free"), ESSENCIAL:t("subscription.essential"), INTERMEDIARIO:t("subscription.intermediate"), PREMIUM:t("subscription.premium"), SEM_PLANO:t("subscription.noPlan") };
  const { showNotification } = useNotification();
  const texto = (pt: string, en: string) => lang === "pt" ? pt : en;
  const [assinatura, setAssinatura] = useState<AssinaturaAtual | null>(null);
  const [loading, setLoading] = useState(true);
  const mostrarPlanos = publicView || internalPlans;
  const [pending, setPending] = useState("");
  const [syncFailed, setSyncFailed] = useState(false);
  const [confirmandoPagamento, setConfirmandoPagamento] = useState(false);
  const [destino, setDestino] = useState<"ESSENCIAL" | "INTERMEDIARIO" | "PREMIUM" | null>(null);
  const [recursos, setRecursos] = useState<RecursoPlano[]>([]);
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [carregandoRecursos, setCarregandoRecursos] = useState(false);
  const [editandoRecursos, setEditandoRecursos] = useState(false);
  const [confirmacao, setConfirmacao] = useState<{ plano: "ESSENCIAL" | "INTERMEDIARIO" | "PREMIUM"; servicos?: number[]; profissionais?: number[] } | null>(null);

  useEffect(() => {
    let active = true;
    let retryTimer: number | undefined;
    let stopDelay: (() => void) | undefined;
    const wait = (ms: number) => new Promise<void>(resolve => {
      stopDelay = resolve;
      retryTimer = window.setTimeout(resolve, ms);
    });
    if (publicView && !usuario?.Id) { setLoading(false); return; }
    setLoading(true);
    setSyncFailed(false);
    setConfirmandoPagamento(false);
    async function carregar() {
      try {
        const data = await consultarAssinatura();
        if (!active) return;
        setAssinatura(data);
        const recuperar = Boolean(usuario?.Id && !assinaturaPagaAtiva(data) &&
          (checkoutConcluido || data.SincronizacaoPendente));
        if (!recuperar) {
          if (checkoutConcluido && assinaturaPagaAtiva(data)) avisarAssinaturaAtualizada();
          return;
        }
        setConfirmandoPagamento(true);
        setLoading(false);
        // First check immediately, then retry briefly while the Stripe payment
        // settles. Stay below the API limit of five synchronizations/minute.
        for (const delay of [0, 2500, 5000, 10000]) {
          if (delay) await wait(delay);
          if (!active) return;
          try {
            const atual = await sincronizarAssinatura();
            if (!active) return;
            setAssinatura(atual);
            if (assinaturaPagaAtiva(atual)) {
              setSyncFailed(false);
              if (checkoutConcluido) {
                showNotification({ type: "success", title: lang === "pt" ? "Assinatura confirmada" : "Subscription confirmed", message: lang === "pt" ? "Seu plano já está ativo." : "Your plan is now active." });
              }
              return;
            }
          } catch (error) {
            if (!active) return;
            if (isAxiosError(error) && [401, 403, 429].includes(error.response?.status ?? 0)) break;
          }
        }
        if (active && checkoutConcluido) setSyncFailed(true);
      } catch {
        if (active) showNotification({ type: "error", title: t("subscription.title"), message: t("subscription.failedLoad") });
      } finally {
        if (active) { setLoading(false); setConfirmandoPagamento(false); }
      }
    }
    void carregar();
    return () => { active = false; if (retryTimer !== undefined) window.clearTimeout(retryTimer); stopDelay?.(); };
  }, [showNotification, publicView, usuario?.Id, checkoutConcluido]);

  usePageRevalidation(async () => {
    if (publicView && !usuario?.Id) return;
    try { const atual = await consultarAssinatura(); setAssinatura(atual); if (assinaturaPagaAtiva(atual) && assinatura && !assinaturaPagaAtiva(assinatura)) avisarAssinaturaAtualizada(); } catch { /* keep last known subscription */ }
  }, { enabled: (Boolean(usuario?.Id) || !publicView) && !loading && !pending && !confirmandoPagamento && !confirmacao && !editandoRecursos, pollIntervalMs: assinatura?.SincronizacaoPendente || checkoutConcluido ? 5000 : 60000 });

  async function executar(chave: string, acao: () => Promise<void>) {
    setPending(chave);
    try { await acao(); }
    catch (error) {
      const response = isAxiosError<{ Erro?: string; erro?: string; message?: string }>(error)
        ? error.response?.data : undefined;
      const message = response?.Erro || response?.erro || response?.message ||
        t("subscription.errorOpen");
      showNotification({ type: "error", title: t("subscription.title"), message });
    } finally { setPending(""); }
  }

  const pagamentoAConfirmar = Boolean(usuario?.Id && assinatura && (assinatura.Plano === "GRATIS" || assinatura.Plano === "SEM_PLANO") && (checkoutConcluido || syncFailed || confirmandoPagamento));

  async function confirmarPagamentoExistente() {
    if (!usuario?.Id || pending || confirmandoPagamento) return;
    setPending("sincronizar");
    try {
      const atual = await sincronizarAssinatura();
      setAssinatura(atual);
      setSyncFailed(false);
      if (atual.Plano === "GRATIS" || atual.Plano === "SEM_PLANO")
        showNotification({ type: "warning", title: texto("Pagamento ainda não confirmado", "Payment not yet confirmed"), message: texto("Se já pagou, aguarde a confirmação ou consulte o suporte. Não realize outro pagamento.", "If you already paid, wait for confirmation or contact support. Do not pay again.") });
    } catch {
      setSyncFailed(true);
      showNotification({ type: "warning", title: texto("Assinatura não sincronizada", "Subscription not synchronized"), message: texto("Não foi possível consultar a Stripe. Tente novamente ou fale com o suporte.", "Unable to check Stripe. Try again or contact support.") });
    } finally { setPending(""); }
  }

  async function selecionarPlano(plano: "ESSENCIAL" | "INTERMEDIARIO" | "PREMIUM") {
    if (!usuario?.Id || !assinatura || pagamentoAConfirmar) return;
    const jaAssinante = assinatura.AcessoAtivo &&
      (assinatura.Plano === "ESSENCIAL" || assinatura.Plano === "INTERMEDIARIO" || assinatura.Plano === "PREMIUM");
    if (!jaAssinante) {
      await executar(plano, () => iniciarCheckout(usuario.Id, plano));
      return;
    }
    setCarregandoRecursos(true);
    try {
      const itens = await listarRecursosPlano();
      const limites = plano === "ESSENCIAL" ? [4, 2] : plano === "INTERMEDIARIO" ? [8, 4] : [Infinity, Infinity];
      const servicos = itens.filter(i => i.Tipo === "SERVICO");
      const profissionais = itens.filter(i => i.Tipo === "PROFISSIONAL");
      const excede = servicos.length > limites[0] || profissionais.length > limites[1];
      if (excede) {
        setRecursos(itens);
        setSelecionados([
          ...servicos.slice(0, limites[0]).map(x=>`${x.Tipo}:${x.Id}`),
          ...profissionais.slice(0, limites[1]).map(x=>`${x.Tipo}:${x.Id}`)
        ]);
        setDestino(plano);
      } else {
        await confirmarTroca(plano, undefined, undefined);
      }
    } catch {
      showNotification({ type: "error", title: t("subscription.title"), message: t("subscription.errorResources") });
    } finally { setCarregandoRecursos(false); }
  }

  async function confirmarTroca(plano: "ESSENCIAL" | "INTERMEDIARIO" | "PREMIUM", servicos?: number[], profissionais?: number[]) {
    if (!usuario?.Id) return;
    if (editandoRecursos) {
      await executar("recursos", async () => {
        await atualizarRecursosAtivos(usuario.Id, plano, servicos, profissionais);
        setDestino(null);
        setEditandoRecursos(false);
        showNotification({ type: "success", title: t("subscription.resourcesUpdated"), message: t("subscription.resourcesSaved") });
      });
      return;
    }
    setConfirmacao({ plano, servicos, profissionais });
  }

  async function aplicarTroca() {
    if (!confirmacao || !usuario?.Id) return;
    const { plano, servicos, profissionais } = confirmacao;
    await executar(plano, async () => {
      await alterarPlano(usuario.Id, plano, servicos, profissionais, assinatura?.Status === "CANCELAMENTO_PENDENTE");
      setAssinatura(await consultarAssinatura());
      setDestino(null);
      setConfirmacao(null);
      setEditandoRecursos(false);
      showNotification({ type: "success", title: t("subscription.planChanged"), message: t("subscription.nextPrice") });
    });
  }

  function alternarRecurso(id: string) {
    setSelecionados(prev=>prev.includes(id)?prev.filter(i=>i!==id):[...prev,id]);
  }

  if (loading && !publicView) return <LoadingState variant="subscription" label={t("common.loading")} />;

  return (
    <main className={`${styles.page} ${internalPlans ? styles.internalPage : ""}`}>
      {!publicView && !internalPlans && <section className={styles.management} aria-label={texto("Gerenciamento da assinatura", "Subscription management")}>
        <div className={styles.managementHeading}>
          <div>
            <h2 className={styles.sectionTitle}>{texto("Gerenciar assinatura", "Manage subscription")}</h2>
            <p className={styles.description}>{texto("Acompanhe seu acesso e gerencie o plano da sua conta.", "Review your access and manage your account plan.")}</p>
          </div>
          <div className={styles.managementActions}>
            {(assinatura?.Plano === "ESSENCIAL" || assinatura?.Plano === "INTERMEDIARIO" || assinatura?.Plano === "PREMIUM") && (
              <button className={styles.secondaryButton} type="button" disabled={Boolean(pending)}
                onClick={() => usuario?.Id && executar("portal", () => abrirPortal(usuario.Id))}>
                {texto("Gerenciar pagamentos", "Manage payments")}
              </button>
            )}
            {assinatura && !assinaturaPagaAtiva(assinatura) && <button type="button" className={styles.secondaryButton} disabled={confirmandoPagamento || Boolean(pending)} onClick={() => void confirmarPagamentoExistente()}>
              {confirmandoPagamento || pending === "sincronizar" ? texto("Confirmando pagamento…", "Confirming payment…") : texto("Verificar pagamento", "Verify payment")}
            </button>}
            <button type="button" className={styles.viewPlansButton} onClick={() => navigate(roleBase + "/assinatura/planos")}>
              {texto("Ver planos", "View plans")}
            </button>
          </div>
        </div>
        {confirmandoPagamento && <p role="status" className={styles.description}>{texto("Confirmando sua assinatura com a Stripe…", "Confirming your subscription with Stripe…")}</p>}
        <div className={styles.managementStats}>
          <div className={styles.managementStat}>
            <span>{texto("Plano contratado", "Current plan")}</span>
            <strong>{assinatura ? nomes[assinatura.Plano] ?? assinatura.Plano : "—"}</strong>
          </div>
          <div className={styles.managementStat}>
            <span>{texto("Situação do acesso", "Access status")}</span>
            <strong className={assinatura?.AcessoAtivo ? styles.active : styles.inactive}>
              {confirmandoPagamento && assinatura && !assinaturaPagaAtiva(assinatura) ? texto("Confirmando pagamento", "Confirming payment") : assinatura ? (assinatura.AcessoAtivo ? t("subscription.active") : t("subscription.suspended")) : "—"}
            </strong>
          </div>
          <div className={styles.managementStat}>
            <span>{texto("Válido até", "Valid until")}</span>
            <strong>{assinatura?.DataFim ? new Date(assinatura.DataFim).toLocaleDateString(lang === "pt" ? "pt-BR" : "en-US") : "—"}</strong>
          </div>
        </div>
      </section>}

      {mostrarPlanos && (
        <section id="subscription-plan-list" className={styles.plansSection}>
          <div className={styles.publicHeading} style={internalPlans ? { justifyContent: "center", alignItems: "center", textAlign: "center" } : undefined}>
            <div style={internalPlans ? { width: "100%" } : undefined}>
              <h1>{texto("Seu negócio, seu próximo nível.", "Your business, your next level.")}</h1>
              <p>{texto("Escolha o plano ideal para o momento do seu negócio.", "Choose the ideal plan for your business right now.")}</p>
              <p style={{ display: "flex", alignItems: "center", justifyContent: internalPlans ? "center" : "flex-start", gap: 7, marginTop: 10, fontSize: 12, fontWeight: 600 }}>
                <FaShieldAlt className={styles.active} aria-hidden="true" />
                {texto("Planos com cobrança mensal", "Plans billed monthly")}
              </p>
            </div>
            {publicView && <button className={styles.secondaryButton} type="button" onClick={() => navigate(usuario?.Id ? roleBase + "/assinatura" : "/global/login")}>{texto("Voltar", "Back")}</button>}
          </div>
          {internalPlans && validRequestedPlan && <p className={`${styles.description} ${styles.requestedPlanNote}`}>Você selecionou o plano <strong>{nomes[validRequestedPlan]}</strong>. Confira os benefícios e confirme a contratação abaixo.</p>}
          <div className={styles.grid} aria-label={t("subscription.available")}>
        {planos.map(plano => {
          const atual = assinatura?.Plano === plano.id;
          const PlanIcon = plano.id === "ESSENCIAL" ? LuCalendarDays : plano.id === "INTERMEDIARIO" ? LuZap : LuCrown;
          const tokensWhatsApp = limiteTokensWhatsApp(plano.id);
          return (
            <article key={plano.id} className={`${styles.card} ${plano.id === "ESSENCIAL" ? styles.essential : plano.id === "INTERMEDIARIO" ? styles.featured : styles.premium}`}>
              <div className={styles.cardTop}>
                <div className={styles.planTagSlot}>
                  {atual ? <span className={styles.tag}>{t("subscription.current")}</span> : plano.id === "INTERMEDIARIO" ? <span className={styles.tag}>{texto("Recomendado", "Recommended")}</span> : null}
                </div>
                <div className={styles.planIdentity}>
                  <PlanIcon className={styles.planIcon} aria-hidden="true" />
                  <h3 className={styles.cardName}>{nomes[plano.id] ?? plano.nome}</h3>
                </div>
              </div>
              <p className={styles.description}>
                {plano.id === "ESSENCIAL" ? t("subscription.essentialDesc") :
                 plano.id === "INTERMEDIARIO" ? t("subscription.intermediateDesc") :
                 t("subscription.premiumDesc")}
              </p>
              <p className={styles.price}>{reais.format(plano.valor)} <small>/{t("subscription.month")}</small></p>
              <ul className={styles.features}>
                <li className={styles.feature}><FaCheck className={styles.featureIcon} aria-hidden="true" /> {plano.id === "PREMIUM" ? t("subscription.allServices") : `${texto("Até", "Up to")} ${plano.id === "ESSENCIAL" ? 4 : 8} ${t("subscription.services").toLowerCase()}`}</li>
                <li className={styles.feature}><FaCheck className={styles.featureIcon} aria-hidden="true" /><span className={styles.companyFeature}><span>{`${texto("Até", "Up to")} ${plano.id === "ESSENCIAL" ? 2 : plano.id === "INTERMEDIARIO" ? 4 : 10} ${t("subscription.professionals")}`}</span><span className={styles.companyBadge}>{t("subscription.companyOnly")}</span></span></li>
                {tokensWhatsApp > 0 && (
                  <li className={styles.feature}>
                    <FaCheck className={styles.featureIcon} aria-hidden="true" />
                    <span>{t("subscription.whatsappAutomation")} · {tokensWhatsApp.toLocaleString(lang === "pt" ? "pt-BR" : "en-US")} {t("wh.tokensPerMonth")}</span>
                  </li>
                )}
                <li className={styles.feature}><FaCheck className={styles.featureIcon} aria-hidden="true" /> <span>{texto("Agenda e agendamentos", "Calendar and appointments")}</span></li>
                <li className={styles.feature}><FaCheck className={styles.featureIcon} aria-hidden="true" /> <span>{texto("Gestão de serviços", "Service management")}</span></li>
                <li className={styles.feature}><FaCheck className={styles.featureIcon} aria-hidden="true" /> <span>{texto("Gestão de profissionais", "Professional management")}</span></li>
                {plano.relatorios && (
                  plano.id === "INTERMEDIARIO" ? (
                    <>
                      <li className={styles.feature}><FaCheck className={styles.featureIcon} aria-hidden="true" /> <span>{texto("Relatório financeiro", "Financial report")}</span></li>
                      <li className={styles.feature}><FaCheck className={styles.featureIcon} aria-hidden="true" /> <span>{texto("Relatório de serviços", "Service report")}</span></li>
                    </>
                  ) : (
                    <li className={styles.feature}><FaCheck className={styles.featureIcon} aria-hidden="true" /><span className={styles.companyFeature}><span>{texto("Relatórios", "Reports")}</span><span className={styles.companyBadge}>{texto("Completos", "Full access")}</span></span></li>
                  )
                )}
                {plano.id === "PREMIUM" && (
                  <>
                    <li className={styles.feature}><FaCheck className={styles.featureIcon} aria-hidden="true" /> <span>{t("subscription.metrics")}</span></li>
                    <li className={styles.feature}><FaCheck className={styles.featureIcon} aria-hidden="true" /> <span>Nexo Insights</span></li>
                  </>
                )}
              </ul>
              <button className={styles.button} type="button"
                disabled={carregandoRecursos || Boolean(pending) || pagamentoAConfirmar || (Boolean(usuario?.Id) && (loading || !assinatura || atual))}
                onClick={() => { if (publicView) navigate(usuario?.Id ? roleBase + "/assinatura/planos?plano=" + plano.id : "/global/register?plano=" + plano.id); else if (!usuario?.Id) navigate("/global/register?plano=" + plano.id); else void selecionarPlano(plano.id); }}>
                {atual && usuario?.Id ? t("subscription.currentLabel") : publicView ? texto("Escolher " + (nomes[plano.id] ?? plano.nome), "Choose " + (nomes[plano.id] ?? plano.nome)) : !usuario?.Id ? texto("Começar com " + (nomes[plano.id] ?? plano.nome), "Choose " + (nomes[plano.id] ?? plano.nome)) : pending === plano.id ? t("subscription.processing") :
                 assinatura?.AcessoAtivo && assinatura.Plano !== "GRATIS" && assinatura.Plano !== "SEM_PLANO" ? t("subscription.change") : t("subscription.select")}
              </button>
            </article>
          );
        })}
          </div>
          <p className={styles.note}>{t("subscription.freeNote")}{usuario?.Id && assinatura && (assinatura.Plano === "GRATIS" || assinatura.Plano === "SEM_PLANO") && <>{" "}<button type="button" disabled={Boolean(pending) || confirmandoPagamento} onClick={() => void confirmarPagamentoExistente()} style={{font:"inherit",color:"var(--theme-primary-text)",background:"none",border:0,padding:0,textDecoration:"underline",cursor:"pointer"}}>{confirmandoPagamento || pending === "sincronizar" ? texto("Consultando pagamento…", "Checking payment…") : texto("Já paguei — verificar assinatura", "Already paid — verify subscription")}</button>{pagamentoAConfirmar && <>{" "}{texto("Pagamento a confirmar. Não contrate novamente.", "Payment awaiting confirmation. Do not subscribe again.")}</>}</>}</p>
        </section>
      )}
      {destino && (() => {
        const limiteServicos = destino === "ESSENCIAL" ? 4 : destino === "INTERMEDIARIO" ? 8 : Infinity;
        const limiteProfissionais = destino === "ESSENCIAL" ? 2 : destino === "INTERMEDIARIO" ? 4 : Infinity;
        const servicos = recursos.filter(item => item.Tipo === "SERVICO");
        const profissionais = recursos.filter(item => item.Tipo === "PROFISSIONAL");
        const ids = (itens: RecursoPlano[]) => itens.filter(x=>selecionados.includes(`${x.Tipo}:${x.Id}`)).map(x=>x.Id);
        const validos = (servicos.length <= limiteServicos || ids(servicos).length === limiteServicos) &&
          (profissionais.length <= limiteProfissionais || ids(profissionais).length === limiteProfissionais);
        return <Modal open title={t("subscription.keepResources")}
          onClose={()=>{setDestino(null);setEditandoRecursos(false);}} busy={Boolean(pending)}
          actions={<>
            <button type="button" className={styles.secondaryButton} disabled={Boolean(pending)}
              onClick={()=>{setDestino(null);setEditandoRecursos(false);}}>{t("common.cancel")}</button>
            <button type="button" className={styles.button} disabled={!validos || Boolean(pending)}
              onClick={()=>void confirmarTroca(destino,
                servicos.length > limiteServicos ? ids(servicos) : undefined,
                profissionais.length > limiteProfissionais ? ids(profissionais) : undefined)}>
              {editandoRecursos ? t("subscription.saveResources") : t("subscription.continue")}
            </button>
          </>}>
          <p>{t("subscription.keepNotice")}</p>
          {([["SERVICO",servicos,limiteServicos],["PROFISSIONAL",profissionais,limiteProfissionais]] as const).map(([tipo,itens,limite]) =>
            itens.length > limite && <fieldset key={tipo} className={styles.selectionGroup}>
              <legend>{tipo === "SERVICO" ? t("subscription.services") : t("subscription.professionalsLabel")} — {t("subscription.selectCount")} {limite} {t("subscription.of")} {itens.length}</legend>
              {itens.map(item=><label key={item.Id} className={styles.resource}>
                <input type="checkbox" checked={selecionados.includes(`${item.Tipo}:${item.Id}`)}
                  onChange={()=>alternarRecurso(`${item.Tipo}:${item.Id}`)} />
                {item.Nome}
              </label>)}
            </fieldset>)}
        </Modal>;
      })()}
      <Modal open={Boolean(confirmacao)} title={t("subscription.confirm")}
        onClose={()=>setConfirmacao(null)} busy={Boolean(pending)}
        actions={<>
          <button type="button" className={styles.secondaryButton} disabled={Boolean(pending)} onClick={()=>setConfirmacao(null)}>Cancelar</button>
          <button type="button" className={styles.button} disabled={Boolean(pending)} onClick={()=>void aplicarTroca()}>
            {pending ? t("subscription.changing") : t("subscription.apply")}
          </button>
        </>}>
        <p>{t("subscription.changeTo")} <strong>{nomes[confirmacao?.plano ?? ""]}</strong> por <strong>{reais.format(planos.find(item=>item.id===confirmacao?.plano)?.valor ?? 0)}/{t("subscription.month")}</strong>?</p>
        {assinatura?.Status === "CANCELAMENTO_PENDENTE" && <p><strong>{t("subscription.renewal")}:</strong> {t("subscription.renewalNotice")}</p>}
        <p>{t("subscription.chargeNotice")}</p>
      </Modal>
    </main>
  );
}
