import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { companyOriginOrder } from "./order-segmentation";
import { notFound, segmentedResourceId } from "./native-segmentation";

/**
 * Server-side boundary of native /admin/reservations.
 *
 * A reservation whose `line_item_id` is a line of a Company order, attributed
 * or pending its placement, belongs to the B2B segment: the native routes hide
 * it (404 on read, update and delete) and refuse to create one for such a line.
 * Reservations without a line item or on personal order lines stay native.
 * Every version of the order line counts, so a later edit never releases it.
 */
export const companyOrderLine = (lineItem: string) => `exists (
      select 1 from order_item line_detail
      join "order" line_order on line_order.id = line_detail.order_id
      where line_detail.item_id = ${lineItem}
        and ${companyOriginOrder("line_order")}
    )`;

/** Raw list filter. Create at the database call boundary. */
export function personalReservationFilter() {
  const predicate = raw(
    (alias) =>
      `(${alias}.line_item_id is null or not ${companyOrderLine(`${alias}.line_item_id`)})`,
  );
  return { [predicate.toString()]: [] };
}

async function companyReservation(scope: MedusaContainer, id: string) {
  const { rows } = await scope
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw(
      `select r.id from reservation_item r
        where r.id = ? and r.line_item_id is not null
          and ${companyOrderLine("r.line_item_id")}`,
      [id],
    );
  return rows.length > 0;
}

async function companyLineItem(scope: MedusaContainer, lineItemId: string) {
  const { rows } = await scope
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw(`select 1 as hit where ${companyOrderLine("?")}`, [lineItemId]);
  return rows.length > 0;
}

const reservationPrefix = /^\/admin\/reservations\//i;
export const nativeReservationResourceMatcher = /^\/admin\/reservations\/[^/]+/i;

/** Reservations on Company order lines answer 404 on every method. */
export async function guardNativeReservationResource(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = segmentedResourceId(req.originalUrl, reservationPrefix, []);
  if (id && (await companyReservation(req.scope, id)))
    throw notFound(`Reservation with id: ${id} was not found`);
  return next();
}

/**
 * Creation names its line in the body. The native validator keeps its strict
 * contract; the raw body is read too, so the order of the chains never matters.
 */
export async function guardReservationLine(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const lineIds = new Set(
    [
      (req.validatedBody as { line_item_id?: unknown } | undefined)?.line_item_id,
      (req.body as { line_item_id?: unknown } | undefined)?.line_item_id,
    ].filter((id): id is string => typeof id === "string" && id.length > 0),
  );
  for (const lineId of lineIds)
    if (await companyLineItem(req.scope, lineId))
      throw notFound(`Line item with id: ${lineId} was not found`);
  return next();
}

/** Route middleware after native list validation, before the native query. */
export async function restrictNativeReservationList(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  res.setHeader("Cache-Control", "private, no-store");
  req.filterableFields = {
    ...(req.filterableFields ?? {}),
    ...personalReservationFilter(),
  };
  return next();
}

/**
 * B2B side of the boundary: /admin/b2b/reservations reuses the native
 * handlers for reservations on lines of attributed Company orders. Reads also
 * reach an attributed Company Draft; writes require a confirmed order. A line
 * pending its placement belongs to neither prefix until its attribution.
 */
export const attributedCompanyLine = (lineItem: string, confirmedOnly = false) => `exists (
      select 1 from order_item line_detail
      join "order" line_order on line_order.id = line_detail.order_id
      join b2b_order_context line_ctx
        on line_ctx.order_id = line_order.id and line_ctx.deleted_at is null
      where line_detail.item_id = ${lineItem}${
        confirmedOnly ? "\n        and line_order.is_draft_order = false" : ""
      }
    )`;

/** Raw list filter of the B2B prefix. Create at the database call boundary. */
export function companyReservationFilter() {
  const predicate = raw(
    (alias) =>
      `(${alias}.line_item_id is not null and ${attributedCompanyLine(`${alias}.line_item_id`)})`,
  );
  return { [predicate.toString()]: [] };
}

async function b2bReservation(scope: MedusaContainer, id: string, confirmedOnly: boolean) {
  const { rows } = await scope
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw(
      `select r.id from reservation_item r
        where r.id = ? and r.line_item_id is not null
          and ${attributedCompanyLine("r.line_item_id", confirmedOnly)}`,
      [id],
    );
  return rows.length > 0;
}

async function confirmedCompanyLineItem(scope: MedusaContainer, lineItemId: string) {
  const { rows } = await scope
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw(`select 1 as hit where ${attributedCompanyLine("?", true)}`, [lineItemId]);
  return rows.length > 0;
}

const readMethods = new Set(["GET", "HEAD"]);
const b2bReservationPrefix = /^\/admin\/b2b\/reservations\//i;
export const b2bReservationResourceMatcher = /^\/admin\/b2b\/reservations\/[^/]+/i;

/** Only reservations on attributed Company lines exist on the B2B prefix. */
export async function guardB2BReservationResource(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = segmentedResourceId(req.originalUrl, b2bReservationPrefix, []);
  if (!id) return next();
  const confirmedOnly = !readMethods.has(req.method?.toUpperCase());
  if (!(await b2bReservation(req.scope, id, confirmedOnly)))
    throw notFound(`Reservation with id: ${id} was not found`);
  return next();
}

/**
 * B2B creation requires a line of an attributed confirmed Company order:
 * a reservation without a line, or on a personal line, stays native.
 */
export async function guardB2BReservationLine(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const lineIds = [
    (req.validatedBody as { line_item_id?: unknown } | undefined)?.line_item_id,
    (req.body as { line_item_id?: unknown } | undefined)?.line_item_id,
  ].filter((id) => id !== undefined);
  if (!lineIds.length) throw notFound("B2B line item not found");
  for (const lineId of new Set(lineIds))
    if (
      typeof lineId !== "string" ||
      !lineId ||
      !(await confirmedCompanyLineItem(req.scope, lineId))
    )
      throw notFound(`Line item with id: ${String(lineId)} was not found`);
  return next();
}

/** Route middleware after native list validation, before the native query. */
export async function restrictB2BReservationList(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  res.setHeader("Cache-Control", "private, no-store");
  req.filterableFields = {
    ...(req.filterableFields ?? {}),
    ...companyReservationFilter(),
  };
  return next();
}
