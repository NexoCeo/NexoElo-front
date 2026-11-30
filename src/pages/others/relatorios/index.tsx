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
  type PeriodoRelatorio,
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

function dataLocal(date:Date) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; }
function periodoRapido(tipo:string, ano:number):PeriodoRelatorio {
  const fim=new Date(); const inicio=new Date(fim);
  if(tipo==="annual") return {inicio:`${ano}-01-01`,fim:`${ano}-12-31`};
  if(tipo==="week") inicio.setDate(inicio.getDate()-6);
  else if(tipo!=="today"){const dia=inicio.getDate();inicio.setDate(1);inicio.setMonth(inicio.getMonth()-Number(tipo));inicio.setDate(Math.min(dia,new Date(inicio.getFullYear(),inicio.getMonth()+1,0).getDate()));inicio.setDate(inicio.getDate()+1);}
  return {inicio:dataLocal(inicio),fim:dataLocal(fim)};
}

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
  const [modoPeriodo,setModoPeriodo]=useState("month");
  const [datas,setDatas]=useState<PeriodoRelatorio>(()=>periodoRapido("today",new Date().getFullYear()));
  const [categoria,setCategoria]=useState("all");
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

  const relatoriosTraduzidos = [...relatorios.map((item, index) => ({...item,
    titulo: [t("reports.financial"), t("reports.services"), t("reports.monthly")][index],
    descricao: [t("reports.financialDesc"), t("reports.servicesDesc"), t("reports.monthlyDesc")][index],
    observacao: [t("reports.financialNote"), t("reports.servicesNote"), t("reports.monthlyNote")][index],
  })),...novosRelatorios.map(([tipo,pt,en,descPt,descEn,tom]):RelatorioConfig=>({tipo,titulo:lang==="pt"?pt:en,descricao:lang==="pt"?descPt:descEn,observacao:lang==="pt"?"Dados do período selecionado":"Selected period data",tom,icone:tom==="financeiro"?<FaFileInvoiceDollar/>:tom==="agenda"?<FaCalendarAlt/>:<FaChartBar/>}))].filter(r=>categoria==="all"||r.tom===categoria);

  const [ano, mes] = useMemo(
    () => periodo.split("-").map((value) => Number(value)),
    [periodo],
  );
  const intervalo = modoPeriodo==="month"?undefined:modoPeriodo==="custom"?datas:periodoRapido(modoPeriodo,ano);
  const periodoValido = !intervalo || Boolean(intervalo.inicio && intervalo.fim && intervalo.inicio<=intervalo.fim && (Date.parse(intervalo.fim)-Date.parse(intervalo.inicio))/86400000<=731);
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
          <label className={styles.periodField}>{lang==="pt"?"Período":"Period"}
            <select className={styles.periodControl} value={modoPeriodo} onChange={e=>{setModoPeriodo(e.target.value);setPickerAberto(false);}} disabled={Boolean(loadingAction)}>
              {([["month","Mês de referência","Reference month"],["today","Hoje","Today"],["week","Últimos 7 dias","Last 7 days"],["3","Últimos 3 meses","Last 3 months"],["6","Últimos 6 meses","Last 6 months"],["12","Últimos 12 meses","Last 12 months"],["24","Últimos 24 meses","Last 24 months"],["annual","Anual","Annual"],["custom","Personalizado","Custom"]] as const).map(([v,pt,en])=><option key={v} value={v}>{lang==="pt"?pt:en}</option>)}
            </select>
          </label>
          {modoPeriodo==="annual"&&<label className={styles.periodField}>{lang==="pt"?"Ano":"Year"}<select className={styles.periodControl} value={ano} onChange={e=>setPeriodo(e.target.value+"-01")}>{Array.from({length:31},(_,i)=>new Date().getFullYear()-i).map(y=><option key={y}>{y}</option>)}</select></label>}
          {modoPeriodo==="custom"&&<div className={styles.dateRange}><label>{lang==="pt"?"Início":"Start"}<input className={styles.periodControl} type="date" value={datas.inicio} onChange={e=>setDatas({...datas,inicio:e.target.value})}/></label><label>{lang==="pt"?"Fim":"End"}<input className={styles.periodControl} type="date" value={datas.fim} onChange={e=>setDatas({...datas,fim:e.target.value})}/></label></div>}
        {modoPeriodo==="month"&&<div className={styles.periodField} ref={pickerRef}>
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
        </div>}
        <label className={styles.periodField}>{lang==="pt"?"Categoria":"Category"}<select className={styles.periodControl} value={categoria} onChange={e=>setCategoria(e.target.value)}>{[["all","Todas","All"],["financeiro","Financeiro","Financial"],["servicos","Clientes e serviços","Customers and services"],["agenda","Operacional e gerencial","Operations and management"]].map(([v,pt,en])=><option value={v} key={v}>{lang==="pt"?pt:en}</option>)}</select></label>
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
