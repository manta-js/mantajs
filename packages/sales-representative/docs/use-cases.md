# Minimal acceptance recipe

Use synthetic Users and Companies in an isolated application. Sign in through native Admin authentication with separate sessions for manager, Alice (open) and Bob (restricted).

1. Create a group containing Companies A and B. Associate Alice with that group and directly with C. Her portfolio lists A/B/C once each. Add C to the group: C has two origins. Remove the direct link: C remains accessible through the group.
2. Associate Bob with A. As Bob, list Companies and Orders; only current portfolio B2B data appears. Request an Order owned by foreign B directly: access is refused. Changing a client query to `portfolio=all` does not broaden access. Remove A from Bob while keeping the session: the next request must refuse its direct resources. An empty portfolio remains restricted.
3. As Alice, B2B lists start on My companies. Switch to All companies and verify the normal unrestricted view, including normal B2C access outside the B2B selection. An Admin without a portfolio retains normal host behavior.
4. As manager, try switching to single assignment while Bob and Alice both cover A: conflict, no links removed. Resolve overlap first, then switch. Concurrent conflicting assignments must leave only one effective representative.
5. Create a new Company as a sales profile: it is directly autoassigned in the creation transaction. Revoke that assignment as manager; no permanent creator access remains.
6. Place a new real B2B Order while Bob covers A; transfer A to Alice. Alice sees its history through her current portfolio, while historical reports retain Bob. An Order predating the plugin remains historically unknown and appears in historical All under Unattributed; its native current amount and creation date are explicitly identified. Current activity includes it in the current portfolio. A historical named-seller filter excludes it. Verify the same Order still has no Sales fact after reports and cart replay. Repeat confirmation: no duplicate fact.
7. Install compatible Quotation/Sales Proposals plus engine/Documents. A Buyer requests, a representative revises/publishes, and the Buyer confirms. Revoke the original document requester before asynchronous publication or download: access must be revalidated and refused.

Verify persisted effects and negative responses, then remove only synthetic resources using supported host APIs. Preserve required audit/history; account deletion is not historical attribution erasure. This recipe describes expected behavior; exact executed composition and results belong to the qualification receipt.
