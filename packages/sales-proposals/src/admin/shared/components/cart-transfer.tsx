import { useTranslation } from "react-i18next";
import { Text } from "@medusajs/ui";
import { useNavigate } from "react-router-dom";
import { api, label, useResource } from "../lib/api";
import { publishObservedDraft, type DraftPublicationObservation } from "../lib/draft-publication";
import { PublishRevision } from "./publish-revision";
import {
  loadTransferAttempt,
  saveTransferAttempt,
  submitTransferAttempt,
  transferStorageKey,
  type TransferAttempt,
} from "../lib/cart-transfer";

const path = "/admin/b2b/sales-proposals";

export function PrepareCartDraft({ companyId, cartId }: {
  companyId: string;
  cartId: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const preview = useResource(
    `${path}/transfer-preview?company_id=${encodeURIComponent(companyId)}&cart_id=${encodeURIComponent(cartId)}`,
  );
  const data = preview.data;
  const storageKey = transferStorageKey(companyId, cartId);
  let stored: TransferAttempt | null;
  try {
    stored = loadTransferAttempt(sessionStorage, companyId, cartId);
  } catch (error) {
    return <Text role="alert" size="small">{(error as Error).message}</Text>;
  }
  if (preview.error) return <Text role="alert" size="small">{preview.error}</Text>;
  if (!data) return null;
  if (!stored && (!data.eligible || !data.default_customer_id)) {
    const blockers = (data.blockers ?? []).map((value: string) =>
      t(`b2b.negotiations.values.${value}`, label(value)),
    );
    return <Text size="small">{blockers.join(", ") || t("b2b.negotiations.transfer.buyer")}</Text>;
  }

  async function convert(message: string, expiresAt: string | null, notify: boolean) {
    const pending = loadTransferAttempt(sessionStorage, companyId, cartId) ?? {
      key: crypto.randomUUID(),
      companyId,
      body: {
        cart_id: cartId,
        intent: "prepared_order" as const,
        expected_fingerprint: data!.fingerprint,
        justification: "Merchant-initiated cart conversion to proposal",
        customer_id: data!.default_customer_id,
      },
    };
    saveTransferAttempt(sessionStorage, pending);
    const result = await submitTransferAttempt(pending);
    const transfer = result.transfer;
    if (transfer?.id) saveTransferAttempt(sessionStorage, { ...pending, transferId: transfer.id });
    if (transfer?.status === "failed" && result.source_cart?.purchase_state === "open") {
      sessionStorage.removeItem(storageKey);
      preview.refresh();
      throw new Error(t("b2b.negotiations.transfer.review"));
    }
    const proposal = result.sales_proposal;
    const draftId = proposal?.draft_order_id;
    if (transfer?.status !== "completed" || !draftId) {
      throw new Error(result.message || t("b2b.negotiations.transfer.check"));
    }
    // Never replay the transfer or publish an intervening edit on a retry.
    sessionStorage.removeItem(storageKey);
    try {
      const current = await api<DraftPublicationObservation>(`${path}?draft_order_id=${encodeURIComponent(draftId)}`);
      const linked = current.sales_proposal;
      if (!linked || linked.id !== proposal.id || linked.stage !== "preparation" ||
          linked.revision !== proposal.revision) {
        throw new Error(t("b2b.negotiations.reloadDraft"));
      }
      return await publishObservedDraft(draftId, current, message, expiresAt, notify);
    } catch (error) {
      navigate(`/b2b/draft-orders/${encodeURIComponent(draftId)}`);
      throw error;
    }
  }

  return (
    <PublishRevision
      version={1}
      path={path}
      p={{ id: cartId }}
      description={t("b2b.negotiations.transfer.warning")}
      emailEnabled={data.delivery?.email_enabled === true}
      shareDraft={convert}
      onPublished={(proposal) => navigate(`/b2b/sales-proposals/${encodeURIComponent(proposal.id)}`)}
    />
  );
}
