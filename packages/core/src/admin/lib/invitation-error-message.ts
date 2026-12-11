import { coreLabel } from "../i18n/core-labels";

/** Recognize this exact domain response only. Other conflicts and provider
 * messages retain their original meaning; HTTP 409 alone is not sufficient. */
export const invitationErrorMessage = (message: string): string =>
  message === "A pending invitation already exists; retry or revoke it"
    ? coreLabel("A pending invitation is still valid for this company and email. Renew or revoke that invitation instead.")
    : message;
