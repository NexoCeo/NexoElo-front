import { isAxiosError } from "axios";
import { parseWhatsAppSignupEvent, signupExtras, type WhatsAppSignupAssets } from "@/services/whatsapp-signup";
import { useNotification } from "@/context/NotificationContext";
import { useEffect, useState, type CSSProperties } from "react";
import { useTheme } from "@/context/ThemeContext";
import { useLanguage } from "@/context/LanguageContext";
import { FaWhatsapp, FaCheckCircle, FaExclamationTriangle, FaPaperPlane, FaRegClock, FaBullhorn, FaExternalLinkAlt, FaCog, FaShieldAlt, FaArrowRight } from "react-icons/fa";
import { buscarStatusWhatsApp, obterConfiguracaoCadastro, concluirCadastro, salvarPreferenciasWhatsApp, desconectarWhatsApp, type WhatsAppStatus, type WhatsAppPreferencias } from "@/services/whatsapp-business-service";
import styles from "./style.module.css";
import WhatsAppTestCard from "./test-card";
import WhatsAppTemplateCard from "./template-card";
import LoadingState from "@/components/loading-state";
import { usePageRevalidation } from "@/hooks/usePageRevalidation";

declare global { interface Window { FB?: { init: (options: Record<string, unknown>) => void; login: (callback: (data: { authResponse?: { code?: string } }) => void, options: Record<string, unknown>) => void; }; } }

