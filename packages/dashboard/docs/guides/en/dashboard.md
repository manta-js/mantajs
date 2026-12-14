> Candidate1.0.6: use the [local candidate installation](../../installation.md). Version1.0.4 installation examples below are historical and do not assert availability or acceptance of1.0.6.

# Dashboard overview

Set up the optional Admin shell and choose the right menu for your store.

@mantajs/dashboard 1.0.4 · Medusa 2.23.1

## What it changes

The Dashboard arranges the navigation around shared catalog pages, B2C and B2B. Core continues to provide the company pages, forms, API and validation. The default Medusa Admin can also open the Core’s B2B pages.

## B2B and B2C together

Open Settings → B2B → Commerce type and choose **B2C and B2B**. The menu shows the shared catalog and dedicated commerce sections. See separate order lists and the B2B company, buyer and group entries.

Screenshots on this page show the earlier Medusa 2.23.0 edition with synthetic data. They illustrate the journey and do not qualify the current archive.

![Persisted mixed B2C and B2B commerce setting](../../images/mixed.png)

## B2B only

Choose **B2B only** if the team uses the Admin for company commerce. The shared catalog remains in the menu, and the personal commerce section is removed from navigation. Server permissions still apply.

![Persisted B2B-only commerce setting](../../images/b2b.png)

## References

- [dashboard](../../index.md)
