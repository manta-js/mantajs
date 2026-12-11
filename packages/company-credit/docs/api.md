# HTTP API

Admin requests authenticate a Medusa merchant user. Account and movement routes
use the native `company_credit_account` read/create/update policies. Settings
use `store.read`/`store.update`. Scoped delegated contexts are refused. Store
calls use customer authentication, the usual publishable key, persisted
Company/cart attribution and a currently active Buyer.

| Method | Route | Request / result |
| --- | --- | --- |
| GET/POST | `/admin/company-credits/settings` | GET `{enabled}`; POST accepts exactly `{enabled:boolean}` |
| GET | `/admin/company-credits` | Optional company_id/currency_code/limit/offset; `{company_credit_accounts,count,limit,offset}` |
| POST | `/admin/company-credits` | `{company_id,currency_code,opening_balance?,metadata?}`; `{company_credit_account}` |
| GET | `/admin/company-credits/:id` | `{company_credit_account}` including balance and reserved |
| POST | `/admin/company-credits/:id` | Metadata update only; Company and currency identity stay immutable |
| GET | `/admin/company-credits/:id/transactions` | `{company_credit_transactions,count,limit,offset}` |
| POST | `/admin/company-credits/:id/transactions` | `{type:"credit"|"debit",amount,expected_balance,idempotency_key,description?}`; movements/balance/replayed |
| GET | `/store/b2b/companies/:company_id/credit` | `{enabled,history_available,company_credit_accounts}` with available and reserved |
| GET | `/store/b2b/companies/:company_id/credit/:account_id/transactions` | Paginated own Company movements, without internal receipts/hashes/administrator IDs |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/credit` | `{company_credit:null|{account_id,currency_code,available,applicable,applied,remaining_due,merchandise_base}}` |
| POST | Same cart `/credit` | `{amount?}`; positive explicit amount or maximum applicable; `{company_credit:{account_id,amount}}` |
| DELETE | Same cart `/credit` | Removes only own native lines; `{company_credit:{removed}}` |

Pagination defaults to 20 with a maximum of 100. Manual amounts are positive; direction
comes from type. expected_balance refuses a stale form. The same key and body
replay once; changed requests conflict. Read current state after a 409, rather
than silently sending a new financial intent.

GET cart credit is an estimate: `applicable` is the maximum currently available
for the cart, `applied` is its selected own line and `remaining_due` is the
quoted remainder at that maximum. Use the refreshed native Cart.total for the
actual payment amount after selection. `merchandise_base` is informative; the
Purchase Rules validator owns its effective minimum calculation.

Store history exposes id/type/positive amount/description/reference_id/
reference_type/created_at. Internal receipt state is not a public payment API.
