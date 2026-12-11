import { limiteTokensWhatsApp } from "@/services/plano-assinatura";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { FaHome, FaCalendarAlt, FaTools, FaUsers, FaThLarge, FaChartPie, FaFileAlt, FaClock, FaChartLine, FaWhatsapp, FaCreditCard, FaTimes, FaCog, FaChevronDown, FaChevronUp, FaBullhorn } from "react-icons/fa";
import { useUser } from "@/context/UserContext";
import { useLanguage } from "@/context/LanguageContext";
import { getRoleBasePath } from "@/routes/role-paths";
import { consultarAssinatura, ASSINATURA_ATUALIZADA } from "@/services/assinatura-service";
import Header from "@/components/header";
import SupportWidget from "@/components/support-widget";
import Sidebar from "@/components/sidebar";
import styles from "./style.module.css";

interface SharedRoleLayoutProps {
  children: ReactNode;
}

function MobileNavigation() {
  const { usuario } = useUser();
  const { t, lang } = useLanguage();
  const location = useLocation();
  const base = getRoleBasePath(usuario?.Papel);
  const manager = usuario?.Papel === "EMPRESA" || usuario?.Papel === "AUTONOMO";
  const [moreOpen, setMoreOpen] = useState(false);
  const [whatsappExpanded,setWhatsappExpanded] = useState<boolean|undefined>(undefined);
  const [expandedGroup, setExpandedGroup] = useState<string | null | undefined>(undefined);
  const [access, setAccess] = useState({ reports: false, analytics: false, whatsapp: false });
  const menuRef = useRef<HTMLDivElement>(null);
  const [subscriptionVersion, setSubscriptionVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setSubscriptionVersion(v => v + 1);
    window.addEventListener(ASSINATURA_ATUALIZADA, refresh);
    return () => window.removeEventListener(ASSINATURA_ATUALIZADA, refresh);
  }, []);

  useEffect(() => {
    setMoreOpen(false);
    setExpandedGroup(undefined);
    setWhatsappExpanded(undefined);
  }, [location.pathname]);
  useEffect(() => {
    if (!manager) return;
    let active = true;
    consultarAssinatura().then(assinatura => {
      if (!active) return;
      setAccess({
        reports: assinatura.AcessoAtivo && (assinatura.Plano === "GRATIS" || assinatura.RelatoriosLiberados),
        analytics: assinatura.AcessoAtivo && (assinatura.Plano === "GRATIS" || assinatura.Plano === "PREMIUM"),
        whatsapp: limiteTokensWhatsApp(assinatura.Plano, assinatura.AcessoAtivo) > 0,
      });
    }).catch(() => { if (active) setAccess({ reports: false, analytics: false, whatsapp: false }); });
    return () => { active = false; };
  }, [manager, usuario?.Id, subscriptionVersion]);
  useEffect(() => {
    if (!moreOpen) return;
    const onOutside = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMoreOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setMoreOpen(false); };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [moreOpen]);

  const primary = [
    { to: `${base}/dashboard`, label: "Início", icon: <FaHome aria-hidden="true" /> },
    { to: `${base}/agenda`, label: t("nav.calendar"), icon: <FaCalendarAlt aria-hidden="true" /> },
    ...(manager ? [{ to: `${base}/servicos`, label: t("nav.services"), icon: <FaTools aria-hidden="true" /> }] : []),
    ...(usuario?.Papel === "EMPRESA" ? [{ to: "/empresa/profissionais", label: t("nav.professionals"), icon: <FaUsers aria-hidden="true" /> }] : []),
  ];
  const groups = [
    { id: "analytics", label: t("nav.analytics"), icon: <FaChartLine aria-hidden="true" />, children: [
      ...(manager && access.analytics ? [{ to: `${base}/analise-dados/metricas`, label: t("nav.metrics"), icon: <FaChartPie aria-hidden="true" /> }] : []),
      ...(manager && access.reports ? [{ to: `${base}/relatorios`, label: t("nav.reports"), icon: <FaFileAlt aria-hidden="true" /> }] : []),
      ...(manager && access.whatsapp ? [{ to: `${base}/analise-dados/whatsapp-business`, label: "WhatsApp Business", icon: <FaWhatsapp aria-hidden="true" /> }] : []),
    ] },
    { id: "settings", label: t("nav.settings"), icon: <FaCog aria-hidden="true" />, children: [
      ...(manager ? [{ to: `${base}/funcionamento`, label: t("nav.hours"), icon: <FaClock aria-hidden="true" /> }] : []),
      ...(manager ? [{ to: `${base}/pagamentos`, label: "Pagamentos", icon: <FaCreditCard aria-hidden="true" /> }] : []),
    ] },
  ].filter(group => group.children.length > 0);
  const isCurrent = (path: string) => location.pathname === path || location.pathname.startsWith(`${path}/`);
  const moreActive = groups.some(group => group.children.some(item => isCurrent(item.to)));
  return (
    <div className={styles.mobileNavHost} ref={menuRef}>
      {moreOpen && <div className={styles.mobileMore} aria-label="Mais páginas">
        <div className={styles.mobileMoreTitle}><strong>Mais opções</strong><button type="button" onClick={() => setMoreOpen(false)} aria-label="Fechar mais opções"><FaTimes /></button></div>
        {groups.map(group => {
          const groupActive = group.children.some(item => isCurrent(item.to));
          const expanded = expandedGroup === undefined ? groupActive : expandedGroup === group.id;
          return <div key={group.id}>
            <button type="button" className={styles.mobileMoreLink} style={{width:"100%",boxSizing:"border-box",border:0,background:"transparent",fontFamily:"inherit",fontWeight:600,textAlign:"left",cursor:"pointer"}} aria-expanded={expanded} aria-controls={`mobile-more-${group.id}`} onClick={() => { setExpandedGroup(expanded ? null : group.id); setWhatsappExpanded(false); }}>
              {group.icon}<span style={{flex:1}}>{group.label}</span>{expanded ? <FaChevronUp aria-hidden="true"/> : <FaChevronDown aria-hidden="true"/>}
            </button>
            {expanded && <div id={`mobile-more-${group.id}`} style={{margin:"2px 0 5px 19px",paddingLeft:8,borderLeft:"1px solid var(--theme-bottom)",display:"grid",gap:2}}>
              {group.children.map(item => item.to.endsWith("/whatsapp-business") ? <div key={item.to}>
                <button type="button" className={styles.mobileMoreLink} style={{width:"100%",minHeight:36,padding:"7px 10px",fontSize:12,boxSizing:"border-box",border:0,background:"transparent",fontFamily:"inherit",textAlign:"left",cursor:"pointer"}} aria-expanded={whatsappExpanded ?? isCurrent(item.to)} onClick={()=>setWhatsappExpanded(!(whatsappExpanded ?? isCurrent(item.to)))}>{item.icon}<span style={{flex:1}}>{item.label}</span>{(whatsappExpanded ?? isCurrent(item.to))?<FaChevronUp/>:<FaChevronDown/>}</button>
                {(whatsappExpanded ?? isCurrent(item.to)) && <div style={{margin:"2px 0 4px 10px",paddingLeft:5,borderLeft:"1px solid var(--theme-bottom)",display:"grid",gap:2,minWidth:0}}>
                  <NavLink to={item.to} end className={({isActive})=>`${styles.mobileMoreLink} ${isActive?styles.mobileMoreActive:""}`} style={{minHeight:36,padding:"7px 8px",fontSize:12}} onClick={()=>setMoreOpen(false)}><FaWhatsapp/><span>{lang==="pt"?"Visão geral":"Overview"}</span></NavLink>
                  <NavLink to={item.to+"/automacoes-marketing"} className={({isActive})=>`${styles.mobileMoreLink} ${isActive?styles.mobileMoreActive:""}`} style={{minHeight:36,padding:"7px 8px",fontSize:12}} onClick={()=>setMoreOpen(false)}><FaBullhorn/><span style={{minWidth:0,whiteSpace:"normal"}}>{t("analytics.marketing")}</span></NavLink>
                </div>}
              </div> : <NavLink key={item.to} to={item.to} className={({isActive}) => `${styles.mobileMoreLink} ${isActive ? styles.mobileMoreActive : ""}`} style={{minHeight:36,padding:"7px 10px",fontSize:12,boxSizing:"border-box"}} onClick={() => setMoreOpen(false)}>{item.icon}<span>{item.label}</span></NavLink>)}
            </div>}
          </div>;
        })}
      </div>}
      <div className={styles.mobileNav} aria-label="Navegação móvel">
        {primary.map(item => <NavLink key={item.to} to={item.to} end className={({isActive}) => `${styles.mobileNavItem} ${isActive ? styles.mobileNavActive : ""}`}>{item.icon}<span>{item.label}</span></NavLink>)}
        <button type="button" className={`${styles.mobileNavItem} ${moreOpen || moreActive ? styles.mobileNavActive : ""}`} aria-expanded={moreOpen} aria-label="Mais opções" onClick={() => setMoreOpen(value => !value)}><FaThLarge aria-hidden="true"/><span>Mais</span></button>
      </div>
    </div>
  );
}

export default function SharedRoleLayout({ children }: SharedRoleLayoutProps) {
  const { pathname } = useLocation();
  const isPlansPage = /\/assinatura\/planos\/?$/i.test(pathname);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function" &&
    window.matchMedia("(max-width: 760px)").matches
  );

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 760px)");
    const update = () => setIsMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (isMobile || isPlansPage) setIsMenuOpen(false);
  }, [isMobile, isPlansPage]);

  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsMenuOpen(false);
      }
    }

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, []);

  return (
    <div className={`${styles.shell} ${isPlansPage ? styles.shellWithoutHeader : ""}`} data-sidebar-open={!isPlansPage && isMenuOpen}>
      {!isPlansPage && <>
        <Header isMenuOpen={isMenuOpen} toggleMenu={() => setIsMenuOpen((open) => !open)} />
        <Sidebar isMenuOpen={isMenuOpen} closeMenu={() => setIsMenuOpen(false)} />
      </>}

      <div
        className={`${styles.content} ${!isPlansPage && isMenuOpen ? styles.contentShifted : ""}`}
        data-testid="role-page-content"
      >
        {children}
      </div>
      {isMobile && <MobileNavigation />}
      <SupportWidget />
    </div>
  );
}
