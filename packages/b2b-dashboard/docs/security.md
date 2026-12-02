# Trust, authorization and refusals

Navigation visibility grants no permission. All native and company API requests must be authorized by the server. `permissions` on upstream menu definitions is accepted and ignored; no Enterprise permission hooks, guards, policies or roles are exported. An RBAC backend is unsupported and the application refuses to continue. Admin SSO is not available; use email/password.

Do not package tokens or backend secrets into browser configuration. Use host CORS/auth configuration and preserve plugin server checks. One React Query provider avoids split caches but is not tenant authorization: Core APIs scope company operations. The fork keeps upstream notices and scans excluded Enterprise sources/symbols/hashes on trees, archives and ejected copies. Never restore excluded code to make an integration compile.

See [API](api.md) for entry points and [operations](operations.md) for recovery.
