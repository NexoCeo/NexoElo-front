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

const novosRelatorios = [["comparativo-financeiro","Comparativo financeiro","Financial comparison","Compare a receita com o período anterior.","Compare revenue with the previous period.","financeiro"],["recorrencia-clientes","Recorrência de clientes","Customer recurrence","Clientes novos, recorrentes e sem retorno.","New, returning and inactive customers.","servicos"],["clientes-sem-retorno","Clientes sem retorno","Customers without return","Clientes atendidos anteriormente que não retornaram.","Previously served customers without a return.","servicos"],["perdas-financeiras","Perdas financeiras","Canceled service value","Valores brutos associados aos cancelamentos.","Gross value of canceled services.","financeiro"],["projecao-faturamento","Projeção de faturamento","Revenue projection","Estimativa baseada nos agendamentos futuros.","Estimate based on future bookings.","financeiro"],["ranking-clientes","Ranking de clientes","Customer ranking","Quantidade de atendimentos e valor por cliente.","Appointments and revenue by customer.","servicos"],["faturamento-servico","Faturamento por serviço","Revenue by service","Receita dos serviços concluídos.","Revenue from completed services.","financeiro"],["horarios-demanda","Horários de maior demanda","Peak demand","Distribuição dos agendamentos por dia e hora.","Appointments by weekday and hour.","agenda"],["desempenho-geral","Desempenho geral","Business performance","Indicadores financeiros, operacionais e de clientes.","Financial, operational and customer indicators.","agenda"],["nexo-insights","Nexo Insights","Nexo Insights","Oportunidades e alertas com base nos registros.","Opportunities and alerts based on records.","servicos"],["situacao-pagamentos","Situação dos pagamentos","Payment status","Pagamentos registrados por situação.","Recorded payments by status.","financeiro"]] as const;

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
  const [modalOpen, setModalOpen] = useState(false);
  const [relatorioAtivo, setRelatorioAtivo] = useState<RelatorioConfig | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [loadingAction, setLoadingAction] = useState("");
  const [error, setError] = useState("");

  const relatoriosTraduzidos = [...relatorios.map((item, index) => ({...item,
    titulo: [t("reports.financial"), t("reports.services"), t("reports.monthly")][index],
    descricao: [t("reports.financialDesc"), t("reports.servicesDesc"), t("reports.monthlyDesc")][index],
    observacao: [t("reports.financialNote"), t("reports.servicesNote"), t("reports.monthlyNote")][index],
  })),...novosRelatorios.map(([tipo,pt,en,descPt,descEn,tom]):RelatorioConfig=>({tipo,titulo:lang==="pt"?pt:en,descricao:lang==="pt"?descPt:descEn,observacao:lang==="pt"?"Dados do período selecionado":"Selected period data",tom,icone:tom==="financeiro"?<FaFileInvoiceDollar/>:tom==="agenda"?<FaCalendarAlt/>:<FaChartBar/>}))].filter(r=>categoria==="all"||r.tom===categoria);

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
      const arquivo = await gerarRelatorioPdf(relatorio.tipo, ano, mes, lang, intervalo);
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
      const arquivo = await gerarRelatorioPdf(relatorio.tipo, ano, mes, lang, intervalo);
      baixarBlob(arquivo, nomeArquivoRelatorio(relatorio.tipo, ano, mes, intervalo));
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

  return (
    <main className={styles.container} style={pageStyle}>
      <section className={styles.pageHeader}>
        <div className={styles.reportFilters}>
          <PeriodFilter filter={filter} disabled={Boolean(loadingAction)}/>
        <FilterDropdown className={styles.periodField} label={lang==="pt"?"Categoria":"Category"} icon={<FaChartBar/>} value={categoria} onChange={setCategoria} options={[[ "all","Todas","All"],["financeiro","Financeiro","Financial"],["servicos","Clientes e serviços","Customers and services"],["agenda","Operacional e gerencial","Operations and management"]].map(([value,pt,en])=>({value,label:lang==="pt"?pt:en}))}/>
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
                <h2>{relatorio.tipo==="agenda-mensal"&&intervalo?(lang==="pt"?"Agenda do período":"Calendar by period"):relatorio.titulo}</h2>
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
