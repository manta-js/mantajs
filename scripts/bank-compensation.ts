import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ExecArgs } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import {
  adminCollection,
  publish,
  confirm,
} from "@b2b/proposition-management/lib/api";
import {
  getQuoteSettings,
  quoteSettings,
} from "@b2b/proposition-management/lib/quote-settings";
import {
  getBankSettings,
  saveBankSettings,
} from "@b2b/company-payment-options/lib/bank-transfer";
import { getPaymentPolicy } from "@b2b/company-payment-options/lib/policy";
import { createCart, addItem, shipping } from "@mantajs/core/lib/store";
import { companyBankCartWorkflow } from "@b2b/company-payment-options/lib/bank-cart-workflow";
import { createBankCartPaymentSession } from "@b2b/bank-transfer/lib/cart-payment";
import {
  updateRegionsWorkflow,
  createCartWorkflow,
  addShippingMethodToCartWorkflow,
  updateCartWorkflow,
} from "@medusajs/medusa/core-flows";
import { bankCompleteCartWorkflow } from "@b2b/bank-transfer/workflows";
import { recordBankReceipt } from "@b2b/bank-transfer/lib/receipts";
import { getBankTransferState } from "@b2b/bank-transfer/lib/bank-transfer";

// Fault injection belongs only to this local test process; production has no test switches.
export default async function bankCompensation({ container }: ExecArgs) {
  const db = new URL(process.env.DATABASE_URL!);
  assert.ok(
    ["localhost", "127.0.0.1"].includes(db.hostname) &&
      db.pathname === "/medusa_b2b_demo",
    "Only the synthetic local database is permitted",
  );
  const fixture = JSON.parse(
    await readFile(
      process.env.DEMO_FIXTURE_PATH || path.join(process.cwd(), ".demo.json"),
      "utf8",
    ),
  );
  const payment: any = container.resolve("b2b_company_payment_options");
  const propositions: any = container.resolve("b2b_proposition_management");
  const bank: any = container.resolve("bank_transfer");
  const core: any = container.resolve("b2b_core");
  const [alice] = await container
    .resolve(Modules.CUSTOMER)
    .listCustomers({ email: fixture.alice.email });
  const [merchant] = await container
    .resolve(Modules.USER)
    .listUsers({ email: "demo-admin@example.test" });
  assert.ok(alice && merchant, "Seed Alice and the local merchant first");
  const companyId = fixture.company_ids.A;
  const [buyer] = await core.listBuyers({
    company_id: companyId,
    customer_id: alice.id,
    active: true,
  });
  assert.ok(
    buyer,
    "Alice must have active Company A access; run demo:grant first",
  );
  const [originalPolicy] = await payment.listCompanyPaymentPolicies({
    company_id: companyId,
  });
  const { data: regions } = await container.resolve<any>("query").graph({
    entity: "region",
    fields: ["id", "payment_providers.id"],
    filters: { id: fixture.region_id },
  });
  const originalProviders = regions[0].payment_providers.map((p: any) => p.id);
  const originalBank = await getBankSettings(container);
  const originalQuotes = await getQuoteSettings(container);
  const invoke = async (
    handler: any,
    actor: string,
    body: any,
    propositionId?: string,
  ) => {
    let value: any;
    const res: any = {
      status: () => res,
      json: (payload: any) => {
        value = payload;
        return payload;
      },
    };
    await handler(
      {
        method: "POST",
        scope: container,
        auth_context: { actor_id: actor },
        params: {
          company_id: companyId,
          ...(propositionId ? { proposition_id: propositionId } : {}),
        },
        body,
      } as any,
      res,
    );
    return value;
  };
  const readOrder = async (id: string) =>
    (
      await container.resolve<any>("query").graph({
        entity: "order",
        filters: { id },
        fields: [
          "id",
          "is_draft_order",
          "status",
          "payment_collections.payments.captures.amount",
        ],
      })
    ).data[0];
  const makeQuote = async () => {
    const created = await invoke(adminCollection, merchant.id, {
      customer_id: alice.id,
      region_id: fixture.proposition_demo.region_id,
      sales_channel_id: fixture.proposition_demo.sales_channel_id,
      shipping_address_id: fixture.proposition_demo.addresses.A.fr,
      items: [{ variant_id: fixture.proposition_demo.variant_id, quantity: 1 }],
      shipping_option_id: fixture.proposition_demo.weight_shipping_option_id,
    });
    return (
      await invoke(
        publish,
        merchant.id,
        { revision: created.proposition.revision },
        created.proposition.id,
      )
    ).proposition;
  };
  const confirmQuote = async (p: any) => {
    const policy = await getPaymentPolicy(
      container,
      companyId,
      p.draft_order_id,
    );
    return invoke(
      confirm,
      alice.id,
      {
        revision: p.revision,
        payment_code: "bank_compensation",
        payment_policy_version: policy.version,
      },
      p.id,
    );
  };
  const stages = [
    {
      name: "before conversion",
      owner: bank,
      method: "createBankTransferSubmissions",
      match: (_args: any[]) => true,
    },
    {
      name: "after conversion",
      owner: payment,
      method: "createOrderPaymentSchedules",
      match: (_args: any[]) => true,
    },
    {
      name: "after bank commitment",
      owner: propositions,
      method: "updatePropositions",
      match: (args: any[]) => args[0]?.status === "confirmed",
    },
  ];
  try {
    await updateRegionsWorkflow(container).run({
      input: {
        selector: { id: fixture.region_id },
        update: {
          payment_providers: [
            ...new Set([...originalProviders, "pp_bank-transfer_bank"]),
          ],
        },
      },
    });
    const methods = [
      ...(originalPolicy?.methods || []).filter(
        (m: any) => m.code !== "bank_compensation",
      ),
      {
        code: "bank_compensation",
        label: "Synthetic compensation bank",
        provider_id: "pp_bank-transfer_bank",
        kind: "deferred",
        terms: {
          confirmation: "commitment",
          release: "commitment",
          installments: [
            { code: "all", share: 1, due: { event: "confirmation" } },
          ],
        },
      },
    ];
    methods.push({
      code: "bank_cart_compensation",
      label: "Native cart bank",
      provider_id: "pp_bank-transfer_bank",
      kind: "immediate",
    } as any);
    if (originalPolicy)
      await payment.updateCompanyPaymentPolicies({
        id: originalPolicy.id,
        methods,
        version: originalPolicy.version + 1,
      });
    else
      await payment.createCompanyPaymentPolicies({
        company_id: companyId,
        methods,
        version: 1,
      });
    await saveBankSettings(
      container,
      {
        enabled: true,
        proof_required: false,
        acceptance: "customer",
        release: "accepted",
        instructions: "Synthetic compensation test — no real transfer",
      },
      merchant.id,
    );
    await invoke(quoteSettings, merchant.id, {
      ...originalQuotes,
      merchant_initiated: true,
    });
    for (const stage of stages) {
      const p = await makeQuote();
      const original = stage.owner[stage.method];
      let fired = false;
      stage.owner[stage.method] = async (...args: any[]) => {
        if (!fired && stage.match(args)) {
          fired = true;
          throw new Error(`Injected bank failure ${stage.name}`);
        }
        return original.apply(stage.owner, args);
      };
      try {
        await assert.rejects(() => confirmQuote(p));
        assert.ok(fired, `Failure injection reached ${stage.name}`);
      } finally {
        stage.owner[stage.method] = original;
      }
      const native = await readOrder(p.draft_order_id);
      assert.equal(
        native.is_draft_order,
        true,
        `${stage.name}: native conversion was compensated`,
      );
      assert.equal(native.status, "draft");
      assert.equal(
        (
          await bank.listBankTransferSubmissions({
            order_id: p.draft_order_id,
          })
        ).length,
        0,
        `${stage.name}: no accepted bank submission remains`,
      );
      assert.equal(
        (
          await payment.listOrderPaymentSchedules({
            order_id: p.draft_order_id,
          })
        ).length,
        0,
        `${stage.name}: no accepted schedule remains`,
      );
      const requests = await payment.listPaymentRequests({
        order_id: p.draft_order_id,
      });
      assert.ok(
        requests.length > 0 &&
          requests.every(
            (r: any) => r.payment_collection_id && r.status === "canceled",
          ),
        `${stage.name}: initial payment requests exist and are canceled`,
      );
      const captures = (native.payment_collections || [])
        .flatMap((c: any) => c.payments || [])
        .flatMap((p: any) => p.captures || []);
      assert.equal(
        captures.length,
        0,
        `${stage.name}: no money was fabricated`,
      );
      const retried = await confirmQuote(p);
      assert.equal(retried.proposition.status, "confirmed");
      assert.equal((await readOrder(p.draft_order_id)).is_draft_order, false);
      assert.equal(
        (
          await bank.listBankTransferSubmissions({
            order_id: p.draft_order_id,
          })
        ).filter((s: any) => s.committed).length,
        1,
      );
      assert.equal(
        (
          await payment.listOrderPaymentSchedules({
            order_id: p.draft_order_id,
          })
        ).length,
        1,
      );
      assert.equal(retried.payment_schedule.totals.paid, 0);
      console.log(
        `PASS bank compensation ${stage.name}: restored draft, canceled initial requests, clean retry`,
      );
    }
    // Fail after native cart conversion to verify the optional child workflow's compensation.
    const invokeCart = async (handler: any, body: any, cartId?: string) => {
      let value: any;
      const res: any = {
        status: () => res,
        json: (data: any) => (value = data),
      };
      await handler(
        {
          scope: container,
          auth_context: { actor_id: alice.id },
          publishable_key_context: {
            sales_channel_ids: [fixture.sales_channel_id],
          },
          params: { company_id: companyId, cart_id: cartId },
          body,
        },
        res,
      );
      return value;
    };
    let cart = (
      await invokeCart(createCart, {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        address_id: fixture.proposition_demo.addresses.A.fr,
      })
    ).cart;
    await invokeCart(
      addItem,
      { variant_id: fixture.variant_id, quantity: 1 },
      cart.id,
    );
    await invokeCart(
      shipping,
      { option_id: fixture.proposition_demo.weight_shipping_option_id },
      cart.id,
    );
    await createBankCartPaymentSession(container, {
      cart_id: cart.id,
      customer_id: alice.id,
      settings: await getBankSettings(container),
    });
    const createSchedule = payment.createOrderPaymentSchedules;
    let cartFailure = false;
    payment.createOrderPaymentSchedules = async () => {
      cartFailure = true;
      throw new Error("Injected company bank cart schedule failure");
    };
    const checkoutInput = {
      company_id: companyId,
      cart_id: cart.id,
      customer_id: alice.id,
    };
    try {
      await assert.rejects(() =>
        companyBankCartWorkflow(container).run({ input: checkoutInput }),
      );
      assert.ok(cartFailure);
    } finally {
      payment.createOrderPaymentSchedules = createSchedule;
    }
    const { data: cartRows } = await container.resolve<any>("query").graph({
      entity: "cart",
      fields: ["id", "completed_at"],
      filters: { id: cart.id },
    });
    assert.equal(
      cartRows[0].completed_at,
      null,
      "Child rollback restores the native cart",
    );
    const intents = await bank.listBankTransferIntents({ cart_id: cart.id });
    assert.equal(
      intents.length,
      0,
      "Failed parent leaves no accepted bank intent",
    );
    const { data: links } = await container.resolve<any>("query").graph({
      entity: "order_cart",
      fields: ["order_id"],
      filters: { cart_id: cart.id },
    });
    assert.equal(links.length, 0, "Native order link was compensated");
    const retried = await companyBankCartWorkflow(container).run({
      input: checkoutInput,
    });
    assert.ok(retried.result.id);
    assert.equal(
      (await payment.listOrderPaymentSchedules({ order_id: retried.result.id }))
        .length,
      1,
    );
    assert.equal(
      (
        await bank.listBankTransferSubmissions({ order_id: retried.result.id })
      ).filter((s: any) => s.committed).length,
      1,
    );
    console.log(
      "PASS company bank cart compensation: native checkout restored after parent schedule failure, clean retry with one committed schedule and bank submission",
    );

    const personalBankCart = async () => {
      const address = {
        first_name: "Alice",
        last_name: "Demo",
        address_1: "1 Synthetic Street",
        city: "Paris",
        postal_code: "75001",
        country_code: "fr",
      };
      const { result: cart } = await createCartWorkflow(container).run({
        input: {
          region_id: fixture.region_id,
          sales_channel_id: fixture.sales_channel_id,
          customer_id: alice.id,
          email: alice.email,
          shipping_address: address,
          billing_address: address,
          items: [{ variant_id: fixture.variant_id, quantity: 1 }],
        },
      });
      await addShippingMethodToCartWorkflow(container).run({
        input: {
          cart_id: cart.id,
          options: [{ id: fixture.shipping_option_id }],
        },
      });
      await createBankCartPaymentSession(container, {
        cart_id: cart.id,
        customer_id: alice.id,
      });
      return cart;
    };
    const personalBankOrder = async () => {
      const cart = await personalBankCart();
      const { result } = await bankCompleteCartWorkflow(container).run({
        input: { id: cart.id },
      });
      return result.id;
    };
    const receiptFor = (orderId: string, amount: number, key: string) =>
      recordBankReceipt(container, {
        order_id: orderId,
        amount,
        actor_id: merchant.id,
        reference: `Synthetic-${key}`,
        idempotency_key: key,
      });
    const receiptOrder = await personalBankOrder();
    const total = (await getBankTransferState(container, receiptOrder))!.totals
      .total;
    const nativePayment: any = container.resolve(Modules.PAYMENT);
    const createSession = nativePayment.createPaymentSession;
    nativePayment.createPaymentSession = async () => {
      throw new Error("Injected pre-capture session failure");
    };
    try {
      await assert.rejects(() => receiptFor(receiptOrder, total, "pending-a"));
    } finally {
      nativePayment.createPaymentSession = createSession;
    }
    assert.equal(
      (await getBankTransferState(container, receiptOrder))!.totals.paid,
      0,
    );
    await receiptFor(receiptOrder, total, "settles-b");
    await assert.rejects(
      () => receiptFor(receiptOrder, total, "pending-a"),
      /remaining|exceeds|outstanding/i,
    );
    assert.equal(
      (await getBankTransferState(container, receiptOrder))!.totals.paid,
      total,
    );
    console.log(
      "PASS bank receipt pre-capture failure: another receipt settles balance; pending retry cannot overpay",
    );

    const capturedOrder = await personalBankOrder();
    const capturedTotal = (await getBankTransferState(
      container,
      capturedOrder,
    ))!.totals.total;
    const updateReceipt = bank.updateBankTransferReceipts;
    bank.updateBankTransferReceipts = async (value: any) => {
      if (value.status === "recorded")
        throw new Error("Injected post-capture persistence failure");
      return updateReceipt.call(bank, value);
    };
    try {
      await assert.rejects(() =>
        receiptFor(capturedOrder, capturedTotal, "captured"),
      );
    } finally {
      bank.updateBankTransferReceipts = updateReceipt;
    }
    assert.equal(
      (await getBankTransferState(container, capturedOrder))!.totals.paid,
      capturedTotal,
    );
    const recovered = await receiptFor(
      capturedOrder,
      capturedTotal,
      "captured",
    );
    assert.equal(recovered.receipt.status, "recorded");
    assert.equal(recovered.bank_transfer!.totals.paid, capturedTotal);
    console.log(
      "PASS bank receipt post-capture failure: retry finalizes existing capture without duplicate funds",
    );

    const lockedCart = await personalBankCart();
    const createIntent = bank.createBankTransferIntents;
    let entered!: () => void, release!: () => void;
    const inside = new Promise<void>((resolve) => (entered = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    bank.createBankTransferIntents = async (input: any) => {
      const result = await createIntent.call(bank, input);
      entered();
      await gate;
      return result;
    };
    let updateFinished = false,
      proofFinished = false;
    const completion = bankCompleteCartWorkflow(container).run({
      input: { id: lockedCart.id },
    });
    await inside;
    const mutation = updateCartWorkflow(container)
      .run({
        input: {
          id: lockedCart.id,
          shipping_address: { address_1: "Changed after confirmation" },
        },
      })
      .finally(() => (updateFinished = true));
    const upload = import("@b2b/bank-transfer/lib/bank-transfer")
      .then((m) =>
        m.uploadBankProof(container, {
          resource_type: "cart",
          resource_id: lockedCart.id,
          customer_id: alice.id,
          filename: "concurrent.pdf",
          content_base64: Buffer.from("%PDF-1.4\nSynthetic").toString("base64"),
        }),
      )
      .finally(() => (proofFinished = true));
    const outcomes = Promise.allSettled([mutation, upload]);
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      assert.equal(
        updateFinished,
        false,
        "Native cart edits wait for checkout lock",
      );
      assert.equal(
        proofFinished,
        false,
        "Cart proof upload waits for checkout lock",
      );
    } finally {
      release();
      bank.createBankTransferIntents = createIntent;
    }
    const completeLocked = await completion;
    const raced = await outcomes;
    assert.equal(
      raced[1].status,
      "rejected",
      "Upload rechecks the now-completed cart",
    );
    const frozen = await readOrder(completeLocked.result.id);
    const { data: addresses } = await container.resolve<any>("query").graph({
      entity: "order",
      fields: ["id", "shipping_address.address_1"],
      filters: { id: frozen.id },
    });
    assert.equal(addresses[0].shipping_address.address_1, "1 Synthetic Street");
    console.log(
      "PASS bank checkout native lock: concurrent cart mutation and proof upload wait; accepted order address remains unchanged",
    );
  } finally {
    await updateRegionsWorkflow(container).run({
      input: {
        selector: { id: fixture.region_id },
        update: { payment_providers: originalProviders },
      },
    });
    if (originalPolicy)
      await payment.updateCompanyPaymentPolicies({
        id: originalPolicy.id,
        methods: originalPolicy.methods,
        version: originalPolicy.version,
      });
    else {
      const [created] = await payment.listCompanyPaymentPolicies({
        company_id: companyId,
      });
      if (created) await payment.deleteCompanyPaymentPolicies(created.id);
    }
    await saveBankSettings(container, originalBank, merchant.id);
    await invoke(quoteSettings, merchant.id, originalQuotes);
  }
}
