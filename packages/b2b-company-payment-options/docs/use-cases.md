# Reproducible synthetic integration recipes

Use a disposable active EUR company/member, enabled native provider and native draft/order correctly attributed by Core. Set `BASE_URL`, `ADMIN_TOKEN`, `COMPANY_ID`, `CUSTOMER_TOKEN`, `PUBLISHABLE_KEY`; replace the provider ID below with one enabled in that consumer.

```sh
curl -fsS "$BASE_URL/admin/b2b/payment-catalog" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"methods":[{"code":"net30","label":"Invoice +30 days","provider_id":"pp_system_default","kind":"deferred","default_enabled":true,"terms":{"confirmation":"commitment","release":"commitment","currency_codes":["eur"],"installments":[{"code":"balance","share":1,"due":{"event":"invoice","days":30}}]}}]}'
curl -fsS "$BASE_URL/store/b2b/companies/$COMPANY_ID/payment-options" -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "x-publishable-api-key: $PUBLISHABLE_KEY"
```

The default manual provider is a synthetic tracking example, not bank/card collection. Use server `prepareOrderSchedule` and exact initial-payment orchestration, convert/persist Core context, then commit. Net terms with invoice event create zero initial collection; record real merchant invoice event to resolve the date. Record partial actual funds, retry the same key, refund natively and reconcile; totals must match captures/refunds. Revoke membership and repeat schedule read with the existing token: refuse. Different company/draft, disabled provider and post-conversion draft override must refuse. Remove only disposable company/order fixtures using native lifecycle; do not erase real financial history to reset a demo.

Supported: company grants, inherited catalog with exceptions, immutable accepted schedules, partial native receipts/refunds. Host extension required: cart schedule selector/orchestration, PSP Elements/3DS/mandates, invoicing, accounting, reminders and automatic collection. A SEPA method requires EUR/automatic capture, provider mandate consent and asynchronous webhook integration; local policy tests do not establish settlement.

Do not use real customer data or treat a synthetic receipt as real settlement. Keep fixtures in an application-owned disposable environment. These instructions do not require the source monorepo.

## Payment terms setup

![Payment terms setup in the integrated Medusa Admin](images/admin.png)

A synthetic payment option using the installed native pp_system_default provider was saved and reloaded through the real Admin UI. This capture reopens that persisted option for editing without another save. It illustrates configuration, not an agreement, receipt or real PSP transaction. Captured on Medusa 2.23.0 with synthetic data.
