import type { ExecArgs, IUserModuleService, IRbacModuleService, IWorkflowEngineService } from "@medusajs/framework/types";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, unlinkSync, existsSync, lstatSync, chmodSync } from "node:fs";
import path from "node:path";

type Request = { version: 1; requestId: string; email: string; backendOrigin: string; previousUrl: string | null };
type Access = { version: 1; requestId: string; email: string; kind: "invite" | "login"; url: string };
type UserService = Pick<IUserModuleService, "listUsers" | "listInvites" | "validateInviteToken" | "refreshInviteTokens">;
type CreateInvite = (email: string) => Promise<{ id: string; email: string; token: string; accepted: boolean }>;

export function validateRequest(input: unknown): Request {
  const request = input as Request;
  if (!request || request.version !== 1 || !/^[a-f0-9]{64}$/.test(request.requestId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(request.email)) throw new Error("Invalid Admin access request");
  const origin = new URL(request.backendOrigin);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== request.backendOrigin || origin.username || origin.password || origin.search || origin.hash) throw new Error("Invalid Admin backend origin");
  if (request.previousUrl !== null && typeof request.previousUrl !== "string") throw new Error("Invalid previous Admin access");
  return request;
}

function recoverableValidation(error: unknown) {
  const failure = error as { name?: string; type?: string };
  return ["TokenExpiredError", "JsonWebTokenError", "NotBeforeError"].includes(failure?.name || "") || ["invalid_data", "not_found"].includes(failure?.type || "");
}

/** Medusa remains authoritative for signature, persisted expiry, rotation and account state. */
export async function reconcileAdminAccess(user: UserService, createInvite: CreateInvite, input: unknown): Promise<Access> {
  const request = validateRequest(input);
  const access = (kind: Access["kind"], url: string): Access => ({version:1,requestId:request.requestId,email:request.email,kind,url});
  const users = await user.listUsers({email:request.email}, {take:2});
  if (users.length > 1) throw new Error("Ambiguous Admin account state");
  if (users.length === 1) return access("login", new URL("/app/login", request.backendOrigin).href);
  const invites = await user.listInvites({email:request.email}, {take:2});
  if (invites.length > 1) throw new Error("Ambiguous native invitation state");
  if (invites[0]?.accepted) throw new Error("Accepted invitation without an Admin account; reconcile the native account explicitly");
  if (request.previousUrl && invites[0]) {
    let url: URL | undefined;
    try { url = new URL(request.previousUrl); } catch { /* Refresh the native invite below. */ }
    const token = url?.searchParams.get("token");
    if (!/[\s\0]/.test(request.previousUrl) && url && url.origin === request.backendOrigin && url.pathname === "/app/invite" && !url.username && !url.password && !url.hash && [...url.searchParams.keys()].length === 1 && token && /^[A-Za-z0-9._~-]+$/.test(token)) {
      try {
        const invite = await user.validateInviteToken(token);
        if (invite.id === invites[0].id && invite.email === request.email && !invite.accepted) return access("invite", request.previousUrl);
      } catch (error) { if (!recoverableValidation(error)) throw error; }
    }
  }
  // The unique native email index requires refreshing an existing invite, never creating a duplicate.
  const invite = invites[0] ? (await user.refreshInviteTokens([invites[0].id]))[0] : await createInvite(request.email);
  if (!invite || invite.email !== request.email || invite.accepted || !/^[A-Za-z0-9._~-]+$/.test(invite.token)) throw new Error("Invalid reconciled native invitation");
  const verified = await user.validateInviteToken(invite.token);
  if (verified.id !== invite.id || verified.email !== request.email || verified.accepted) throw new Error("Native invitation verification failed");
  const url = new URL("/app/invite", request.backendOrigin); url.searchParams.set("token", invite.token);
  return access("invite", url.href);
}

export default async function reconcileAdminAccessScript({ container }: ExecArgs) {
  if (process.env.STARTER_DEMO_SEED !== "1" || process.env.NODE_ENV === "production") throw new Error("Admin setup requires explicit non-production setup");
  const directory = path.join(process.cwd(), ".starter");
  if (!lstatSync(directory).isDirectory() || lstatSync(directory).isSymbolicLink()) throw new Error("Unsafe Admin access directory");
  chmodSync(directory, 0o700);
  const input = path.join(directory, "admin-access-request.json");
  if (process.env.MANTA_ADMIN_ACCESS_INPUT !== input || !lstatSync(input).isFile() || lstatSync(input).isSymbolicLink() || (lstatSync(input).mode & 0o777) !== 0o600) throw new Error("Unsafe Admin access request file");
  const request = validateRequest(JSON.parse(readFileSync(input, "utf8")));
  const project = JSON.parse(readFileSync(path.resolve(process.cwd(), "../../manta.project.json"), "utf8"));
  if (project.adminEmail !== request.email || !["b2b", "mixed"].includes(project.mode)) throw new Error("Admin access request does not match this project");
  const user = container.resolve<IUserModuleService>("user");
  const result = await reconcileAdminAccess(user, async email => {
    // Match the native `medusa user --invite` path, including the native super-admin role.
    const rbac = container.resolve<IRbacModuleService | undefined>("rbac", {allowUnregistered:true});
    const roles = rbac ? await rbac.listRbacRoles({id:"role_super_admin"}) : [];
    const workflow = container.resolve<IWorkflowEngineService>("workflows");
    const { result: invites } = await workflow.run("create-invite-step", {input:{invites:[{email,roles:roles.length ? [{role_id:"role_super_admin"}] : []}]}});
    return invites[0];
  }, request);
  const file = path.join(directory, "admin-access.json");
  const temporary = `${file}.${randomBytes(8).toString("hex")}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(result) + "\n", {mode:0o600,flag:"wx"});
    renameSync(temporary, file);
  } finally { if (existsSync(temporary)) unlinkSync(temporary); }
}
