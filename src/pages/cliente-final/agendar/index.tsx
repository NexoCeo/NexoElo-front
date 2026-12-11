import { formatPersonName } from "@/context/UserContext";
import LoadingState from "@/components/loading-state";
import { useTheme } from "@/context/ThemeContext";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePageRevalidation } from "@/hooks/usePageRevalidation";
import { isAxiosError } from "axios";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  FaBuilding,
  FaCalendarAlt,
  FaCalendarCheck,
  FaCut,
  FaCheck,
  FaArrowLeft,
  FaArrowRight,
  FaSearch,
  FaStore,
  FaClock,
  FaImage,
  FaUser,
  FaExchangeAlt,
  FaLayerGroup,
  FaTag,
  FaTimes,
  FaUserPlus,
  FaChevronLeft,
  FaChevronRight,
  FaPen,
} from "react-icons/fa";
import {
  criarAgendamento,
  listarHorariosDisponiveis,
  listarProfissionaisAgendamento,
  listarResponsaveisAgendamento,
} from "@/services/agendamento-service";
import { obterAgendaPublica } from "@/services/agenda-publica-service";
import {
  calcularTotalOnline, consultarPagamentoPublico, iniciarPagamentoOnline, registrarPagamentoPresencial,
  type ConfiguracaoPagamento, type MeioOnline
} from "@/services/pagamentos-agendamento-service";
import { getClienteFinalUser } from "@/services/cliente-final-auth-token";
import {
  listarServicosPorEmpresa,
  listarServicosPorProfissional,
} from "@/services/servico-service";
import type {
  HorarioDisponivel,
  ProfissionalAgendamento,
  ResponsavelAgendamento,
} from "@/types/agendamento";
import type { Servico } from "@/types/servico";
import {
  defaultProfileImg,
  getProfileImageUrl,
  getUploadedImageUrl,
} from "@/components/header/profile-image";
import styles from "./style.module.css";
import { useLanguage } from "@/context/LanguageContext";
import { useNotification } from "@/context/NotificationContext";

type ApiError = string | {
  erro?: string;
  message?: string;
  title?: string;
};

type BookingSection = "responsavel" | "profissional" | "servico" | "horario" | "confirmacao";

type SelectedService = { profissionalId: number; servico: Servico };
type BookingDraft = {
  selecoes?: SelectedService[];
  responsavelId: number;
  profissionalId: number;
  servicoId: number;
  servicoIds?: number[];
  dataSelecionada: string;
  dataAgendamento: string;
  expandedSection: BookingSection;
};

const bookingSections: BookingSection[] = ["responsavel", "profissional", "servico", "horario", "confirmacao"];

function readBookingDraft(key: string): BookingDraft | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== "object") return null;
    const draft = saved as Partial<BookingDraft>;
    if (![draft.responsavelId, draft.profissionalId, draft.servicoId].every(
      (value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    )) return null;
    if (typeof draft.dataSelecionada !== "string" ||
        (draft.dataSelecionada !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(draft.dataSelecionada)) ||
        typeof draft.dataAgendamento !== "string" ||
        typeof draft.expandedSection !== "string" ||
        !bookingSections.includes(draft.expandedSection as BookingSection)) return null;
    if (draft.servicoIds !== undefined && (!Array.isArray(draft.servicoIds) || !draft.servicoIds.every(id => Number.isSafeInteger(id) && id > 0))) return null;
    if (draft.selecoes && (!Array.isArray(draft.selecoes) || !draft.selecoes.every(item => Number.isSafeInteger(item.profissionalId) && item.profissionalId > 0 && Number.isSafeInteger(item.servico?.Id)))) return null;
    return draft as BookingDraft;
  } catch {
    return null;
  }
}


