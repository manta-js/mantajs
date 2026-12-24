# Price lists and promotions

Set commercial conditions for individual companies or company groups.

Core 1.1.0-beta.8 · Medusa 2.25.2. Start with [the functional documentation](../../index.md); historical 1.0.5 archive receipts remain separate.

## Choose who the offer applies to

With Manta Dashboard, open **Price Lists** or **Promotions** in the B2B section. With the default native Admin, use Core’s registered **Price Lists** or **Promotions** menu entries (`/app/b2b/price-lists` and `/app/b2b/promotions` with the default `/app` Admin path). Then select **Create**. Set **Companies**, **Company groups**, or both. Complete the native Medusa steps and save. Core persists the selectors as pricing or promotion rules.

Open a B2B price list and read **Targeting** below the dates. Leave both Companies and Company groups empty to make the price list available to all companies. Product, currency and date conditions still apply. For a promotion, check **Who can use this code?** below Campaign. Product conditions appear separately. For more than five named companies, expand the list or search by name.

Product thumbnails now work with local sample catalog paths. Newly seeded stores use relative image paths.

## Send the same targeting through the API

Send the following optional field with the native create payload to `POST /admin/b2b/price-lists` or `POST /admin/b2b/promotions`. This fragment targets named Companies only. For groups, use `company_group_ids`, alone or with `company_ids`. When both are supplied, either a directly selected Company or a current member of any selected group is eligible (OR). Overlap does not apply the same promotion twice. All other native offer conditions still apply. The endpoint still requires the usual offer fields. Each selector accepts up to 100 existing IDs. Verify the result with `GET /admin/b2b/price-lists/:id/audience` or `GET /admin/b2b/promotions/:id/audience`.

```json
{
  "additional_data": {
    "b2b_audience": {
      "company_ids": [
        "bcomp_example"
      ]
    }
  }
}
```

## Campaigns and targeting

Open **Campaigns** under B2B **Promotions** in Manta Dashboard, or use Core’s registered **Campaigns** entry (`/app/b2b/campaigns`) in the native Admin. Create the budget and dates, then associate promotions from the same B2B space. Set Companies/Company groups on each promotion, in its form or **Company audience**. The campaign does not propagate targeting rules to its promotions. It retains its B2B context even when empty; budgets and consumption follow the native Medusa engine. Core provides these pages with or without the `@mantajs/dashboard` package.

## References

- [API](../../api.md)
- [Segmentation](../../segmentation.md)
