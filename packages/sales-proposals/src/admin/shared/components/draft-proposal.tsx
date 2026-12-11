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
    <PublishDraftProposal
      key={`${data.id}:${data.version ?? "unknown"}`}
      draftId={data.id}
    />
  );
};
const PublishDraftProposal = ({ draftId }: { draftId: string }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const observed = useResource(
    `/admin/b2b/draft-orders/${encodeURIComponent(draftId)}/proposal`,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const linked = observed.data?.proposition;
  if (linked?.id) return <Container><Heading level="h2">Sales proposal</Heading><Text size="small" className="mt-2 text-ui-fg-subtle">Manage this draft from its existing proposal.</Text><Button size="small" variant="secondary" asChild><Link to={`/b2b/sales-proposals/${encodeURIComponent(linked.id)}`}>Open proposal</Link></Button></Container>;
  return (
    <Container>
      <div className="flex items-center justify-between gap-4">
        <div>
          <Heading level="h2">Sales proposal</Heading>
          <Text size="small" className="mt-2 text-ui-fg-subtle">
            This draft is private. Make it available to start a negotiation
            using this same draft.
          </Text>
        </div>
        <Button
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
                  "No proposal returned. Reload the draft before trying again.",
                );
              navigate(`/b2b/sales-proposals/${p.id}`);
            } catch (e) {
              setError((e as Error).message);
              observed.refresh();
              await queryClient.invalidateQueries();
            } finally {
              setBusy(false);
            }
          }}
        >
          Make available / share
        </Button>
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
            Reload draft version
          </Button>
        </Text>
      )}
      <Text size="small" className="mt-2 text-ui-fg-subtle">
        Publishing does not send email.{" "}
        <Link className="text-ui-fg-interactive" to="/b2b/sales-proposals">
          View sales proposals
        </Link>
      </Text>
    </Container>
  );
};
export default DraftProposal;