const defaults: WhatsAppPreferencias = { confirmacoes: true, lembretes: true, promocoes: false, horasAntecedencia: 2, limiteMensalReais: 50 };
const reais = (value: number, lang: "pt" | "en") => new Intl.NumberFormat(lang === "en" ? "en-US" : "pt-BR", { style: "currency", currency: "BRL" }).format(value);
async function carregarFacebookSdk(appId: string, language: "pt" | "en", graphVersion: string): Promise<void> {
  if (!document.getElementById("facebook-jssdk")) {
    const script = document.createElement("script");
    script.id = "facebook-jssdk";
    script.src = `https://connect.facebook.net/${language === "en" ? "en_US" : "pt_BR"}/sdk.js`;
    script.async = true;
    document.body.appendChild(script);
  }
  const start = Date.now();
  while (!window.FB) {
    if (Date.now() - start > 12000) throw new Error(language === "en" ? "Unable to load the secure Meta connection." : "Não foi possível carregar a conexão segura da Meta.");
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  window.FB.init({ appId, cookie: true, xfbml: false, version: graphVersion });
}
export default function WhatsAppBusiness() {
  const { theme } = useTheme();
  const { t, lang } = useLanguage();
  const { showNotification } = useNotification();
  const vars = { "--wh-text": theme.colors.text, "--wh-muted": theme.colors.inactive, "--wh-panel": theme.colors.background2, "--wh-border": theme.colors.bottom, "--wh-primary": theme.colors.primary } as CSSProperties;
  const [status, setStatus] = useState<WhatsAppStatus | null>(null);
  const [preferences, setPreferences] = useState<WhatsAppPreferencias>(defaults);
  const [busy, setBusy] = useState(false);

  const [available, setAvailable] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [statusError,setStatusError]=useState(false);

  async function refresh() {
    try {
      const response = await buscarStatusWhatsApp();
      setStatus(response);
      setStatusError(false);
      setPreferences(old => ({ ...old, confirmacoes: response.confirmacoes, lembretes: response.lembretes, promocoes: response.promocoes && (response.tokens?.marketing?.limite ?? 0) > 0, horasAntecedencia: 2, limiteMensalReais: response.limiteMensalReais ?? old.limiteMensalReais }));
      setAvailable(response.integracaoDisponivel === true);
    } catch { setAvailable(false); setStatusError(true); setStatus(null); }
    finally { setInitialLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);
  usePageRevalidation(refresh, { enabled: !busy });

  async function connect() {
    setBusy(true); 
    try {
      const config = await obterConfiguracaoCadastro();
      if (!config.appId || !config.configurationId) throw new Error(t("wh.missingConfig"));
      await carregarFacebookSdk(config.appId, lang, config.graphVersion || "v23.0");
      // O evento da sessao e o callback OAuth podem chegar em qualquer ordem.
      let resolveAssets!: (assets: WhatsAppSignupAssets) => void;
      let rejectAssets!: (error: Error) => void;
      const assetsPromise = new Promise<WhatsAppSignupAssets>((resolve, reject) => {
        resolveAssets = resolve; rejectAssets = reject;
      });
      // Trata rejeicao antecipada enquanto o popup aguarda o callback OAuth.
      void assetsPromise.catch(() => {});
      const handleMessage = (event: MessageEvent) => {
        const parsed = parseWhatsAppSignupEvent(event.origin, event.data);
        if (!parsed) return;
        if (parsed.kind === "finish") resolveAssets(parsed.assets);
        else rejectAssets(new Error(parsed.kind === "missing" ? t("wh.missingIds") :
          parsed.kind === "cancel" ? t("wh.authCancelled") : t("wh.connectFailed")));
      };
      window.addEventListener("message", handleMessage);
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        const authPromise = new Promise<string>((resolve, reject) => {
          window.FB!.login(response => {
            if (!response.authResponse?.code) { reject(new Error(t("wh.authCancelled"))); return; }
            resolve(response.authResponse.code);
            // Espera breve pelo postMessage sem desperdiçar a validade do codigo.
            timeout = setTimeout(() => rejectAssets(new Error(t("wh.missingIds"))), 8000);
          }, { config_id: config.configurationId, response_type: "code", override_default_response_type: true, extras: signupExtras });
        });
        const [authCode, assets] = await Promise.all([authPromise, assetsPromise]);
        const result = await concluirCadastro(authCode, assets);
        showNotification({type:"success",title:"WhatsApp Business",message:result?.sincronizacaoPendente
          ? (lang === "pt" ? "Número autorizado. Sincronização da coexistência ainda pendente." : "Number authorized. Coexistence sync is still pending.")
          : t("wh.connectionRequested")});
        await refresh();
      } finally {
        if (timeout !== undefined) clearTimeout(timeout);
        window.removeEventListener("message", handleMessage);
      }
    } catch (error) {
      const serverError = isAxiosError(error) ? error.response?.data?.erro : null;
      showNotification({type:"error",title:"WhatsApp Business",message:typeof serverError === "string" ? serverError :
        error instanceof Error ? error.message : t("wh.connectFailed")});
    }
    finally { setBusy(false); }
  }
  async function save() {
    setBusy(true); 
    try { await salvarPreferenciasWhatsApp({...preferences,confirmacoes:true,lembretes:true,promocoes:marketingAllowed}); showNotification({type:"success",title:"WhatsApp Business",message:t("wh.saved")}); await refresh(); }
    catch { showNotification({type:"error",title:"WhatsApp Business",message:t("wh.saveFailed")}); }
    finally { setBusy(false); }
  }
  async function disconnect() {
    if (!window.confirm(t("wh.disconnectConfirm"))) return;
    setBusy(true);
    try { await desconectarWhatsApp(); await refresh(); showNotification({type:"success",title:"WhatsApp Business",message:t("wh.disconnected")}); }
    catch { showNotification({type:"error",title:"WhatsApp Business",message:t("wh.disconnectFailed")}); }
    finally { setBusy(false); }
  }
  const connected = Boolean(status?.conectado);
  const tokens = status?.tokens;
  const marketing = tokens?.marketing;
  const marketingAllowed = (marketing?.limite ?? 0) > 0;
  const numero = (valor: number) => valor.toLocaleString(lang === "pt" ? "pt-BR" : "en-US");
  const metrics = [
    { label: t("wh.sent"), value: status?.mensagensEnviadas ?? 0, icon: <FaPaperPlane /> },
    { label: t("wh.delivered"), value: status?.mensagensEntregues ?? 0, icon: <FaCheckCircle /> },
    { label: lang==="pt"?"Aguardando processamento":"Pending processing", value: status?.mensagensPendentes ?? 0, icon: <FaRegClock /> },
    { label: t("wh.failed"), value: status?.mensagensFalhas ?? 0, icon: <FaExclamationTriangle /> },
    { label: t("wh.cost"), value: reais(status?.consumoMes ?? 0, lang), icon: <FaShieldAlt /> }
  ];
  const automations = [
    { key: "confirmacoes", label: t("wh.confirmations"), detail: lang==="pt"?"Confirmações, cancelamentos e reagendamentos automáticos.":"Automatic confirmations, cancellations and rescheduling.", icon: <FaCheckCircle /> },
    { key: "lembretes", label: t("wh.reminders"), detail: t("wh.reminderDesc"), icon: <FaRegClock /> },
    { key: "promocoes", label: t("wh.promotions"), detail: t("wh.promotionDesc"), icon: <FaBullhorn /> }
  ] as const;
  if (initialLoading) return <LoadingState variant="whatsapp" label={t("common.loading")} />;
  return <main className={styles.page} style={vars}>
    <header className={styles.hero}>
      <div className={styles.heroContent}>
        <div className={styles.heroIcon}><FaWhatsapp aria-hidden="true" /></div>
        <div className={styles.heroText}>
          <div className={styles.eyebrow}>{t("wh.breadcrumb1")} <span>/</span> {t("wh.breadcrumb2")}</div>
          <h1 className={styles.title}>WhatsApp Business</h1>
          <p className={styles.muted}>{t("wh.subtitle")}</p>
        </div>
      </div>
      <div className={styles.heroAside}><span className={connected ? styles.connected : styles.disconnected}><span className={styles.statusDot} /> {connected ? t("wh.connected") : t("wh.notConnected")}</span></div>
    </header>
    {!available && <div role="status" className={styles.notice}><FaExclamationTriangle aria-hidden="true" /><span><strong>{t("wh.preparing")}</strong> {t("wh.preparingDesc")}</span></div>}
    
    <section className={styles.connectCard} aria-label={t("wh.connectionAria")}>
      <div className={styles.connectCopy}>
        <span className={styles.sectionKicker}>{t("wh.official")}</span>
        <h2>{connected ? t("wh.accountLinked") : t("wh.connectHeading")}</h2>
        <p className={styles.muted}>{connected ? t("wh.accountLinkedDesc") : t("wh.connectDesc")}</p>
        {connected && <div className={styles.phoneInfo}><FaWhatsapp aria-hidden="true" /><div><strong>{status?.numero || t("wh.authorizedNumber")}</strong><small>{status?.nomeExibicao || "WhatsApp Business"} · {status?.status || t("wh.connectedState")}</small></div></div>}
      </div>
      <div className={styles.connectActions}>
        {connected ? <button className={styles.secondary} disabled={busy} onClick={disconnect}>{t("wh.disconnect")}</button> : <button className={styles.button} disabled={busy || !available} onClick={connect}><FaWhatsapp aria-hidden="true" />{busy ? t("wh.connecting") : t("wh.connect")}<FaArrowRight aria-hidden="true" /></button>}
        <span className={styles.microCopy}>{t("wh.secureMeta")}</span>
      </div>
    </section>
    <WhatsAppTestCard lang={lang} />
    {connected && <WhatsAppTemplateCard lang={lang} commercial />}
    <section className={styles.card + " " + styles.tokenCard} aria-label={t("wh.tokensTitle")}>
      <div className={styles.sectionHeading}><div><span className={styles.sectionKicker}>{t("wh.control")}</span><h2>{t("wh.tokensTitle")}</h2></div></div>
      {tokens ? <>
        <div className={styles.tokenValues}>
          <div><span>{t("wh.tokensAvailable")}</span><strong>{numero(tokens.disponiveis)}</strong></div>
          <div><span>{t("wh.tokensUsed")}</span><strong>{numero(tokens.usados)}</strong></div>
          <div><span>{t("wh.tokensLimit")}</span><strong>{numero(tokens.limite)}</strong></div>
        </div>
        <progress className={styles.tokenProgress} value={Math.min(tokens.usados,tokens.limite)} max={Math.max(1,tokens.limite)} aria-label={t("wh.tokensUsed")} />
        <p className={styles.helperText}>{lang === "pt" ? "Utilidade: 1 token por mensagem. Marketing: 10 tokens por mensagem." : "Utility: 1 token per message. Marketing: 10 tokens per message."}</p>
        {marketing && (marketingAllowed ? <><div className={styles.sectionHeading}><h2>{lang === "pt" ? "Limite promocional" : "Marketing cap"}</h2><small>{numero(marketing.limite)} {lang === "pt" ? "tokens do saldo total" : "tokens from total balance"}</small></div><progress className={styles.tokenProgress} value={Math.min(marketing.usados,marketing.limite)} max={marketing.limite} aria-label={lang === "pt" ? "Tokens promocionais utilizados" : "Marketing tokens used"}/><p className={styles.helperText}>{numero(marketing.disponiveis)} {lang === "pt" ? "tokens disponíveis para marketing" : "marketing tokens available"} · {numero(Math.floor(marketing.disponiveis / marketing.custoPorMensagem))} {lang === "pt" ? "mensagens promocionais restantes" : "remaining promotional messages"}</p></> : <p className={styles.helperText}>{lang === "pt" ? "Mensagens promocionais exclusivas do Premium." : "Promotional messages are exclusive to Premium."}</p>)}
        <p className={styles.muted}>{t("wh.tokensRenew")} {tokens.renovaEm.split("-").reverse().join("/")}</p>
        {!status?.enviosDisponiveis && <p className={styles.helperText}>{t("wh.tokensPending")}</p>}
      </> : <p role="status" className={styles.muted}>{statusError ? t("wh.tokensError") : t("wh.tokensUnavailable")}</p>}
    </section>
    <section className={styles.metricsSection} aria-labelledby="metrics-title">
      <div className={styles.sectionHeading}><div><span className={styles.sectionKicker}>{t("wh.overview")}</span><h2 id="metrics-title">{t("wh.summary")}</h2></div><small className={styles.muted}>{lang==="pt"?"Indicadores do mês atual":"Current month indicators"}</small></div>
      <div className={styles.metricGrid}>{metrics.map(item => <div className={styles.metricCard} key={item.label}><div className={styles.metricIcon}>{item.icon}</div><span className={styles.metricLabel}>{item.label}</span><strong className={styles.metricValue}>{item.value}</strong></div>)}</div>
    </section>
    <section className={styles.settingsGrid}>
      <div className={styles.card}>
        <div className={styles.cardTop}><div className={styles.cardTopIcon}><FaCog aria-hidden="true" /></div><div><span className={styles.sectionKicker}>{t("wh.preferences")}</span><h2>{t("wh.automations")}</h2><p className={styles.muted}>{lang==="pt"?"Automações incluídas no seu plano, sem necessidade de ativação manual.":"Automations included in your plan, with no manual activation required."}</p></div></div>
        <div className={styles.automationList}>{automations.filter(item => item.key !== "promocoes" || marketingAllowed).map(item => <div className={styles.automationRow} key={item.key}><span className={styles.automationIcon}>{item.icon}</span><span className={styles.automationText}><strong>{item.label}</strong><small>{item.detail}</small></span><span className={styles.helperText}>{lang==="pt"?"Incluído":"Included"}</span></div>)}</div>
        <div className={styles.inlineNotice}><FaExclamationTriangle aria-hidden="true" /> {lang==="pt"?"O envio depende da conexão, aprovação dos modelos, consentimento do cliente e saldo disponível.":"Sending requires a connection, approved templates, customer consent and available balance."}</div>
      </div>
      <div className={styles.card}>
        <div className={styles.cardTop}><div className={styles.cardTopIcon}><FaRegClock aria-hidden="true" /></div><div><span className={styles.sectionKicker}>{t("wh.control")}</span><h2>{t("wh.sendSettings")}</h2><p className={styles.muted}>{t("wh.sendSettingsDesc")}</p></div></div>
        <div className={styles.formFields}>
          <label className={styles.label} htmlFor="horas">{t("wh.reminderHours")} <span>{t("wh.hoursUnit")}</span></label>
          <input id="horas" className={styles.input} type="number" value={2} readOnly />
          <p className={styles.helperText}>{lang==="pt"?"O lembrete é programado automaticamente para duas horas antes do atendimento.":"Reminders are automatically scheduled two hours before the appointment."}</p>
          <label className={styles.label} htmlFor="limite">{t("wh.monthlyBudget")} <span>(R$)</span></label>
          <input id="limite" className={styles.input} type="number" min={0} step={5} value={preferences.limiteMensalReais} disabled={!connected || busy} onChange={e => setPreferences(old => ({...old, limiteMensalReais: Number(e.target.value)}))} />
          <p className={styles.helperText}>{t("wh.budgetWarning")}</p>
          <button type="button" className={styles.button} disabled={!connected || busy} onClick={save}>{t("wh.save")} <FaArrowRight aria-hidden="true" /></button>
        </div>
      </div>
    </section>
    <section className={styles.billingCard}>
      <div className={styles.billingIcon}><FaShieldAlt aria-hidden="true" /></div>
      <div className={styles.billingContent}><h2>{t("wh.billing")}</h2><p className={styles.muted}>{t("wh.billingDesc")}</p></div>
      <a className={styles.billingLink} href="https://business.facebook.com/" target="_blank" rel="noreferrer">{t("wh.openMeta")} <FaExternalLinkAlt aria-hidden="true" /></a>
    </section>
  </main>;
}
