import { FaBullhorn, FaChartLine, FaEnvelope, FaUsers } from "react-icons/fa";
import { useTheme } from "@/context/ThemeContext";
import { useLanguage } from "@/context/LanguageContext";
import type { CSSProperties } from "react";
import styles from "../analise-dados/style.module.css";

export default function MarketingAutomations() {
  const {theme}=useTheme();
  const {t}=useLanguage();
  const vars={"--analysis-panel":theme.colors.background2,"--analysis-text":theme.colors.text,"--analysis-muted":theme.colors.inactive,"--analysis-border":theme.colors.bottom,"--analysis-primary":theme.colors.primary} as CSSProperties;
  return <main className={styles.container} style={vars}>
    <section className={`${styles.section} ${styles.marketingSection}`}>
        <div className={styles.sectionHead}>
          <div className={styles.sectionName}><FaChartLine aria-hidden="true"/><span>{t("analytics.marketing")}</span></div>
          <p>{t("analytics.marketingDescription")}</p>
        </div>
        <div className={styles.comingSoon}><FaBullhorn aria-hidden="true"/><strong>{t("analytics.planning")}</strong>
          <span>{t("analytics.planningDescription")}</span>
        </div>
        <div className={styles.automation}><FaEnvelope aria-hidden="true"/><div><strong>{t("analytics.reminders")}</strong>
          <span>{t("analytics.remindersDescription")}</span></div><span className={styles.disabled}>{t("analytics.unavailable")}</span></div>
        <div className={styles.automation}><FaUsers aria-hidden="true"/><div><strong>{t("analytics.reactivation")}</strong>
          <span>{t("analytics.reactivationDescription")}</span></div><span className={styles.disabled}>{t("analytics.unavailable")}</span></div>
        <p className={styles.note}>{t("analytics.noCharges")}</p>
    </section>
  </main>;
}
