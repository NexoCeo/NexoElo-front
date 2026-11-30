import {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { isAxiosError } from "axios";
import {
  FaCalendarAlt,
  FaChevronLeft,
  FaChevronRight,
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
  type TipoRelatorio,
} from "@/services/relatorio-service";
import styles from "./style.module.css";
import { useLanguage } from "@/context/LanguageContext";

const PdfPreview = lazy(() => import("@/components/pdf-preview"));

type RelatorioConfig = {
  tipo: TipoRelatorio;
  titulo: string;
  descricao: string;
  observacao: string;
  icone: ReactNode;
  tom: "financeiro" | "servicos" | "agenda";
};

const relatorios: RelatorioConfig[] = [
  {
    tipo: "resumo-financeiro",
    titulo: "Resumo financeiro",
    descricao: "Faturamento, ticket médio e atendimentos concluídos.",
    observacao: "Valores por dia no mês selecionado",
    icone: <FaFileInvoiceDollar aria-hidden="true" />,
    tom: "financeiro",
  },
  {
    tipo: "servicos-mais-realizados",
    titulo: "Serviços mais realizados",
    descricao: "Ranking por quantidade, participação e faturamento.",
    observacao: "Somente atendimentos concluídos",
    icone: <FaChartBar aria-hidden="true" />,
    tom: "servicos",
  },
  {
    tipo: "agenda-mensal",
    titulo: "Agenda mensal",
    descricao: "Agendamentos, clientes, profissionais, valores e status.",
    observacao: "Visão completa do período",
    icone: <FaCalendarAlt aria-hidden="true" />,
    tom: "agenda",
  },
];

function mesAtual() {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}`;
}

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
  const [periodo, setPeriodo] = useState(mesAtual);
  const [pickerAberto, setPickerAberto] = useState(false);
  const [anoVisivel, setAnoVisivel] = useState(() => new Date().getFullYear());
  const pickerRef = useRef<HTMLDivElement>(null);
  const meses = useMemo(() => Array.from({ length: 12 }, (_, index) =>
    new Intl.DateTimeFormat(lang === "pt" ? "pt-BR" : "en-US", { month: "short" }).format(new Date(2024, index, 1))
  ), [lang]);
  const [modalOpen, setModalOpen] = useState(false);
  const [relatorioAtivo, setRelatorioAtivo] = useState<RelatorioConfig | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [loadingAction, setLoadingAction] = useState("");
  const [error, setError] = useState("");

  const relatoriosTraduzidos = relatorios.map((item, index) => ({...item,
    titulo: [t("reports.financial"), t("reports.services"), t("reports.monthly")][index],
    descricao: [t("reports.financialDesc"), t("reports.servicesDesc"), t("reports.monthlyDesc")][index],
    observacao: [t("reports.financialNote"), t("reports.servicesNote"), t("reports.monthlyNote")][index],
  }));

  const [ano, mes] = useMemo(
    () => periodo.split("-").map((value) => Number(value)),
    [periodo],
  );
  useEffect(() => {
    if (!pickerAberto) return;
    const fechar = (event: PointerEvent) => {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) setPickerAberto(false);
    };
    const escapar = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickerAberto(false);
    };
    document.addEventListener("pointerdown", fechar);
    document.addEventListener("keydown", escapar);
    return () => {
      document.removeEventListener("pointerdown", fechar);
      document.removeEventListener("keydown", escapar);
    };
  }, [pickerAberto]);
  const rolePermitida = usuario?.Papel === "EMPRESA" || usuario?.Papel === "AUTONOMO";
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

  function mensagemErro(errorValue: unknown) {
    if (isAxiosError(errorValue) && errorValue.response?.status === 403) {
      return t("reports.forbidden");
    }

    return t("reports.error");
  }

  async function visualizarRelatorio(relatorio: RelatorioConfig) {
    setRelatorioAtivo(relatorio);
    setModalOpen(true);
    setPdfBlob(null);
    setError("");
    setLoadingAction(`${relatorio.tipo}:preview`);

    try {
      const arquivo = await gerarRelatorioPdf(relatorio.tipo, ano, mes, lang);
      setPdfBlob(arquivo);
      showNotification({
        type: "success",
        title: t("reports.ready"),
        message: `${relatorio.titulo} ${t("reports.readyDesc")}`,
      });
    } catch (errorValue) {
      const message = mensagemErro(errorValue);
      setError(message);
      showNotification({ type: "error", title: t("reports.failed"), message });
    } finally {
      setLoadingAction("");
    }
  }

  async function baixarRelatorio(relatorio: RelatorioConfig) {
    setError("");
    setLoadingAction(`${relatorio.tipo}:download`);

    try {
      const arquivo = await gerarRelatorioPdf(relatorio.tipo, ano, mes, lang);
      baixarBlob(arquivo, nomeArquivoRelatorio(relatorio.tipo, ano, mes));
      showNotification({
        type: "success",
        title: t("reports.downloadStarted"),
        message: `${relatorio.titulo} ${t("reports.downloading")}`,
      });
    } catch (errorValue) {
      const message = mensagemErro(errorValue);
      setError(message);
      showNotification({ type: "error", title: t("reports.downloadFailed"), message });
    } finally {
      setLoadingAction("");
    }
  }

  function baixarRelatorioAtivo() {
    if (!pdfBlob || !relatorioAtivo) {
      return;
    }

    baixarBlob(
      pdfBlob,
      nomeArquivoRelatorio(relatorioAtivo.tipo, ano, mes),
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

  return (
    <main className={styles.container} style={pageStyle}>
      <section className={styles.pageHeader}>
        <div className={styles.periodField} ref={pickerRef}>
          <span>{t("reports.reference")}</span>
          <button type="button" className={styles.periodControl} aria-haspopup="dialog"
            aria-expanded={pickerAberto} onClick={() => {
              setAnoVisivel(ano);
              setPickerAberto(value => !value);
            }}>
            <FaCalendarAlt aria-hidden="true" />
            <span>{new Intl.DateTimeFormat(lang === "pt" ? "pt-BR" : "en-US", { month: "long", year: "numeric" }).format(new Date(ano, mes - 1, 1))}</span>
          </button>
          {pickerAberto && (
            <div className={styles.monthPicker} role="dialog" aria-label={t("reports.reference")}>
              <div className={styles.monthPickerHeader}>
                <button type="button" aria-label={lang === "pt" ? "Ano anterior" : "Previous year"}
                  disabled={anoVisivel <= 2000} onClick={() => setAnoVisivel(value => value - 1)}><FaChevronLeft /></button>
                <strong>{anoVisivel}</strong>
                <button type="button" aria-label={lang === "pt" ? "Próximo ano" : "Next year"}
                  disabled={anoVisivel >= 2100} onClick={() => setAnoVisivel(value => value + 1)}><FaChevronRight /></button>
              </div>
              <div className={styles.monthPickerGrid}>
                {meses.map((nome, index) => (
                  <button type="button" key={index} aria-pressed={anoVisivel === ano && index + 1 === mes}
                    className={anoVisivel === ano && index + 1 === mes ? styles.selectedMonth : ""}
                    onClick={() => {
                      setPeriodo(`${anoVisivel}-${String(index + 1).padStart(2, "0")}`);
                      setPickerAberto(false);
                    }}>{nome}</button>
                ))}
              </div>
              <button type="button" className={styles.currentMonthButton} onClick={() => {
                setPeriodo(mesAtual()); setPickerAberto(false);
              }}>{lang === "pt" ? "Este mês" : "This month"}</button>
            </div>
          )}
        </div>
      </section>

      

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
                  disabled={Boolean(loadingAction)}
                >
                  <FaEye aria-hidden="true" />
                  {previewLoading ? t("reports.generating") : t("reports.preview")}
                </button>
                <button
                  type="button"
                  className={styles.downloadButton}
                  onClick={() => baixarRelatorio(relatorio)}
                  disabled={Boolean(loadingAction)}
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

      {modalOpen && relatorioAtivo && (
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
                  <p>{t("reports.generatingPdf")}</p>
                </div>
              ) : error ? (
                <div className={styles.previewFeedback}>
                  <button type="button" onClick={() => visualizarRelatorio(relatorioAtivo)}>
                    {t("reports.retry")}
                  </button>
                </div>
              ) : pdfBlob ? (
                <Suspense
                  fallback={(
                    <div className={styles.previewFeedback} role="status">
                      <span className={styles.spinner} aria-hidden="true" />
                      <p>{t("reports.preparing")}</p>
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
