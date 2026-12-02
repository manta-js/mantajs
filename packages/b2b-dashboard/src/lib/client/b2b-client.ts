import { Admin, Client, FetchArgs, FetchInput } from "@medusajs/js-sdk"

import { toB2BRequestPath } from "../commerce-space/space"
import { sdk } from "./client"

const toB2BInput = (input: FetchInput): FetchInput =>
  typeof input === "string" ? toB2BRequestPath(input) : input

/**
 * The SDK client of the B2B space. It shares the session, headers and
 * configuration of the dashboard client and sends the segmented resources
 * to their /admin/b2b routes. Other requests keep their native path.
 */
const b2bClient: Client = Object.create(sdk.client, {
  fetch: {
    value: <T>(input: FetchInput, init?: FetchArgs) =>
      sdk.client.fetch<T>(toB2BInput(input), init),
  },
  fetchStream: {
    value: (input: FetchInput, init?: FetchArgs) =>
      sdk.client.fetchStream(toB2BInput(input), init),
  },
})

export type DashboardSdk = Pick<typeof sdk, "client" | "admin" | "auth" | "store">

export const b2bSdk: DashboardSdk = {
  client: b2bClient,
  admin: new Admin(b2bClient),
  auth: sdk.auth,
  store: sdk.store,
}
