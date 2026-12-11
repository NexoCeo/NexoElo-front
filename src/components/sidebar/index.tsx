import { permissoesPlano } from "@/services/plano-assinatura";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { FaCalendarAlt, FaChartPie, FaFileAlt, FaChartLine, FaClock, FaHome, FaTimes, FaTools, FaWhatsapp, FaCreditCard, FaCog, FaChevronDown, FaChevronUp, FaUsers, FaBullhorn } from "react-icons/fa";
import styles from "./style.module.css";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import { useUser } from "@/context/UserContext";
import { getRoleBasePath } from "@/routes/role-paths";
import { consultarAssinatura, ASSINATURA_ATUALIZADA } from "@/services/assinatura-service";
import logoNexoCeo from "@/assets/logoNexoCeo.png";

interface SidebarProps {
  isMenuOpen: boolean;
  closeMenu: () => void;
}

export default function Sidebar({ isMenuOpen, closeMenu }: SidebarProps) {
  const { theme } = useTheme();
  const { t, lang } = useLanguage();
  const footerEnglish = lang === "en";
  const { usuario } = useUser();
  const navRef = useRef<HTMLElement>(null);
  const [subscriptionVersion, setSubscriptionVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setSubscriptionVersion(v => v + 1);
    window.addEventListener(ASSINATURA_ATUALIZADA, refresh);
    return () => window.removeEventListener(ASSINATURA_ATUALIZADA, refresh);
  }, []);
  const location = useLocation();
  const [expandedGroup, setExpandedGroup] = useState<"analytics" | "settings" | null>(null);
  const analyticsExpanded = expandedGroup === "analytics";
  const settingsExpanded = expandedGroup === "settings";
  const [whatsappExpanded,setWhatsappExpanded]=useState(false);
  const [relatoriosLiberados, setRelatoriosLiberados] = useState(false);
  const [analiseLiberada, setAnaliseLiberada] = useState(false);
  const [whatsAppLiberado, setWhatsAppLiberado] = useState(false);
  const [pagamentosLiberados, setPagamentosLiberados] = useState(false);
  useEffect(() => {
    if (usuario?.Papel !== "EMPRESA" && usuario?.Papel !== "AUTONOMO") {
      setRelatoriosLiberados(false);
      setAnaliseLiberada(false);
      setWhatsAppLiberado(false); setPagamentosLiberados(false);
      return;
    }
    setRelatoriosLiberados(false);
    setAnaliseLiberada(false);
    setWhatsAppLiberado(false); setPagamentosLiberados(false);
    let active = true;
    consultarAssinatura().then(acesso => {
      if (active) {
        const permissoes = permissoesPlano(acesso.Plano, acesso.AcessoAtivo, acesso.RelatoriosLiberados);
        setRelatoriosLiberados(permissoes.reports);
        setAnaliseLiberada(permissoes.analytics);
        setWhatsAppLiberado(permissoes.whatsapp);
        setPagamentosLiberados(permissoes.payments);
      }
    }).catch(() => { if (active) { setRelatoriosLiberados(false); setAnaliseLiberada(false); setWhatsAppLiberado(false); setPagamentosLiberados(false); } });
    return () => { active = false; };
  }, [usuario?.Papel, usuario?.Id, subscriptionVersion]);
  const basePath = getRoleBasePath(usuario?.Papel);
  const analyticsPath = `${basePath}/analise-dados`;
  const whatsappPath = `${analyticsPath}/whatsapp-business`;
  const whatsappActive = location.pathname === whatsappPath || location.pathname.startsWith(`${whatsappPath}/`);
  useEffect(()=>setWhatsappExpanded(whatsappActive),[location.pathname,whatsappActive]);
  const reportsPath = `${basePath}/relatorios`;
  const analyticsActive = [analyticsPath, reportsPath].some(path => location.pathname === path || location.pathname.startsWith(`${path}/`));
  const settingsPaths = [`${basePath}/funcionamento`, `${basePath}/pagamentos`];
  const settingsActive = settingsPaths.some(path => location.pathname === path || location.pathname.startsWith(`${path}/`));
  useEffect(() => {
    setExpandedGroup(analyticsActive ? "analytics" : settingsActive ? "settings" : null);
  }, [location.pathname, analyticsActive, settingsActive]);
  const canManageSharedSettings = usuario?.Papel === "EMPRESA" || usuario?.Papel === "AUTONOMO";
  const sidebarStyle = {
    backgroundColor: theme.colors.background2,
    borderColor: theme.colors.bottom,
    "--sidebar-primary": theme.colors.primary,
    "--sidebar-text": theme.colors.text,
    "--sidebar-inactive": theme.colors.inactive,
  } as CSSProperties;

  const linkClassName = ({ isActive }: { isActive: boolean }) =>
    `${styles.navLink} ${isActive ? styles.active : ""}`;

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        closeMenu();
      }
    }

    if (isMenuOpen) {
      document.addEventListener("pointerdown", handlePointerDown);
    }

    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [closeMenu, isMenuOpen]);

  return (
    <nav
      ref={navRef}
      id="app-sidebar"
      className={`${styles.nav} ${isMenuOpen ? styles.open : ""}`}
      style={sidebarStyle}
      aria-label={t("nav.main")}
      aria-hidden={!isMenuOpen}
    >
      <button
        type="button"
        className={styles.closeMenuIcon}
        style={{ color: theme.colors.text }}
        onClick={closeMenu}
        aria-label={t("nav.close")}
      >
        <FaTimes aria-hidden="true" />
      </button>

      <ul className={styles.navList}>
        <li className={styles.navItem}>
          <NavLink to={`${basePath}/dashboard`} end className={linkClassName} onClick={closeMenu}>
            <FaHome className={styles.navIcon} aria-hidden="true" />
            <span>{t("nav.dashboard")}</span>
          </NavLink>
        </li>

        <li className={styles.navItem}>
          <NavLink to={`${basePath}/agenda`} end className={linkClassName} onClick={closeMenu}>
            <FaCalendarAlt className={styles.navIcon} aria-hidden="true" />
            <span>{t("nav.calendar")}</span>
          </NavLink>
        </li>

        {usuario?.Papel === "EMPRESA" && (
          <li className={styles.navItem}>
            <NavLink to="/empresa/profissionais" end className={linkClassName} onClick={closeMenu}>
              <FaUsers className={styles.navIcon} aria-hidden="true" />
              <span>{t("nav.professionals")}</span>
            </NavLink>
          </li>
        )}

        {canManageSharedSettings && (
          <li className={styles.navItem}>
            <NavLink to={`${basePath}/servicos`} end className={linkClassName} onClick={closeMenu}>
              <FaTools className={styles.navIcon} aria-hidden="true" />
              <span>{t("nav.services")}</span>
            </NavLink>
          </li>
        )}

        {canManageSharedSettings && (analiseLiberada || relatoriosLiberados || whatsAppLiberado) && (
          <li className={styles.navItem}>
            <div className={styles.analyticsGroup}>
              <button type="button" className={`${styles.analyticsAnchor} ${analyticsActive ? styles.groupActive : ""}`} onClick={() => { setExpandedGroup(current => current === "analytics" ? null : "analytics"); setWhatsappExpanded(false); }} aria-expanded={analyticsExpanded} aria-controls="analytics-submenu">
                <FaChartLine className={styles.navIcon} aria-hidden="true" />
                <span>{t("nav.analytics")}</span>
                <span className={styles.expandChevron} aria-hidden="true">{analyticsExpanded ? <FaChevronDown size={14} /> : <FaChevronUp size={14} />}</span>
              </button>
              {analyticsExpanded && <div id="analytics-submenu" className={styles.analyticsChildren}>
                {analiseLiberada && <NavLink to={`${analyticsPath}/metricas`} className={linkClassName} onClick={closeMenu}>
                  <FaChartPie className={styles.navIcon} aria-hidden="true" />
                  <span>{t("nav.metrics")}</span>
                </NavLink>}
                {relatoriosLiberados && <NavLink to={reportsPath} end className={linkClassName} onClick={closeMenu}>
                  <FaFileAlt className={styles.navIcon} aria-hidden="true" />
                  <span>{t("nav.reports")}</span>
                </NavLink>}
                {whatsAppLiberado && <div className={styles.analyticsGroup}>
                  <button type="button" className={styles.analyticsAnchor} aria-expanded={whatsappExpanded} aria-controls="whatsapp-submenu" onClick={()=>setWhatsappExpanded(v=>!v)}>
                    <FaWhatsapp className={styles.navIcon} aria-hidden="true"/><span>WhatsApp Business</span>
                    <span className={styles.expandChevron} aria-hidden="true">{whatsappExpanded?<FaChevronDown size={14}/>:<FaChevronUp size={14}/>}</span>
                  </button>
                  {whatsappExpanded && <div id="whatsapp-submenu" className={styles.analyticsChildren} style={{marginLeft:10,minWidth:0}}>
                    <NavLink to={whatsappPath} end className={linkClassName} onClick={closeMenu}><FaWhatsapp className={styles.navIcon} aria-hidden="true"/><span>{lang==="pt"?"Visão geral":"Overview"}</span></NavLink>
                    <NavLink to={whatsappPath+"/automacoes-marketing"} end className={linkClassName} onClick={closeMenu}><FaBullhorn className={styles.navIcon} aria-hidden="true"/><span style={{whiteSpace:"normal",minWidth:0}}>{t("analytics.marketing")}</span></NavLink>
                  </div>}
                </div>}
              </div>}
            </div>
          </li>
        )}

        {canManageSharedSettings && (
          <li className={styles.navItem}>
            <div className={styles.analyticsGroup}>
              <button
                type="button"
                className={`${styles.analyticsAnchor} ${settingsActive ? styles.groupActive : ""}`}
                onClick={() => { setExpandedGroup(current => current === "settings" ? null : "settings"); setWhatsappExpanded(false); }}
                aria-expanded={settingsExpanded}
                aria-controls="settings-submenu"
              >
                <FaCog className={styles.navIcon} aria-hidden="true" />
                <span>{t("nav.settings")}</span>
                <span className={styles.expandChevron} aria-hidden="true">
                  {settingsExpanded ? <FaChevronDown size={14} /> : <FaChevronUp size={14} />}
                </span>
              </button>
              {settingsExpanded && (
                <div id="settings-submenu" className={styles.analyticsChildren}>
                  <NavLink to={`${basePath}/funcionamento`} end className={linkClassName} onClick={closeMenu}>
                    <FaClock className={styles.navIcon} aria-hidden="true" />
                    <span>{t("nav.hours")}</span>
                  </NavLink>
                  {pagamentosLiberados && <NavLink to={`${basePath}/pagamentos`} end className={linkClassName} onClick={closeMenu}>
                    <FaCreditCard className={styles.navIcon} aria-hidden="true" />
                    <span>Pagamentos</span>
                  </NavLink>}
                </div>
              )}
            </div>
          </li>
        )}

      </ul>
      <div className={styles.brandFooter} aria-label={footerEnglish ? "Developed by NexoCeo" : "Desenvolvido por NexoCeo"}>
        <span className={styles.brandCaption}>{footerEnglish ? "Developed by" : "Desenvolvido por"}</span>
        <div className={styles.brandIdentity}>
          <img
            src={logoNexoCeo}
            alt="NexoCeo"
          />
          <span>NexoCeo</span>
        </div>
      </div>
    </nav>
  );
}
