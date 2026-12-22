import { getI18n } from "react-i18next";
import resources from "../../i18n";

const defaults = resources.en.translation.b2b.negotiations.errors;

/** Requests can also run before the dashboard translation provider mounts. */
export function proposalError(key: keyof typeof defaults) {
  return (
    getI18n()?.t(`b2b.negotiations.errors.${key}`, defaults[key]) ||
    defaults[key]
  );
}
