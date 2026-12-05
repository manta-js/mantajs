import { Button, Container, Heading, Skeleton, Text } from "@medusajs/ui";
import { Link, useParams } from "react-router-dom";
import { CommercialSnapshot } from "./snapshot";
import { useResource } from "../lib/api";
import { PrepareCartDraft } from "./cart-transfer";
export function CartDetail() {
  const { id } = useParams();
  const result = useResource(`/admin/b2b/carts/${id}`);
  if (result.error)
    return (
      <Container>
        <Text role="alert">{result.error}</Text>
        <Button onClick={result.refresh}>Retry</Button>
      </Container>
    );
  const cart = result.data?.cart;
  if (!cart) return <Skeleton className="h-40 w-full" />;
  return (
    <div className="flex flex-col gap-4">
      <Container>
        <div className="flex items-center justify-between">
          <Heading>Cart {cart.id}</Heading>
          <PrepareCartDraft
            companyId={cart.company_id || result.data?.company_id}
            cartId={cart.id}
          />
          <Button size="small" variant="secondary" asChild>
            <Link to="/b2b/carts">Back to carts</Link>
          </Button>
        </div>
        <Text className="mt-2">{cart.email || "No contact email"}</Text>
        <Text size="small" className="text-ui-fg-subtle">
          A customer cart is separate from a shared sales proposal or quote
          request.
        </Text>
      </Container>
      <CommercialSnapshot snapshot={cart} />
    </div>
  );
}
