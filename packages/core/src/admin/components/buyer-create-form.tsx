import { useState } from "react";
import { Input, Label, Text } from "@medusajs/ui";

/** Native customer identity fields, created together with Company membership. */
export function BuyerCreateForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (data: {
    email: string;
    first_name: string;
    last_name: string;
    phone: string;
  }) => Promise<unknown>;
}) {
  const [value, setValue] = useState({
    email: "",
    first_name: "",
    last_name: "",
    phone: "",
  });
  const [error, setError] = useState("");
  return (
    <form
      id="buyer-create"
      className="flex flex-col gap-y-6"
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        try {
          await onSubmit({ ...value, email: value.email.trim() });
        } catch (reason) {
          setError((reason as Error).message);
        }
      }}
    >
      <Text size="small" className="text-ui-fg-subtle">
        Create a customer and authorize purchases for this company.
      </Text>
      {error && (
        <Text role="alert" size="small" className="text-ui-fg-error">
          {error}
        </Text>
      )}
      {(
        [
          ["email", "Email", "email"],
          ["first_name", "First name", "text"],
          ["last_name", "Last name", "text"],
          ["phone", "Phone", "tel"],
        ] as const
      ).map(([field, label, type]) => (
        <div key={field} className="flex flex-col gap-y-2">
          <Label htmlFor={`buyer-${field}`}>
            {label}
            {field !== "email" && (
              <span className="text-ui-fg-muted"> (Optional)</span>
            )}
          </Label>
          <Input
            id={`buyer-${field}`}
            type={type}
            required={field === "email"}
            value={value[field]}
            disabled={busy}
            onChange={(event) =>
              setValue((current) => ({
                ...current,
                [field]: event.target.value,
              }))
            }
          />
        </div>
      ))}
    </form>
  );
}
