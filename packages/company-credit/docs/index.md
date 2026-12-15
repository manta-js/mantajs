# Company Credit reference

[Coordinated Beta features and migration limits](beta-1.md)

Company Credit lets an active Company Buyer explicitly settle a cart with
merchant-granted credit. One account belongs to a Company and its currency.
Credit is payment, not a discount; it does not lower the merchandise minimum.

Start with [installation](installation.md), then use the native Admin account
and settings pages. [API](api.md) describes the actual routes. Read
[security](security.md) and [operations](operations.md) before extending a
financial flow. [Compatibility](compatibility.md) identifies the candidate
composition and [release](release.md) states its publication status.

With a balance of 120 and 200 due, a chosen credit120 leaves 80 for a configured native
provider. An amount due of 100 can be fully covered; no payable bank session is needed.
Selection is only an estimate. Core checkout reserves funds under the account
lock, converts that hold into a debit, and compensates the exact receipt on
failure. Full native cancellation restores only the completed own debit.
Partial refunds are not exposed in this version.
