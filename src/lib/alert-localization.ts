import { formatIstTime } from "./format";
import type { AlertDispatchRecord } from "./types";

export type AlertChannel = "EMAIL" | "SMS" | "WHATSAPP";
export type AlertLanguage = "en" | "hi" | "or";

export const ALERT_CHANNELS: Array<{ id: AlertChannel; label: string }> = [
  { id: "EMAIL", label: "Email (AWS SNS)" },
  { id: "SMS", label: "SMS" },
  { id: "WHATSAPP", label: "WhatsApp" },
];

export const ALERT_LANGUAGES: Array<{ id: AlertLanguage; label: string }> = [
  { id: "en", label: "English" },
  { id: "hi", label: "हिन्दी (Hindi)" },
  { id: "or", label: "ଓଡ଼ିଆ (Odia)" },
];

function extractFallbackFromPreview(bodyPreview: string): string {
  const m = bodyPreview.match(/Recommended Fallback:\s*([^\n]+)/);
  return m ? m[1] : "Check console for earliest fallback departure.";
}

function extractMarginFromPreview(bodyPreview: string): string {
  const m = bodyPreview.match(/Net Margin:\s*([+-]?\d+m)/);
  return m ? m[1] : "negative";
}

export function formatLocalizedAlert(
  alert: AlertDispatchRecord,
  channel: AlertChannel,
  lang: AlertLanguage
): {
  header: string;
  body: string;
} {
  const fallback = extractFallbackFromPreview(alert.bodyPreview);
  const netMargin = extractMarginFromPreview(alert.bodyPreview);
  const timeIst = formatIstTime(alert.dispatchedAt);

  if (lang === "hi") {
    const channelPrefix =
      channel === "WHATSAPP"
        ? "🟢 [WhatsApp अलर्ट · FOGLINE]"
        : channel === "SMS"
          ? "[SMS · FOGLINE]"
          : "[AWS SNS ईमेल · FOGLINE]";
    return {
      header: `${channelPrefix} ${alert.corridorLabel} — कनेक्शन छूटने का जोखिम (${alert.newStatus})`,
      body: [
        `कोहरे के कारण +${alert.delayMinAtAlert} मिनट की देरी दर्ज हुई है (नेट मार्जिन: ${netMargin}, समय: ${timeIst} IST)।`,
        `सुझाई गई वैकल्पिक ट्रेन: ${fallback}`,
        `डिडुप कुंजी: ${alert.deduplicationKey}`,
      ].join("\n"),
    };
  }

  if (lang === "or") {
    const channelPrefix =
      channel === "WHATSAPP"
        ? "🟢 [WhatsApp ସତର୍କତା · FOGLINE]"
        : channel === "SMS"
          ? "[SMS · FOGLINE]"
          : "[AWS SNS ଇମେଲ୍ · FOGLINE]";
    return {
      header: `${channelPrefix} ${alert.corridorLabel} — ସଂଯୋଗ ମିସ୍ ସମ୍ଭାବନା (${alert.newStatus})`,
      body: [
        `କୁହୁଡ଼ି ଯୋଗୁଁ +${alert.delayMinAtAlert} ମିନିଟ୍ ବିଳମ୍ବ ହୋଇଛି (ନେଟ୍ ମାର୍ଜିନ୍: ${netMargin}, ସମୟ: ${timeIst} IST)।`,
        `ପରାମର୍ଶିତ ବିକଳ୍ପ ଟ୍ରେନ୍: ${fallback}`,
        `ଡିଡପ୍ କି: ${alert.deduplicationKey}`,
      ].join("\n"),
    };
  }

  // English
  if (channel === "WHATSAPP") {
    return {
      header: `🟢 [WhatsApp Alert · FOGLINE] ${alert.corridorLabel}`,
      body: [
        `*Status:* ${alert.newStatus} (+${alert.delayMinAtAlert}m fog delay, Net Margin ${netMargin})`,
        `*Separate Booking:* Leg 2 is a separate ticket; you may need rebooking or cancellation (check IRCTC rules).`,
        `*Recovery Option:* ${fallback}`,
        `_Dispatched ${timeIst} IST · Dedup: ${alert.deduplicationKey}_`,
      ].join("\n"),
    };
  }

  if (channel === "SMS") {
    return {
      header: `[SMS · FOGLINE] ${alert.corridorLabel} ${alert.newStatus}`,
      body: `FOGLINE (separate ticket): ${alert.corridorLabel} delayed +${alert.delayMinAtAlert}m (margin ${netMargin}). Second ticket may need rebooking/cancellation (check IRCTC rules). ${fallback} [Key:${alert.deduplicationKey}]`,
    };
  }

  return {
    header: alert.subject,
    body: alert.bodyPreview,
  };
}
