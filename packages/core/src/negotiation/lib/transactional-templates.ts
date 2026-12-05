import { z } from "@medusajs/framework/zod";

const singleLine = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(
      (value) => !/[\r\n]/.test(value),
      "Email headers must be single-line",
    );
const webUrl = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      !url.username &&
      !url.password &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    );
  }, "Use an HTTPS URL or a local development URL");
const schema = z
  .object({
    event: z.enum([
      "quotation.requested",
      "offer.published",
      "offer.accepted",
      "negotiation.closed",
    ]),
    locale: z.enum(["en", "fr"]).default("en"),
    brand: z
      .object({
        name: singleLine(200),
        contact_email: z.string().email().optional(),
        logo_url: webUrl.optional(),
      })
      .strict(),
    offer: z
      .object({
        reference: singleLine(120),
        company_name: singleLine(300),
        action_url: webUrl,
        message: z.string().max(10000).optional(),
      })
      .strict(),
  })
  .strict();

export type CommercialEmailInput = z.input<typeof schema>;
export type RenderedCommercialEmail = {
  subject: string;
  html: string;
  text: string;
};
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
const copy = {
  en: {
    "quotation.requested": {
      subject: "New quotation request",
      title: "A quotation has been requested",
      body: "A quotation request is available for",
      action: "View request",
    },
    "offer.published": {
      subject: "Your commercial proposal",
      title: "A commercial proposal is available",
      body: "A commercial proposal is available for",
      action: "View proposal",
    },
    "offer.accepted": {
      subject: "Proposal accepted",
      title: "The proposal has been accepted",
      body: "The proposal was accepted for",
      action: "View details",
    },
    "negotiation.closed": {
      subject: "Negotiation closed",
      title: "The negotiation has ended",
      body: "The negotiation has ended for",
      action: "View details",
    },
  },
  fr: {
    "quotation.requested": {
      subject: "Nouvelle demande de devis",
      title: "Une demande de devis a été déposée",
      body: "Une demande de devis est disponible pour",
      action: "Voir la demande",
    },
    "offer.published": {
      subject: "Votre proposition commerciale",
      title: "Une proposition commerciale est disponible",
      body: "Une proposition commerciale est disponible pour",
      action: "Voir la proposition",
    },
    "offer.accepted": {
      subject: "Proposition acceptée",
      title: "La proposition a été acceptée",
      body: "La proposition a été acceptée pour",
      action: "Voir le détail",
    },
    "negotiation.closed": {
      subject: "Négociation terminée",
      title: "La négociation est terminée",
      body: "La négociation est terminée pour",
      action: "Voir le détail",
    },
  },
};

/** Provider-independent default templates. The calling integration authorizes recipients and builds the portal URL. */
export function renderCommercialEmail(input: unknown): RenderedCommercialEmail {
  const { event, locale, brand, offer } = schema.parse(input);
  const words = copy[locale][event];
  const subject = `${words.subject} ${offer.reference} · ${brand.name}`;
  const text = [
    brand.name,
    words.title,
    `${words.body} ${offer.company_name}.`,
    offer.reference,
    offer.message,
    `${words.action}: ${offer.action_url}`,
    brand.contact_email,
  ]
    .filter(Boolean)
    .join("\n\n");
  const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(subject)}</title></head><body style="margin:0;background:#f5f5f5;color:#222;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:100%;background:#fff"><tr><td style="padding:32px">${brand.logo_url ? `<img src="${escape(brand.logo_url)}" alt="${escape(brand.name)}" width="140" style="display:block;max-width:100%;height:auto">` : `<p>${escape(brand.name)}</p>`}<h1 style="font-size:24px;line-height:1.3">${escape(words.title)}</h1><p>${escape(words.body)} ${escape(offer.company_name)}.</p><p><strong>${escape(offer.reference)}</strong></p>${offer.message ? `<p>${escape(offer.message).replace(/\r?\n/g, "<br>")}</p>` : ""}<p><a href="${escape(offer.action_url)}" style="display:inline-block;background:#222;color:#fff;padding:12px 18px;text-decoration:none">${escape(words.action)}</a></p>${brand.contact_email ? `<p style="font-size:13px">${escape(brand.contact_email)}</p>` : ""}</td></tr></table></td></tr></table></body></html>`;
  return { subject, html, text };
}
