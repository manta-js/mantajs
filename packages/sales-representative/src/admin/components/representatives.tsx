import { ResourceSelect } from "./resource-select";
import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Select,
  Table,
  Text,
} from "@medusajs/ui";
import { api, personName, type Row, useResource } from "../lib/api";
import { EmptyState, ErrorState, LoadingState } from "./states";

export function Representatives() {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const context = useResource("/admin/b2b/sales-representative-context");
  const resource = useResource(
    context.data && !context.data.restricted
      ? `/admin/b2b/sales-representatives?limit=20&offset=${offset}&q=${encodeURIComponent(search)}`
      : null,
  );
  const settings = useResource(
    context.data && !context.data.restricted
      ? "/admin/b2b/sales-representative-settings"
      : null,
  );
  const [adding, setAdding] = useState(false);
  const [userId, setUserId] = useState("");
  const [mode, setMode] = useState("open");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rule, setRule] = useState("");
  const restricted = Boolean(context.data?.restricted);
  async function save() {
    setBusy(true);
    setError("");
    try {
      await api("/admin/b2b/sales-representatives", "POST", {
        user_id: userId,
        mode,
        active: true,
      });
      setAdding(false);
      setUserId("");
      resource.refresh();
      context.refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function saveRule() {
    setBusy(true);
    setError("");
    try {
      await api("/admin/b2b/sales-representative-settings", "POST", {
        assignment_mode: rule,
      });
      settings.refresh();
      setRule("");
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
  if (context.data?.restricted)
    return (
      <Navigate
        to={`/b2b/sales-representatives/${context.data.user_id}`}
        replace
      />
    );
  if (context.error || resource.error)
    return (
      <ErrorState
        message={context.error || resource.error}
        retry={() => {
          context.refresh();
          resource.refresh();
        }}
      />
    );
  const rows = resource.data?.sales_representatives || [];
  return (
    <div className="flex flex-col gap-4">
      {error && <ErrorState message={error} />}
      <Container className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <Heading>Sales representatives</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Manage company portfolios and commercial access.
            </Text>
          </div>
          {!restricted && (
            <Button
              variant="secondary"
              size="small"
              onClick={() => setAdding(!adding)}
            >
              {adding ? "Cancel" : "Add representative"}
            </Button>
          )}
        </div>
        {adding && (
          <div className="flex flex-col gap-4 border-y px-6 py-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label>User</Label>
                <ResourceSelect
                  path="/admin/users"
                  collection="users"
                  label="User"
                  value={userId}
                  onChange={setUserId}
                  user
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Access mode</Label>
                <Select value={mode} onValueChange={setMode}>
                  <Select.Trigger aria-label="Access mode">
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Item value="open">Open</Select.Item>
                    <Select.Item value="restricted">Restricted</Select.Item>
                  </Select.Content>
                </Select>
              </div>
            </div>
            <Text size="small" className="text-ui-fg-subtle">
              Open keeps normal Admin access with a personal portfolio filter.
              Restricted limits access to the assigned B2B companies.
            </Text>
            <Button
              className="self-end"
              size="small"
              disabled={!userId || busy}
              isLoading={busy}
              onClick={save}
            >
              Save representative
            </Button>
          </div>
        )}
        <div className="px-6 py-3">
          <Input
            aria-label="Search representatives"
            placeholder="Search representatives"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setOffset(0);
            }}
          />
        </div>
        {resource.loading ? (
          <LoadingState />
        ) : rows.length ? (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Representative</Table.HeaderCell>
                <Table.HeaderCell>Mode</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
                <Table.HeaderCell>Portfolio</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {rows.map((row: Row) => (
                <Table.Row key={row.id || row.user_id}>
                  <Table.Cell>
                    <Link
                      className="text-ui-fg-interactive hover:underline"
                      to={`/b2b/sales-representatives/${row.user_id}`}
                    >
                      {personName(row.user || row)}
                    </Link>
                    <Text size="small" className="text-ui-fg-subtle">
                      {row.user?.email}
                    </Text>
                  </Table.Cell>
                  <Table.Cell>
                    <Badge
                      color={row.mode === "restricted" ? "orange" : "blue"}
                    >
                      {row.mode === "restricted" ? "Restricted" : "Open"}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell>{row.active ? "Active" : "Inactive"}</Table.Cell>
                  <Table.Cell>
                    {row.company_count ?? "—"} companies ·{" "}
                    {row.group_count ?? "—"} groups
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        ) : (
          <EmptyState
            title={
              search ? "No matching representatives" : "No representatives yet"
            }
            description={
              search
                ? "Try a different name."
                : "Add an Admin user to start assigning a company portfolio."
            }
          />
        )}
        <div className="flex items-center justify-between gap-3 px-6 py-3">
          <Text size="small" className="text-ui-fg-subtle">
            {resource.data?.count || 0} representatives
          </Text>
          <div className="flex gap-2">
            <Button
              size="small"
              variant="secondary"
              disabled={offset === 0 || resource.loading}
              onClick={() => setOffset(Math.max(0, offset - 20))}
            >
              Previous representatives
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={
                resource.loading || offset + 20 >= (resource.data?.count || 0)
              }
              onClick={() => setOffset(offset + 20)}
            >
              Next representatives
            </Button>
          </div>
        </div>
      </Container>
      {!restricted && (
        <Container>
          <Heading level="h2">Assignment rules</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            The single representative rule includes direct assignments and group
            memberships. Conflicting changes are rejected without removing
            existing assignments.
          </Text>
          {settings.error ? (
            <ErrorState message={settings.error} retry={settings.refresh} />
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <Select
                value={rule || settings.data?.assignment_mode || "multiple"}
                onValueChange={setRule}
              >
                <Select.Trigger aria-label="Assignment rule" className="w-72">
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="multiple">
                    Multiple representatives per company
                  </Select.Item>
                  <Select.Item value="single">
                    One representative per company
                  </Select.Item>
                </Select.Content>
              </Select>
              <Button
                size="small"
                variant="secondary"
                disabled={!rule || busy}
                isLoading={busy}
                onClick={saveRule}
              >
                Save assignment rule
              </Button>
            </div>
          )}
        </Container>
      )}
    </div>
  );
}
