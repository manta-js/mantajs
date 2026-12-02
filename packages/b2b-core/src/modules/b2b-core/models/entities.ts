import { model } from "@medusajs/framework/utils";
export const Company = model.define("b2b_company", {
  id: model.id({ prefix: "bcomp" }).primaryKey(),
  name: model.text().searchable(),
  slug: model.text().searchable().unique(),
  currency_code: model.text().default("eur"),
  status: model.enum(["active", "suspended"]).default("active"),
  metadata: model.json().nullable(),
  addresses: model.hasMany(() => CompanyAddress, {
    mappedBy: "owning_company",
  }),
  buyers: model.hasMany(() => Buyer, { mappedBy: "owning_company" }),
  cart_contexts: model.hasMany(() => CartContext, {
    mappedBy: "owning_company",
  }),
  order_contexts: model.hasMany(() => OrderContext, {
    mappedBy: "owning_company",
  }),
  sales_representatives: model.hasMany(() => SalesRepresentative, {
    mappedBy: "owning_company",
  }),
  group_memberships: model.hasMany(() => CompanyGroupMembership, {
    mappedBy: "owning_company",
  }),
});
export const CompanyAddress = model
  .define("b2b_company_address", {
    id: model.id({ prefix: "bcaddr" }).primaryKey(),
    owning_company: model.belongsTo(() => Company, {
      mappedBy: "addresses",
      foreignKeyName: "company_id",
    }),
    kind: model.enum(["billing", "shipping"]),
    label: model.text(),
    metadata: model.json().nullable(),
    is_default_shipping: model.boolean().default(false),
    first_name: model.text().default(""),
    last_name: model.text().default(""),
    company: model.text().default(""),
    address_1: model.text(),
    address_2: model.text().nullable(),
    city: model.text(),
    postal_code: model.text(),
    country_code: model.text(),
    phone: model.text().nullable(),
    province: model.text().nullable(),
  })
  .indexes([
    {
      name: "IDX_b2b_company_single_billing",
      on: ["company_id"],
      unique: true,
      where: "kind = 'billing' AND deleted_at IS NULL",
    },

    {
      name: "IDX_b2b_company_default_shipping",
      on: ["company_id"],
      unique: true,
      where: "is_default_shipping = true AND deleted_at IS NULL",
    },
  ]);
export const Buyer = model
  .define("b2b_buyer", {
    id: model.id({ prefix: "bbuyer" }).primaryKey(),
    owning_company: model.belongsTo(() => Company, {
      mappedBy: "buyers",
      foreignKeyName: "company_id",
    }),
    customer_id: model.text().index(),
    active: model.boolean().default(true),
  })
  .indexes([{ on: ["company_id", "customer_id"], unique: true }]);
export const CartContext = model.define("b2b_cart_context", {
  id: model.id({ prefix: "bcctx" }).primaryKey(),
  cart_id: model.text().unique(),
  owning_company: model.belongsTo(() => Company, {
    mappedBy: "cart_contexts",
    foreignKeyName: "company_id",
  }),
  customer_id: model.text().index(),
  origin: model
    .enum(["store", "admin", "import", "system", "legacy"])
    .default("legacy"),
});
/** One durable row per Cart: a released hold is reused, never duplicated.
 * company_id is a copy of the CartContext owner checked at hold time. */
export const CartHold = model.define("b2b_cart_hold", {
  id: model.id({ prefix: "bchold" }).primaryKey(),
  cart_id: model.text().unique(),
  company_id: model.text().index(),
  holder_module: model.text(),
  holder_ref: model.text(),
  state: model.enum(["pending", "committed", "released"]).default("pending"),
  held_at: model.dateTime(),
  committed_at: model.dateTime().nullable(),
  released_at: model.dateTime().nullable(),
});
export const OrderContext = model.define("b2b_order_context", {
  id: model.id({ prefix: "boctx" }).primaryKey(),
  order_id: model.text().unique(),
  owning_company: model.belongsTo(() => Company, {
    mappedBy: "order_contexts",
    foreignKeyName: "company_id",
  }),
  customer_id: model.text().index().nullable(),
  origin: model
    .enum(["store", "admin", "import", "system", "legacy"])
    .default("legacy"),
  placed_by_actor_type: model.enum(["customer", "user", "system"]).nullable(),
  placed_by_actor_id: model.text().nullable(),
  snapshot_version: model.number().default(1),
  snapshot: model.json(),
});

export const SalesRepresentative = model
  .define("b2b_sales_representative", {
    id: model.id({ prefix: "bsrep" }).primaryKey(),
    owning_company: model.belongsTo(() => Company, {
      mappedBy: "sales_representatives",
      foreignKeyName: "company_id",
    }),
    user_id: model.text().index(),
  })
  .indexes([{ on: ["company_id", "user_id"], unique: true }]);

export const CompanyGroup = model.define("b2b_company_group", {
  id: model.id({ prefix: "bcgrp" }).primaryKey(),
  name: model.text().searchable(),
  description: model.text().nullable(),
  metadata: model.json().nullable(),
  memberships: model.hasMany(() => CompanyGroupMembership, {
    mappedBy: "company_group",
  }),
});

export const CompanyGroupMembership = model
  .define("b2b_company_group_membership", {
    id: model.id({ prefix: "bcgmem" }).primaryKey(),
    owning_company: model.belongsTo(() => Company, {
      mappedBy: "group_memberships",
      foreignKeyName: "company_id",
    }),
    company_group: model.belongsTo(() => CompanyGroup, {
      mappedBy: "memberships",
    }),
  })
  .indexes([
    {
      name: "IDX_b2b_company_group_membership_pair",
      on: ["company_id", "company_group_id"],
      unique: true,
    },
  ]);

/** Store-wide Admin presentation of B2B commerce. Never gates checkout. */
export const CommerceSetting = model.define("b2b_commerce_setting", {
  id: model.id({ prefix: "bcset" }).primaryKey(),
  scope: model.text().unique(),
  mode: model.enum(["mixed", "b2b_only"]).default("mixed"),
});

/**
 * Durable Core origin of a Company order or draft. Core writes it before the
 * native order commit and names it in the order metadata; the attribution
 * transaction binds `order_id`. It stays live after success, so a partial
 * compensation that removes the attribution before the native order never
 * makes the order personal. Only the opening step's compensation, which runs
 * after the native order deletion, soft-deletes it.
 */
export const OrderPlacement = model.define("b2b_order_placement", {
  id: model.id({ prefix: "bplace" }).primaryKey(),
  company_id: model.text().index(),
  customer_id: model.text().nullable(),
  cart_id: model.text().nullable(),
  order_id: model.text().nullable(),
  origin: model.enum(["store", "admin", "import", "system"]),
});

/** Durable generic cart-to-draft preparation. No negotiation is created here. */
export const CartDraftPreparation = model.define("b2b_cart_draft_preparation", {
  id: model.id({ prefix: "bcdp" }).primaryKey(),
  company_id: model.text().index(),
  cart_id: model.text().index(),
  actor_id: model.text(),
  draft_order_id: model.text().unique(),
  request_hash: model.text(),
  mode: model.enum(["copy", "transfer"]),
  state: model.enum(["prepared", "creating", "ready", "needs_recovery"]),
  snapshot: model.json(),
});
