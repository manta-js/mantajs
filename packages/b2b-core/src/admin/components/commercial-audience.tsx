import { useEffect, useState } from "react";
import {
  Button,
  Container,
  Drawer,
  Heading,
  Skeleton,
  Select,
  Label,
  Text,
  toast,
} from "@medusajs/ui";
import { ResourcePicker } from "./resource-picker";
import { ErrorState } from "./table";
import { api, Row, useResource } from "../lib/api";
type Audience = {
  company_ids: string[];
  company_group_ids: string[];
  commerce_types?: ("b2c" | "b2b")[];
};
function AudienceEditor({
  path,
  onClose,
  onSaved,
}: {
  path: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [companies, setCompanies] = useState<Row[]>([]);
  const [groups, setGroups] = useState<Row[]>([]);
  const [commerce, setCommerce] = useState("both");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    (async () => {
      const data = await api<Audience>(path);
      const [companyRows, groupRows] = await Promise.all([
        Promise.all(
          data.company_ids.map((id) =>
            api(`/admin/b2b/companies/${id}`)
              .then((result) => result.company)
              .catch((reason) => {
                if (reason.status !== 404) throw reason;
                return { id, name: "Deleted company" };
              }),
          ),
        ),
        Promise.all(
          data.company_group_ids.map((id) =>
            api(`/admin/b2b/company-groups/${id}`)
              .then((result) => result.company_group)
              .catch((reason) => {
                if (reason.status !== 404) throw reason;
                return { id, name: "Deleted company group" };
              }),
          ),
        ),
      ]);
      if (current) {
        setCompanies(companyRows);
        setGroups(groupRows);
        setCommerce(
          data.commerce_types?.length === 1 ? data.commerce_types[0] : "both",
        );
      }
    })()
      .catch((reason) => {
        if (current) setError(reason.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [path, revision]);
  return (
    <Drawer
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>Company audience</Drawer.Title>
          <Drawer.Description>
            Apply company conditions using Medusa's native commercial rules.
          </Drawer.Description>
        </Drawer.Header>
        <Drawer.Body className="flex min-h-0 flex-col gap-y-6 overflow-y-auto">
          {error && (
            <ErrorState
              message={error}
              retry={() => setRevision((value) => value + 1)}
            />
          )}
          <Text size="small" className="text-ui-fg-subtle">
            Values within each selector are alternatives. Company and group
            conditions combine with each other and with existing native rules.
            Leave both empty to remove company restrictions.
          </Text>
          {loading ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <>
              <div className="flex flex-col gap-y-2">
                <Label>Purchase context</Label>
                <Select
                  value={commerce}
                  onValueChange={setCommerce}
                  disabled={busy}
                >
                  <Select.Trigger>
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Item value="both">
                      Personal and business purchases
                    </Select.Item>
                    <Select.Item value="b2c">
                      Personal purchases only
                    </Select.Item>
                    <Select.Item value="b2b">
                      Business purchases only
                    </Select.Item>
                  </Select.Content>
                </Select>
              </div>
              <ResourcePicker
                path="/admin/b2b/companies"
                collection="companies"
                label="Companies"
                selected={companies}
                onChange={setCompanies}
                multiple
                disabled={busy}
              />
              <ResourcePicker
                path="/admin/b2b/company-groups"
                collection="company_groups"
                label="Company groups"
                selected={groups}
                onChange={setGroups}
                multiple
                disabled={busy}
              />
            </>
          )}
          <Text size="small" className="text-ui-fg-subtle">
            Personal customer groups are excluded from B2B calculations. Use a
            separate commercial rule if an existing price list or promotion
            requires a personal customer group.
          </Text>
        </Drawer.Body>
        <Drawer.Footer>
          <Button
            size="small"
            variant="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            size="small"
            disabled={loading || !!error}
            isLoading={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await api(path, "POST", {
                  company_ids: companies.map((row) => row.id),
                  company_group_ids: groups.map((row) => row.id),
                  commerce_types:
                    commerce === "both" ? ["b2c", "b2b"] : [commerce],
                });
                toast.success("Company audience updated");
                onSaved();
              } catch (reason) {
                setError((reason as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Save audience
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  );
}
export function CommercialAudience({
  kind,
  id,
}: {
  kind: "price-lists" | "promotions";
  id: string;
}) {
  const path = `/admin/b2b/${kind}/${id}/audience`;
  const resource = useResource<Audience>(path);
  const [editing, setEditing] = useState(false);
  return (
    <Container className="flex flex-col gap-y-4">
      <div className="flex items-center justify-between gap-3">
        <Heading level="h2">Company audience</Heading>
        <Button
          size="small"
          variant="secondary"
          disabled={resource.loading || !!resource.error}
          onClick={() => setEditing(true)}
        >
          Edit
        </Button>
      </div>
      {resource.error ? (
        <ErrorState message={resource.error} retry={resource.refresh} />
      ) : resource.loading ? (
        <Skeleton className="h-8 w-full" />
      ) : (
        <Text size="small" className="text-ui-fg-subtle">
          {resource.data?.company_ids.length ||
          resource.data?.company_group_ids.length
            ? `${resource.data.company_ids.length} companies · ${resource.data.company_group_ids.length} company groups`
            : "No company restriction. Native conditions determine eligibility."}
        </Text>
      )}
      <Text size="small" className="text-ui-fg-subtle">
        {resource.data?.commerce_types?.length === 1
          ? resource.data.commerce_types[0] === "b2b"
            ? "Business purchases only"
            : "Personal purchases only"
          : "Personal and business purchases"}
      </Text>
      <Text size="small" className="text-ui-fg-subtle">
        B2B targeting shares the native pricing and promotion engines. Personal
        customer groups remain separate.
      </Text>
      {editing && (
        <AudienceEditor
          path={path}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            resource.refresh();
          }}
        />
      )}
    </Container>
  );
}
