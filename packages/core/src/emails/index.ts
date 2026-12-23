import { MedusaError } from "@medusajs/framework/utils";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const subject = (value: string) => value.replace(/[\r\n\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 250);
function layout(title: string, children: ReactElement[]) {
  return h("html", { lang: "en" }, h("head", null, h("meta", { charSet: "utf-8" })),
    h("body", { style: { backgroundColor: "#f6f6f6", color: "#171717", fontFamily: "Arial, Helvetica, sans-serif", padding: "32px 16px" } },
      h("main", { style: { backgroundColor: "#ffffff", maxWidth: "560px", margin: "0 auto", padding: "32px" } },
        h("p", { style: { fontSize: "12px", letterSpacing: "2px" } }, "MANTA"),
        h("h1", { style: { fontSize: "24px" } }, title), ...children)));
}
export function CompanyInvitationEmail({ companyName, invitationUrl, expiresAt }: { companyName: string; invitationUrl: string; expiresAt: string }) {
  const url = new URL(invitationUrl);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid invitation URL");
  return layout("You are invited", [
    h("p", { key: "intro" }, `You have been invited to join ${companyName}. Sign in or create your account to accept this invitation.`),
    h("p", { key: "button" }, h("a", { href: url.href, style: { display: "inline-block", backgroundColor: "#171717", color: "#ffffff", padding: "12px 20px", textDecoration: "none" } }, "Accept invitation")),
    h("p", { key: "expires" }, `This invitation expires on ${expiresAt}.`),
    h("p", { key: "ignore" }, "If you did not expect this invitation, you can ignore this email."),
  ]);
}
export function MemberAddedEmail({ companyName, customerName }: { companyName: string; customerName: string }) {
  return layout("Company access added", [
    h("p", { key: "greeting" }, customerName ? `Hello ${customerName},` : "Hello,"),
    h("p", { key: "notice" }, `An administrator has added your account to ${companyName}. Your access is already active.`),
    h("p", { key: "help" }, "If you did not expect this change, contact the merchant."),
  ]);
}
export async function invitationEmailContent(input: Parameters<typeof CompanyInvitationEmail>[0]) {
  return { subject: subject(`Invitation to join ${input.companyName}`), html: "<!DOCTYPE html>" + renderToStaticMarkup(h(CompanyInvitationEmail, input)) };
}
export async function memberAddedEmailContent(input: Parameters<typeof MemberAddedEmail>[0]) {
  return { subject: subject(`Company access added: ${input.companyName}`), html: "<!DOCTYPE html>" + renderToStaticMarkup(h(MemberAddedEmail, input)) };
}

/** Optional verified Cloud sender; omission preserves Cloud's organization sender. */
export function invitationEmailFrom(env: Readonly<Record<string, string | undefined>> = process.env): string | undefined {
  const from = env.MANTA_EMAIL_FROM;
  if (from === undefined || from === "") return undefined;
  if (from !== from.trim() || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(from) || /[",;()\\]/.test(from) || !/^[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+$/.test(from) && !/^[^<>]+<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>$/.test(from))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "MANTA_EMAIL_FROM must be a sender email or Name <email> without control characters");
  return from;
}
