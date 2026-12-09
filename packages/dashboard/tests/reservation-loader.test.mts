// The reservation detail loader reads the space of the URL it loads: B2C
// natively under the unscoped key, Company through the B2B SDK under its
// scoped key.

import assert from "node:assert/strict"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import { record, callable } from "./helpers.mts"
interface Reservation { reservation: { id: string } }
interface ReservationQuery { queryKey: readonly unknown[]; queryFn: () => Promise<Reservation> }
interface LoaderState { sdk: { admin: { reservation: { retrieve(id: string): Promise<Reservation> } } }; b2bSdk: LoaderState["sdk"]; ensureQueryData(query: ReservationQuery): Promise<Reservation> }
declare global { var __reservationLoaderTest: LoaderState }
import { build } from "esbuild"

import { scopeQueryKey } from "../src/lib/commerce-space/space.ts"

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")

const calls: { native: string[]; b2b: string[]; ensured: ReservationQuery[] } = { native: [], b2b: [], ensured: [] }
globalThis.__reservationLoaderTest = {
  sdk: {
    admin: {
      reservation: {
        retrieve: async (id: string) => {
          calls.native.push(id)
          return { reservation: { id: "native" } }
        },
      },
    },
  },
  b2bSdk: {
    admin: {
      reservation: {
        retrieve: async (id: string) => {
          calls.b2b.push(id)
          return { reservation: { id: "company" } }
        },
      },
    },
  },
  ensureQueryData: (query: ReservationQuery) => {
    calls.ensured.push(query)
    return query.queryFn()
  },
}

// The loader and the commerce space provider are bundled as written; only
// the SDKs, the query client, the query keys and the router are stubbed.
const STUBS: Record<string, string> = {
  "lib/client": `const t = globalThis.__reservationLoaderTest
export const sdk = t.sdk
export const b2bSdk = t.b2bSdk`,
  "lib/query-client": `export const queryClient = {
  ensureQueryData: (query) => globalThis.__reservationLoaderTest.ensureQueryData(query),
}`,
  "hooks/api/reservations": `export const reservationItemsQueryKeys = {
  detail: (id) => ["reservation_items", "detail", id],
}`,
  "react-router-dom": "export {}",
}

const { outputFiles } = await build({
  entryPoints: [
    path.join(root, "src/routes/reservations/reservation-detail/loader.ts"),
  ],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  logLevel: "silent",
  define: { __BASE__: '"/"', "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "reservation-loader-stubs",
      setup(b) {
        b.onResolve(
          { filter: /(^react-router-dom$|\/(lib\/client|lib\/query-client|hooks\/api\/reservations)$)/ },
          (args) => ({
            path: Object.keys(STUBS).find(
              (key) => args.path === key || args.path.endsWith(`/${key}`)
            ),
            namespace: "stub",
          })
        )
        b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
          contents: STUBS[args.path],
          loader: "js",
        }))
      },
    },
  ],
})

const loaded: unknown = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
)

const loader = record(loaded).reservationItemLoader
callable(loader)
const reservationItemLoader = loader as (args: { params: { id: string }; request: Request }) => Promise<Reservation>
const KEY = ["reservation_items", "detail", "resitem_1"]

const load = (url: string) => {
  calls.native.length = 0
  calls.b2b.length = 0
  calls.ensured.length = 0
  return reservationItemLoader({
    params: { id: "resitem_1" },
    request: new Request(url),
  })
}

test("a B2C reservation loads natively under the unscoped key", async () => {
  assert.deepEqual(await load("http://localhost/reservations/resitem_1"), {
    reservation: { id: "native" },
  })
  assert.deepEqual(calls.native, ["resitem_1"])
  assert.deepEqual(calls.b2b, [])
  assert.deepEqual(calls.ensured[0].queryKey, KEY)
})

test("a Company reservation loads through the B2B space under its scoped key", async () => {
  assert.deepEqual(await load("http://localhost/b2b/reservations/resitem_1"), {
    reservation: { id: "company" },
  })
  assert.deepEqual(calls.b2b, ["resitem_1"])
  assert.deepEqual(calls.native, [])
  assert.deepEqual(calls.ensured[0].queryKey, scopeQueryKey("b2b", KEY))
  assert.notDeepEqual(calls.ensured[0].queryKey, KEY)
})
