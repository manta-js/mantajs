import { ResourceSelect } from "../../../../components/resource-select";
import { useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import {
  Badge,
  Button,
  Container,
  Heading,
  Label,
  Select,
  Table,
  Text,
} from "@medusajs/ui";
import { api, personName, type Row, useResource } from "../../../../lib/api";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../../../components/states";

const RepresentativeDetail = () => {
  const { user_id } = useParams();
  const base = `/admin/b2b/sales-representatives/${encodeURIComponent(user_id || "")}`;
  const [offset, setOffset] = useState(0);
  const context = useResource("/admin/b2b/sales-representative-context");
  const canRead =
    context.data &&
    context.data.profile?.active !== false &&
    (!context.data.restricted || context.data.user_id === user_id);
  const resource = useResource(
    canRead ? `${base}?limit=20&offset=${offset}` : null,
  );
  const [mode, setMode] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const restricted = Boolean(context.data?.restricted);
  async function mutate(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      await api(path, method, body);
      resource.refresh();
      context.refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (context.loading) return <LoadingState />;
  if (context.data?.profile?.active === false)
    return (
      <ErrorState
        message="Your sales profile is inactive. Contact an Admin to restore access."
        retry={context.refresh}
      />
    );
  if (context.data?.restricted && context.data.user_id !== user_id)
    return (
      <Navigate
        to={`/b2b/sales-representatives/${context.data.user_id}`}
        replace
      />
    );
  if (resource.error || context.error)
    return (
      <ErrorState
        message={resource.error || context.error}
        retry={() => {
          resource.refresh();
          context.refresh();
        }}
      />
    );
  if (resource.loading || !resource.data) return <LoadingState />;
  const profile = resource.data?.sales_representative;
  if (!profile)
    return <ErrorState message="This representative is not available." />;
  const rows: Row[] = resource.data?.companies || [];
  const assignedGroups: Row[] = resource.data?.groups || [];
  return (
    <div className="flex flex-col gap-4">
      <Link
        className="text-ui-fg-interactive text-sm hover:underline"
        to="/b2b/sales-representatives"
      >
        Back to representatives
      </Link>
      {error && <ErrorState message={error} />}
      <Container>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Heading>{personName(profile.user || profile)}</Heading>
            <Text className="text-ui-fg-subtle" size="small">
              {profile.user?.email}
            </Text>
          </div>
          <div className="flex gap-2">
            <Badge color={profile.mode === "restricted" ? "orange" : "blue"}>
              {profile.mode === "restricted" ? "Restricted" : "Open"}
            </Badge>
            <Badge color={profile.active ? "green" : "grey"}>
              {profile.active ? "Active" : "Inactive"}
            </Badge>
          </div>
        </div>
        {!restricted && (
          <div className="mt-4 flex flex-wrap items-end gap-4">
            <div className="flex flex-col gap-2">
              <Label>Access mode</Label>
              <Select value={mode || profile.mode} onValueChange={setMode}>
                <Select.Trigger aria-label="Access mode" className="w-56">
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="open">Open</Select.Item>
                  <Select.Item value="restricted">Restricted</Select.Item>
                </Select.Content>
              </Select>
            </div>
            <Button
              size="small"
              variant="secondary"
              disabled={!mode || busy}
              isLoading={busy}
              onClick={() =>
                mutate(base, "POST", { mode, active: profile.active })
              }
            >
              Save access mode
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                mutate(base, "POST", {
                  active: !profile.active,
                  mode: profile.mode,
                })
              }
            >
              {profile.active
                ? "Deactivate representative"
                : "Activate representative"}
            </Button>
          </div>
        )}
      </Container>
      <Container className="p-0">
        <div className="px-6 py-4">
          <Heading level="h2">Current portfolio</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Companies assigned directly or through groups. Removing one origin
            keeps access through the other origins.
          </Text>
        </div>
        {rows.length ? (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Company</Table.HeaderCell>
                <Table.HeaderCell>Assignment origins</Table.HeaderCell>
                {!restricted && <Table.HeaderCell />}
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {rows.map((company: Row) => (
                <Table.Row key={company.id}>
                  <Table.Cell>
                    <Link
                      className="text-ui-fg-interactive hover:underline"
                      to={`/b2b/companies/${company.id}`}
                    >
                      {company.name}
                    </Link>
                  </Table.Cell>
                  <Table.Cell>
                    {(company.origins || []).map(
                      (origin: Row, index: number) => (
                        <Badge
                          key={
                            origin.id ||
                            `${origin.type}:${origin.group_id || index}`
                          }
                          color="grey"
                          className="mr-2"
                        >
                          {origin.type === "direct"
                            ? "Direct"
                            : `Via ${origin.name || origin.group_name || origin.group_id}`}
                        </Badge>
                      ),
                    )}
                  </Table.Cell>
                  {!restricted && (
                    <Table.Cell>
                      {(company.origins || []).some(
                        (origin: Row) => origin.type === "direct",
                      ) && (
                        <Button
                          size="small"
                          variant="transparent"
                          disabled={busy}
                          onClick={() =>
                            mutate(
                              `/admin/b2b/companies/${company.id}/sales-representatives/${user_id}`,
                              "DELETE",
                            )
                          }
                        >
                          Remove direct assignment
                        </Button>
                      )}
                    </Table.Cell>
                  )}
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        ) : (
          <EmptyState
            title="No companies in this portfolio"
            description="Add a company or a company group. Group membership is resolved automatically."
          />
        )}
        <div className="flex items-center justify-between gap-3 px-6 py-3">
          <Text size="small" className="text-ui-fg-subtle">
            {resource.data?.count || 0} companies in the effective portfolio
          </Text>
          <div className="flex gap-2">
            <Button
              size="small"
              variant="secondary"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - 20))}
            >
              Previous companies
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={offset + 20 >= (resource.data?.count || 0)}
              onClick={() => setOffset(offset + 20)}
            >
              Next companies
            </Button>
          </div>
        </div>
        {!restricted && (
          <div className="flex flex-wrap items-center gap-3 px-6 py-4">
            <ResourceSelect
              path="/admin/b2b/companies?portfolio=all"
              collection="companies"
              label="Company"
              value={companyId}
              onChange={setCompanyId}
            />
            <Button
              size="small"
              variant="secondary"
              disabled={!companyId || busy}
              onClick={() =>
                mutate(
                  `/admin/b2b/companies/${companyId}/sales-representatives`,
                  "POST",
                  { user_id },
                )
              }
            >
              Assign company
            </Button>
          </div>
        )}
      </Container>
      <Container className="p-0">
        <div className="px-6 py-4">
          <Heading level="h2">Company groups</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Adding or removing group members immediately changes the effective
            portfolio without copying assignments.
          </Text>
        </div>
        {assignedGroups.length ? (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Group</Table.HeaderCell>
                {!restricted && <Table.HeaderCell />}
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {assignedGroups.map((group: Row) => (
                <Table.Row key={group.id}>
                  <Table.Cell>
                    <Link
                      className="text-ui-fg-interactive hover:underline"
                      to={`/b2b/company-groups/${group.id}`}
                    >
                      {group.name}
                    </Link>
                  </Table.Cell>
                  {!restricted && (
                    <Table.Cell>
                      <Button
                        size="small"
                        variant="transparent"
                        disabled={busy}
                        onClick={() =>
                          mutate(
                            `/admin/b2b/company-groups/${group.id}/sales-representatives/${user_id}`,
                            "DELETE",
                          )
                        }
                      >
                        Remove group assignment
                      </Button>
                    </Table.Cell>
                  )}
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        ) : (
          <EmptyState
            title="No assigned groups"
            description="Directly assigned companies remain in the portfolio independently of groups."
          />
        )}
        {!restricted && (
          <div className="flex flex-wrap items-center gap-3 px-6 py-4">
            <ResourceSelect
              path="/admin/b2b/company-groups"
              collection="company_groups"
              label="Company group"
              value={groupId}
              onChange={setGroupId}
            />
            <Button
              size="small"
              variant="secondary"
              disabled={!groupId || busy}
              onClick={() =>
                mutate(
                  `/admin/b2b/company-groups/${groupId}/sales-representatives`,
                  "POST",
                  { user_id },
                )
              }
            >
              Assign group
            </Button>
          </div>
        )}
      </Container>
    </div>
  );
};
export default RepresentativeDetail;
export const handle = { breadcrumb: () => "Representative portfolio" };
