import { getI18n, useTranslation } from "react-i18next";
/** Keep confirmation questions distinct from the action that opens them. */
export const coreLabelKey = (label: string) => {
  const key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return label.trimEnd().endsWith("?") ? `${key}_question` : key;
};
export const coreLabel = (label: string, values: Record<string, string | number> = {}) => {
  const fallback = label.replace(/\{\{(\w+)\}\}/g, (match, key: string) => key in values ? String(values[key]) : match);
  return getI18n()?.t(`b2b.core.${coreLabelKey(label)}`, { ...values, defaultValue: label }) || fallback;
};
export const useCoreLocale = () => { useTranslation(); };
