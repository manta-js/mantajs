# Company orders

[Sales Proposal](https://mantajs.com/docs/plugins/sales-proposals/) covers merchant offers, quote requests and cart assistance. [Approvals](https://mantajs.com/docs/plugins/approvals/) lets company admins set purchase rules. Both plugins and Stripe test support are preselected. Use `--composition core --no-stripe` for Core and Dashboard alone.

[English guide](index.md) · [Français](../fr/orders.md)

Find a completed purchase on both sides of the transaction.

## Find the order

1. Select the company that owned the cart. Open **Orders** and select the order number.
2. Compare the items, quantities, addresses, shipping and total. An address updated later in the company record does not change this order.
3. In the Dashboard, open the company’s orders. Match the number, company and total before taking any action.

## Who placed the order?

In the Northstar Sports example, Karim prepares the cart with two pairs of Skyline Runner at €60 each. Alice confirms the order. Manta records both actions. The subtotal is €120 before tax and shipping. The order appears in the company’s history and stays out of both buyers’ personal purchase histories.

## Check an uncertain result

If the confirmation page fails to load, reopen the company history before retrying. Ask the merchant to check the order and payment status in Medusa. Share the company, approximate time and amount. Wait for confirmation before submitting another payment.
