import { KeyboundForm } from "@medusajs/dashboard/components";
import { useUnsavedForm } from "../../../components/unsaved-form";
import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { useSalesPortfolio } from "../../../lib/sales-portfolio";
import {
  FocusModal,
  Button,
  Heading,
  Input,
  Label,
  Text,
  toast,
} from "@medusajs/ui";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AddressForm,
  addressError,
  blankAddress,
} from "../../../components/address-form";
import { api } from "../../../lib/api";
import { CurrencySelect } from "../../../components/currency-select";

const CreateCompany = () => {
  useCoreLocale();
  const navigate = useNavigate();
  const portfolio = useSalesPortfolio();
  const [name, setName] = useState(""),
    [vatNumber, setVatNumber] = useState(""),
    [slug, setSlug] = useState(""),
    [slugEdited, setSlugEdited] = useState(false),
    [currency, setCurrency] = useState("");
  const [address, setAddress] = useState(blankAddress("", "Billing"));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const dirty = Boolean(name || vatNumber || slug || Object.entries(address).some(([key, value]) => !["label"].includes(key) && value));
  const unsaved = useUnsavedForm(dirty, busy);
  const close = async () => { if (await unsaved.confirmClose()) navigate("/b2b/companies"); };
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const validation = !name.trim()
      ? coreLabel("Enter the company name.")
      : !/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)
        ? coreLabel("Use lowercase letters, numbers and hyphens for the identifier.")
        : !currency
          ? coreLabel("Select a currency.")
          : addressError(address);
    if (validation) {
      setError(validation);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api("/admin/b2b/companies", "POST", {
        name: name.trim(),
        slug,
        currency_code: currency,
        ...(vatNumber.trim() ? { metadata: { vat_number: vatNumber.trim() } } : {}),
        billing_address: {
          ...address,
          company: address.company || name.trim(),
          label: "Billing",
        },
      });
      toast.success(coreLabel("Company created"));
      unsaved.markSaved();
      navigate(`/b2b/companies/${result.company.id}`, { replace: true });
    } catch (value) {
      setError((value as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FocusModal
      open
      onOpenChange={(open) => {
        if (!open) void close();
      }}
    >
      <FocusModal.Content>
        {unsaved.guard}
        <KeyboundForm
          onSubmit={submit}
          className="flex h-full flex-col overflow-hidden"
          noValidate
        >
          <FocusModal.Header>
            <FocusModal.Title asChild>
              <span className="sr-only">{coreLabel("Create company")}</span>
            </FocusModal.Title>
            <FocusModal.Description className="sr-only">{coreLabel("Create a company and its billing address.")}</FocusModal.Description>
          </FocusModal.Header>
          <FocusModal.Body className="flex flex-1 flex-col items-center overflow-y-auto px-6 py-16">
            <fieldset disabled={busy} className="flex w-full max-w-[720px] flex-col gap-y-8">
              <div>
                <Heading>{coreLabel("Create company")}</Heading>
                <Text size="small" className="text-ui-fg-subtle">{coreLabel("Add the company details and its billing address. Employees and shipping addresses can be added afterwards.")}</Text>
              </div>
              {portfolio.context?.profile?.active && (
                <Text size="small" className="text-ui-fg-subtle">{coreLabel("This company will be added to your portfolio.")}</Text>
              )}
              {error && (
                <Text role="alert" size="small" className="text-ui-fg-error">
                  {error}
                </Text>
              )}
              <section className="flex flex-col gap-y-4">
                <Heading level="h2">{coreLabel("Company details")}</Heading>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="flex flex-col gap-y-2">
                    <Label htmlFor="company-name">{coreLabel("Company name")}</Label>
                    <Input
                      id="company-name"
                      autoFocus
                      value={name}
                      onChange={(event) => {
                        const value = event.target.value;
                        setName(value);
                        if (!slugEdited)
                          setSlug(
                            value
                              .normalize("NFKD")
                              .replace(/[\u0300-\u036f]/g, "")
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, "-")
                              .replace(/^-|-$/g, "")
                              .slice(0, 100),
                          );
                      }}
                    />
                  </div>
                  <div className="flex flex-col gap-y-2">
                    <Label htmlFor="company-slug">{coreLabel("Identifier")}</Label>
                    <Input
                      id="company-slug"
                      value={slug}
                      onChange={(event) => {
                        setSlugEdited(true);
                        setSlug(event.target.value);
                      }}
                    />
                    <Text size="xsmall" className="text-ui-fg-subtle">{coreLabel("A unique identifier, such as atelier-rivage.")}</Text>
                  </div>
                  <CurrencySelect
                    value={currency}
                    onChange={setCurrency}
                    id="company-currency"
                    disabled={busy}
                  />
                  <div className="flex flex-col gap-y-2">
                    <Label htmlFor="company-vat-number">{coreLabel("VAT number (optional)")}</Label>
                    <Input
                      id="company-vat-number"
                      value={vatNumber}
                      maxLength={50}
                      onChange={event => setVatNumber(event.target.value)}
                      disabled={busy}
                    />
                  </div>
                </div>
              </section>
              <section className="flex flex-col gap-y-4">
                <div>
                  <Heading level="h2">{coreLabel("Billing address")}</Heading>
                  <Text size="small" className="text-ui-fg-subtle">{coreLabel("One billing address per company.")}</Text>
                </div>
                <AddressForm
                  value={address}
                  onChange={setAddress}
                  showLabel={false}
                  prefix="billing"
                />
              </section>
            </fieldset>
          </FocusModal.Body>
          <FocusModal.Footer>
            <Button
              variant="secondary"
              size="small"
              onClick={close}
              disabled={busy}
              type="button"
            >
              {coreLabel("Cancel")}
            </Button>
            <Button size="small" isLoading={busy} type="submit">
              {coreLabel("Create company")}
            </Button>
          </FocusModal.Footer>
        </KeyboundForm>
      </FocusModal.Content>
    </FocusModal>
  );
};
const GuardedPage = () => <PermissionGuard permission="b2b_company:create"><CreateCompany /></PermissionGuard>;
export default GuardedPage;

export const handle = {
  breadcrumb: () => coreLabel("Create company"),
  seo: () => ({ title: coreLabel("Create company") }),
};
