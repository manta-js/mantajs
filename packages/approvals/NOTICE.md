# Medusa B2B starter adaptation

The Approval, ApprovalStatus and ApprovalSettings model layout and create/update
approval workflow structure derive from Medusa's official B2B starter:
https://github.com/medusajs/b2b-starter/tree/4fbf7f5c9e36ef95efa39ed2620192acd256aa6d

Copyright (c) 2024 Medusa. Licensed under MIT; the complete notice is in LICENSE.

Upstream paths adapted:
- apps/backend/src/modules/approval/models/approval.ts
- apps/backend/src/modules/approval/models/approval-status.ts
- apps/backend/src/modules/approval/models/approval-settings.ts
- apps/backend/src/workflows/approval/workflows/create-approvals.ts
- apps/backend/src/workflows/approval/workflows/update-approval.ts
- apps/backend/src/workflows/approval/steps/create-approvals.ts
- apps/backend/src/workflows/approval/steps/update-approval.ts

Manta additions: Company membership authorization, monthly exact-decimal budget
reservations, immutable snapshots, one-use decisions, invalidation and durable
notification outbox. Unlike upstream, a zero Employee limit grants no autonomy.
Company Admin has unlimited autonomy. The global auth-identity role mechanism
from the starter is deliberately replaced by active Buyer–Company resolution.