function getApiError(data?: ApiError) {
  if (!data) {
    return "Nao foi possivel criar o agendamento.";
  }

  if (typeof data === "string") {
    return data;
  }

  return data.erro || data.message || data.title || "Nao foi possivel criar o agendamento.";
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

function toDateInputValue(date: Date) {
  const offset = date.getTimezoneOffset();
  const localDate = new Date(date.getTime() - offset * 60 * 1000);
  return localDate.toISOString().slice(0, 10);
}


function parseBookingDay(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function shiftBookingDay(value: string, count: number) {
  const day = parseBookingDay(value);
  day.setDate(day.getDate() + count);
  return toDateInputValue(day);
}

function startBookingWeek(value: string) {
  const day = parseBookingDay(value);
  day.setDate(day.getDate() - (day.getDay() + 6) % 7);
  return toDateInputValue(day);
}

function ProfilePhoto({ source, name }: { source?: string; name: string }) {
  return (
    <span className={styles.profilePhoto}>
      <img
        src={getProfileImageUrl(source)}
        alt={`Foto de ${name}`}
        onError={(event) => {
          if (!event.currentTarget.src.endsWith(defaultProfileImg)) {
            event.currentTarget.src = defaultProfileImg;
          }
        }}
      />
    </span>
  );
}


type BookingChoiceKind = "EMPRESA" | "AUTONOMO" | "PROFISSIONAL";

/** O mesmo card é usado na descoberta de prestadores e na escolha do profissional. */
function BookingChoiceCard({
  name,
  photo,
  kind,
  onSelect,
}: {
  name: string;
  photo?: string;
  kind: BookingChoiceKind;
  onSelect: () => void;
}) {
  const isCompany = kind === "EMPRESA";
  const label = isCompany ? "Empresa" : kind === "AUTONOMO" ? "Autônomo" : "Profissional";
  return (
    <button
      type="button"
      className={`${styles.providerCard} ${styles.bookingChoiceCard}`}
      onClick={onSelect}
    >
      <ProfilePhoto source={photo} name={name} />
      <span className={styles.providerDetails}>
        <strong>{formatPersonName(name)}</strong>
        <span className={styles.bookingChoiceType}>
          {isCompany ? <FaBuilding aria-hidden="true" /> : <FaUser aria-hidden="true" />}
          <span className={`${styles.bookingChoiceBadge} ${isCompany ? styles.bookingChoiceCompany : styles.bookingChoicePerson}`}>
            {label}
          </span>
        </span>
        <span className={styles.providerHint}>
          <FaCalendarAlt aria-hidden="true" />
          <span>Conhecer serviços e horários</span>
        </span>
      </span>
      <span className={styles.bookingChoiceArrow} aria-hidden="true">
        <FaArrowRight />
      </span>
    </button>
  );
}

function ServicePhoto({ source, name }: { source?: string; name: string }) {
  const imageUrl = getUploadedImageUrl(source);

  return (
    <span className={styles.servicePhoto}>
      <FaImage aria-hidden="true" />
      {imageUrl && (
        <img
          src={imageUrl}
          alt={`Imagem do servico ${name}`}
          onError={(event) => event.currentTarget.remove()}
        />
      )}
    </span>
  );
}

export default function ClienteFinalAgendar() {
  const { themeName } = useTheme();
  const { t, lang } = useLanguage();
  const { username } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { showNotification } = useNotification();
  const cliente = getClienteFinalUser();
  const storageKey = `nexoelo-booking-draft:${cliente?.Id ?? "guest"}:${username ?? "marketplace"}`;
  // Agendar novamente inicia um novo fluxo no prestador original, sem reutilizar data/horário antigos.
  const [draft] = useState<BookingDraft | null>(() => {
    const routeState = location.state as { repeatBooking?: { responsavelId?: number } } | null;
    const responsavelId = routeState?.repeatBooking?.responsavelId;
    if (typeof responsavelId === "number" && Number.isSafeInteger(responsavelId) && responsavelId > 0) {
      return {
        responsavelId,
        profissionalId: 0,
        servicoId: 0,
        servicoIds: [],
        dataSelecionada: "",
        dataAgendamento: "",
        expandedSection: "responsavel",
      };
    }
    return readBookingDraft(storageKey);
  });
  const [responsaveis, setResponsaveis] = useState<ResponsavelAgendamento[]>([]);
  const [profissionais, setProfissionais] = useState<ProfissionalAgendamento[]>([]);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [horariosDisponiveis, setHorariosDisponiveis] = useState<HorarioDisponivel[]>([]);
  const [responsavelId, setResponsavelId] = useState(draft?.responsavelId ?? 0);
  const [profissionalId, setProfissionalId] = useState(draft?.profissionalId ?? 0);
  const [selecoes, setSelecoes] = useState<SelectedService[]>(draft?.selecoes ?? []);
  const [servicoIds, setServicoIds] = useState<number[]>(draft?.selecoes?.length ? draft.selecoes.map(item => item.servico.Id) : draft?.servicoIds?.length ? draft.servicoIds : draft?.servicoId ? [draft.servicoId] : []);
  const servicoId = servicoIds[0] ?? 0;
  const [dataSelecionada, setDataSelecionada] = useState(draft?.dataSelecionada ?? "");
  const [dataAgendamento, setDataAgendamento] = useState(draft?.dataAgendamento ?? "");
  const [refreshHorarios, setRefreshHorarios] = useState(0);
  const serviceDockRef = useRef<HTMLDivElement | null>(null);
  const [serviceDockHeight, setServiceDockHeight] = useState(0);
  const [loading, setLoading] = useState(false);
  const [configPagamento, setConfigPagamento] = useState<ConfiguracaoPagamento | null>(null);
  const [loadingPagamento, setLoadingPagamento] = useState(false);
  const [metodoPagamento, setMetodoPagamento] = useState<"PRESENCIAL" | "ONLINE">("PRESENCIAL");
  const [meioOnline,setMeioOnline] = useState<MeioOnline>("PIX");
  const [loadingResponsaveis, setLoadingResponsaveis] = useState(false);
  const [loadingProfissionais, setLoadingProfissionais] = useState(false);
  const [loadingServicos, setLoadingServicos] = useState(false);
  const [loadingHorarios, setLoadingHorarios] = useState(false);
  const [, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [expandedSection, setExpandedSection] = useState<BookingSection | null>(draft?.expandedSection ?? "responsavel");
  const [buscaPrestador, setBuscaPrestador] = useState("");
  const [filtroPrestador, setFiltroPrestador] = useState<"TODOS" | "EMPRESA" | "AUTONOMO">("TODOS");
  usePageRevalidation(() => setRefreshHorarios(value => value + 1), {
    enabled: Boolean(dataSelecionada) && Boolean(servicoId) && !loading,
  });


  const selectedResponsavel = responsaveis.find(
    (responsavel) => responsavel.Id === responsavelId,
  );
  const selectedHorario = horariosDisponiveis.find(
    (horario) => horario.DataAgendamento === dataAgendamento,
  );
  const selectedProfissional = profissionais.find(
    (profissional) => profissional.Id === profissionalId,
  );
  const selectedServicos = responsavelId && selectedResponsavel?.TipoUsuario === "EMPRESA" && selecoes.length
    ? selecoes.map(item => item.servico)
    : servicoIds.map(id => servicos.find(servico => servico.Id === id)).filter((servico): servico is Servico => Boolean(servico));
  const atendimentos = selecoes.map(item => ({ ServicoId: item.servico.Id, ProfissionalId: item.profissionalId }));
  const multiplosProfissionais = new Set(atendimentos.map(item => item.ProfissionalId)).size > 1;
  const totalValor = selectedServicos.reduce((total, servico) => total + Number(servico.Valor || 0), 0);
  const pixDisponivel=configPagamento?.PixDisponivel!==false;
  const cartaoDisponivel=configPagamento?.CartaoDisponivel!==false;
  const meioEfetivo:MeioOnline=meioOnline==="PIX"&&!pixDisponivel&&cartaoDisponivel?"CREDIT_CARD":meioOnline==="CREDIT_CARD"&&!cartaoDisponivel&&pixDisponivel?"PIX":meioOnline;
  const totalOnline = configPagamento && (meioEfetivo==="PIX"?pixDisponivel:cartaoDisponivel) ? calcularTotalOnline(totalValor, configPagamento, meioEfetivo) : null;
  const totalDuracao = selectedServicos.reduce((total, servico) => total + Number(servico.TempoEstimadoMinutos || 0), 0);
  const responsavelEhEmpresa = selectedResponsavel?.TipoUsuario === "EMPRESA";
  const minDate = useMemo(() => toDateInputValue(new Date()), []);
  const [visibleWeek, setVisibleWeek] = useState(() => startBookingWeek(draft?.dataSelecionada || minDate));
  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, index) => shiftBookingDay(visibleWeek, index)),
    [visibleWeek],
  );
  const calendarMonth = useMemo(() => {
    const value = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" })
      .format(parseBookingDay(weekDates[3]));
    return value[0].toLocaleUpperCase("pt-BR") + value.slice(1);
  }, [weekDates]);
  const canGoPreviousWeek = visibleWeek > startBookingWeek(minDate);
  const returnUrl = location.pathname + location.search;
  const loginUrl = "/cliente-final/login?redirectTo=" + encodeURIComponent(returnUrl);
  const prestadoresFiltrados = responsaveis.filter((item) =>
    item.Nome.toLocaleLowerCase("pt-BR").includes(buscaPrestador.trim().toLocaleLowerCase("pt-BR")) &&
    (filtroPrestador === "TODOS" || item.TipoUsuario === filtroPrestador),
  );
  const etapaAtual = expandedSection ?? "confirmacao";
  const activeProgressStep = etapaAtual === "confirmacao" ? 3
    : etapaAtual === "horario" || (responsavelEhEmpresa && etapaAtual === "servico") ? 2 : 1;
  const serviceDockActive = etapaAtual === "servico" && selectedServicos.length > 0;
  const bookingActionActive = etapaAtual === "horario" || etapaAtual === "confirmacao";

  // O espaço reservado abaixo do catálogo corresponde exatamente à altura real
  // do rodapé. Assim, nenhum serviço fica atrás dos botões em telas pequenas.
  useEffect(() => {
    if (!serviceDockActive || !serviceDockRef.current) return;
    const dock = serviceDockRef.current;
    const measure = () => {
      const height = Math.ceil(dock.getBoundingClientRect().height);
      if (height > 0) setServiceDockHeight(height);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    return () => observer.disconnect();
  }, [serviceDockActive, selectedServicos.length]);

  useEffect(() => {
    try {
      if (success) {
        sessionStorage.removeItem(storageKey);
      } else {
        sessionStorage.setItem(storageKey, JSON.stringify({
          responsavelId, profissionalId, servicoId, servicoIds, selecoes, dataSelecionada,
          dataAgendamento, expandedSection: etapaAtual,
        } satisfies BookingDraft));
      }
    } catch {
      // O agendamento continua funcionando mesmo com armazenamento indisponivel.
    }
  }, [storageKey, responsavelId, profissionalId, servicoId, servicoIds, selecoes, dataSelecionada, dataAgendamento, etapaAtual, success]);

  useEffect(() => {
    if (!responsavelId) { setConfigPagamento(null); return; }
    let active = true;
    setLoadingPagamento(true);
    setConfigPagamento(null);
    void consultarPagamentoPublico(responsavelId)
      .then(config => {
        if (!active) return;
        setConfigPagamento(config);
        setMetodoPagamento(config.Modalidade === "ONLINE" ? "ONLINE" : "PRESENCIAL");
      })
      .catch(() => {
        if (active) showNotification({
          type: "error", title: "Pagamento indisponível",
          message: "Não foi possível consultar as formas de pagamento deste estabelecimento."
        });
      })
      .finally(() => { if(active) setLoadingPagamento(false); });
    return () => { active = false; };
  }, [responsavelId, showNotification]);

  const dataFormatada = dataSelecionada ? new Intl.DateTimeFormat(lang === "pt" ? "pt-BR" : "en-US", { day: "2-digit", month: "long", year: "numeric" }).format(new Date(dataSelecionada + "T12:00:00")) : "";

  useEffect(() => {
    let active = true;

    async function loadResponsaveis() {
      try {
        setLoadingResponsaveis(true);
        setError("");
        const data = username
          ? [await obterAgendaPublica(username)].map((agenda) => ({
              Id: agenda.UsuarioId,
              Nome: agenda.Nome,
              Email: "",
              Telefone: "",
              TipoUsuario: agenda.TipoUsuario,
              Slug: agenda.Slug,
              FotoPerfil: agenda.FotoPerfil,
            }))
          : await listarResponsaveisAgendamento();

        if (active) {
          setResponsaveis(data);
          if (username && data[0]) {
            if (draft?.responsavelId !== data[0].Id) {
              setResponsavelId(data[0].Id);
              setProfissionalId(0);
              setServicoIds([]);
              setSelecoes([]);
              setDataSelecionada("");
              setDataAgendamento("");
              setExpandedSection(data[0].TipoUsuario === "EMPRESA" ? "profissional" : "servico");
            }
          } else if (draft?.responsavelId && !data.some(item => item.Id === draft.responsavelId)) {
            setResponsavelId(0);
            setProfissionalId(0);
            setServicoIds([]);
            setDataSelecionada("");
            setDataAgendamento("");
            setExpandedSection("responsavel");
          }
        }
      } catch {
        if (active) {
          const message = "Nao foi possivel carregar os prestadores.";
          setError(message);
          showNotification({ type: "error", title: "Prestadores indisponiveis", message });
        }
      } finally {
        if (active) {
          setLoadingResponsaveis(false);
        }
      }
    }

    void loadResponsaveis();

    return () => {
      active = false;
    };
  }, [showNotification, username]);

  useEffect(() => {
    let active = true;

    setProfissionais([]);

    if (!responsavelId || !responsavelEhEmpresa) {
      setLoadingProfissionais(false);
      return () => {
        active = false;
      };
    }

    async function loadProfissionais() {
      try {
        setLoadingProfissionais(true);
        setError("");
        const data = await listarProfissionaisAgendamento(responsavelId);

        if (active) {
          setProfissionais(data);
          if (profissionalId && !data.some(item => item.Id === profissionalId)) {
            setProfissionalId(0);
            setServicoIds([]);
            setDataSelecionada("");
            setDataAgendamento("");
            setExpandedSection("profissional");
          }
        }
      } catch {
        if (active) {
          const message = "Nao foi possivel carregar os profissionais da empresa.";
          setError(message);
          showNotification({ type: "error", title: "Profissionais indisponiveis", message });
        }
      } finally {
        if (active) {
          setLoadingProfissionais(false);
        }
      }
    }

    void loadProfissionais();

    return () => {
      active = false;
    };
  }, [responsavelEhEmpresa, responsavelId, showNotification]);

  useEffect(() => {
    let active = true;

    setServicos([]);

    if (!responsavelId || !selectedResponsavel || (responsavelEhEmpresa && (!profissionalId || !selectedProfissional))) {
      setLoadingServicos(false);
      return () => {
        active = false;
      };
    }

    async function loadServicos() {
      try {
        setLoadingServicos(true);
        setError("");

        const data = responsavelEhEmpresa
          ? await listarServicosPorProfissional(profissionalId, responsavelId)
          : await listarServicosPorEmpresa(responsavelId);

        if (active) {
          setServicos(data);
          if (!responsavelEhEmpresa) {
            const validos = servicoIds.filter(id => data.some(item => item.Id === id));
            if (validos.length !== servicoIds.length) {
              setServicoIds(validos);
              resetSchedule();
              setExpandedSection("servico");
            }
          } else {
            // Outros profissionais mantêm suas seleções ao trocar de catálogo.
            setSelecoes(previous => {
              const validos = previous.filter(item =>
                item.profissionalId !== profissionalId || data.some(servico => servico.Id === item.servico.Id));
              if (validos.length !== previous.length) {
                setServicoIds(validos.map(item => item.servico.Id));
                setDataAgendamento("");
              }
              return validos;
            });
          }
        }
      } catch {
        if (active) {
          const message = "Nao foi possivel carregar os servicos.";
          setError(message);
          showNotification({ type: "error", title: "Servicos indisponiveis", message });
        }
      } finally {
        if (active) {
          setLoadingServicos(false);
        }
      }
    }

    void loadServicos();

    return () => {
      active = false;
    };
  }, [profissionalId, responsavelEhEmpresa, responsavelId, selectedResponsavel, selectedProfissional, showNotification]);

  useEffect(() => {
    let active = true;

    setHorariosDisponiveis([]);

    if (
      !responsavelId ||
      !selectedResponsavel ||
      !servicoId ||
      selectedServicos.length !== servicoIds.length ||
      !dataSelecionada ||
      (responsavelEhEmpresa && !profissionalId)
    ) {
      setLoadingHorarios(false);
      return () => {
        active = false;
      };
    }

    async function loadHorarios() {
      try {
        setLoadingHorarios(true);
        setError("");
        const data = await listarHorariosDisponiveis({
          responsavelId,
          profissionalId: responsavelEhEmpresa ? profissionalId : undefined,
          servicoId,
          servicoIds,
          atendimentos: responsavelEhEmpresa ? atendimentos : undefined,
          data: dataSelecionada,
        });

        if (active) {
          setHorariosDisponiveis(data);
          if (dataAgendamento && !data.some(item => item.DataAgendamento === dataAgendamento)) {
            setDataAgendamento("");
            setExpandedSection("horario");
          }
        }
      } catch {
        if (active) {
          const message = "Nao foi possivel carregar os horarios disponiveis.";
          setError(message);
          showNotification({ type: "error", title: "Horarios indisponiveis", message });
        }
      } finally {
        if (active) {
          setLoadingHorarios(false);
        }
      }
    }

    void loadHorarios();

    return () => {
      active = false;
    };
  }, [
    dataSelecionada,
    profissionalId,
    refreshHorarios,
    responsavelEhEmpresa,
    responsavelId,
    selectedResponsavel,
    // Ao restaurar um rascunho os serviços chegam após o prestador.
    // Revalidar a disponibilidade quando o catálogo terminar de carregar.
    servicos,
    servicoIds.join(','),
    selecoes.map(item => `${item.profissionalId}:${item.servico.Id}`).join(','),
    servicoId,
    showNotification,
  ]);

  function resetSchedule() {
    setDataSelecionada("");
    setDataAgendamento("");
    setHorariosDisponiveis([]);
  }

  function handleResponsavelChange(nextResponsavelId: number) {
    const nextResponsavel = responsaveis.find(
      (responsavel) => responsavel.Id === nextResponsavelId,
    );
    setResponsavelId(nextResponsavelId);
    setProfissionais([]);
    setProfissionalId(0);
    setServicos([]);
    setServicoIds([]);
    setSelecoes([]);
    resetSchedule();
    setError("");
    setSuccess("");
    setExpandedSection(nextResponsavel?.TipoUsuario === "EMPRESA" ? "profissional" : "servico");
  }

  function handleProfissionalChange(nextProfissionalId: number) {
    setProfissionalId(nextProfissionalId);
    setServicos([]);
    // Preserva serviços escolhidos dos outros profissionais.
    resetSchedule();
    setError("");
    setSuccess("");
    setExpandedSection("servico");
  }

  function handleServicoChange(nextServicoId: number) {
    if (responsavelEhEmpresa) {
      const escolhido = servicos.find(item => item.Id === nextServicoId);
      if (!escolhido || !profissionalId) return;
      const existente = selecoes.some(item => item.servico.Id === nextServicoId);
      const proximas = existente
        ? selecoes.filter(item => item.servico.Id !== nextServicoId)
        : [...selecoes, { profissionalId, servico: escolhido }];
      if (proximas.length > 12) {
        showNotification({ type: "warning", title: "Limite de serviços", message: "Selecione até 12 serviços por agendamento." });
        return;
      }
      setSelecoes(proximas);
      setServicoIds(proximas.map(item => item.servico.Id));
    } else {
      setServicoIds(current => current.includes(nextServicoId)
        ? current.filter(id => id !== nextServicoId)
        : [...current, nextServicoId]);
    }
    resetSchedule();
    setError("");
    setSuccess("");
  }

  function removeSelectedService(serviceId: number) {
    // O serviço pode pertencer a outro profissional e não estar no catálogo atual.
    if (responsavelEhEmpresa) {
      const remaining = selecoes.filter(item => item.servico.Id !== serviceId);
      setSelecoes(remaining);
      setServicoIds(remaining.map(item => item.servico.Id));
    } else {
      setServicoIds(current => current.filter(id => id !== serviceId));
    }
    resetSchedule();
    setError("");
    setSuccess("");
  }

  function advanceToSchedule() {
    if (servicoIds.length === 0) {
      showNotification({ type: "warning", title: "Selecione um serviço", message: "Escolha pelo menos um atendimento." });
      return;
    }
    const nextDate = dataSelecionada && dataSelecionada >= minDate ? dataSelecionada : minDate;
    if (nextDate !== dataSelecionada) handleDataChange(nextDate);
    setVisibleWeek(startBookingWeek(nextDate));
    setExpandedSection("horario");
  }

  function handleDataChange(nextDate: string) {
    if (nextDate && nextDate < minDate) return;
    setDataSelecionada(nextDate);
    if (nextDate) setVisibleWeek(startBookingWeek(nextDate));
    setDataAgendamento("");
    setError("");
    setSuccess("");
  }

  function moveCalendarWeek(direction: -1 | 1) {
    const nextWeek = shiftBookingDay(visibleWeek, direction * 7);
    if (nextWeek < startBookingWeek(minDate)) return;
    const nextDate = nextWeek < minDate ? minDate : nextWeek;
    setVisibleWeek(nextWeek);
    handleDataChange(nextDate);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!cliente?.Id) {
      navigate(loginUrl);
      return;
    }

    if (!responsavelId) {
      const message = "Selecione um autonomo ou uma empresa.";
      setError(message);
      showNotification({ type: "warning", title: "Prestador nao selecionado", message });
      return;
    }

    if (responsavelEhEmpresa && !profissionalId) {
      const message = "Selecione o profissional que vai atender.";
      setError(message);
      showNotification({ type: "warning", title: "Profissional nao selecionado", message });
      return;
    }

    if (!servicoId) {
      const message = "Selecione um servico.";
      setError(message);
      showNotification({ type: "warning", title: "Servico nao selecionado", message });
      return;
    }

    if (!dataAgendamento || !selectedHorario) {
      const message = "Selecione um dos horarios disponiveis.";
      setError(message);
      showNotification({ type: "warning", title: "Horario nao selecionado", message });
      return;
    }

    if (!configPagamento || loadingPagamento ||
        (metodoPagamento === "ONLINE" && (!configPagamento.OnlineDisponivel || !totalOnline)) ||
        (metodoPagamento === "PRESENCIAL" && configPagamento.Modalidade === "ONLINE")) {
      showNotification({type:"warning",title:"Selecione a forma de pagamento",message:"Esta modalidade não está disponível para o estabelecimento."});
      return;
    }

    try {
      setLoading(true);
      const criado = await criarAgendamento({
        ClienteId: cliente.Id,
        ResponsavelId: responsavelId,
        ProfissionalId: responsavelEhEmpresa ? (selecoes[0]?.profissionalId ?? profissionalId) : undefined,
        Atendimentos: responsavelEhEmpresa && selecoes.length ? atendimentos : undefined,
        ServicoId: servicoId,
        ServicoIds: servicoIds,
        DataAgendamento: dataAgendamento,
      });
      // A reserva existe antes do encaminhamento à Stripe.
      // Caso o checkout falhe, o cliente poderá retomar o pagamento no histórico.
      const data = criado as {Id?:number;id?:number};
      const idCriado = Number(data.Id ?? data.id);
      try {
        if (!Number.isInteger(idCriado) || idCriado <= 0) throw new Error("ID do agendamento indisponível.");
        if (metodoPagamento === "ONLINE") {
          await iniciarPagamentoOnline(idCriado, meioEfetivo, totalOnline!.total);
          return;
        }
        await registrarPagamentoPresencial(idCriado);
      } catch (paymentError) {
        if (isAxiosError<ApiError>(paymentError) && typeof paymentError.response?.data === "object" && paymentError.response?.data && "codigo" in paymentError.response.data && paymentError.response.data.codigo === "TOTAL_ALTERADO") {
          showNotification({type:"warning",title:"Valor atualizado",message:getApiError(paymentError.response.data)});
        }
        showNotification({
          type:"warning", title:"Agendamento criado",
          message:"A reserva foi feita, mas não foi possível registrar o pagamento. Consulte seu histórico para continuar."
        });
        navigate("/cliente-final/home", { replace: true });
        return;
      }
      // O agendamento foi confirmado pela API: nao manter o rascunho,
      // nem exibir uma etapa intermediaria de sucesso.
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // O redirecionamento nao depende do armazenamento do navegador.
      }
      showNotification({
        type: "success",
        title: "Agendamento confirmado",
        message: "Seu novo horario ja aparece no historico.",
      });
      navigate("/cliente-final/home", { replace: true });
    } catch (err) {
      if (isAxiosError<ApiError>(err)) {
        const message = getApiError(err.response?.data);
        setError(message);
        showNotification({ type: "error", title: "Agendamento nao criado", message });
      } else {
        const message = "Nao foi possivel criar o agendamento.";
        setError(message);
        showNotification({ type: "error", title: "Agendamento nao criado", message });
      }
      setRefreshHorarios((current) => current + 1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={`${styles.marketplace} ${responsavelId ? styles.bookingMarketplace : ""}`}>
      {!responsavelId && (
        <button type="button" className={styles.backToProviders} onClick={() => navigate(cliente ? "/cliente-final/home" : "/cliente-final/login")}>
          <FaArrowLeft aria-hidden="true" /> Voltar
        </button>
      )}
      {!responsavelId ? (
        <section className={styles.discovery}>
          <div className={styles.searchPanel}>
            <label className={styles.searchBox}>
              <FaSearch aria-hidden="true" />
              <span className={styles.visuallyHidden}>Buscar prestador</span>
              <input type="search" placeholder="Busque pelo nome do estabelecimento" value={buscaPrestador}
                onChange={(event) => setBuscaPrestador(event.target.value)} />
            </label>
            <div className={styles.filterPills} role="group" aria-label="Filtrar prestadores">
              {([
                ["TODOS", "Todos"],
                ["AUTONOMO", "Autônomos"],
                ["EMPRESA", "Empresas"],
              ] as const).map(([tipo, label]) => (
                <button type="button" key={tipo} className={filtroPrestador === tipo ? styles.filterSelected : ""}
                  aria-pressed={filtroPrestador === tipo} onClick={() => setFiltroPrestador(tipo)}>{label}</button>
              ))}
            </div>
          </div>
          <div className={styles.sectionHeading}>
            <div className={styles.discoveryHeadingText}>
              <div className={styles.discoveryHeadingTitle}>
                <FaStore aria-hidden="true" />
                <h2>Explore os prestadores</h2>
              </div>
              <p>Encontre o atendimento que combina com você</p>
            </div>
            {!loadingResponsaveis && (
              <span className={styles.discoveryResultCount} aria-live="polite">
                {prestadoresFiltrados.length} {prestadoresFiltrados.length === 1 ? "resultado" : "resultados"}
              </span>
            )}
          </div>
          {loadingResponsaveis ? <LoadingState label={t("client.providersLoading")} variant="client-providers" compact /> :
            responsaveis.length === 0 ? <p className={styles.emptyState}>{t("client.providersEmpty")}</p> :
            prestadoresFiltrados.length === 0 ? <p className={styles.emptyState}>Nenhum prestador corresponde à sua busca.</p> :
            <div className={styles.providerList}>
              {prestadoresFiltrados.map((responsavel) => (
                <BookingChoiceCard
                  key={responsavel.Id}
                  name={responsavel.Nome}
                  photo={responsavel.FotoPerfil}
                  kind={responsavel.TipoUsuario === "EMPRESA" ? "EMPRESA" : "AUTONOMO"}
                  onSelect={() => handleResponsavelChange(responsavel.Id)}
                />
              ))}
            </div>}
        </section>
      ) : (
        <section
          className={`${styles.bookingPage} ${serviceDockActive ? styles.bookingPageWithDock : ""} ${bookingActionActive ? styles.bookingPageWithAction : ""}`}
          style={serviceDockActive && serviceDockHeight ? { paddingBottom: serviceDockHeight + 20 } : undefined}
        >
          <button type="button" className={styles.backToProviders} onClick={() => {
            if (etapaAtual === "confirmacao") {
              setExpandedSection("horario");
            } else if (etapaAtual === "horario") {
              setExpandedSection("servico");
            } else if (etapaAtual === "servico" && responsavelEhEmpresa) {
              setExpandedSection("profissional");
            } else if (username) {
              // Ao sair de uma pagina acessada por slug, volte a listagem existente.
              try {
                sessionStorage.removeItem(storageKey);
                sessionStorage.removeItem(`nexoelo-booking-draft:${cliente?.Id ?? "guest"}:marketplace`);
              } catch { /* Armazenamento opcional. */ }
              // Esta pagina e reutilizada entre as rotas com e sem slug.
              // Limpe o estado em memoria ANTES de trocar a URL para que a
              // tela de descoberta apareca no primeiro clique.
              handleResponsavelChange(0);
              setExpandedSection("responsavel");
              navigate("/cliente-final/agendar", { replace: true });
            } else {
              handleResponsavelChange(0);
            }
          }}>
            <FaArrowLeft aria-hidden="true" /> Voltar
          </button>
          <div className={styles.providerHero}>
            <div className={styles.heroBackdrop} aria-hidden="true" />
            <div className={styles.heroContent}>
              <ProfilePhoto source={selectedResponsavel?.FotoPerfil} name={selectedResponsavel?.Nome ?? "Prestador"} />
              <div>
                <h2>{formatPersonName(selectedResponsavel?.Nome ?? "")}</h2>
                <span className={styles.heroBadge}>{responsavelEhEmpresa ? <><FaBuilding /> Empresa</> : <><FaUser /> Profissional autônomo</>}</span>
              </div>
            </div>
          </div>

          <ol className={styles.bookingProgress} aria-label="Etapas do agendamento">
            <li className={activeProgressStep === 1 ? styles.progressCurrent : ""}
              aria-current={activeProgressStep === 1 ? "step" : undefined}>
              1. {responsavelEhEmpresa ? "Profissional" : "Serviço"}
            </li>
            <li className={activeProgressStep === 2 ? styles.progressCurrent : ""}
              aria-current={activeProgressStep === 2 ? "step" : undefined}>
              2. {responsavelEhEmpresa ? "Serviço e horário" : "Data e horário"}
            </li>
            <li className={activeProgressStep === 3 ? styles.progressCurrent : ""}
              aria-current={activeProgressStep === 3 ? "step" : undefined}>
              3. Confirmar
            </li>
          </ol>

          <form className={styles.bookingForm} onSubmit={handleSubmit}>
            {responsavelEhEmpresa && etapaAtual === "profissional" && (
              <section className={`${styles.bookingPanel} ${styles.professionalSelectionPanel}`} data-testid="professional-selection-panel">
                <div className={styles.sectionHeading}><div><h2>Com quem deseja agendar?</h2><p>Selecione o profissional que vai atender você.</p></div></div>
                {loadingProfissionais ? <LoadingState label={t("client.professionalsLoading")} variant="client-professionals" compact /> :
                  profissionais.length === 0 ? <p className={styles.emptyState}>{t("client.professionalsEmpty")}</p> :
                  <div className={styles.providerList}>
                    {profissionais.map((profissional) => (
                      <BookingChoiceCard
                        key={profissional.Id}
                        name={profissional.Nome}
                        photo={profissional.FotoPerfil}
                        kind="PROFISSIONAL"
                        onSelect={() => handleProfissionalChange(profissional.Id)}
                      />
                    ))}
                  </div>}
              </section>
            )}

            {etapaAtual === "servico" && (
              <section className={styles.serviceSelectionPanel} aria-label="Escolha os serviços">
                <div className={styles.serviceSelectionHeader}>
                  <div>
                    <h2>Escolha os serviços</h2>
                    <p>{responsavelEhEmpresa && selectedProfissional
                      ? "Selecione os serviços desejados com " + formatPersonName(selectedProfissional.Nome) + "."
                      : "Selecione os serviços que deseja agendar."}</p>
                  </div>
                  {responsavelEhEmpresa && (
                    <button type="button" className={styles.switchProfessionalButton}
                      onClick={() => setExpandedSection("profissional")}>
                      <FaExchangeAlt aria-hidden="true" />
                      Trocar profissional
                    </button>
                  )}
                </div>

                {loadingServicos ? (
                  <LoadingState label={t("client.servicesLoading")} variant="client-services" compact />
                ) : servicos.length === 0 ? (
                  <p className={styles.emptyState}>{t("client.servicesEmpty")}</p>
                ) : (
                  <div className={styles.serviceOptions}>
                    {servicos.map((servico) => {
                      const selected = servicoIds.includes(servico.Id);
                      return (
                        <button
                          type="button"
                          key={servico.Id}
                          className={styles.serviceOption + (selected ? " " + styles.serviceOptionSelected : "")}
                          aria-pressed={selected}
                          onClick={() => handleServicoChange(servico.Id)}
                        >
                          <ServicePhoto source={servico.ImagemServico} name={servico.NomeServico} />
                          <span className={styles.serviceOptionBody}>
                            <strong>{servico.NomeServico}</strong>
                            <span className={styles.serviceOptionMeta}>
                              <span><FaClock aria-hidden="true" /> {servico.TempoEstimadoMinutos} min</span>
                              <span className={styles.serviceOptionSeparator} aria-hidden="true" />
                              <span><FaTag aria-hidden="true" /> {formatCurrency(servico.Valor)}</span>
                            </span>
                          </span>
                          <span className={styles.serviceOptionCheckbox} aria-hidden="true">
                            {selected && <FaCheck />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedServicos.length > 0 && (
                  <div ref={serviceDockRef} className={styles.serviceSelectionDock} data-testid="service-selection-dock">
                    <div className={styles.selectedSummaryFrame} data-testid="selected-services-summary-frame">
                    <section className={styles.selectedServicesPanel} aria-label="Serviços selecionados">
                      <h3>Serviços selecionados ({selectedServicos.length})</h3>
                      <div className={styles.selectedServicesList}>
                        {responsavelEhEmpresa
                          ? selecoes.map((item) => (
                            <div className={styles.selectedServiceItem} key={item.servico.Id}>
                              <ServicePhoto source={item.servico.ImagemServico} name={item.servico.NomeServico} />
                              <span className={styles.selectedServiceInfo}>
                                <strong>{item.servico.NomeServico}</strong>
                                <small>Com {formatPersonName(profissionais.find(pro => pro.Id === item.profissionalId)?.Nome ?? "Profissional")}</small>
                              </span>
                              <span className={styles.selectedServiceDuration}>
                                <FaClock aria-hidden="true" /> {item.servico.TempoEstimadoMinutos} min
                              </span>
                              <strong className={styles.selectedServicePrice}>{formatCurrency(item.servico.Valor)}</strong>
                              <button type="button" className={styles.removeSelectedService}
                                aria-label={"Remover " + item.servico.NomeServico}
                                onClick={() => removeSelectedService(item.servico.Id)}>
                                <FaTimes aria-hidden="true" />
                              </button>
                            </div>
                          ))
                          : selectedServicos.map((servico) => (
                            <div className={styles.selectedServiceItem} key={servico.Id}>
                              <ServicePhoto source={servico.ImagemServico} name={servico.NomeServico} />
                              <span className={styles.selectedServiceInfo}>
                                <strong>{servico.NomeServico}</strong>
                                <small>{formatPersonName(selectedResponsavel?.Nome ?? "")}</small>
                              </span>
                              <span className={styles.selectedServiceDuration}>
                                <FaClock aria-hidden="true" /> {servico.TempoEstimadoMinutos} min
                              </span>
                              <strong className={styles.selectedServicePrice}>{formatCurrency(servico.Valor)}</strong>
                              <button type="button" className={styles.removeSelectedService}
                                aria-label={"Remover " + servico.NomeServico}
                                onClick={() => removeSelectedService(servico.Id)}>
                                <FaTimes aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                      </div>
                      {responsavelEhEmpresa && (
                        <button type="button" className={styles.addOtherProfessionalButton}
                          onClick={() => setExpandedSection("profissional")}>
                          <FaUserPlus aria-hidden="true" />
                          Adicionar serviços de outro profissional
                          <FaArrowRight aria-hidden="true" />
                        </button>
                      )}
                    </section>

                    <section className={styles.bookingSelectionTotals} aria-label="Resumo do agendamento">
                      <div>
                        <FaLayerGroup aria-hidden="true" />
                        <strong>{selectedServicos.length} {selectedServicos.length === 1 ? "serviço" : "serviços"}</strong>
                      </div>
                      <div>
                        <FaClock aria-hidden="true" />
                        <span><strong>{totalDuracao} min</strong><small>Duração total</small></span>
                      </div>
                      <div>
                        <FaTag aria-hidden="true" />
                        <span><strong>{formatCurrency(totalValor)}</strong><small>Valor total</small></span>
                      </div>
                    </section>
                    </div>
                    <button type="button" className={styles.chooseTimeButton} onClick={advanceToSchedule}>
                      Escolher horário <FaArrowRight aria-hidden="true" />
                    </button>
                  </div>
                )}
              </section>
            )}

            {etapaAtual === "horario" && (
              <section className={`${styles.bookingPanel} ${styles.scheduleBookingPanel}`}>
                <div className={styles.sectionHeading}>
                  <div>
                    <h2>Escolha a data e o horário</h2>
                    <p>Horários atualizados conforme a disponibilidade do prestador.</p>
                  </div>
                </div>
                <div className={styles.scheduleServiceSummary}>
                  <span className={styles.scheduleServiceIcon}><FaTag aria-hidden="true" /></span>
                  <span className={styles.scheduleServiceDetails}>
                    <strong>{selectedServicos.map(item => item.NomeServico).join(" + ")}</strong>
                    <small>{totalDuracao} min · {formatCurrency(totalValor)} {multiplosProfissionais ? "· Vários profissionais" : ""}</small>
                  </span>
                  <button type="button" className={styles.scheduleEditServices}
                    onClick={() => setExpandedSection("servico")}>
                    <FaPen aria-hidden="true" /> Alterar serviços
                  </button>
                </div>

                <div className={styles.weeklySchedule}>
                  <div className={styles.weeklyCalendar}>
                    <div className={styles.weeklyScheduleHeading}>
                      <h3><FaCalendarAlt aria-hidden="true" /> Data</h3>
                      <div className={styles.calendarWeekNavigation}>
                        <button type="button" aria-label="Semana anterior"
                          disabled={!canGoPreviousWeek}
                          onClick={() => moveCalendarWeek(-1)}>
                          <FaChevronLeft aria-hidden="true" />
                        </button>
                        <strong aria-live="polite">{calendarMonth}</strong>
                        <button type="button" aria-label="Próxima semana"
                          onClick={() => moveCalendarWeek(1)}>
                          <FaChevronRight aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className={styles.weekdayGrid} role="group" aria-label="Escolher data no calendário">
                      {weekDates.map((day) => {
                        const date = parseBookingDay(day);
                        const isSelected = day === dataSelecionada;
                        const fullDate = new Intl.DateTimeFormat("pt-BR", {
                          weekday: "long", day: "numeric", month: "long", year: "numeric",
                        }).format(date);
                        return (
                          <button
                            type="button"
                            key={day}
                            className={`${styles.weekdayButton} ${isSelected ? styles.weekdayButtonSelected : ""}`}
                            aria-label={fullDate}
                            aria-pressed={isSelected}
                            disabled={day < minDate}
                            onClick={() => handleDataChange(day)}
                          >
                            <span>{new Intl.DateTimeFormat("pt-BR", { weekday: "short" })
                              .format(date).replace(".", "")}</span>
                            <strong>{date.getDate()}</strong>
                          </button>
                        );
                      })}
                    </div>
                    <label htmlFor="booking-date" className={styles.visuallyHidden}>Data</label>
                    <input id="booking-date" className={styles.visuallyHidden}
                      type="date" min={minDate} value={dataSelecionada}
                      style={{ colorScheme: themeName === "dark" ? "dark" : "light" }}
                      onChange={(event) => handleDataChange(event.target.value)}
                    />
                  </div>
                  <div className={styles.weeklyTimeSelection}>
                    <h3><FaClock aria-hidden="true" /> Horário</h3>
                    {!dataSelecionada ? (
                      <p className={styles.scheduleFeedback}>Selecione uma data para ver os horários disponíveis.</p>
                    ) : (
                      <div className={styles.scheduleRegion}>
                        <fieldset className={styles.scheduleFieldset} disabled={loadingHorarios}>
                          <legend className={styles.visuallyHidden}>{t("client.availableSlots")}</legend>
                          {loadingHorarios ? (
                            <LoadingState label={t("client.slotsLoading")} variant="client-slots" compact />
                          ) : horariosDisponiveis.length === 0 ? (
                            <p className={styles.scheduleFeedback}>{t("client.slotsEmpty")}</p>
                          ) : (
                            <div className={styles.timeGrid}>
                              {horariosDisponiveis.map((horario) => (
                                <button
                                  key={horario.DataAgendamento}
                                  type="button"
                                  className={dataAgendamento === horario.DataAgendamento
                                    ? styles.timeButtonSelected : styles.timeButton}
                                  aria-pressed={dataAgendamento === horario.DataAgendamento}
                                  onClick={() => {
                                    setDataAgendamento(horario.DataAgendamento);
                                    setError("");
                                    setSuccess("");
                                  }}
                                >
                                  {horario.Horario}
                                </button>
                              ))}
                            </div>
                          )}
                        </fieldset>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {etapaAtual === "confirmacao" && (
              <section className={`${styles.bookingPanel} ${styles.confirmationPanel}`}>
                {success ? (
                  <div className={styles.successPanel}><FaCheck aria-hidden="true" /><h2>Agendamento realizado!</h2><p>{success}</p>
                    <Link to="/cliente-final/home">Ver meus agendamentos</Link></div>
                ) : (
                  <>
                    <header className={styles.confirmationHeader}>
                      <FaCalendarCheck aria-hidden="true" />
                      <div>
                        <h2>Confirme seu agendamento</h2>
                        <p>Revise as informações abaixo antes de confirmar.</p>
                      </div>
                    </header>
                    <section className={styles.confirmationSummary} aria-label="Resumo da confirmação">
                      {!multiplosProfissionais && (
                        <div className={styles.confirmationRow}>
                          <span className={styles.confirmationIcon}><FaUser aria-hidden="true" /></span>
                          <span className={styles.confirmationInfo}>
                            <small>Profissional</small>
                            <strong>{formatPersonName(responsavelEhEmpresa
                              ? selectedProfissional?.Nome ?? "" : selectedResponsavel?.Nome ?? "")}</strong>
                          </span>
                        </div>
                      )}
                      <div className={styles.confirmationRow}>
                        <span className={styles.confirmationIcon}><FaCut aria-hidden="true" /></span>
                        <span className={styles.confirmationInfo}>
                          <small>Serviço(s)</small>
                          {responsavelEhEmpresa && multiplosProfissionais ? (
                            <span className={styles.confirmationServiceList}>
                              {selecoes.map(item => (
                                <span key={`${item.profissionalId}:${item.servico.Id}`}>
                                  <strong>{item.servico.NomeServico}</strong>
                                  <small>Com {formatPersonName(profissionais.find(
                                    profissional => profissional.Id === item.profissionalId,
                                  )?.Nome ?? "Profissional")}</small>
                                </span>
                              ))}
                            </span>
                          ) : (
                            <strong>{selectedServicos.map(item => item.NomeServico).join(" + ")}</strong>
                          )}
                        </span>
                      </div>
                      <div className={styles.confirmationTiming}>
                        <div className={styles.confirmationTimingItem}>
                          <span className={styles.confirmationIcon}><FaCalendarAlt aria-hidden="true" /></span>
                          <span className={styles.confirmationInfo}>
                            <small>Data e horário</small>
                            <strong>{dataFormatada} às {selectedHorario?.Horario}</strong>
                          </span>
                        </div>
                        <div className={styles.confirmationTimingItem}>
                          <span className={styles.confirmationIcon}><FaClock aria-hidden="true" /></span>
                          <span className={styles.confirmationInfo}>
                            <small>Duração total</small>
                            <strong>{totalDuracao} min</strong>
                          </span>
                        </div>
                      </div>
                      <div className={styles.confirmationTotal}>
                        <span className={styles.confirmationTotalLabel}>
                          <span className={styles.confirmationIcon}><FaTag aria-hidden="true" /></span>
                          Valor total
                        </span>
                        <strong>{formatCurrency(metodoPagamento === "ONLINE" && totalOnline
                          ? totalOnline.total : totalValor)}</strong>
                      </div>
                    </section>
                    <fieldset className={styles.paymentChoice}>
                      <legend>Como deseja pagar?</legend>
                      {loadingPagamento && <div role="status" aria-label={"Carregando formas de pagamento"} aria-busy="true" style={{display:"grid",gap:10,minWidth:0}}>{Array.from({length:2},(_,index)=><div key={index} aria-hidden="true" style={{height:48,borderRadius:9,background:"var(--theme-surface-muted, var(--theme-background2))",border:"1px solid var(--theme-bottom)"}} />)}</div>}
                      {!loadingPagamento && !configPagamento && <p>As opções de pagamento não estão disponíveis no momento.</p>}
                      {configPagamento && configPagamento.Modalidade !== "ONLINE" && (
                        <label><input type="radio" name="pagamento" checked={metodoPagamento === "PRESENCIAL"}
                          onChange={() => setMetodoPagamento("PRESENCIAL")} />
                          <span><strong>Pagar no estabelecimento</strong><small>Pagamento diretamente ao prestador após o atendimento.</small></span>
                        </label>
                      )}
                      {configPagamento && configPagamento.Modalidade !== "PRESENCIAL" && (
                        <label><input type="radio" name="pagamento" checked={metodoPagamento === "ONLINE"}
                          disabled={!configPagamento.OnlineDisponivel}
                          onChange={() => setMetodoPagamento("ONLINE")} />
                          <span><strong>Pagar agora pela Stripe</strong>
                            <small>{configPagamento.OnlineDisponivel ? "Pagamento com Pix ou cartão. O custo de processamento é acrescentado ao valor dos serviços." :
                              "O estabelecimento ainda não habilitou sua conta recebedora."}</small></span>
                        </label>
                      )}
                      {metodoPagamento === "ONLINE" && <div className={styles.confirmationPaymentBreakdown}>
                        <label>Forma de pagamento
                          <select value={meioEfetivo} onChange={e=>setMeioOnline(e.target.value as MeioOnline)}>
                            {pixDisponivel&&<option value="PIX">Pix</option>}{cartaoDisponivel&&<option value="CREDIT_CARD">Cartão de crédito à vista</option>}
                          </select>
                        </label>
                      </div>}
                      {metodoPagamento === "ONLINE" && totalOnline && (
                        <div className={styles.confirmationPaymentBreakdown}>
                          <span>Valor do agendamento <strong>{formatCurrency(totalOnline.valorServico)}</strong></span>
                          <span>Tarifa de processamento Stripe (estimada) <strong>{formatCurrency(totalOnline.tarifa)}</strong></span>
                          <span>Total a pagar <strong>{formatCurrency(totalOnline.total)}</strong></span>
                          <small>O total inclui a tarifa do meio selecionado. Nenhum valor adicional será cobrado pelo NexoElo neste pagamento.</small>
                        </div>
                      )}
                    </fieldset>
                    <button type="button" className={styles.confirmationChangeDate}
                      onClick={() => setExpandedSection("horario")}>
                      <FaPen aria-hidden="true" /> Alterar data ou horário
                    </button>
                  </>
                )}
              </section>
            )}

            
            

            {(etapaAtual === "horario" || etapaAtual === "confirmacao") && !success && (
              <div className={styles.bookingFooter} data-testid="booking-action-dock">
                {etapaAtual === "confirmacao" && <button type="submit" className={styles.footerConfirm}
                  disabled={loading || loadingHorarios || loadingPagamento || !configPagamento || !dataAgendamento || !selectedHorario || (metodoPagamento === "ONLINE" && !configPagamento.OnlineDisponivel)}>
                  {loading ? "Agendando..." : cliente ? "Confirmar agendamento" : "Entrar para agendar"}
                </button>}
                {etapaAtual === "horario" && (
                  <button
                    type="button"
                    className={styles.footerConfirm}
                    disabled={loadingHorarios || !dataAgendamento || !selectedHorario}
                    onClick={() => setExpandedSection("confirmacao")}
                  >
                    Continuar <FaArrowRight aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </form>
        </section>
      )}
    </main>
  );
}
