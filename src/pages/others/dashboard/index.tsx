import { formatPersonName } from "@/context/UserContext";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FaArrowRight, FaCalendarDay, FaScrewdriverWrench, FaUser } from "react-icons/fa6";
import { useTheme } from "@/context/ThemeContext";
import { useNotification } from "@/context/NotificationContext";
import type { AgendaCardItem } from "@/components/cardClientes";
import LoadingState from "@/components/loading-state";
import {
  formatAgendaDateParam,
  listarAgendaPorData,
  listarAgendaPorPeriodo,
} from "@/services/agendamento-service";
import { getStoredUser } from "@/services/auth-token";
import { createAgendaRealtimeClient } from "@/services/agenda-realtime-service";
import { getRolePagePath } from "@/routes/role-paths";
import type { Agendamento } from "@/types/agendamento";
import styles from "./style.module.css";
import { useLanguage } from "@/context/LanguageContext";
import { usePageRevalidation } from "@/hooks/usePageRevalidation";
import { getUploadedImageUrl } from "@/components/header/profile-image";

type DashboardRange = "today" | "week";

function isScheduled(appointment: Agendamento) {
  return appointment.Status?.trim().toUpperCase() === "AGENDADO";
}

export type DashboardInitialAgenda = {
  appointments: Agendamento[];
  failed: boolean;
};

function weekRange(date: Date) {
  const start = new Date(date);
  const day = start.getDay();
  start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start, end };
}

// Salva somente a quantidade do último resultado para selecionar um skeleton
// coerente na próxima abertura da mesma agenda (usuário, data e período).
function dashboardCountCacheKey(
  userId: number,
  isProfessional: boolean,
  range: DashboardRange,
  date: Date,
) {
  const weekly = range === "week";
  const periodStart = weekly ? weekRange(date).start : date;
  return `nexoelo:dashboard-skeleton:v1:${isProfessional ? "professional" : "owner"}:${userId}:${weekly ? "week" : "today"}:${formatAgendaDateParam(periodStart)}`;
}

function readCachedCount(key: string): number | null {
  try {
    const value = window.sessionStorage.getItem(key);
    if (value === null) return null;
    const count = Number(value);
    return Number.isSafeInteger(count) && count >= 0 ? count : null;
  } catch {
    return null;
  }
}

function storeCachedCount(key: string, count: number) {
  try {
    window.sessionStorage.setItem(key, String(count));
  } catch {
    // O carregamento deve continuar mesmo se o storage estiver indisponível.
  }
}

function toCardItem(appointment: Agendamento, includeDate: boolean): AgendaCardItem {
  const date = new Date(appointment.DataAgendamento);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const prefix = includeDate
    ? `${new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit" }).format(date)} - `
    : "";

  return {
    Id: appointment.Id,
    cliente: formatPersonName(appointment.ClienteNome) || `Cliente #${appointment.ClienteId}`,
    servico: appointment.ServicoNome || `Servico #${appointment.ServicoId}`,
    profissional: formatPersonName(appointment.ProfissionalNome) || "Profissional",
    horario: `${prefix}${time}`,
    status: appointment.Status || "AGENDADO",
    valor: new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
      appointment.ValorServico || appointment.Valor || 0,
    ),
  };
}


function ClientAvatar({ name, photo }: { name: string; photo?: string | null }) {
  const imageUrl = getUploadedImageUrl(photo);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [imageUrl]);

  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = words.length > 1
    ? `${words[0][0]}${words[words.length - 1][0]}`.toLocaleUpperCase("pt-BR")
    : (words[0]?.slice(0, 2) || "?").toLocaleUpperCase("pt-BR");

  return (
    <span className={styles.mobileAppointmentAvatar}>
      {imageUrl && !imageFailed ? (
        <img src={imageUrl} alt={`Foto de ${name}`} loading="lazy" decoding="async"
          onError={() => setImageFailed(true)} />
      ) : (
        <span aria-label={`Iniciais de ${name}`}>{initials}</span>
      )}
    </span>
  );
}

