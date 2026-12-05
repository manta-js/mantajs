import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  FocusModal,
  Heading,
  Input,
  Label,
  Select,
  Text,
} from "@medusajs/ui";
import { sdk } from "../lib/sdk";
import { LoadState } from "./states";

type Company = { id: string; name: string; slug: string };
function slugify(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
}
export function AddStore({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
}) {
  const client = useQueryClient();
  const [companyId, setCompanyId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const companies = useQuery({
    queryKey: ["consignment", "companies"],
    queryFn: () =>
      sdk.client.fetch<{ companies: Company[]; count: number }>(
        "/admin/b2b/companies",
      ),
    enabled: open,
  });
  const locations = useQuery({
    queryKey: ["consignment", "locations"],
    queryFn: () => sdk.admin.stockLocation.list({ limit: 1000 }),
    enabled: open,
  });
  const create = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ company: Company }>("/admin/b2b/companies", {
        method: "POST",
        body: { name: name.trim(), slug, currency_code: "eur" },
      }),
    onSuccess: async ({ company }) => {
      await client.invalidateQueries({
        queryKey: ["consignment", "companies"],
      });
      setCompanyId(company.id);
      setCreating(false);
      setName("");
      setSlug("");
      setSlugEdited(false);
    },
  });
  const attach = useMutation({
    mutationFn: () =>
      sdk.client.fetch("/admin/consignment/stores", {
        method: "POST",
        body: { company_id: companyId, stock_location_id: locationId },
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["consignment", "stores"] });
      onOpenChange(false);
      setLocationId("");
    },
  });
  const pending = create.isPending || attach.isPending;
  return (
    <FocusModal
      open={open}
      onOpenChange={(value) => {
        if (!pending) onOpenChange(value);
      }}
    >
      <FocusModal.Content>
        <form
          className="flex h-full flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (pending) return;
            creating ? create.mutate() : attach.mutate();
          }}
        >
          <FocusModal.Header>
            <Button
              type="button"
              size="small"
              variant="secondary"
              disabled={pending}
              onClick={() => {
                if (creating) {
                  setCreating(false);
                  create.reset();
                } else onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button
              size="small"
              type="submit"
              isLoading={pending}
              disabled={
                creating
                  ? !name.trim() || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)
                  : !companyId || !locationId
              }
            >
              {creating ? "Create company" : "Save store"}
            </Button>
          </FocusModal.Header>
          <FocusModal.Body className="overflow-y-auto">
            <div className="mx-auto flex w-full max-w-lg flex-col gap-y-6 px-6 py-12">
              <FocusModal.Title asChild>
                <Heading>{creating ? "Create company" : "Add store"}</Heading>
              </FocusModal.Title>
              <FocusModal.Description asChild>
                <Text className="text-ui-fg-subtle">
                  {creating
                    ? "Create a company for this store."
                    : "Choose the company and its native stock location."}
                </Text>
              </FocusModal.Description>
              {creating ? (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="company-name">Name</Label>
                    <Input
                      id="company-name"
                      required
                      maxLength={200}
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (!slugEdited) setSlug(slugify(e.target.value));
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="company-slug">Slug</Label>
                    <Input
                      id="company-slug"
                      required
                      pattern="[a-z0-9][a-z0-9-]{0,99}"
                      maxLength={100}
                      value={slug}
                      onChange={(e) => {
                        setSlugEdited(true);
                        setSlug(e.target.value);
                      }}
                    />
                    <Text size="small" className="text-ui-fg-subtle">
                      Use a unique name with lowercase letters, numbers and
                      hyphens.
                    </Text>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="company-currency">Currency</Label>
                    <Input id="company-currency" value="EUR" readOnly />
                  </div>
                  {create.isError && (
                    <Text role="alert" className="text-ui-fg-error">
                      Company could not be created. Check the name and choose a
                      unique slug, then try again.
                    </Text>
                  )}
                </>
              ) : (
                <>
                  <LoadState
                    pending={companies.isPending || locations.isPending}
                    error={companies.error || locations.error}
                    retry={() => {
                      companies.refetch();
                      locations.refetch();
                    }}
                  />
                  {companies.data && locations.data && (
                    <>
                      <div className="space-y-2">
                        <Label htmlFor="store-company">Company</Label>
                        <Select value={companyId} onValueChange={setCompanyId}>
                          <Select.Trigger id="store-company">
                            <Select.Value placeholder="Select company" />
                          </Select.Trigger>
                          <Select.Content>
                            {companies.data.companies.map((c) => (
                              <Select.Item key={c.id} value={c.id}>
                                {c.name}
                              </Select.Item>
                            ))}
                          </Select.Content>
                        </Select>
                        {!companies.data.companies.length && (
                          <Text size="small">No companies yet.</Text>
                        )}
                        <Button
                          type="button"
                          variant="transparent"
                          size="small"
                          onClick={() => {
                            create.reset();
                            setCreating(true);
                          }}
                        >
                          Create company
                        </Button>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="store-location">Stock location</Label>
                        <Select
                          value={locationId}
                          onValueChange={setLocationId}
                        >
                          <Select.Trigger id="store-location">
                            <Select.Value placeholder="Select stock location" />
                          </Select.Trigger>
                          <Select.Content>
                            {locations.data.stock_locations.map((l) => (
                              <Select.Item key={l.id} value={l.id}>
                                {l.name}
                              </Select.Item>
                            ))}
                          </Select.Content>
                        </Select>
                        {!locations.data.stock_locations.length && (
                          <Text size="small">
                            No stock locations. Create one in Settings →
                            Locations.
                          </Text>
                        )}
                      </div>
                    </>
                  )}
                  {attach.isError && (
                    <Text role="alert" className="text-ui-fg-error">
                      {attach.error.message}
                    </Text>
                  )}
                </>
              )}
            </div>
          </FocusModal.Body>
        </form>
      </FocusModal.Content>
    </FocusModal>
  );
}
