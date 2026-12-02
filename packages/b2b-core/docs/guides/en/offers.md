# Price lists and promotions

Set commercial conditions for individual companies or company groups.

@mantajs/core 1.0.1 · Medusa 2.23.1

## Choose who the offer applies to

In B2B Price Lists or B2B Promotions, choose Create. Use Companies for named accounts and Company groups for a group. Finish the native Medusa steps and save. The Core persists the selectors as pricing or promotion rules.

![Company and Company Group targeting in the native price-list form](../../images/prices.png)

## Send the same targeting through the API

Send the following optional field with the native create payload to POST /admin/b2b/price-lists or POST /admin/b2b/promotions. This is a payload fragment. The endpoint still requires the usual offer fields. Each selector accepts up to 100 existing IDs. GET the offer’s /audience subroute to verify the result.

```json
{
  "additional_data": {
    "b2b_audience": {
      "company_ids": [
        "bcomp_example"
      ],
      "company_group_ids": [
        "bgroup_example"
      ]
    }
  }
}
```

![Create Promotion with company and company group selections](../../images/promotions.png)

## Target a promotion

In B2B Promotions, select the native promotion type, then choose Companies and Company groups in Details. Complete the remaining native steps. The screenshot shows the targeting selection before the promotion is saved.

![Company and Company Group targeting in native Promotion Details](../../images/promotions.png)

## References

- [api](../../api.md)
- [segmentation](../../segmentation.md)


Screenshots on this page show the earlier Medusa2.23.0 edition with synthetic data. They illustrate the journey and do not qualify the current archive.
