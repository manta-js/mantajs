import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { useTranslation } from "react-i18next";
import { Button, Text } from "@medusajs/ui";
import { PublishRevision } from "./publish-revision";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useResource } from "../lib/api";
import {
  publishObservedDraft,
  type DraftPublicationObservation,
} from "../lib/draft-publication";

/** The native B2B draft owns this summary footer slot. Personal drafts keep Medusa's action. */
const DraftProposal = ({
  data,
}: {
  data: { id: string; version?: number; is_draft_order?: boolean };
}) => {
  const location = useLocation();
  if (!/^\/b2b\/draft-orders\//.test(location.pathname)) return null;
  return (
    <PermissionGuard permission="order:read">
      <PublishDraftProposal
        key={`${data.id}:${data.version ?? "unknown"}`}
        draftId={data.id}
      />
    </PermissionGuard>
  );
};
function PublishDraftProposal({ draftId }: { draftId: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const observed = useResource(
    `/admin/b2b/sales-proposals?draft_order_id=${encodeURIComponent(draftId)}`,
  );
  const linked = observed.data?.sales_proposal;
  if (linked?.id && linked.stage !== "preparation") {
    return linked.path ? (
      <Button size="small" variant="secondary" asChild>
        <Link to={linked.path}>
          {t("b2b.negotiations.openProposal", "Open proposal")}
        </Link>
      </Button>
    ) : (
      <Text size="small" role="alert">
        {t(
          "b2b.negotiations.workspaceUnavailable",
          "The negotiation workspace is unavailable.",
        )}
      </Text>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <PermissionGuard permission="order:update">
        <PublishRevision
          version={1}
          p={linked ?? { id: draftId }}
          path="/admin/b2b/sales-proposals"
          disabled={observed.loading || !!observed.error || !observed.data}
          emailEnabled={observed.data?.delivery?.email_enabled === true}
          shareDraft={async (message, expiresAt, notify) => {
            try {
              const result = await publishObservedDraft(
                draftId, observed.data as DraftPublicationObservation, message, expiresAt, notify,
              );
              if (!result.sales_proposal?.id)
                throw new Error(t("b2b.negotiations.proposalMissing",
                  "No proposal returned. Reload the draft before trying again."));
              return result;
            } catch (error) {
              observed.refresh();
              throw error;
            }
          }}
          onPublished={(proposal) => {
            void queryClient.invalidateQueries();
            navigate(`/b2b/sales-proposals/${encodeURIComponent(proposal.id)}`);
          }}
        />
      </PermissionGuard>
      {observed.error && (
        <Text size="small" role="alert" className="text-ui-fg-error">
          {observed.error}{" "}
          <Button size="small" variant="secondary" onClick={observed.refresh}>
            {t("b2b.negotiations.reloadDraft", "Reload draft version")}
          </Button>
        </Text>
      )}
    </div>
  );
}
export default DraftProposal;
