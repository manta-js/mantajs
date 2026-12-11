import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { useTranslation } from "react-i18next";
import { Button, Container, Heading, Text } from "@medusajs/ui";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useResource } from "../lib/api";
import {
  publishObservedDraft,
  type DraftPublicationObservation,
} from "../lib/draft-publication";

/** Native/Core draft detail injection. Adoption never creates another draft. */
const DraftProposal = ({
  data,
}: {
  data: { id: string; version?: number; is_draft_order?: boolean };
}) => {
  const location = useLocation();
  // This zone is also rendered for personal drafts and bound negotiations.
  if (!/^\/b2b\/draft-orders\//.test(location.pathname)) return null;
  // Native item/shipping edits keep the same order ID but advance its version.
  // A new observation must finish before publication is enabled for that view.
  return (
    <PermissionGuard permission="order:read"><PublishDraftProposal
      key={`${data.id}:${data.version ?? "unknown"}`}
      draftId={data.id}
    /></PermissionGuard>
  );
};
const PublishDraftProposal = ({ draftId }: { draftId: string }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const observed = useResource(
    `/admin/b2b/draft-orders/${encodeURIComponent(draftId)}/proposal`,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const linked = observed.data?.proposition;
  if (linked?.id && linked.stage !== "preparation") {
    const quotation = linked.origin === "customer";
    return <Container>
      <Heading level="h2">{quotation ? t("b2b.negotiations.draftQuotationTitle", "Quotation") : t("b2b.negotiations.draftProposalTitle", "Sales proposal")}</Heading>
      <Text size="small" className="mt-2 text-ui-fg-subtle">{quotation ? t("b2b.negotiations.existingQuotation", "Manage this draft from its existing quotation.") : t("b2b.negotiations.existingProposal", "Manage this draft from its existing proposal.")}</Text>
      {linked.path ? <Button size="small" variant="secondary" asChild><Link to={linked.path}>{quotation ? t("b2b.negotiations.openQuotation", "Open quotation") : t("b2b.negotiations.openProposal", "Open proposal")}</Link></Button> : <Text size="small" className="mt-2 text-ui-fg-subtle">{t("b2b.negotiations.workspaceUnavailable", "The negotiation workspace is unavailable.")}</Text>}
    </Container>;
  }
  return (
    <Container>
      <div className="flex items-center justify-between gap-4">
        <div>
          <Heading level="h2">{t("b2b.negotiations.draftProposalTitle", "Sales proposal")}</Heading>
          <Text size="small" className="mt-2 text-ui-fg-subtle">
            {t("b2b.negotiations.privateDraftDescription", "This draft is private. Make it available to start a negotiation using this same draft.")}
          </Text>
        </div>
        <PermissionGuard permission="order:update"><Button
          size="small"
          variant="secondary"
          isLoading={busy}
          disabled={
            busy || observed.loading || !!observed.error || !observed.data
          }
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              const result = await publishObservedDraft(
                draftId,
                observed.data as DraftPublicationObservation,
              );
              const p = result.proposition;
              if (!p?.id)
                throw new Error(
                  t("b2b.negotiations.proposalMissing", "No proposal returned. Reload the draft before trying again."),
                );
              navigate(`/b2b/${p.origin === "customer" ? "quote-requests" : "sales-proposals"}/${encodeURIComponent(p.id)}`);
            } catch (e) {
              setError((e as Error).message);
              observed.refresh();
              await queryClient.invalidateQueries();
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("b2b.negotiations.publishDraft", "Make available / share")}
        </Button></PermissionGuard>
      </div>
      {(error || observed.error) && (
        <Text role="alert" className="mt-4 text-ui-fg-error">
          {error || observed.error}
          <Button
            size="small"
            variant="secondary"
            className="ml-3"
            onClick={observed.refresh}
          >
            {t("b2b.negotiations.reloadDraft", "Reload draft version")}
          </Button>
        </Text>
      )}
      <Text size="small" className="mt-2 text-ui-fg-subtle">
        {t("b2b.negotiations.publicationNoEmail", "Publishing does not send email.")}{" "}
        <Link className="text-ui-fg-interactive" to="/b2b/sales-proposals">
          {t("b2b.negotiations.viewProposals", "View sales proposals")}
        </Link>
      </Text>
    </Container>
  );
};
export default DraftProposal;
