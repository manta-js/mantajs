import { Avatar, Text } from "@medusajs/ui";
import { Link } from "react-router-dom";

/** Matches the native Order CustomerInfo.ID typography, avatar and hover state. */
export const IdentityLink = ({ name, to }: { name: string; to?: string }) => {
  const content = <div className="flex items-center gap-x-2 overflow-hidden">
    <Avatar size="2xsmall" fallback={name.charAt(0).toUpperCase()} />
    <Text size="small" leading="compact" className="truncate text-ui-fg-subtle transition-fg hover:text-ui-fg-base">{name}</Text>
  </div>;
  return to ? <Link to={to} className="rounded-[4px] outline-hidden transition-shadow focus:shadow-borders-focus">{content}</Link> : content;
};
