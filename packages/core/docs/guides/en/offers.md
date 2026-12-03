# Price lists and promotions

Set commercial conditions for individual companies or company groups.

@mantajs/core 1.0.3 · Medusa 2.23.1

## Choose who the offer applies to

In the B2B section, open **Price Lists** or **Promotions**, then select **Create**. Set **Companies**, **Company groups**, or both. When both are set, the Company must match both criteria. Complete the native Medusa steps and save. Core persists the selectors as pricing or promotion rules.

## Send the same targeting through the API

Send the following optional field with the native create payload to `POST /admin/b2b/price-lists` or `POST /admin/b2b/promotions`. This fragment targets named Companies only. For groups, use `company_group_ids`, alone or with `company_ids`. When both are supplied, the Company must match both criteria. The endpoint still requires the usual offer fields. Each selector accepts up to 100 existing IDs. Verify the result with `GET /admin/b2b/price-lists/:id/audience` or `GET /admin/b2b/promotions/:id/audience`.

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

In **Campaigns**, create the budget and dates, then associate promotions from the same B2B space. Set Companies/Company groups on each promotion, in its form or **Company audience**. The campaign does not propagate targeting rules to its promotions. It retains its B2B context even when empty; budgets and consumption follow the native Medusa engine. Core provides these pages with or without the `@mantajs/dashboard` package.

## References

- [API](../../api.md)
- [Segmentation](../../segmentation.md)
