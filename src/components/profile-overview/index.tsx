import { useState } from "react";
import { FaCamera, FaEnvelope, FaPhoneAlt, FaIdCard, FaStore } from "react-icons/fa";
import styles from "./style.module.css";
import { formatPersonName, formatEmailDisplay, formatPhoneDisplay } from "@/context/UserContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatDocumento } from "@/utils/documento-fiscal";

type ProfileOverviewProps = {
  name: string;
  role: string;
  email?: string | null;
  phone?: string | null;
  document?: string | null;
  tradeName?: string | null;
  avatarUrl?: string | null;
  className?: string;
  action?: React.ReactNode;
  subtitle?: string;
  onPhotoChange?: (file: File) => void;
  photoSaving?: boolean;
  compact?: boolean;
};

export default function ProfileOverview({ name, role, email, phone, document, tradeName, avatarUrl, className, action, subtitle, onPhotoChange, photoSaving = false, compact = false }: ProfileOverviewProps) {
  const { t } = useLanguage();
  const displayName = formatPersonName(name);
  const initial = displayName.charAt(0) || "?";
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const showPhoto = Boolean(avatarUrl && avatarUrl !== failedAvatar);
  return (
    <section className={`${styles.profile} ${compact ? styles.compact : ""} ${className || ""}`} aria-label={t("profile.info")}>
      <div className={styles.avatar}>
        {showPhoto ? (
          <img src={avatarUrl!} alt={`${t("profile.photo")}: ${displayName}`}
            onError={() => setFailedAvatar(avatarUrl!)} />
        ) : <span aria-hidden="true">{initial}</span>}
        {onPhotoChange && (
          <label className={styles.cameraButton} title={t("profile.photoUpload")} aria-label={t("profile.photoUpload")}>
            {photoSaving ? <span className={styles.spinner} aria-hidden="true" /> : <FaCamera aria-hidden="true" />}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label={t("profile.choosePhoto")}
              disabled={photoSaving}
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                if (file) onPhotoChange(file);
                event.currentTarget.value = "";
              }}
            />
          </label>
        )}
      </div>
      <div className={styles.heading}>
        <h2 title={displayName}>{displayName}</h2>
        <span className={styles.role}>{role}</span>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <dl className={styles.details}>
        {tradeName !== undefined && <div><dt><FaStore aria-hidden="true"/> {t("profile.tradeName")}</dt><dd title={formatPersonName(tradeName) || t("profile.notProvided")}>{formatPersonName(tradeName) || t("profile.notProvided")}</dd></div>}
        {document !== undefined && <div><dt><FaIdCard aria-hidden="true"/> CPF/CNPJ</dt><dd title={formatDocumento(document) || t("profile.notProvided")}>{formatDocumento(document) || t("profile.notProvided")}</dd></div>}
        <div><dt><FaEnvelope aria-hidden="true" /> {t("profile.email")}</dt><dd title={formatEmailDisplay(email) || t("profile.notProvided")}>{formatEmailDisplay(email) || t("profile.notProvided")}</dd></div>
        <div><dt><FaPhoneAlt aria-hidden="true" /> {t("profile.phone")}</dt><dd title={formatPhoneDisplay(phone) || t("profile.notProvided")}>{formatPhoneDisplay(phone) || t("profile.notProvided")}</dd></div>
      </dl>
      {action && <div className={styles.action}>{action}</div>}
    </section>
  );
}
