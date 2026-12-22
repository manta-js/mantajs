import { asValue } from "@medusajs/framework/awilix";
import { createHash } from "node:crypto";
import type {
  MedusaContainer,
  IFileModuleService,
  ILockingModule,
} from "@medusajs/framework/types";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { BigNumber, MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { getProposition } from "./context";
import { documentsPackageLoader } from "./document-package";

export const PUBLISHED_OFFER_DOCUMENT_TEMPLATE_VERSION = 1;
const documentsModuleKey = "manta_documents";
export type OfferDocumentFormat = "pdf" | "xlsx";
export type OfferDocumentLocale = "en" | "fr";
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
export interface PublishedOfferDocumentSource {
  id: string;
  company_id: string;
  revision?: number;
  status?: string;
  published_snapshot?: unknown;
  history?: unknown;
}
export interface PublishedOfferDocumentOptions {
  format?: OfferDocumentFormat;
  locale?: OfferDocumentLocale;
  template_version?: number;
}
export interface GeneratePublishedOfferDocumentInput extends PublishedOfferDocumentOptions {
  company_id: string;
  proposition_id: string;
}
export interface OfferDocumentLine {
  [key: string]: string;
  description: string;
  sku: string;
  quantity: string;
  unit_price: string;
  total: string;
}
export interface OfferDocumentData extends JsonObject {
  reference: string;
  publication_revision: string;
  published_at: string;
  company_name: string;
  contact: string;
  delivery_address: string;
  subtotal: string;
  discount_total: string;
  shipping_total: string;
  tax_total: string;
  total: string;
  public_notes: string;
  items: OfferDocumentLine[];
}
interface OfferGenerationRequest {
  owner_scope: string;
  source_ref: string;
  source_revision: string;
  template_handle: string;
  template_version: number;
  format: OfferDocumentFormat;
  data: OfferDocumentData;
  idempotency_key: string;
  filename: string;
  access: "private";
}
export interface PublishedOfferDocumentProjection extends OfferGenerationRequest {
  publication_revision: number;
}
export interface PublishedOfferDocumentView {
  document_id: string;
  file_id: string | null;
  status: string;
  format: OfferDocumentFormat;
  filename: string;
  publication_revision: number;
  template_version: number;
  checksum: string | null;
  byte_size: number | null;
}
export interface PublishedOfferDocumentBrand {
  name?: string;
  logo?: string;
  color?: string;
  footer?: string;
}
export interface SetupOfferDocumentTemplatesOptions {
  version?: number;
  brand?: PublishedOfferDocumentBrand;
  formats?: OfferDocumentFormat[];
}
interface OfferTemplate {
  handle: string;
  version: number;
  provider_id: string;
  format: OfferDocumentFormat;
  definition: JsonObject;
  data_schema: JsonObject;
  published: boolean;
}
export interface PublishedOfferDocumentProfile {
  provider_id: string;
  templateRef?: string;
  version: number;
  /** Optional app-owned manifest/source adapter. Keep returned input below the Documents JSON limit. */
  buildInput?: (
    projection: PublishedOfferDocumentProjection,
  ) => Promise<JsonObject> | JsonObject;
}
/** Register this application-owned map in the container as manta_offer_document_profiles. */
export type PublishedOfferDocumentProfiles = Partial<
  Record<
    `${OfferDocumentFormat}:${OfferDocumentLocale}`,
    PublishedOfferDocumentProfile
  >
>;
interface StoredOfferDocument {
  provider_id?: string;
  input?: { document_kind?: string; templateVersion?: number };
  id: string;
  owner_scope: string;
  source_ref: string;
  source_revision: string;
  template_handle: string;
  template_version: number;
  status: string;
  file_id: string | null;
  access: string;
  format: string;
  filename: string;
  checksum?: string | null;
  byte_size?: number | null;
}
interface DocumentsService {
  jobProviders?: ReadonlyMap<string, { formats: readonly string[] }>;
  listAndCountDocumentJobs?(
    filters: Record<string, unknown>,
    config?: Record<string, unknown>,
  ): Promise<[StoredOfferDocument[], number]>;
  retrieveDocumentJob?(id: string): Promise<StoredOfferDocument>;
  documentProviders: ReadonlyMap<string, { formats: readonly string[] }>;
  listDocumentTemplates(
    filters: Record<string, unknown>,
    config?: Record<string, unknown>,
  ): Promise<OfferTemplate[]>;
  createDocumentTemplates(input: OfferTemplate): Promise<OfferTemplate>;
  listAndCountGeneratedDocuments(
    filters: Record<string, unknown>,
    config?: Record<string, unknown>,
  ): Promise<[StoredOfferDocument[], number]>;
  retrieveGeneratedDocument(id: string): Promise<StoredOfferDocument>;
}
interface DocumentsWorkflowExports {
  generateDocumentWorkflow(scope: MedusaContainer): {
    run(options: {
      input: OfferGenerationRequest;
    }): Promise<{ result: StoredOfferDocument }>;
  };
}
const optionsSchema = z
  .object({
    format: z.enum(["pdf", "xlsx"]).default("pdf"),
    locale: z.enum(["en", "fr"]).default("en"),
    template_version: z.number().int().positive().optional(),
  })
  .strict();
const idSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9_-]+$/);
const generationSchema = optionsSchema
  .extend({ company_id: idSchema, proposition_id: idSchema })
  .strict();
