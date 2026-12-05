import { registerDraftOperationPolicy } from "@mantajs/core/lib/draft-operation-policy";
import { container } from "@medusajs/framework";
import SalesRepresentativeService from "../modules/sales-representative/service";
import { asValue } from "@medusajs/framework/awilix";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { SALES_SCOPE_KEY, assertSalesCompany } from "@mantajs/core/sales-scope";
import { readNativeSalesReportOrders } from "@mantajs/core/sales-report-orders";

// Services are registered before workflow discovery. Bootstrap must fail when an
// incompatible Core cannot provide the transaction bridge; never silently disable it.
const core = container.resolve<any>("b2b_core");
const sales = container.resolve<SalesRepresentativeService>(
  "sales_representative",
);
if (typeof readNativeSalesReportOrders !== "function")
  throw new MedusaError(
    MedusaError.Types.INVALID_DATA,
    "Sales Representative requires the Core native reporting reader",
  );
sales.registerNativeOrderReader((input, context) =>
  readNativeSalesReportOrders(container, input, context),
);
if (typeof core.registerSalesPortfolioAdapter !== "function")
  throw new MedusaError(
    MedusaError.Types.INVALID_DATA,
    "Sales Representative requires the Core sales portfolio transaction bridge",
  );
core.registerSalesPortfolioAdapter({
  async companyCreated(companyId: string, audit: any, context: any) {
    if (audit?.actor?.type !== "user" || !audit.actor.id) return;
    const profile = await sales.getProfile(audit.actor.id, context);
    if (profile?.active)
      await sales.assignCompany(
        companyId,
        audit.actor.id,
        audit.actor.id,
        context,
      );
  },
  async assertSingle(context: any) {
    await sales.assertSingle(context);
  },
});

const negotiations = container.resolve<any>("b2b_proposition_management", {
  allowUnregistered: true,
});
if (negotiations) {
  if (typeof negotiations.registerSalesFactsAdapter !== "function")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Sales Representative requires a compatible negotiation facts bridge",
    );
  const requested = async (p: any, actor: any, context: any) => {
    if (p.origin !== "customer" || p.status !== "requested") return;
    await sales.captureFact(
      {
        name: "quote.requested",
        company_id: p.company_id,
        subject_type: "proposition",
        subject_id: p.id,
        dedupe_key: `quote.requested:${p.id}`,
        occurred_at: new Date().toISOString(),
        actor_type: actor?.type ?? "system",
        actor_id: actor?.id ?? null,
        source_type: p.source_cart_id ? "cart" : null,
        source_id: p.source_cart_id ?? null,
      },
      context,
    );
  };
  negotiations.registerSalesFactsAdapter({
    created: requested,
    async applied(p: any, input: any, context: any) {
      if (input.fact === "confirmed")
        await sales.commitFact(
          `order.placed:${p.draft_order_id}`,
          p.draft_order_id,
          context,
        );
    },
    async event(event: any, context: any) {
      if (
        event.name === "b2b.cart.transferred" &&
        event.payload.intent === "quote" &&
        event.payload.initiator?.type === "customer"
      ) {
        const p = await negotiations.retrieveProposition(
          event.payload.proposition_id,
          {},
          context,
        );
        await requested(p, event.payload.initiator, context);
      }
      if (event.name === "b2b.proposition.published") {
        await sales.captureFact(
          {
            name: "proposition.published",
            company_id: event.company_id,
            subject_type: "proposition",
            subject_id: event.subject_id,
            dedupe_key: event.dedupe_key,
            occurred_at: new Date().toISOString(),
            payload: { revision: event.payload.revision },
            source_type: "draft",
            source_id: event.payload.draft_order_id,
          },
          context,
        );
      }
      if (event.name === "b2b.proposition.followup_changed") {
        await sales.captureFact(
          {
            name: "followup.changed",
            company_id: event.company_id,
            subject_type: "proposition",
            subject_id: event.subject_id,
            dedupe_key: event.dedupe_key,
            occurred_at: new Date().toISOString(),
            payload: event.payload,
          },
          context,
        );
      }
    },
  });
}

const documents = container.resolve<any>("manta_documents", {
  allowUnregistered: true,
});
if (documents) {
  if (typeof documents.registerJobAuthorizer !== "function")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Sales Representative requires the Documents requester authorization bridge",
    );
  documents.registerJobAuthorizer(
    "sales-portfolio",
    async (job: any, scope: any) => {
      if (!String(job.owner_scope).startsWith("company:")) return;
      const companyId = String(job.owner_scope).slice("company:".length);
      const requester = job.requested_by;
      const deny = () => {
        throw new MedusaError(
          MedusaError.Types.FORBIDDEN,
          "Document requester no longer has company access",
        );
      };
      if (!requester?.actor_id) deny();
      if (requester.actor_type === "system") return;
      if (requester.actor_type === "customer") {
        const current = scope.resolve("b2b_core");
        const [buyer] = await current.listBuyers(
          {
            company_id: companyId,
            customer_id: requester.actor_id,
            active: true,
          },
          { take: 1 },
        );
        const company = await current
          .retrieveCompany(companyId)
          .catch(() => undefined);
        const customer = await scope
          .resolve(Modules.CUSTOMER)
          .retrieveCustomer(requester.actor_id)
          .catch(() => undefined);
        if (!buyer || !customer || company?.status !== "active") deny();
        return;
      }
      let userId = requester.actor_id;
      if (requester.actor_type === "api-key") {
        const key = await scope
          .resolve(Modules.API_KEY)
          .retrieveApiKey(userId)
          .catch(() => undefined);
        if (!key || key.revoked_at) deny();
        userId = key.created_by;
      } else if (requester.actor_type !== "user") deny();
      const user = await scope
        .resolve(Modules.USER)
        .retrieveUser(userId)
        .catch(() => undefined);
      if (!user) deny();
      const profile = await scope
        .resolve("sales_representative")
        .getProfile(userId);
      if (!profile) return;
      if (!profile.active) deny();
      if (profile.mode !== "restricted") return;
      const view = scope.createScope();
      view.register({
        [SALES_SCOPE_KEY]: asValue({
          actor_id: userId,
          restricted: true,
          user_ids: [userId],
        }),
      });
      await assertSalesCompany(view, companyId);
    },
  );
}

registerDraftOperationPolicy(container, {
  id: "sales-portfolio",
  run: async (input, { container: scope }, next) => {
    if (["GET", "HEAD"].includes(input.method)) return next();
    const database = scope.resolve(ContainerRegistrationKeys.PG_CONNECTION);
    return database.transaction(async (lease: any) => {
      await lease.raw("select pg_advisory_xact_lock(hashtextextended(?,0))", [
        `manta-sales-draft:${input.order_id}`,
      ]);
      return next();
    });
  },
});
