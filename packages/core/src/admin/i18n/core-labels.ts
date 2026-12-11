import { getI18n, useTranslation } from "react-i18next";
export const coreLabel = (label: string, values: Record<string, string | number> = {}) => {
  const fallback = label.replace(/\{\{(\w+)\}\}/g, (match, key: string) => key in values ? String(values[key]) : match);
  return getI18n()?.t(`b2b.core.${label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`, { ...values, defaultValue: label }) || fallback;
};
export const useCoreLocale = () => { useTranslation(); };
