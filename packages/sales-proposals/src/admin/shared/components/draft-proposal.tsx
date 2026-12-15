import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { useTranslation } from "react-i18next";
import { Button, Text } from "@medusajs/ui";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useResource } from "../lib/api";
import { publishObservedDraft, type DraftPublicationObservation } from "../lib/draft-publication";

/** The native B2B draft owns this header slot. Personal drafts keep Medusa's action. */
const DraftProposal = ({ data }: { data: { id: string; version?: number; is_draft_order?: boolean } }) => {
  const location = useLocation();
  if (!/^\/b2b\/draft-orders\//.test(location.pathname)) return null;
  return <PermissionGuard permission="order:read">
      <PublishDraftProposal key={`${data.id}:${data.version ?? "unknown"}`} draftId={data.id} />
    </PermissionGuard>;
};
function PublishDraftProposal({ draftId }: { draftId: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const observed = useResource(`/admin/b2b/draft-orders/${encodeURIComponent(draftId)}/proposal`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const linked = observed.data?.proposition;
  if (linked?.id && linked.stage !== "preparation") {
    return linked.path ? <Button size="small" variant="secondary" asChild>
      <Link to={linked.path}>{linked.origin === "customer"
        ? t("b2b.negotiations.openQuotation", "Open quotation")
        : t("b2b.negotiations.openProposal", "Open proposal")}</Link>
    </Button> : <Text size="small" role="alert">{t("b2b.negotiations.workspaceUnavailable", "The negotiation workspace is unavailable.")}</Text>;
  }
  return <div className="flex flex-wrap items-center justify-end gap-2">
    <PermissionGuard permission="order:update"><Button
      size="small"
      variant="secondary"
      isLoading={busy}
      disabled={busy || observed.loading || !!observed.error || !observed.data}
      onClick={async () => {
        setBusy(true);
        setError("");
        try {
          const result = await publishObservedDraft(draftId, observed.data as DraftPublicationObservation);
          const p = result.proposition;
          if (!p?.id) throw new Error(t("b2b.negotiations.proposalMissing", "No proposal returned. Reload the draft before trying again."));
          await queryClient.invalidateQueries();
          navigate(`/b2b/${p.origin === "customer" ? "quote-requests" : "sales-proposals"}/${encodeURIComponent(p.id)}`);
        } catch (e) {
          setError((e as Error).message);
          observed.refresh();
          await queryClient.invalidateQueries();
        } finally {
          setBusy(false);
        }
      }}
    >{t("b2b.negotiations.convertToSalesProposal", "Convert to sales proposal")}</Button></PermissionGuard>
    {(error || observed.error) && <Text size="small" role="alert" className="text-ui-fg-error">
      {error || observed.error}{" "}<Button size="small" variant="secondary" onClick={observed.refresh}>
        {t("b2b.negotiations.reloadDraft", "Reload draft version")}
      </Button>
    </Text>}
  </div>;
}
export default DraftProposal;
