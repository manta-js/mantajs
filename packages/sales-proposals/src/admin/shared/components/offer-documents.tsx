import { useTranslation } from "react-i18next";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Container,
  Heading,
  Select,
  Skeleton,
  Text,
} from "@medusajs/ui";
import { api, useResource } from "../lib/api";
import { fetchAdminResponse } from "../lib/client";

export function OfferDocuments({
  versions,
  path,
  published,
  revision,
}: {
  path: string;
  published: boolean;
  versions: Map<number, number>;
  revision: number;
}) {
  const { t } = useTranslation();
  const canUpdate = usePermissions().hasPermission("order:update");
  const result = useResource(`${path}/documents`, revision);
  const [format, setFormat] = useState("pdf");
  const [locale, setLocale] = useState("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (
      result.loading ||
      !result.data?.documents?.some((d: { status: string }) =>
        ["queued", "running", "uploading"].includes(d.status),
      )
    )
      return;
    const timer = setTimeout(() => result.refresh(), 2000);
    return () => clearTimeout(timer);
  }, [result.data, result.loading, result.error, result.refresh]);
  const formats = useMemo<string[]>(
    () => result.data?.formats ?? [],
    [result.data],
  );
  const locales = useMemo<string[]>(
    () => result.data?.locales?.[format] ?? ["en", "fr"],
    [result.data, format],
  );
  useEffect(() => {
    if (formats.length && !formats.includes(format)) setFormat(formats[0]);
  }, [formats, format]);
  useEffect(() => {
    if (locales.length && !locales.includes(locale)) setLocale(locales[0]);
  }, [locales, locale]);
  if (!result.loading && !result.error && !result.data?.available) return null;
  async function generate() {
    if (!canUpdate) return;
    setBusy(true);
    setError("");
    try {
      await api(`${path}/documents`, "POST", { format, locale });
      result.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("b2b.negotiations.copy.documentGenerationFailed", "Document generation failed"));
    } finally {
      setBusy(false);
    }
  }
  async function download(id: string, filename: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetchAdminResponse(
        `${path}/documents/${encodeURIComponent(id)}/download`,
      );
      if (!response.ok)
        throw new Error(
          t("b2b.negotiations.copy.documentDownloadIsUnavailableReloadToCheckYourAccess", "Document download is unavailable. Reload to check your access."),
        );
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("b2b.negotiations.copy.documentDownloadFailed", "Document download failed"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Container>
      <Heading level="h2" className="mb-4">{t("b2b.negotiations.copy.offerDocuments", "Offer documents")}</Heading>
      <Text className="mb-4" size="small">{t("b2b.negotiations.copy.documentsUseThePublishedOfferPrivateDraftChangesAreIncludedAfterPublishingANewRevision", "Documents use the published offer. Private draft changes are included after publishing a new revision.")}</Text>
      {result.loading ? (
        <Skeleton className="h-16 w-full" />
      ) : result.error ? (
        <>
          <Text role="alert">{result.error}</Text>
          <Button variant="secondary" onClick={result.refresh}>{t("b2b.negotiations.copy.retry", "Retry")}</Button>
        </>
      ) : (
        <>
          {canUpdate && published && formats.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              <Select value={format} onValueChange={setFormat}>
                <Select.Trigger aria-label={t("b2b.negotiations.copy.documentFormat", "Document format")}>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  {formats.includes("pdf") && (
                    <Select.Item value="pdf">PDF</Select.Item>
                  )}
                  {formats.includes("xlsx") && (
                    <Select.Item value="xlsx">Excel</Select.Item>
                  )}
                </Select.Content>
              </Select>
              <Select value={locale} onValueChange={setLocale}>
                <Select.Trigger aria-label={t("b2b.negotiations.copy.documentLanguage", "Document language")}>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  {locales.includes("en") && (
                    <Select.Item value="en">{t("b2b.negotiations.copy.english", "English")}</Select.Item>
                  )}
                  {locales.includes("fr") && (
                    <Select.Item value="fr">{t("b2b.negotiations.copy.french", "French")}</Select.Item>
                  )}
                </Select.Content>
              </Select>
              <Button variant="secondary" isLoading={busy} onClick={generate}>{t("b2b.negotiations.copy.generateDocument", "Generate document")}</Button>
            </div>
          )}
          {result.data?.documents?.length ? (
            <ul className="flex flex-col gap-2">
              {result.data.documents.map(
                (row: {
                  document_id: string;
                  filename: string;
                  publication_revision: number;
                  format: string;
                  status: string;
                }) => (
                  <li
                    key={row.document_id}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <Text size="small">
                      {row.format.toUpperCase()} · {t("b2b.negotiations.version", "Version")}{" "}
                      {versions.get(row.publication_revision) ?? "—"} · {t(`b2b.negotiations.values.${row.status}`, row.status)}
                    </Text>
                    <Button
                      size="small"
                      variant="secondary"
                      disabled={busy || row.status !== "ready"}
                      onClick={() => download(row.document_id, row.filename)}
                    >{t("b2b.negotiations.copy.download", "Download")}</Button>
                  </li>
                ),
              )}
            </ul>
          ) : (
            <Text size="small">{t("b2b.negotiations.copy.noGeneratedDocuments", "No generated documents.")}</Text>
          )}
        </>
      )}
      {error && (
        <Text role="alert" className="mt-4">
          {error}
        </Text>
      )}
    </Container>
  );
}
