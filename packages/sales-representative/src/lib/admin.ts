import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import type SalesRepresentativeService from "../modules/sales-representative/service";
export const service = (req: MedusaRequest) =>
  req.scope.resolve<SalesRepresentativeService>("sales_representative");
export function actor(req: MedusaRequest) {
  const auth = (req as any).auth_context;
  if (auth?.actor_type !== "user" || typeof auth.actor_id !== "string")
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Admin authentication required",
    );
  return auth.actor_id as string;
}
type RequestScope = {
  actor_id: string;
  restricted: boolean;
  user_ids?: string[];
  unassigned?: boolean;
};
function requestScope(req: MedusaRequest): RequestScope | undefined {
  try {
    return req.scope.resolve<RequestScope>("manta_sales_request_scope");
  } catch {
    return undefined;
  }
}
export async function assertUnrestricted(req: MedusaRequest) {
  const profile = await service(req).getProfile(actor(req));
  if (profile && (!profile.active || profile.mode === "restricted"))
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "A restricted sales profile cannot manage portfolios",
    );
}
function parsed<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      result.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    );
  return result.data;
}
function page(req: MedusaRequest) {
  return parsed(
    z.object({
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).default(0),
    }),
    req.query,
  );
}
const profileBody = z
  .object({
    user_id: z.string().min(1).max(200),
    mode: z.enum(["open", "restricted"]).optional(),
    active: z.boolean().optional(),
  })
  .strict();
