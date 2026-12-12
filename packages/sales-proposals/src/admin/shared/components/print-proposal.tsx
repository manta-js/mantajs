import { useTranslation } from "react-i18next";
import { Button, Container, Heading, Skeleton, Text } from "@medusajs/ui";
import { useParams } from "react-router-dom";
import { date, useResource } from "../lib/api";
import { CommercialSnapshot } from "./snapshot";
import type { NegotiationKind } from "./negotiation-list";
export function PrintProposal({ kind }: { kind: NegotiationKind }) {
  const { t } = useTranslation();
  const { negotiation_id } = useParams();
  const result = useResource(`/admin/b2b/${kind}/${negotiation_id}/print`);
  if (result.error)
    return (
      <Container>
        <Text role="alert">{result.error}</Text>
        <Button onClick={result.refresh}>{t("b2b.negotiations.copy.retry", "Retry")}</Button>
      </Container>
    );
  const p = result.data?.proposition;
  if (!p) return <Skeleton className="h-40 w-full" />;
  if (!p.published_snapshot)
    return (
      <Container>
        <Text>{t("b2b.negotiations.copy.noPublishedRevisionAvailableToPrint", "No published revision available to print.")}</Text>
      </Container>
    );
  // This print DTO's legacy `revision` is the last publication, not the
  // working revision shown by the negotiation detail. A request snapshot can
  // exist before any publication and must not be presented as an offer.
  const publishedRevision = p.published_revision ?? p.revision;
  const published =
    Number.isSafeInteger(publishedRevision) && publishedRevision > 0;
  const hasExpiry =
    !!p.expires_at && Number.isFinite(new Date(p.expires_at).getTime());
  return (
    <article className="flex flex-col gap-4">
      <style>{`@media print { body * {visibility:hidden} #commercial-print, #commercial-print * {visibility:visible} #commercial-print {position:absolute;left:0;top:0;width:100%} .commercial-print-actions {display:none!important} }`}</style>
      <div className="commercial-print-actions">
        <Button variant="secondary" onClick={() => window.print()}>{t("b2b.negotiations.copy.printSavePDF", "Print / save PDF")}</Button>
      </div>
      <div id="commercial-print" className="flex flex-col gap-4">
        <Container>
          <Heading>
            {kind === "quote-requests" ? t("b2b.negotiations.copy.quoteRequest", "Quote request") : t("b2b.negotiations.copy.salesProposal", "Sales proposal")}{" "}
            {p.id}
          </Heading>
          {published ? (
            <>
              <Text>{t("b2b.negotiations.copy.lastPublishedOffer", "Last published offer")}</Text>
              <Text>{t("b2b.negotiations.copy.publishedRevision", "Published revision")} {publishedRevision}</Text>
            </>
          ) : (
            <>
              <Text>
                {kind === "quote-requests"
                  ? t("b2b.negotiations.copy.requestSnapshot", "Request snapshot")
                  : t("b2b.negotiations.copy.proposalSnapshot", "Proposal snapshot")}
              </Text>
              <Text>{t("b2b.negotiations.copy.notAPublishedOffer", "Not a published offer")}</Text>
            </>
          )}
          <Text>{t("b2b.negotiations.copy.company", "Company")}: {p.company?.name || p.company_id}</Text>
          {hasExpiry && <Text>{t("b2b.negotiations.copy.validUntil", "Valid until")}: {date(p.expires_at)}</Text>}
          <Text size="small">
            {published && t("b2b.negotiations.copy.commercialOffer", "Commercial offer. ")}{t("b2b.negotiations.copy.thisDocumentIsNotAnInvoice", "This document is not an invoice.")}
          </Text>
        </Container>
        <CommercialSnapshot snapshot={p.published_snapshot} />
        {p.published_snapshot.shipping_address && (
          <Container>
            <Heading level="h2">{t("b2b.negotiations.copy.shippingAddress", "Shipping address")}</Heading>
            <Text>
              {[
                p.published_snapshot.shipping_address.company,
                p.published_snapshot.shipping_address.address_1,
                p.published_snapshot.shipping_address.address_2,
                p.published_snapshot.shipping_address.postal_code,
                p.published_snapshot.shipping_address.city,
                p.published_snapshot.shipping_address.country_code,
              ]
                .filter(Boolean)
                .join(", ")}
            </Text>
          </Container>
        )}
      </div>
    </article>
  );
}
