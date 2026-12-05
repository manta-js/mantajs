# Bank Transfer: scope and responsibilities

> Historical edition: `@b2b/bank-transfer@0.2.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](compatibility.md) and [installation](installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Record offline bank commitments, private payment evidence and merchant-attested receipts without connecting to a bank. This independent plugin needs neither Core nor Company Payment Options. A document, approval, authorization and actual receipt of funds are different facts.

The buyer commits to an unpaid native order, uploads a private PDF/PNG/JPEG, and follows frozen receiving instructions/reference. The merchant reviews evidence and separately records actual receipts. Preparation can be blocked until acceptance or funds according to trusted policy. Company Payment Options adds business authorization, acceptance/release and installment allocation; generic personal endpoints refuse business resources. The provider does not collect buyer IBANs, reconcile bank statements or send transfers.

See [use cases](use-cases.md) for supported/extension boundaries and [compatibility](compatibility.md) before adoption.
