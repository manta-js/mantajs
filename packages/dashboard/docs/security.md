# Trust, authorization and refusals

Navigation visibility grants no permission. Native permission providers, resource guards, route-loader guards, module discovery and SSO feature checks retain the official Medusa 2.23.1 behavior. Manta commerce menus filter native resources through that permission provider. Company APIs keep their server-side scope checks. Browser permissions never replace server authorization.

Admin integration code is MIT in 2.23.1; the proprietary Enterprise backend modules remain separately licensed. This package does not include them, enable their feature flags, bypass their license validation or qualify an Enterprise deployment profile. The license scanner rejects restricted backend imports and copied source hashes, including in ejected trees and archives.

Do not package tokens or backend secrets into browser configuration. Keep host authentication, CORS and provider settings. Shared React Query providers prevent duplicate state but are not tenant authorization. See [API](api.md) and [operations](operations.md).