// Mesmo cabeçalho e a mesma geometria do Dashboard final, usados pelo gate
// durante a verificação de acesso + consulta da agenda. Não monta o Dashboard
// duas vezes nem dispara duas animações de carregamento em sequência.
export function DashboardLoadingShell() {
  const { theme } = useTheme();
  const { t, lang } = useLanguage();
  const usuario = getStoredUser<{ Id?: number; Papel?: string }>();
  const role = usuario?.Papel?.toUpperCase();
  const isProfessional = role === "PROFISSIONAL";
  const todayLabel = new Intl.DateTimeFormat(lang === "pt" ? "pt-BR" : "en-US", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(new Date());
  const cacheKey = dashboardCountCacheKey(usuario?.Id ?? 0, isProfessional, "today", new Date());
  const loadingVariant = (readCachedCount(cacheKey) ?? 0) > 0
    ? "dashboard"
    : "dashboard-empty";

  return (
    <main className={styles.container} style={{ backgroundColor: theme.colors.background }}>
      <section className={styles.agendaSection} aria-labelledby="dashboard-agenda-title">
        <div className={styles.agendaHeader}>
          <div className={styles.agendaTitleGroup}>
            <h2 id="dashboard-agenda-title">
              <FaCalendarDay aria-hidden="true" />
              <span>{t("dashboard.today")}</span>
            </h2>
            <p>
              {todayLabel}
              <span aria-hidden="true" />
              {t("dashboard.update")}
            </p>
          </div>
        </div>
        <div className={styles.mobileAppointments}>
          <LoadingState variant={loadingVariant} embedded label={t("common.loading")} />
        </div>
      </section>
    </main>
  );
}

export default function Dashboard({ initialAgenda }: { initialAgenda?: DashboardInitialAgenda } = {}) {
  const { theme } = useTheme();
  const { t, lang } = useLanguage();
  const { showNotification } = useNotification();
  const usuario = getStoredUser<{ Id?: number; Papel?: string }>();
  const role = usuario?.Papel?.toUpperCase();
  const isProfessional = role === "PROFISSIONAL";
  const [range, setRange] = useState<DashboardRange>("today");
  const [appointments, setAppointments] = useState<Agendamento[]>(() => (initialAgenda?.appointments ?? []).filter(isScheduled));
  const [loading, setLoading] = useState(!initialAgenda);
  const [hasLoaded, setHasLoaded] = useState(Boolean(initialAgenda));
  const [error, setError] = useState(() => initialAgenda?.failed ? t("dashboard.loadError") : "");
  // A primeira consulta já foi efetuada pelo gate. As próximas continuam
  // usando SignalR, visibilidade e revalidação normalmente.
  const skipFirstFetch = useRef(Boolean(initialAgenda));

  const loadAppointments = useCallback(async () => {
    if (!usuario?.Id) return;

    try {
      setLoading(true);
      setError("");
      const now = new Date();
      let nextAppointments: Agendamento[];
      if (range === "today") {
        nextAppointments = await listarAgendaPorData(usuario.Id, formatAgendaDateParam(now));
      } else {
        const period = weekRange(now);
        nextAppointments = await listarAgendaPorPeriodo(
          usuario.Id,
          formatAgendaDateParam(period.start),
          formatAgendaDateParam(period.end),
        );
      }
      const scheduledAppointments = nextAppointments.filter(isScheduled);
      setAppointments(scheduledAppointments);
      storeCachedCount(
        dashboardCountCacheKey(usuario.Id, isProfessional, range, now),
        scheduledAppointments.length,
      );
    } catch {
      const message = t("dashboard.loadError");
      setError(message);
      showNotification({ type: "error", title: t("dashboard.unavailable"), message });
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  }, [isProfessional, range, showNotification, t, usuario?.Id]);

  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    void loadAppointments();
  }, [loadAppointments]);

  useEffect(() => {
    if (initialAgenda && !initialAgenda.failed && usuario?.Id) {
      storeCachedCount(
        dashboardCountCacheKey(usuario.Id, isProfessional, range, new Date()),
        initialAgenda.appointments.filter(isScheduled).length,
      );
    }
  }, [initialAgenda, isProfessional, range, usuario?.Id]);

  useEffect(() => {
    if (!usuario?.Id) return;

    const realtimeClient = createAgendaRealtimeClient({
      onAgendaUpdated: () => void loadAppointments(),
      onStatusChange: () => undefined,
    });
    realtimeClient.start();
    return () => {
      void realtimeClient.stop();
    };
  }, [isProfessional, loadAppointments, usuario?.Id]);

  usePageRevalidation(loadAppointments, { enabled: Boolean(usuario?.Id) });

  const agendaItems = useMemo(
    () => [...appointments]
      .sort(
        (first, second) =>
          new Date(first.DataAgendamento).getTime() -
          new Date(second.DataAgendamento).getTime(),
      )
      .map((item) => toCardItem(item, range === "week")),
    [appointments, range],
  );

  const todayLabel = new Intl.DateTimeFormat(lang === "pt" ? "pt-BR" : "en-US", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(new Date());
  const appointmentCountLabel = error
    ? t("dashboard.unavailable")
    : !hasLoaded && loading
    ? t("dashboard.update")
    : `${agendaItems.length} ${agendaItems.length === 1 ? t("dashboard.oneAppointment") : t("dashboard.manyAppointments")}`;

  const cacheKey = dashboardCountCacheKey(usuario?.Id ?? 0, isProfessional, range, new Date());
  const loadingVariant = (readCachedCount(cacheKey) ?? 0) > 0
    ? "dashboard"
    : "dashboard-empty";

  return (
    <main className={styles.container} style={{ backgroundColor: theme.colors.background }}>
      <section className={styles.agendaSection} aria-labelledby="dashboard-agenda-title">
        <div className={styles.agendaHeader}>
          <div className={styles.agendaTitleGroup}>
            <h2 id="dashboard-agenda-title">
              <FaCalendarDay aria-hidden="true" />
              <span>{range === "week" ? t("dashboard.week") : t("dashboard.today")}</span>
            </h2>
            <p>
              {range === "week" ? t("dashboard.currentWeek") : todayLabel}
              <span aria-hidden="true" />
              {appointmentCountLabel}
            </p>
          </div>

          <div className={styles.agendaActions}>
            <div className={styles.segmented} aria-label={t("dashboard.period")}>
              <button
                type="button"
                className={range === "today" ? styles.active : ""}
                onClick={() => setRange("today")}
                aria-pressed={range === "today"}
              >
                {t("dashboard.todayFilter")}
              </button>
              <button
                type="button"
                className={range === "week" ? styles.active : ""}
                onClick={() => setRange("week")}
                aria-pressed={range === "week"}
              >
                {t("dashboard.weekFilter")}
              </button>
            </div>
          </div>
        </div>

        <div className={styles.mobileAppointments} aria-live="polite">
          {!hasLoaded ? (
            <LoadingState variant={loadingVariant} embedded label={t("common.loading")} />
          ) : error ? (
            <div className={styles.mobileEmpty} role="status">
              <strong>{error}</strong>
              <button type="button" onClick={() => void loadAppointments()} disabled={loading}
                style={{ color: "var(--theme-primary-text)", background: "transparent", border: "1px solid var(--theme-bottom)", borderRadius: 8, padding: "7px 12px", cursor: "pointer" }}>
                {t("reports.retry")}
              </button>
            </div>
          ) : appointments.length === 0 ? (
            <div className={styles.mobileEmpty}>
              <FaCalendarDay aria-hidden="true" />
              <strong>{t("common.noAppointments")}</strong>
              <span>{range === "week" ? t("dashboard.weekFilter") : t("dashboard.todayFilter")}</span>
            </div>
          ) : (
            <div className={styles.mobileAppointmentList}>
              {[...appointments]
                .sort((first, second) => new Date(first.DataAgendamento).getTime() - new Date(second.DataAgendamento).getTime())
                .map((appointment) => {
                  const item = toCardItem(appointment, range === "week");
                  const normalizedStatus = item.status.trim().toUpperCase();
                  const statusStyle = normalizedStatus === "CANCELADO"
                    ? styles.mobileCancelled
                    : ["CONCLUIDO", "CONCLUÍDO"].includes(normalizedStatus)
                      ? styles.mobileCompleted
                      : styles.mobileScheduled;
                  const appointmentDateTime = new Date(appointment.DataAgendamento);
                  const appointmentDate = formatAgendaDateParam(appointmentDateTime);
                  const timeLabel = appointmentDateTime.toLocaleTimeString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  });
                  const destination = `${getRolePagePath(role, "agenda")}?data=${appointmentDate}&agendamento=${appointment.Id}`;
                  return (
                    <article className={`${styles.mobileAppointmentCard} ${statusStyle}`} key={appointment.Id}>
                      <div className={styles.mobileAppointmentBody}>
                        <div className={styles.mobileAppointmentInfo}>
                          <div className={styles.mobileAppointmentNameRow}>
                            <ClientAvatar name={item.cliente} photo={appointment.ClienteFotoPerfil} />
                            <strong className={styles.mobileAppointmentClient}>{item.cliente}</strong>
                          </div>
                          <div className={styles.mobileAppointmentDetailRow}>
                            <span className={styles.mobileAppointmentDetailIcon}>
                              <FaScrewdriverWrench aria-hidden="true" />
                            </span>
                            <span className={styles.mobileAppointmentService}>{item.servico}</span>
                          </div>
                          <div className={styles.mobileAppointmentDetailRow}>
                            <span className={styles.mobileAppointmentDetailIcon}>
                              <FaUser aria-hidden="true" />
                            </span>
                            <span className={styles.mobileAppointmentProfessional}>{item.profissional}</span>
                          </div>
                        </div>
                        <div className={styles.mobileAppointmentMeta}>
                          <span className={styles.mobileAppointmentTime}>
                            <FaCalendarDay aria-hidden="true" />
                            <span>{timeLabel}</span>
                          </span>
                          <strong className={styles.mobileAppointmentValue}>{item.valor}</strong>
                        </div>
                      </div>
                      <div className={styles.mobileAppointmentFooter}>
                        <span className={styles.mobileAppointmentStatus}>
                          {normalizedStatus === "CANCELADO" ? t("status.canceled")
                            : ["CONCLUIDO", "CONCLUÍDO"].includes(normalizedStatus) ? t("status.completed")
                              : normalizedStatus === "AGENDADO" ? t("status.scheduled") : item.status}
                        </span>
                        <Link className={styles.mobileAppointmentArrow} to={destination}
                          aria-label={`Abrir agendamento de ${item.cliente} na agenda`}>
                          <FaArrowRight aria-hidden="true" />
                        </Link>
                      </div>
                    </article>
                  );
                })}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
