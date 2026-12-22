import { defineRouteConfig } from "@medusajs/admin-sdk";
import { useState } from "react";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import {
  Button,
  Container,
  Heading,
  Skeleton,
  Switch,
  toast,
  Text,
} from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { api, useResource } from "../../../shared/lib/api";

function SalesProposalSettings() {
  const { t } = useTranslation();
  const path = "/admin/b2b/settings/sales-proposals";
  const result = useResource(path);
  const writable = usePermissions().hasPermission("store:update");
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const features = result.data?.sales_proposals;
  const rows = [
    [
      "merchant_initiated",
      t("b2b.negotiations.merchantPrepared"),
      t("b2b.negotiations.merchantPreparedHint"),
    ],
    [
      "merchant_cart",
      t("b2b.negotiations.merchantCart"),
      t("b2b.negotiations.merchantCartHint"),
    ],
    [
      "customer_initiated",
      t("b2b.negotiations.requestQuotes"),
      t("b2b.negotiations.requestQuotesHint"),
    ],
    [
      "assistance",
      t("b2b.negotiations.cartAssistance"),
      t("b2b.negotiations.cartAssistanceHint"),
    ],
    [
      "changes",
      t("b2b.negotiations.requestChanges"),
      t("b2b.negotiations.requestChangesHint"),
    ],
  ] as const;
  const dirty = rows.some(
    ([key]) => pending[key] !== undefined && pending[key] !== features?.[key],
  );
  async function save() {
    if (!writable || busy || !dirty || !features) return;
    setBusy(true);
    setError("");
    try {
      await api(path, "POST", { ...features, ...pending });
      window.dispatchEvent(new Event("manta:sales-desk-settings-changed"));
      setPending({});
      result.refresh();
      toast.success(
        t("b2b.negotiations.settingsSaved", "Sales Desk settings saved"),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading>
          {t("b2b.negotiations.salesProposals", "Sales Desk")}
        </Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t(
            "b2b.negotiations.settingsHint",
            "Choose who can start a proposal and how buyers can respond. Existing proposals remain accessible.",
          )}
        </Text>
      </div>
      {result.error ? (
        <div className="flex items-center justify-between px-6 py-4">
          <Text role="alert">{result.error}</Text>
          <Button variant="secondary" size="small" onClick={result.refresh}>
            {t("b2b.negotiations.retry", "Retry")}
          </Button>
        </div>
      ) : !features ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        rows.map(([key, title, description]) => (
          <div key={key} className="flex items-center justify-between gap-6 px-6 py-4">
            <div className="min-w-0 max-w-2xl space-y-1">
              <Text size="small" weight="plus" leading="compact">
                <label htmlFor={key}>{title}</label>
              </Text>
              <Text id={key + "-hint"} size="small" className="text-ui-fg-subtle">
                {description}
              </Text>
            </div>
            <Switch
              id={key}
              aria-label={title}
              aria-describedby={key + "-hint"}
              className="shrink-0"
              checked={pending[key] ?? features[key]}
              disabled={!writable || busy || result.loading}
              onCheckedChange={(value) =>
                setPending((current) => ({ ...current, [key]: value }))
              }
            />
          </div>
        ))
      )}
      {error && (
        <Text role="alert" className="px-6 py-4 text-ui-fg-error">
          {error}
        </Text>
      )}
      {features && writable && (
        <div className="flex items-center justify-end gap-2 bg-ui-bg-component px-6 py-4">
          <Button
            size="small"
            variant="secondary"
            disabled={!dirty || busy || result.loading}
            onClick={() => {
              setPending({});
              setError("");
            }}
          >
            {t("actions.cancel", "Cancel")}
          </Button>
          <Button
            size="small"
            isLoading={busy}
            disabled={!dirty || busy || result.loading}
            onClick={save}
          >
            {t("actions.save", "Save")}
          </Button>
        </div>
      )}
    </Container>
  );
}
const Page = () => (
  <PermissionGuard permissions={["store:read", "order:read"]} requireAll>
    <SalesProposalSettings />
  </PermissionGuard>
);
export default Page;
export const config = defineRouteConfig({
  label: "b2b.negotiations.salesProposals",
  translationNs: "translation",
  permissions: ["store:read", "order:read"],
});
const Breadcrumb = () => {
  const { t } = useTranslation();
  return <>{t("b2b.negotiations.salesProposals", "Sales Desk")}</>;
};
export const handle = { breadcrumb: () => <Breadcrumb /> };
