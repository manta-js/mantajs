# Approvals in Medusa Admin

The merchant reviews approval requests across Companies and configures Employee monthly autonomy. Company Buyers make approval decisions from their own Company account. The merchant cannot approve or reject a request on their behalf.

Open **Approvals** for the request directory. Each page contains up to 20 requests. Filter by Company, Buyer or status; opening a row shows the request details, its saved product snapshot and its recorded activity. Company and Buyer names are plain text. An approval snapshot records the request at submission time; current checkout still validates prices, inventory and the approved cart.

Open **Settings → Approvals** to configure monthly autonomy. Choose a Company, an active Employee, a currency, and an exact decimal limit in major currency units. For example, `500.25` EUR means 500 euros and 25 cents. `0` grants no autonomous order placement. Historical policies remain visible after a Buyer becomes Admin or inactive; they cannot be edited in that state. Company Admins have unlimited autonomy; an Employee policy does not limit an Admin. Currency budgets remain separate, and changing a limit does not reset committed monthly spending.

Read access requires the native `b2b_company:read` permission. Saving autonomy settings requires `b2b_company:update`. Company and Buyer pickers also respect native resource access. Failed requests stay visible with a retry action; form values remain available after a failed save.

This candidate Admin uses native Medusa table, drawer, form, currency and permission components. Component browser tests use controlled HTTP fixtures. They do not prove a connected checkout, email delivery or a storefront approval decision. See the candidate qualification receipt for exact runtime and backend versions.
