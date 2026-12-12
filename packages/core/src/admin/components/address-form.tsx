import { coreLabel } from "../i18n/core-labels";
import { CountrySelect } from "@medusajs/dashboard/components";
import { getFormattedCountry } from "@medusajs/dashboard/lib";
import { Input, Label, Text } from "@medusajs/ui";
export type AddressValues = {
  label: string;
  first_name: string;
  last_name: string;
  company: string;
  address_1: string;
  address_2: string;
  postal_code: string;
  city: string;
  province: string;
  country_code: string;
  phone: string;
};
export const blankAddress = (company = "", label = ""): AddressValues => ({
  label,
  company,
  first_name: "",
  last_name: "",
  address_1: "",
  address_2: "",
  postal_code: "",
  city: "",
  province: "",
  country_code: "",
  phone: "",
});
export function addressError(value: AddressValues) {
  return !value.address_1.trim() ||
    !value.city.trim() ||
    !value.postal_code.trim() ||
    !value.country_code
    ? coreLabel("Enter the address, city, postal code and country.")
    : "";
}
export function AddressForm({
  value,
  onChange,
  prefix = "address",
  showLabel = true,
}: {
  value: AddressValues;
  onChange: (value: AddressValues) => void;
  prefix?: string;
  showLabel?: boolean;
}) {
  const input = (
    key: keyof AddressValues,
    label: string,
    optional = false,
    full = false,
  ) => (
    <div
      className={`flex flex-col gap-y-2 ${full ? "md:col-span-2" : ""}`}
      key={key}
    >
      <Label htmlFor={`${prefix}-${key}`}>
        {coreLabel(label)}
        {optional && <span className="text-ui-fg-muted ml-1">{coreLabel("(optional)")}</span>}
      </Label>
      <Input
        id={`${prefix}-${key}`}
        value={value[key] || ""}
        onChange={(event) => onChange({ ...value, [key]: event.target.value })}
        autoComplete="off"
      />
    </div>
  );
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {showLabel && input("label", coreLabel("Address name"), true, true)}
      {input("first_name", coreLabel("First name"), true)}
      {input("last_name", coreLabel("Last name"), true)}
      {input("company", "Company", true, true)}
      {input("address_1", "Address", false, true)}
      {input("address_2", coreLabel("Apartment, suite, etc."), true, true)}
      {input("postal_code", coreLabel("Postal code"))}
      {input("city", "City")}
      <div className="flex flex-col gap-y-2">
        <Label htmlFor={`${prefix}-country_code`}>{coreLabel("Country")}</Label>
        <CountrySelect
          id={`${prefix}-country_code`}
          value={value.country_code || ""}
          onChange={(country_code) =>
            onChange({ ...value, country_code: country_code || "" })
          }
        />
      </div>
      {input("province", coreLabel("Province / state"), true)}
      {input("phone", "Phone", true, true)}
    </div>
  );
}
export function AddressSummary({
  address,
}: {
  address: Partial<AddressValues> | null;
}) {
  const name = [address?.first_name, address?.last_name].map(value => value?.trim()).filter(Boolean).join(" ");
  return address ? (
    <div className="flex flex-col gap-y-1">
      {(name || address.company) && <Text size="small" weight="plus">{name || address.company}</Text>}
      {name && address.company && <Text size="small">{address.company}</Text>}
      <Text size="small">{address.address_1}</Text>
      {address.address_2 && <Text size="small">{address.address_2}</Text>}
      <Text size="small">
        {[address.postal_code, address.city].filter(Boolean).join(" ")}
      </Text>
      {address.province && <Text size="small">{address.province}</Text>}
      <Text size="small">{getFormattedCountry(address.country_code) || address.country_code?.toUpperCase()}</Text>
      {address.phone && <Text size="small">{address.phone}</Text>}
    </div>
  ) : (
    <Text size="small" className="text-ui-fg-subtle">{coreLabel("No billing address. Add the company’s billing details.")}</Text>
  );
}
