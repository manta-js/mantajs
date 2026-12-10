# Extend Core

Choose between listening to business events, adding workflow logic and composing an integration.

Unreleased Core 1.1.0 candidate · Medusa 2.23.1. Start with [the functional documentation](../../index.md); historical 1.0.5 archive receipts remain separate.

## React to a completed action

Use a subscriber for follow-up work such as synchronizing a company record or notifying another system. Use the documented event name and payload version. Make the handler safe to retry and store an idempotency key if it writes externally.

## Add a business rule

Use a supported workflow hook or register a typed B2BExtension when your code must take part in the operation. Start with the contract and check which stages accept validation or enrichment before implementing an extension.

## References

- [extensions](../../extensions.md)
- [integration-recipes](../../integration-recipes.md)
- [operations](../../operations.md)