function invalid(message: string): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
}
function absent(): never {
  throw new MedusaError(
    MedusaError.Types.NOT_FOUND,
    "Published offer document not found",
  );
}
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    invalid(
      parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; "),
    );
  return parsed.data;
}
function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    invalid(`Invalid ${label}`);
  return value as Record<string, unknown>;
}
function plain(value: unknown, label: string, max = 2000): string {
  if (value === null || value === undefined) return "";
  if (typeof value !== "string" || value.length > max)
    invalid(`Invalid ${label}`);
  return value;
}
function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, ordered(item)]),
    );
  return value;
}
function canonical(value: unknown): string {
  return JSON.stringify(ordered(value));
}
function recordedPublicationRevisions(
  source: PublishedOfferDocumentSource,
): string[] {
  const revisions = (
    Array.isArray(source.history) ? source.history : []
  ).flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const event = value as Record<string, unknown>;
    return event.action === "published" &&
      Number.isSafeInteger(event.revision) &&
      Number(event.revision) > 0
      ? [String(event.revision)]
      : [];
  });
  if (
    !revisions.length &&
    source.status === "published" &&
    Number.isSafeInteger(source.revision) &&
    Number(source.revision) > 0
  )
    return [String(source.revision)];
  return revisions;
}
function publication(source: PublishedOfferDocumentSource) {
  const events = Array.isArray(source.history) ? source.history : [];
  let published = events
    .filter(
      (event) =>
        event &&
        typeof event === "object" &&
        (event as Record<string, unknown>).action === "published",
    )
    .at(-1) as Record<string, unknown> | undefined;
  if (
    !published &&
    source.status === "published" &&
    Number.isSafeInteger(source.revision) &&
    Number(source.revision) > 0
  )
    published = { action: "published", revision: source.revision };
  if (
    !published ||
    !Number.isSafeInteger(published.revision) ||
    Number(published.revision) < 1
  )
    invalid(
      "A recorded merchant publication is required to generate this offer document",
    );
  const snapshot = object(
    source.published_snapshot,
    "published offer snapshot",
  );
  if (
    published.snapshot !== undefined &&
    canonical(published.snapshot) !== canonical(snapshot)
  )
    invalid("Published offer snapshot conflicts with its publication history");
  return { revision: Number(published.revision), event: published, snapshot };
}
function amount(value: unknown, label: string) {
  const raw =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as { value?: unknown }).value
      : value;
  if (
    (typeof raw !== "number" && typeof raw !== "string") ||
    (typeof raw === "number" && !Number.isFinite(raw)) ||
    (typeof raw === "string" &&
      (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) ||
        raw.length > 256))
  )
    invalid(`Invalid finite native amount: ${label}`);
  const number = new BigNumber(raw as string | number).bigNumber;
  if (!number?.isFinite() || Math.abs(number.e ?? 0) > 100)
    invalid(`Invalid finite native amount: ${label}`);
  return number;
}
/** Formats decimal strings without binary-number conversion or a minor-unit division. */
function nativeMoney(
  value: unknown,
  currency: string,
  locale: OfferDocumentLocale,
  unit = false,
): string {
  const number = amount(value, "money");
  const language = locale === "fr" ? "fr-FR" : "en-US";
  const currencyDigits =
    new Intl.NumberFormat(language, {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  const digits = unit
    ? Math.max(currencyDigits, Math.min(number.decimalPlaces() ?? 0, 20))
    : currencyDigits;
  const fixed = number.toFixed(digits, 4); // display rounding only, ROUND_HALF_UP; never pricing arithmetic.
  if (unit && !number.isZero() && /^-?0(?:\.0+)?$/.test(fixed))
    invalid("Unit amount exceeds document decimal precision");
  const negative = fixed.startsWith("-");
  const [integer, fraction = ""] = fixed.replace(/^-/, "").split(".");
  const grouped = new Intl.NumberFormat(language, {
    maximumFractionDigits: 0,
  }).format(BigInt(integer));
  return new Intl.NumberFormat(language, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
    .formatToParts(negative ? -1 : 1)
    .map((part) =>
      part.type === "integer"
        ? grouped
        : part.type === "fraction"
          ? fraction
          : part.value,
    )
    .join("")
    .replace(/\u202f/g, "\u00a0");
}
function quantity(value: unknown, locale: OfferDocumentLocale): string {
  const number = amount(value, "quantity");
  if (
    !number.isPositive() ||
    number.isZero() ||
    (number.decimalPlaces() ?? 0) > 20
  )
    invalid("Invalid native item quantity");
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
    maximumFractionDigits: 20,
  }).format(number.toNumber());
}
function address(value: unknown): string {
  if (value === null || value === undefined) return "";
  const row = object(value, "published address");
  const name = [
    plain(row.first_name, "first name"),
    plain(row.last_name, "last name"),
  ]
    .filter(Boolean)
    .join(" ");
  return [
    plain(row.company, "company"),
    name,
    plain(row.address_1, "address"),
    plain(row.address_2, "address"),
    [plain(row.postal_code, "postal code"), plain(row.city, "city")]
      .filter(Boolean)
      .join(" "),
    plain(row.province, "province"),
    plain(row.country_code, "country").toUpperCase(),
    plain(row.phone, "phone"),
  ]
    .filter(Boolean)
    .join("\n");
}
function templateHandle(
  format: OfferDocumentFormat,
  locale: OfferDocumentLocale,
): string {
  return `manta-published-offer-${locale}-${format}`;
}
function publicationDate(
  event: Record<string, unknown>,
  locale: OfferDocumentLocale,
): string {
  const value = event.created_at ?? event.at;
  if (value === undefined || value === null) return "—";
  if (!(value instanceof Date) && typeof value !== "string")
    invalid("Invalid publication date");
  const date =
    value instanceof Date
      ? new Date(value.getTime())
      : new Date(value as string);
  if (!Number.isFinite(date.getTime())) invalid("Invalid publication date");
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}
export function projectPublishedOfferDocument(
  source: PublishedOfferDocumentSource,
  options: PublishedOfferDocumentOptions = {},
): PublishedOfferDocumentProjection {
  const selected = {
    ...parse(optionsSchema, options),
    template_version:
      options.template_version ?? PUBLISHED_OFFER_DOCUMENT_TEMPLATE_VERSION,
  };
  parse(idSchema, source.id);
  parse(idSchema, source.company_id);
  const { snapshot, event, revision } = publication(source);
  const currency = plain(snapshot.currency_code, "currency").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) invalid("A published currency is required");
  const billing = snapshot.billing_address
    ? object(snapshot.billing_address, "billing address")
    : {};
  const shipping = snapshot.shipping_address
    ? object(snapshot.shipping_address, "shipping address")
    : {};
  const email = plain(snapshot.email, "published email");
  const company =
    plain(billing.company, "company") ||
    plain(shipping.company, "company") ||
    [
      plain(billing.first_name, "first name"),
      plain(billing.last_name, "last name"),
    ]
      .filter(Boolean)
      .join(" ") ||
    email ||
    (selected.locale === "fr" ? "Client" : "Customer");
  if (!Array.isArray(snapshot.items) || !snapshot.items.length)
    invalid("Published offer items are required");
  const items = snapshot.items.map((value) => {
    const item = object(value, "published item");
    return {
      description:
        plain(item.title, "item title") ||
        plain(item.variant_title, "variant title") ||
        plain(item.variant_sku, "SKU"),
      sku: plain(item.variant_sku, "SKU"),
      quantity: quantity(item.quantity, selected.locale),
      unit_price: nativeMoney(item.unit_price, currency, selected.locale, true),
      total:
        item.total === undefined
          ? "—"
          : nativeMoney(item.total, currency, selected.locale),
    };
  });
  const optionalMoney = (value: unknown) =>
    value === undefined || value === null
      ? "—"
      : nativeMoney(value, currency, selected.locale);
  const reference =
    typeof snapshot.display_id === "number" ||
    typeof snapshot.display_id === "string"
      ? `#${snapshot.display_id}`
      : source.id;
  // An amount is destination-specific only when the published version has
  // a complete delivery calculation. Preserve a genuinely free method.
  const revisable = !!snapshot.delivery_deferred;
  const estimated = !!shipping.country_code && Array.isArray(snapshot.shipping_methods) && snapshot.shipping_methods.length > 0;
  const unfinished = revisable && !estimated;
  const annotation = !revisable ? "" : selected.locale === "fr"
    ? unfinished ? "Transport et taxes à calculer selon la destination." : "Montant calculé pour cette destination. Toute modification de livraison entraîne un nouveau calcul."
    : unfinished ? "Shipping and tax will be calculated for your destination." : "Calculated for this destination. Changing delivery will update the total.";
  const data: OfferDocumentData = {
    reference,
    publication_revision: String(revision),
    published_at: publicationDate(event, selected.locale),
    company_name: company,
    contact: [
      address(snapshot.billing_address) || address(snapshot.shipping_address),
      email,
    ]
      .filter(Boolean)
      .join("\n"),
    delivery_address: address(snapshot.shipping_address) || "—",
    subtotal: optionalMoney(snapshot.subtotal),
    discount_total: optionalMoney(snapshot.discount_total),
    shipping_total: unfinished ? "—" : optionalMoney(snapshot.shipping_total),
    tax_total: unfinished ? "—" : optionalMoney(snapshot.tax_total),
    total: unfinished ? "—" : nativeMoney(snapshot.total, currency, selected.locale),
    public_notes: [annotation, plain(snapshot.public_notes, "public notes", 10000)].filter(Boolean).join("\n"),
    items,
  };
  return {
    publication_revision: revision,
    owner_scope: `company:${source.company_id}`,
    source_ref: `proposition:${source.id}`,
    source_revision: String(revision),
    template_handle: templateHandle(selected.format, selected.locale),
    template_version: selected.template_version,
    format: selected.format,
    data,
    idempotency_key: `published-offer:${source.id}:r${revision}:t${selected.template_version}:${selected.locale}:${selected.format}`,
    filename: `offer_${source.id}_r${revision}.${selected.format}`,
    access: "private",
  };
}
function documentsService(scope: MedusaContainer): DocumentsService | null {
  if (
    typeof scope.hasRegistration === "function" &&
    !scope.hasRegistration(documentsModuleKey)
  )
    return null;
  return (
    scope.resolve<DocumentsService | null>(documentsModuleKey, {
      allowUnregistered: true,
    }) ?? null
  );
}
function offerProfiles(scope: MedusaContainer): PublishedOfferDocumentProfiles {
  const engine = scope.resolve<{
    documentProfiles?: PublishedOfferDocumentProfiles;
  }>("b2b_proposition_management", { allowUnregistered: true });
  if (engine?.documentProfiles && Object.keys(engine.documentProfiles).length) {
    return engine.documentProfiles;
  }
  if (
    typeof scope.hasRegistration === "function" &&
    !scope.hasRegistration("manta_offer_document_profiles")
  )
    return {};
  return (
    scope.resolve<PublishedOfferDocumentProfiles>(
      "manta_offer_document_profiles",
      { allowUnregistered: true },
    ) ?? {}
  );
}
function offerProfile(
  scope: MedusaContainer,
  format: OfferDocumentFormat,
  locale: OfferDocumentLocale,
  version?: number,
): PublishedOfferDocumentProfile {
  const profile = offerProfiles(scope)[`${format}:${locale}`];
  const service = requiredDocuments(scope);
  if (
    !profile ||
    !Number.isSafeInteger(profile.version) ||
    profile.version < 1 ||
    (version !== undefined && profile.version !== version) ||
    !service.jobProviders?.get(profile.provider_id)?.formats.includes(format)
  )
    invalid(
      "Register an application-owned offer document provider/profile for this format, locale and version",
    );
  return profile;
}
export function publishedOfferDocumentCapabilities(scope: MedusaContainer): {
  available: boolean;
  formats: OfferDocumentFormat[];
  locales?: Partial<Record<OfferDocumentFormat, OfferDocumentLocale[]>>;
} {
  const service = documentsService(scope);
  const formats: OfferDocumentFormat[] = [];
  const locales: Partial<Record<OfferDocumentFormat, OfferDocumentLocale[]>> =
    {};
  for (const format of ["pdf", "xlsx"] as const) {
    if (service?.jobProviders) {
      const supported = (["en", "fr"] as const).filter((locale) => {
        const profile = offerProfiles(scope)[`${format}:${locale}`];
        return (
          !!profile &&
          !!service.jobProviders
            ?.get(profile.provider_id)
            ?.formats.includes(format)
        );
      });
      if (supported.length) {
        formats.push(format);
        locales[format] = supported;
      }
    } else if (
      service?.documentProviders
        .get(format === "pdf" ? "pdfmake" : "exceljs")
        ?.formats.includes(format)
    )
      formats.push(format);
  }
  return {
    available: !!service,
    formats,
    ...(service?.jobProviders ? { locales } : {}),
  };
}
function requiredDocuments(scope: MedusaContainer): DocumentsService {
  const service = documentsService(scope);
  if (!service)
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Install and register the optional Documents module to generate offer files",
    );
  return service;
}
function defaultTemplate(
  format: OfferDocumentFormat,
  locale: OfferDocumentLocale,
  version: number,
  brand?: PublishedOfferDocumentBrand,
): OfferTemplate {
  const fr = locale === "fr";
  const strings = {
    reference: { type: "string" },
    publication_revision: { type: "string" },
    published_at: { type: "string" },
    company_name: { type: "string" },
    contact: { type: "string" },
    delivery_address: { type: "string" },
    subtotal: { type: "string" },
    discount_total: { type: "string" },
    shipping_total: { type: "string" },
    tax_total: { type: "string" },
    total: { type: "string" },
    public_notes: { type: "string", maxLength: 10000 },
  };
  const columns = [
    {
      key: "description",
      label: fr ? "Produit" : "Product",
      width: 40,
      pdf_width: 185,
    },
    { key: "sku", label: "SKU", width: 20, pdf_width: 70 },
    {
      key: "quantity",
      label: fr ? "Quantité" : "Quantity",
      width: 12,
      pdf_width: 45,
    },
    {
      key: "unit_price",
      label: fr ? "Prix unitaire" : "Unit price",
      width: 20,
      pdf_width: 80,
    },
    {
      key: "total",
      label: fr ? "Total ligne" : "Line total",
      width: 20,
      pdf_width: 80,
    },
  ];
  const definition: JsonObject = {
    title: fr
      ? "Proposition commerciale {{reference}}"
      : "Commercial offer {{reference}}",
    subtitle: fr
      ? "Révision {{publication_revision}} · Publication {{published_at}}\n{{company_name}}\n{{contact}}\nLivraison : {{delivery_address}}"
      : "Revision {{publication_revision}} · Published {{published_at}}\n{{company_name}}\n{{contact}}\nDelivery: {{delivery_address}}",
    rows: "items",
    columns,
    summary: [
      { label: fr ? "Sous-total" : "Subtotal", field: "subtotal" },
      { label: fr ? "Remises" : "Discounts", field: "discount_total" },
      { label: fr ? "Livraison" : "Shipping", field: "shipping_total" },
      { label: fr ? "Taxes" : "Tax", field: "tax_total" },
      { label: "Total", field: "total" },
    ],
    notes: "{{public_notes}}",
    footer:
      brand?.footer ??
      (fr
        ? "Proposition {{reference}} · révision {{publication_revision}}"
        : "Offer {{reference}} · revision {{publication_revision}}"),
    ...(brand
      ? {
          brand: {
            ...(brand.name ? { name: brand.name } : {}),
            ...(brand.logo ? { logo: brand.logo } : {}),
            ...(brand.color ? { color: brand.color } : {}),
          },
        }
      : {}),
  };
  return {
    handle: templateHandle(format, locale),
    version,
    provider_id: format === "pdf" ? "pdfmake" : "exceljs",
    format,
    definition,
    data_schema: {
      type: "object",
      required: [...Object.keys(strings), "items"],
      properties: {
        ...strings,
        items: {
          type: "array",
          maxItems: 10000,
          items: {
            type: "object",
            required: ["description", "sku", "quantity", "unit_price", "total"],
            properties: {
              description: { type: "string" },
              sku: { type: "string" },
              quantity: { type: "string" },
              unit_price: { type: "string" },
              total: { type: "string" },
            },
          },
        },
      },
    },
    published: true,
  };
}
export async function setupPublishedOfferDocumentTemplates(
  scope: MedusaContainer,
  options: SetupOfferDocumentTemplatesOptions = {},
): Promise<{
  templates: { handle: string; version: number; format: OfferDocumentFormat }[];
}> {
  const version = options.version ?? PUBLISHED_OFFER_DOCUMENT_TEMPLATE_VERSION;
  parse(z.number().int().positive(), version);
  const brand = options.brand
    ? parse(
        z
          .object({
            name: z.string().max(200).optional(),
            logo: z.string().max(700000).optional(),
            color: z
              .string()
              .regex(/^#[0-9a-fA-F]{6}$/)
              .optional(),
            footer: z.string().max(1000).optional(),
          })
          .strict(),
        options.brand,
      )
    : undefined;
  const formats = options.formats ?? ["pdf", "xlsx"];
  parse(z.array(z.enum(["pdf", "xlsx"])).min(1), formats);
  const service = requiredDocuments(scope);
  if (service.jobProviders)
    invalid(
      "Documents0.2 templates belong to the application; register manta_offer_document_profiles instead of creating stored templates",
    );
  const locking = scope.resolve<ILockingModule>(Modules.LOCKING);
  const installed: {
    handle: string;
    version: number;
    format: OfferDocumentFormat;
  }[] = [];
  for (const locale of ["en", "fr"] as const)
    for (const format of new Set(formats)) {
      const expected = defaultTemplate(format, locale, version, brand);
      if (
        !service.documentProviders
          .get(expected.provider_id)
          ?.formats.includes(format)
      )
        invalid(`Documents provider ${expected.provider_id} is not configured`);
      await locking.execute(
        `manta-published-offer-template:${expected.handle}:${version}`,
        async () => {
          const [existing] = await service.listDocumentTemplates({
            handle: expected.handle,
            version,
          });
          const assertIdentical = (row: OfferTemplate) => {
            const actual = {
              handle: row.handle,
              version: row.version,
              provider_id: row.provider_id,
              format: row.format,
              definition: row.definition,
              data_schema: row.data_schema,
              published: row.published,
            };
            if (canonical(actual) !== canonical(expected))
              throw new MedusaError(
                MedusaError.Types.CONFLICT,
                "Published offer template version conflicts; publish a new version",
              );
          };
          if (existing) {
            assertIdentical(existing);
            return;
          }
          try {
            await service.createDocumentTemplates(expected);
          } catch (error) {
            const [created] = await service.listDocumentTemplates({
              handle: expected.handle,
              version,
            });
            if (!created) throw error;
            assertIdentical(created);
          }
        },
      );
      installed.push({ handle: expected.handle, version, format });
    }
  return { templates: installed };
}
function view(row: StoredOfferDocument): PublishedOfferDocumentView {
  return {
    document_id: row.id,
    file_id: row.file_id,
    status: row.status,
    format: row.format as OfferDocumentFormat,
    filename: row.filename,
    publication_revision: Number(row.source_revision),
    template_version: row.input?.templateVersion ?? row.template_version,
    checksum: row.checksum ?? null,
    byte_size: row.byte_size ?? null,
  };
}
/** Privileged backend facade: dedicated HTTP adapters authorize the actor; this function derives all source data. */
export async function generatePublishedOfferDocument(
  scope: MedusaContainer,
  input: GeneratePublishedOfferDocumentInput,
): Promise<PublishedOfferDocumentView> {
  const selected = parse(generationSchema, input);
  const p = await getProposition(
    scope,
    selected.company_id,
    selected.proposition_id,
  );
  const {
    company_id: _company,
    proposition_id: _id,
    ...documentOptions
  } = selected;
  const service = requiredDocuments(scope);
  const profile = service.jobProviders
    ? offerProfile(
        scope,
        selected.format,
        selected.locale,
        selected.template_version,
      )
    : undefined;
  const projection = projectPublishedOfferDocument(p, {
    ...documentOptions,
    template_version:
      profile?.version ??
      selected.template_version ??
      PUBLISHED_OFFER_DOCUMENT_TEMPLATE_VERSION,
  });
  if (profile) {
    const { submitDocumentJob } = documentsPackageLoader.load() as {
      submitDocumentJob(
        scope: MedusaContainer,
        request: Record<string, unknown>,
      ): Promise<StoredOfferDocument>;
    };
    const providerInput = profile.buildInput
      ? await profile.buildInput(projection)
      : {
          templateRef: profile.templateRef ?? null,
          locale: selected.locale,
          data: projection.data,
        };
    const documentRequester = scope.resolve<any>("manta_document_requester", {
      allowUnregistered: true,
    });
    const identity = createHash("sha256")
      .update(
        JSON.stringify([
          projection.idempotency_key,
          profile.provider_id,
          profile.templateRef ?? null,
          documentRequester
            ? [documentRequester.actor_type, documentRequester.actor_id]
            : null,
        ]),
      )
      .digest("hex");
    const result = await submitDocumentJob(scope, {
      owner_scope: projection.owner_scope,
      source_ref: projection.source_ref,
      source_revision: projection.source_revision,
      provider_id: profile.provider_id,
      format: projection.format,
      filename: projection.filename,
      access: projection.access,
      input: {
        ...providerInput,
        document_kind: "published-offer",
        templateVersion: profile.version,
      },
      idempotency_key: `published-offer:${identity}`,
    });
    assertDocumentBinding(p, result);
    return view(result);
  }
  const { publication_revision: _revision, ...documentInput } = projection;
  // The optional package is resolved only at the action boundary and never appears in exported declarations.
  const loaded =
    documentsPackageLoader.load("/workflows") as DocumentsWorkflowExports;
  const { result } = await loaded
    .generateDocumentWorkflow(scope)
    .run({ input: documentInput });
  if (
    result.owner_scope !== documentInput.owner_scope ||
    result.source_ref !== documentInput.source_ref ||
    result.source_revision !== documentInput.source_revision ||
    result.access !== "private"
  )
    invalid("Documents returned an inconsistent published offer binding");
  return view(result);
}
function assertDocumentBinding(
  p: PublishedOfferDocumentSource,
  row: StoredOfferDocument,
): void {
  const revisions = new Set(recordedPublicationRevisions(p));
  if (
    row.owner_scope !== `company:${p.company_id}` ||
    row.source_ref !== `proposition:${p.id}` ||
    !revisions.has(row.source_revision) ||
    row.access !== "private" ||
    !(["pdf", "xlsx"] as string[]).includes(row.format) ||
    !(row.provider_id
      ? row.input?.document_kind === "published-offer"
      : (["en", "fr"] as const).some(
          (locale) =>
            row.template_handle ===
            templateHandle(row.format as OfferDocumentFormat, locale),
        ))
  )
    absent();
}
function actor(req: MedusaRequest, store: boolean): string {
  const context = (
    req as MedusaRequest & {
      auth_context?: { actor_type?: string; actor_id?: string };
    }
  ).auth_context;
  if (
    !context?.actor_id ||
    !(store ? ["customer"] : ["user", "api-key"]).includes(
      context.actor_type ?? "",
    )
  )
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      store
        ? "Customer authentication required"
        : "Merchant authentication required",
    );
  return context.actor_id;
}
async function scopedProposition(req: MedusaRequest, store: boolean) {
  const id = actor(req, store);
  req.scope.register({
    manta_document_requester: asValue({
      actor_type: (req as any).auth_context.actor_type,
      actor_id: id,
    }),
  });
  return getProposition(
    req.scope,
    req.params.company_id,
    req.params.proposition_id,
    store ? id : undefined,
    store,
  );
}
export async function adminGeneratePublishedOfferDocument(
  req: MedusaRequest,
  res: MedusaResponse,
): Promise<void> {
  const requester = actor(req, false);
  req.scope.register({
    manta_document_requester: asValue({
      actor_type: (req as any).auth_context.actor_type,
      actor_id: requester,
    }),
  });
  const options = parse(optionsSchema, req.body ?? {});
  const document = await generatePublishedOfferDocument(req.scope, {
    company_id: req.params.company_id,
    proposition_id: req.params.proposition_id,
    ...options,
  });
  res
    .status(
      document.status === "queued" ||
        document.status === "running" ||
        document.status === "uploading"
        ? 202
        : 201,
    )
    .json({ document });
}
async function list(
  req: MedusaRequest,
  res: MedusaResponse,
  store: boolean,
): Promise<void> {
  const p = await scopedProposition(req, store);
  const capability = publishedOfferDocumentCapabilities(req.scope);
  if (!capability.available) {
    res.json({
      available: false,
      formats: [],
      documents: [],
      count: 0,
      offset: 0,
      limit: 25,
    });
    return;
  }
  const pagination = parse(
    z
      .object({
        offset: z.coerce.number().int().min(0).default(0),
        limit: z.coerce.number().int().min(1).max(100).default(25),
      })
      .strict(),
    req.query ?? {},
  );
  const revisions = recordedPublicationRevisions(p);
  const handles = (["en", "fr"] as const).flatMap((locale) =>
    (["pdf", "xlsx"] as const).map((format) => templateHandle(format, locale)),
  );
  if (!revisions.length) {
    res.json({ ...capability, documents: [], count: 0, ...pagination });
    return;
  }
  const documents = requiredDocuments(req.scope);
  if (documents.jobProviders && documents.listAndCountDocumentJobs) {
    const [rows, count] = await documents.listAndCountDocumentJobs(
      {
        owner_scope: `company:${p.company_id}`,
        source_ref: `proposition:${p.id}`,
        source_revision: revisions,
        access: "private",
        input: { document_kind: "published-offer" },
      },
      {
        skip: pagination.offset,
        take: pagination.limit,
        order: { created_at: "DESC", id: "ASC" },
      },
    );
    rows.forEach((row) => assertDocumentBinding(p, row));
    res.json({
      ...capability,
      documents: rows.map(view),
      count,
      ...pagination,
    });
    return;
  }
  const [rows, count] = await documents.listAndCountGeneratedDocuments(
    {
      owner_scope: `company:${p.company_id}`,
      source_ref: `proposition:${p.id}`,
      source_revision: revisions,
      access: "private",
      status: "ready",
      template_handle: handles,
    },
    {
      skip: pagination.offset,
      take: pagination.limit,
      order: { created_at: "DESC", id: "ASC" },
    },
  );
  rows.forEach((row) => assertDocumentBinding(p, row));
  res.json({ ...capability, documents: rows.map(view), count, ...pagination });
}
export const adminListPublishedOfferDocuments = (
  req: MedusaRequest,
  res: MedusaResponse,
) => list(req, res, false);
export const storeListPublishedOfferDocuments = (
  req: MedusaRequest,
  res: MedusaResponse,
) => list(req, res, true);
async function download(
  req: MedusaRequest,
  res: MedusaResponse,
  store: boolean,
): Promise<void> {
  const p = await scopedProposition(req, store);
  const service = documentsService(req.scope);
  if (!service) absent();
  let row: StoredOfferDocument;
  try {
    if (service.retrieveDocumentJob) {
      try {
        row = await service.retrieveDocumentJob(req.params.document_id);
      } catch (error) {
        if ((error as { type?: string }).type !== MedusaError.Types.NOT_FOUND)
          throw error;
        row = await service.retrieveGeneratedDocument(req.params.document_id);
      }
    } else
      row = await service.retrieveGeneratedDocument(req.params.document_id);
  } catch (error) {
    if ((error as { type?: string }).type === MedusaError.Types.NOT_FOUND)
      absent();
    throw error;
  }
  assertDocumentBinding(p, row);
  if (row.status !== "ready" || !row.file_id) absent();
  const stream = await req.scope
    .resolve<IFileModuleService>(Modules.FILE)
    .getDownloadStream(row.file_id);
  res.setHeader(
    "Content-Type",
    row.format === "pdf"
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${row.filename.replace(/[^a-zA-Z0-9_.-]/g, "_")}"`,
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const disconnect = () => stream.destroy();
  res.once("close", disconnect);
  stream.once("close", () => res.off("close", disconnect));
  stream.once("error", () => res.destroy());
  stream.pipe(res);
}
export const adminDownloadPublishedOfferDocument = (
  req: MedusaRequest,
  res: MedusaResponse,
) => download(req, res, false);
export const storeDownloadPublishedOfferDocument = (
  req: MedusaRequest,
  res: MedusaResponse,
) => download(req, res, true);
