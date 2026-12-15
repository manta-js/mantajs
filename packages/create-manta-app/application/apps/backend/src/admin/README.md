# Admin Customizations

You can extend the Medusa Admin to add widgets and new pages. Your customizations interact with API routes to provide merchants with custom functionalities.

> Learn more about Admin Extensions in [this documentation](https://docs.medusajs.com/learn/fundamentals/admin).

## Order documents

The default `Documents` widget appears in `order.details.side`, after Activity.
It lists existing order documents of any admitted type, with their format, date,
generation state and download action. It refreshes automatically and uses the
order's existing Admin access boundary. An empty order only shows `No documents`.
The widget does not generate packing slips or require a fulfillment.

The previous table, including its fulfillment generation controls, remains in
`components/order-documents-table.tsx`. It is not injected by default. To opt in,
add a separate widget under `widgets/`:

```tsx
import { defineWidgetConfig } from "@medusajs/admin-sdk"
export { default } from "../components/order-documents-table"
export const config = defineWidgetConfig({
  id: "my-app:order-documents-table",
  zone: "order.details",
})
```

Use the native Admin layout controls to position an enabled widget. Remove the
compact widget's registration if the table replaces it rather than complements it.

## Example: Create a Widget

A widget is a React component that can be injected into an existing page in the admin dashboard.

For example, create the file `src/admin/widgets/product-widget.tsx` with the following content:

```tsx title="src/admin/widgets/product-widget.tsx"
import { defineWidgetConfig } from "@medusajs/admin-sdk"

// The widget
const ProductWidget = () => {
  return (
    <div>
      <h2>Product Widget</h2>
    </div>
  )
}

// The widget's configurations
export const config = defineWidgetConfig({
  zone: "product.details.after",
})

export default ProductWidget
```

This inserts a widget with the text “Product Widget” at the end of a product’s details page.
