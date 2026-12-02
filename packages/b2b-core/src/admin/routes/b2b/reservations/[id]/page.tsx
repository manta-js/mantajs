import { useState } from "react";
import {
  Button,
  Container,
  Heading,
  Input,
  Label,
  Select,
  Text,
  Textarea,
  toast,
  usePrompt,
} from "@medusajs/ui";
import {
  Link,
  useNavigate,
  useParams,
  type LoaderFunctionArgs,
  type UIMatch,
} from "react-router-dom";
import { EditDrawer } from "../../../../components/edit-drawer";
import { ErrorState } from "../../../../components/table";
import { api, date, type Row, useResource } from "../../../../lib/api";

type Reservation = {
  id: string;
  quantity: number;
  location_id: string;
  inventory_item_id: string;
  inventory_item?: { title?: string; sku?: string };
  description?: string;
  created_at: string;
  metadata?: Record<string, unknown>;
};
type ReservationData = { reservation: Reservation };

const reservationPath = (id: string) =>
  `/admin/b2b/reservations/${encodeURIComponent(id)}`;
const itemName = (item: Reservation) =>
  item.inventory_item?.title ||
  item.inventory_item?.sku ||
  item.inventory_item_id;

export const loader = ({ params }: LoaderFunctionArgs) =>
  api<ReservationData>(reservationPath(params.id ?? ""));
export const handle = {
  breadcrumb: ({ loaderData }: UIMatch<ReservationData>) =>
    loaderData ? itemName(loaderData.reservation) : "Reservation",
};

function LocationSelect({
  levels,
  fallback,
  value,
  onChange,
}: {
  levels: Row[];
  fallback: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const ids = [
    ...new Set([fallback, ...levels.map((level) => String(level.location_id))]),
  ];
  const query = new URLSearchParams({ limit: String(ids.length) });
  for (const id of ids) query.append("id[]", id);
  const locations = useResource<{ stock_locations: Row[] }>(
    `/admin/stock-locations?${query}`,
  );
  return (
    <>
      <Select
        value={value}
        onValueChange={onChange}
        disabled={locations.loading || !!locations.error}
      >
        <Select.Trigger id="reservation-location">
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {ids.map((id) => (
            <Select.Item key={id} value={id}>
              {locations.data?.stock_locations.find(
                (location) => location.id === id,
              )?.name ?? id}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
      {locations.error && (
        <ErrorState message={locations.error} retry={locations.refresh} />
      )}
    </>
  );
}

function ReservationEditor({
  reservation,
  onClose,
  onSaved,
}: {
  reservation: Reservation;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [locationId, setLocationId] = useState(reservation.location_id);
  const item = useResource<{ inventory_item: { location_levels: Row[] } }>(
    `/admin/inventory-items/${encodeURIComponent(reservation.inventory_item_id)}?fields=*location_levels`,
  );
  const levels = item.data?.inventory_item.location_levels ?? [];
  const currentLevel = levels.find((level) => level.location_id === locationId);
  return (
    <EditDrawer
      title="Edit reservation"
      onClose={onClose}
      onSave={async (data) => {
        await api(reservationPath(reservation.id), "POST", {
          description: String(data.get("description") ?? "").trim() || null,
          location_id: locationId,
          quantity: Number(data.get("quantity")),
        });
        onSaved();
      }}
    >
      <div>
        <Label htmlFor="reservation-location">Location</Label>
        {levels.length > 0 && (
          <LocationSelect
            levels={levels}
            fallback={reservation.location_id}
            value={locationId}
            onChange={setLocationId}
          />
        )}
        {item.error && <ErrorState message={item.error} retry={item.refresh} />}
        {currentLevel && (
          <Text size="small">
            {currentLevel.available_quantity} available at this location
          </Text>
        )}
      </div>
      <div>
        <Label htmlFor="reservation-quantity">Quantity</Label>
        <Input
          id="reservation-quantity"
          name="quantity"
          type="number"
          min="0.000001"
          step="any"
          required
          defaultValue={reservation.quantity}
        />
      </div>
      <div>
        <Label htmlFor="reservation-description">Description</Label>
        <Textarea
          id="reservation-description"
          name="description"
          defaultValue={reservation.description ?? ""}
        />
      </div>
    </EditDrawer>
  );
}

const ReservationDetail = () => {
  const { id = "" } = useParams();
  const resource = useResource<ReservationData>(reservationPath(id));
  const prompt = usePrompt();
  const navigate = useNavigate();
  const [editor, setEditor] = useState<"reservation" | "metadata" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const reservation = resource.data?.reservation;

  if (resource.error)
    return <ErrorState message={resource.error} retry={resource.refresh} />;
  if (!reservation) return <Text>Loading reservation…</Text>;

  function refresh() {
    resource.refresh();
    toast.success("Reservation updated");
  }

  return (
    <div className="flex flex-col gap-y-4">
      <Container className="flex flex-col gap-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Heading>{itemName(reservation)}</Heading>
          <div className="flex gap-2">
            <Button
              size="small"
              variant="secondary"
              onClick={() => setEditor("reservation")}
            >
              Edit reservation
            </Button>
            <Button
              size="small"
              variant="danger"
              disabled={deleting}
              onClick={async () => {
                if (
                  !(await prompt({
                    title: "Delete reservation?",
                    description: "The reserved stock will be released.",
                    confirmText: "Delete",
                  }))
                )
                  return;
                setDeleting(true);
                try {
                  await api(reservationPath(id), "DELETE");
                  navigate("/b2b/reservations", { replace: true });
                  toast.success("Reservation deleted");
                } catch (error) {
                  toast.error(
                    error instanceof Error ? error.message : String(error),
                  );
                  setDeleting(false);
                }
              }}
            >
              Delete reservation
            </Button>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-y-2">
          <dt>Inventory item</dt>
          <dd>
            <Link
              className="hover:underline"
              to={`/inventory/${reservation.inventory_item_id}`}
            >
              {itemName(reservation)}
            </Link>
          </dd>
          <dt>Quantity</dt>
          <dd>{reservation.quantity}</dd>
          <dt>Created</dt>
          <dd>{date(reservation.created_at)}</dd>
          <dt>Description</dt>
          <dd>{reservation.description || "—"}</dd>
        </dl>
      </Container>
      <Container className="flex flex-col gap-y-4">
        <div className="flex items-center justify-between gap-2">
          <Heading level="h2">Metadata</Heading>
          <Button
            size="small"
            variant="secondary"
            onClick={() => setEditor("metadata")}
          >
            Edit metadata
          </Button>
        </div>
        <pre className="overflow-auto text-sm">
          {JSON.stringify(reservation.metadata ?? {}, null, 2)}
        </pre>
      </Container>
      {editor === "reservation" && (
        <ReservationEditor
          reservation={reservation}
          onClose={() => setEditor(null)}
          onSaved={refresh}
        />
      )}
      {editor === "metadata" && (
        <EditDrawer
          title="Edit metadata"
          onClose={() => setEditor(null)}
          onSave={async (data) => {
            const metadata = JSON.parse(String(data.get("metadata")));
            if (
              !metadata ||
              Array.isArray(metadata) ||
              typeof metadata !== "object"
            )
              throw Error("Enter a JSON object.");
            await api(reservationPath(id), "POST", { metadata });
            refresh();
          }}
        >
          <Label htmlFor="reservation-metadata">Metadata JSON</Label>
          <Textarea
            id="reservation-metadata"
            name="metadata"
            defaultValue={JSON.stringify(reservation.metadata ?? {}, null, 2)}
          />
        </EditDrawer>
      )}
    </div>
  );
};

export default ReservationDetail;
