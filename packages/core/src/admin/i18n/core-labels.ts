import { getI18n, useTranslation } from "react-i18next";
export const coreLabel = (label: string) => getI18n()?.t(`b2b.core.${label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`, { defaultValue: label }) || label;
export const useCoreLocale = () => { useTranslation(); };
