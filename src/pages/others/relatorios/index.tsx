import FilterDropdown from "@/components/filter-dropdown";
import PeriodFilter,{usePeriodFilter} from "@/components/period-filter";
import {
  Suspense,
  lazy,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { isAxiosError } from "axios";
import {
  FaCalendarAlt,
  FaChartBar,
  FaDownload,
  FaEye,
  FaFileInvoiceDollar,
  FaTimes,
} from "react-icons/fa";
import { useTheme } from "@/context/ThemeContext";
import { useUser } from "@/context/UserContext";
import { useNotification } from "@/context/NotificationContext";
import {
  gerarRelatorioPdf,
  nomeArquivoRelatorio,
  relatorioPermitido,
  type TipoRelatorio,
} from "@/services/relatorio-service";
import styles from "./style.module.css";
import { useLanguage } from "@/context/LanguageContext";
import { consultarAssinatura, type AssinaturaAtual } from "@/services/assinatura-service";
import LoadingState from "@/components/loading-state";
import { usePageRevalidation } from "@/hooks/usePageRevalidation";

const PdfPreview = lazy(() => import("@/components/pdf-preview"));

type RelatorioConfig = {
  tipo: TipoRelatorio;
  titulo: string;
  descricao: string;
  observacao: string;
  icone: ReactNode;
  tom: "financeiro" | "servicos" | "agenda";
};

const relatorios = [
  ["financeiro", "Financeiro", "Financial", "Resumo financeiro, perdas financeiras, projeção de faturamento e situação dos pagamentos.", "Financial summary, canceled service value, revenue projection and payment status.", "financeiro"],
  ["servicos", "Serviços", "Services", "Serviços mais realizados e faturamento por serviço.", "Most performed services and revenue by service.", "servicos"],
  ["agenda-e-ocupacao", "Agenda e ocupação", "Calendar and occupancy", "Agenda mensal e horários de maior demanda.", "Monthly calendar and peak demand.", "agenda"],
  ["clientes", "Clientes", "Customers", "Recorrência, clientes sem retorno e ranking de clientes.", "Recurrence, customers without return and customer ranking.", "servicos"],
  ["desempenho-geral", "Desempenho geral", "Business performance", "Desempenho geral e comparativo.", "Business performance and comparison.", "agenda"],
  ["nexo-insights", "Nexo Insights", "Nexo Insights", "Análises inteligentes e oportunidades de melhoria.", "Insights and improvement opportunities.", "agenda"],
] as const;

function baixarBlob(blob: Blob, nomeArquivo: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function Relatorios() {
  const { theme } = useTheme();
  const { t, lang } = useLanguage();
  const { usuario } = useUser();
  const { showNotification } = useNotification();
  const filter=usePeriodFilter();
  const {ano,mes,intervalo,periodoValido,consultandoDias,dias}=filter;
  const [categoria,setCategoria]=useState("all");
  const [acesso,setAcesso]=useState<AssinaturaAtual|null>(null);
  const [acessoErro,setAcessoErro]=useState(false);
  const rolePermitida = usuario?.Papel === "EMPRESA" || usuario?.Papel === "AUTONOMO";
  useEffect(() => {
    let active = true;
    setAcesso(null); setAcessoErro(false);
    if (rolePermitida) consultarAssinatura().then(data => { if (active) setAcesso(data); }).catch(() => { if (active) setAcessoErro(true); });
    return () => { active = false; };
  }, [usuario?.Id, rolePermitida]);
  usePageRevalidation(async () => {
    try { setAcesso(await consultarAssinatura()); setAcessoErro(false); }
    catch { setAcesso(null); setAcessoErro(true); }
  }, { enabled: rolePermitida && Boolean(acesso) });
  const [modalOpen, setModalOpen] = useState(false);
  const [relatorioAtivo, setRelatorioAtivo] = useState<RelatorioConfig | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [loadingAction, setLoadingAction] = useState("");
  const [error, setError] = useState("");

  const relatoriosTraduzidos: RelatorioConfig[] = relatorios
    .filter(([tipo]) => acesso && relatorioPermitido(tipo, acesso.Plano, acesso.AcessoAtivo, acesso.RelatoriosLiberados))
    .map(([tipo,pt,en,descPt,descEn,tom]): RelatorioConfig => ({
      tipo, titulo: lang === "pt" ? pt : en, descricao: lang === "pt" ? descPt : descEn,
      observacao: lang === "pt" ? "Dados do período selecionado" : "Selected period data",
      tom, icone: tom === "financeiro" ? <FaFileInvoiceDollar aria-hidden="true"/> : tom === "agenda" ? <FaCalendarAlt aria-hidden="true"/> : <FaChartBar aria-hidden="true"/>,
    })).filter(r => categoria === "all" || r.tom === categoria);
  const pageStyle = {
    "--reports-bg": theme.colors.background,
    "--reports-panel": theme.colors.background2,
    "--reports-text": theme.colors.text,
    "--reports-muted": theme.colors.inactive,
    "--reports-primary": theme.colors.primary,
    "--reports-border": theme.colors.bottom,
  } as CSSProperties;

  useEffect(() => {
    if (!modalOpen) {
      return;
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        fecharModal();
      }
    }

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [modalOpen]);

  async function mensagemErro(errorValue: unknown) {
    if (!isAxiosError(errorValue)) return t("reports.error");
    const status = errorValue.response?.status;
    if (status === 403) return t("reports.forbidden");
    if (status === 401) return lang === "pt" ? "Sessão expirada. Entre novamente." : "Session expired. Sign in again.";
    if (status === 400) return lang === "pt" ? "Confira o período selecionado para gerar o relatório." : "Check the selected report period.";
    if (!errorValue.response) return lang === "pt" ? "Não foi possível conectar ao servidor. Tente novamente." : "Unable to connect to the server. Try again.";
    // PDF requests return JSON errors as blobs. Show only a safe diagnostic
    // reference; internal exception details stay in the server logs.
    try {
      const body = errorValue.response.data;
      const data = body instanceof Blob ? JSON.parse(await body.text()) : body;
      const reference = data?.referencia;
      if (typeof reference === "string" && /^[a-zA-Z0-9:_-]{1,100}$/.test(reference)) {
        return `${t("reports.error")} ${lang === "pt" ? "Referência" : "Reference"}: ${reference}`;
      }
    } catch { /* Fall back to the translated message. */ }
    return t("reports.error");
  }

  async function visualizarRelatorio(relatorio: RelatorioConfig) {
    if (!acesso || !relatorioPermitido(relatorio.tipo, acesso.Plano, acesso.AcessoAtivo, acesso.RelatoriosLiberados)) return;
    setRelatorioAtivo(relatorio);
    setModalOpen(true);
    setPdfBlob(null);
    setError("");
    setLoadingAction(`${relatorio.tipo}:preview`);

    try {
      const arquivo = await gerarRelatorioPdf(relatorio.tipo, ano, mes, lang, intervalo);
      setPdfBlob(arquivo);
      showNotification({
        type: "success",
        title: t("reports.ready"),
        message: `${relatorio.titulo} ${t("reports.readyDesc")}`,
      });
    } catch (errorValue) {
      const message = await mensagemErro(errorValue);
      setError(message);
      showNotification({ type: "error", title: t("reports.failed"), message });
    } finally {
      setLoadingAction("");
    }
  }

  async function baixarRelatorio(relatorio: RelatorioConfig) {
    if (!acesso || !relatorioPermitido(relatorio.tipo, acesso.Plano, acesso.AcessoAtivo, acesso.RelatoriosLiberados)) return;
    setError("");
    setLoadingAction(`${relatorio.tipo}:download`);

    try {
      const arquivo = await gerarRelatorioPdf(relatorio.tipo, ano, mes, lang, intervalo);
      baixarBlob(arquivo, nomeArquivoRelatorio(relatorio.tipo, ano, mes, intervalo));
      showNotification({
        type: "success",
        title: t("reports.downloadStarted"),
        message: `${relatorio.titulo} ${t("reports.downloading")}`,
      });
    } catch (errorValue) {
      const message = await mensagemErro(errorValue);
      setError(message);
      showNotification({ type: "error", title: t("reports.downloadFailed"), message });
    } finally {
      setLoadingAction("");
    }
  }

  function baixarRelatorioAtivo() {
    if (!pdfBlob || !relatorioAtivo || !acesso || !relatorioPermitido(relatorioAtivo.tipo, acesso.Plano, acesso.AcessoAtivo, acesso.RelatoriosLiberados)) {
      return;
    }

    baixarBlob(
      pdfBlob,
      nomeArquivoRelatorio(relatorioAtivo.tipo, ano, mes, intervalo),
    );
    showNotification({
      type: "success",
      title: t("reports.downloadStarted"),
      message: `${relatorioAtivo.titulo} ${t("reports.downloading")}`,
    });
  }

  function fecharModal() {
    setModalOpen(false);
    setRelatorioAtivo(null);
    setPdfBlob(null);
    setError("");
    setLoadingAction("");
  }

  if (!rolePermitida) {
    return (
      <main className={styles.container} style={pageStyle}>
        <section className={styles.pageHeader}>
          <p>{t("reports.restricted")}</p>
        </section>
      </main>
    );
  }

  if (!acesso && !acessoErro) return <LoadingState variant="reports" label={t("common.loading")} />;
  if (acessoErro || !acesso || !acesso.AcessoAtivo || !acesso.RelatoriosLiberados || !["INTERMEDIARIO","PREMIUM","GRATIS"].includes(acesso.Plano))
    return <main className={styles.container} style={pageStyle}><p role="status">{t("reports.forbidden")}</p></main>;

  return (
    <main className={styles.container} style={pageStyle}>
      <section className={styles.pageHeader}>
        <div className={styles.reportFilters}>
          <PeriodFilter filter={filter} disabled={Boolean(loadingAction)}/>
        <FilterDropdown className={styles.periodField} label={lang==="pt"?"Categoria":"Category"} icon={<FaChartBar/>} value={categoria} onChange={setCategoria} options={[[ "all","Todas","All"],["financeiro","Financeiro","Financial"],["servicos","Clientes e serviços","Customers and services"],["agenda","Operacional e gerencial","Operations and management"]].filter(([value])=>value!=="agenda"||acesso.Plano!=="INTERMEDIARIO").map(([value,pt,en])=>({value,label:lang==="pt"?pt:en}))}/>
        </div>
      </section>

      {!consultandoDias&&!dias.length&&<p role="status">{lang==="pt"?"Nenhum período com movimentação disponível.":"No periods with activity available."}</p>}
      <section className={styles.reportGrid} aria-label={t("reports.available")}>
        {relatoriosTraduzidos.map((relatorio) => {
          const previewLoading = loadingAction === `${relatorio.tipo}:preview`;
          const downloadLoading = loadingAction === `${relatorio.tipo}:download`;

          return (
            <article
              key={relatorio.tipo}
              className={`${styles.reportCard} ${styles[relatorio.tom]}`}
            >
              <header className={styles.cardHeader}>
                <span className={styles.cardIcon}>{relatorio.icone}</span>
                <span className={styles.pdfBadge}>PDF</span>
              </header>
              <div className={styles.cardContent}>
                <h2>{relatorio.titulo}</h2>
                <p>{relatorio.descricao}</p>
                <small>{relatorio.observacao}</small>
              </div>
              <footer className={styles.cardActions}>
                <button
                  type="button"
                  className={styles.previewButton}
                  onClick={() => visualizarRelatorio(relatorio)}
                  disabled={Boolean(loadingAction)||!periodoValido}
                >
                  <FaEye aria-hidden="true" />
                  {previewLoading ? t("reports.generating") : t("reports.preview")}
                </button>
                <button
                  type="button"
                  className={styles.downloadButton}
                  onClick={() => baixarRelatorio(relatorio)}
                  disabled={Boolean(loadingAction)||!periodoValido}
                  aria-label={`Baixar ${relatorio.titulo}`}
                  title={t("reports.download")}
                >
                  <FaDownload aria-hidden="true" />
                  <span>{downloadLoading ? t("reports.generating") : t("reports.download")}</span>
                </button>
              </footer>
            </article>
          );
        })}
      </section>

      {modalOpen && relatorioAtivo && relatorioPermitido(relatorioAtivo.tipo, acesso.Plano, acesso.AcessoAtivo, acesso.RelatoriosLiberados) && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              fecharModal();
            }
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-preview-title"
          >
            <header className={styles.modalHeader}>
              <div>
                <span>{t("reports.previewTitle")}</span>
                <h2 id="report-preview-title">{relatorioAtivo.titulo}</h2>
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.modalDownload}
                  onClick={baixarRelatorioAtivo}
                  disabled={!pdfBlob}
                  aria-label={`${t("reports.download")} PDF`}
                  title={`${t("reports.download")} PDF`}
                >
                  <FaDownload aria-hidden="true" />
                  <span className={styles.modalDownloadLabel}>{t("reports.download")} PDF</span>
                </button>
                <button
                  type="button"
                  className={styles.closeButton}
                  onClick={fecharModal}
                  aria-label={t("common.close")}
                  title={t("common.close")}
                >
                  <FaTimes aria-hidden="true" />
                </button>
              </div>
            </header>

            <div className={styles.previewArea} aria-busy={Boolean(loadingAction)}>
              {loadingAction ? (
                <div className={styles.previewFeedback}>
                  <span className={styles.spinner} aria-hidden="true" />

                </div>
              ) : error ? (
                <div className={styles.previewFeedback}>
                  <p role="status" style={{maxWidth:"90%",textAlign:"center"}}>{error}</p>
                  <button type="button" onClick={() => visualizarRelatorio(relatorioAtivo)}>
                    {t("reports.retry")}
                  </button>
                </div>
              ) : pdfBlob ? (
                <Suspense
                  fallback={(
                    <div className={styles.previewFeedback} role="status">
                      <span className={styles.spinner} aria-hidden="true" />

                    </div>
                  )}
                >
                  <PdfPreview file={pdfBlob} title={relatorioAtivo.titulo} />
                </Suspense>
              ) : null}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
