# Changelog

## 0.1.0 — unpublished candidate

- Approved Employee checkouts revalidate their original held receipt during native Medusa payment finalization. A completed Cart still cannot start a new preparation or approval request.
- Approval request notifications display **Requested** (**Demandée** in French) for the `approval.pending` event emitted when a request is created.
- Request details use the native Medusa drawer width and keep the scrollable request body.
- Lists of approval requests use a visible, translated **Add filter** button backed by the shared Core Admin component and Medusa UI4 filtering.
- Clearing Company and Buyer filters keeps their metadata registered while the native filter bar removes its chips. Buyer selection is unavailable until Company is selected.
