# Trust, authorization and refusals

Membership must be current, company active and order binding valid in both native metadata and Core OrderContext. Preserve these checks on direct workflows, native payment endpoints and Admin fulfillment. Do not cache policy readers beyond one request: confirmation uses fresh full provenance token plus company/resource/total/currency binding. Integer version alone is insufficient. Draft exceptions cannot be moved to another draft or edited after conversion.

`provider_data` is merchant-owned instrument/capture policy. Buyer interaction data cannot override provider identity, amount, status, customer, reference, capture mode, instrument or off-session behavior. Do not infer consent or settlement from a saved payment token, bank proof, approval or authorization. Keep Stripe/webhook and bank signing secrets in the host. Partial/manual receipts represent actually observed funds; compensate bookkeeping separately from real native refunds. Never bypass by creating full pending-balance collections for an installment.

See [API](api.md) for entry points and [operations](operations.md) for recovery.
