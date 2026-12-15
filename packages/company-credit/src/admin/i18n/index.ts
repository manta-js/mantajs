import { getI18n, useTranslation } from "react-i18next";
import { en, fr, creditMessage } from "./messages";
export const creditLabel = (text: string): string => creditMessage(text, getI18n()?.language);
export function useCreditLocale() { return useTranslation("manta-company-credit", { useSuspense: false }).i18n?.language; }
export const creditLocale = () => getI18n()?.language?.startsWith("fr") ? "fr-FR" : "en-GB";
export const creditPagination = () => ({ of: creditLabel("of"), results: creditLabel("results"), pages: creditLabel("pages"), prev: creditLabel("Prev"), next: creditLabel("Next") });
export default { en: { "manta-company-credit": en }, fr: { "manta-company-credit": fr } };