const profileUpdate = profileBody.omit({ user_id: true }).partial();
export async function context(req: MedusaRequest, res: MedusaResponse) {
  const user_id = actor(req),
    profile = await service(req).getProfile(user_id);
  return res.json({
    user_id,
    profile,
    restricted: !!profile && (profile.mode === "restricted" || !profile.active),
    installed: true,
  });
}
export async function profiles(req: MedusaRequest, res: MedusaResponse) {
  await assertUnrestricted(req);
  if (req.method === "GET") {
    const { limit, offset } = page(req);
    return res.json(
      await service(req).listProfiles(
        limit,
        offset,
        parsed(z.string().trim().max(200).optional(), req.query.q),
      ),
    );
  }
  const body = parsed(profileBody, req.body);
  await req.scope.resolve(Modules.USER).retrieveUser(body.user_id);
  return res.status(201).json({
    sales_representative: await service(req).setProfile(body, actor(req)),
  });
}
export async function profile(req: MedusaRequest, res: MedusaResponse) {
  const userId = req.params.user_id;
  const current = await service(req).getProfile(actor(req));
  if (
    current &&
    (current.mode === "restricted" || !current.active) &&
    userId !== actor(req)
  )
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Another portfolio is unavailable",
    );
  if (req.method === "GET") {
    const { limit, offset } = page(req);
    return res.json(await service(req).portfolio(userId, limit, offset));
  }
  await assertUnrestricted(req);
  await req.scope.resolve(Modules.USER).retrieveUser(userId);
  return res.json({
    sales_representative: await service(req).setProfile(
      { user_id: userId, ...parsed(profileUpdate, req.body) },
      actor(req),
    ),
  });
}
export async function settings(req: MedusaRequest, res: MedusaResponse) {
  await assertUnrestricted(req);
  if (req.method === "GET") return res.json(await service(req).getSettings());
  const body = parsed(
    z
      .object({
        assignment_mode: z.enum(["single", "multiple"]),
        version: z.number().int().nonnegative().optional(),
      })
      .strict(),
    req.body,
  );
  return res.json(
    await service(req).setSettings(
      body.assignment_mode,
      actor(req),
      body.version,
    ),
  );
}
export async function reports(req: MedusaRequest, res: MedusaResponse) {
  const auth = actor(req),
    profile = await service(req).getProfile(auth);
  const input = parsed(
    z.object({
      view: z.enum(["current", "historical"]).default("current"),
      attribution: z.enum(["associated", "responsible"]).default("associated"),
      sales_representative_id: z.string().min(1).max(200).optional(),
      from: z.string().datetime({ offset: true }).optional(),
      to: z.string().datetime({ offset: true }).optional(),
      currency_code: z
        .string()
        .regex(/^[a-z]{3}$/)
        .optional(),
    }),
    req.query,
  );
  if (input.view !== "historical" && input.attribution === "responsible")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Responsible attribution is available in historical reports",
    );
  const applied = requestScope(req);
  const selected =
    input.sales_representative_id ??
    (applied?.user_ids?.length === 1 ? applied.user_ids[0] : undefined);
  if (profile && !profile.active)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Sales profile is inactive",
    );
  if (profile?.mode === "restricted" && selected && selected !== auth)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Another portfolio is unavailable",
    );
  if (input.from && input.to && Date.parse(input.from) >= Date.parse(input.to))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Report start must precede end",
    );
  return res.json(
    await service(req).report({
      view: input.view,
      attribution: input.attribution,
      user_id: selected,
      unassigned: applied?.unassigned,
      visible_user_id: profile?.mode === "restricted" ? auth : undefined,
      from: input.from,
      to: input.to,
      currency_code: input.currency_code,
    }),
  );
}
export async function companyAssignments(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const companyId = req.params.company_id;
  await req.scope.resolve<any>("b2b_core").retrieveCompany(companyId);
  if (req.method === "GET") {
    const representatives = (
      await service(req).effectiveRepresentatives([companyId])
    )[companyId];
    return res.json({
      sales_representatives: representatives,
      count: representatives.length,
    });
  }
  await assertUnrestricted(req);
  const { user_id } = parsed(
    z.object({ user_id: z.string().min(1) }).strict(),
    req.body,
  );
  await req.scope.resolve(Modules.USER).retrieveUser(user_id);
  const row = await service(req).assignCompany(companyId, user_id, actor(req));
  return res.status(201).json({ sales_representative: row });
}
export async function deleteCompanyAssignment(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  await assertUnrestricted(req);
  await service(req).unassignCompany(
    req.params.company_id,
    req.params.user_id,
    actor(req),
  );
  return res.status(204).send();
}
export async function groupAssignments(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const groupId = req.params.group_id;
  await req.scope.resolve<any>("b2b_core").retrieveCompanyGroup(groupId);
  if (req.method === "GET") {
    const db = req.scope.resolve<any>(ContainerRegistrationKeys.PG_CONNECTION);
    const current = await service(req).getProfile(actor(req));
    if (current && !current.active)
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "Sales profile is inactive",
      );
    const builder = db("sales_group_assignment as sga")
      .join("sales_profile as sp", "sp.user_id", "sga.user_id")
      .leftJoin("user as u", function (this: any) {
        this.on("u.id", "=", "sga.user_id").andOnNull("u.deleted_at");
      })
      .where("sga.company_group_id", groupId)
      .whereNull("sga.deleted_at")
      .whereNull("sp.deleted_at")
      .select(
        "sga.*",
        db.raw(
          `json_build_object('id',u.id,'first_name',u.first_name,'last_name',u.last_name) as "user"`,
        ),
        db.raw("concat_ws(' ',u.first_name,u.last_name) as name"),
      );
    if (current?.mode === "restricted")
      builder.where("sga.user_id", actor(req));
    const list = await builder;
    return res.json({ sales_representatives: list, count: list.length });
  }
  await assertUnrestricted(req);
  const { user_id } = parsed(
    z.object({ user_id: z.string().min(1) }).strict(),
    req.body,
  );
  await req.scope.resolve(Modules.USER).retrieveUser(user_id);
  return res.status(201).json({
    sales_representative: await service(req).assignGroup(
      groupId,
      user_id,
      actor(req),
    ),
  });
}
export async function deleteGroupAssignment(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  await assertUnrestricted(req);
  await service(req).unassignGroup(
    req.params.group_id,
    req.params.user_id,
    actor(req),
  );
  return res.status(204).send();
}
