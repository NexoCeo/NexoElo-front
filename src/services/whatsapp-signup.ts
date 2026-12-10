export type WhatsAppSignupAssets = { phoneNumberId: string; messagingAccountIds: string[]; coexistencia: boolean };
export type SignupEvent = { kind: "finish"; assets: WhatsAppSignupAssets } | { kind: "cancel" | "error" | "missing" };

const isId = (value: unknown): value is string => typeof value === "string" && /^[0-9]{1,64}$/.test(value);

export function parseWhatsAppSignupEvent(origin: string, raw: unknown): SignupEvent | null {
  if (origin !== "https://www.facebook.com" && origin !== "https://web.facebook.com") return null;
  try {
    const message = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (message?.type !== "WA_EMBEDDED_SIGNUP") return null;
    if (message.event === "CANCEL") return { kind: "cancel" };
    if (message.event === "ERROR") return { kind: "error" };
    if (message.event !== "FINISH" && message.event !== "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") return null;
    const data = message.data;
    const phone = data?.phone_number_id;
    const ids: unknown[] = Array.isArray(data?.messaging_account_ids) && data.messaging_account_ids.length
      ? data.messaging_account_ids : [data?.waba_id];
    if (!isId(phone) || ids.length > 10 || !ids.every(isId)) return { kind: "missing" };
    return { kind: "finish", assets: { phoneNumberId: phone, messagingAccountIds: [...new Set(ids as string[])],
      coexistencia: message.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING" || data?.is_on_biz_app === true } };
  } catch { return null; }
}

export const signupExtras = { version: "v5" } as const;
