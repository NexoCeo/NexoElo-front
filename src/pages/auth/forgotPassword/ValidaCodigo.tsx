import { useLanguage } from "@/context/LanguageContext";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import styles from "./step.module.css";
import { useTheme } from '@/context/ThemeContext';
import { validarCodigoRecuperacao, type DestinoRecuperacao } from "@/services/password-recovery-service";
import { InputGeneric } from "@/components/inputGeneric";
import { FaKey } from 'react-icons/fa';

interface FormData {
  codigo: string;
}

interface ValidaCodigoProps {
  destino: DestinoRecuperacao;
  onBack?: () => void;
  onSuccess: (token: string) => void;
  onFailure: () => void;
}

export default function ValidaCodigo({ destino, onSuccess, onFailure, onBack }: ValidaCodigoProps) {
  const { t } = useLanguage();
  const { theme } = useTheme();
  const { control, handleSubmit } = useForm<FormData>({
    defaultValues: {
      codigo: '', 
    },
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (data: FormData) => {
    try {
      setLoading(true);
      setError(null);
      const tokenTemporario = await validarCodigoRecuperacao(destino, data.codigo.trim());
      onSuccess(tokenTemporario);
    } catch {
      onFailure();
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={styles.container}>
      <p className={styles.channelHint}>{destino.canal === "WHATSAPP" ? t("password.whatsappCodeHint") : t("password.emailCodeHint")}</p>
      <div className={styles.inputGroup} style={{ backgroundColor: theme.colors.background }}>
        <Controller
          name="codigo"
          control={control}
          rules={{ required: true, pattern: /^\d{6}$/ }}
          render={({ field }) => (
            <InputGeneric
              type="text"
              placeholder={t("password.codePlaceholder")}
              icon={<FaKey size={20} />}
              {...field}
            />
          )}
        />
      </div>
      {error && <p className={styles.error}>{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className={styles.button}
        style={{color: theme.colors.text}}
      >
        {loading ? <span className={styles.spinner}></span>  : t("password.verifyCode")}
      </button>
      {onBack && <button type="button" className={styles.backButton} disabled={loading} onClick={onBack}>{t("password.changeChannel")}</button>}
    </form>
  );
}
