import { lazy, Suspense } from "react";
const Account = lazy(async () => ({ default: (await import("./screens.js")).customerCells.AccountCell }));
const Name = lazy(async () => ({ default: (await import("./screens.js")).customerCells.NameCell }));
const FirstSeen = lazy(async () => ({ default: (await import("./screens.js")).customerCells.FirstSeenCell }));

/** Exact native Customer cells shared by Company membership tables. */
export function CustomerAccountCell({ hasAccount }: { hasAccount?: boolean | null }) {
  if (typeof hasAccount !== "boolean") return <span>—</span>;
  return <Suspense fallback={<span>—</span>}><Account hasAccount={hasAccount} /></Suspense>;
}
export function CustomerNameCell(props: { firstName?: string | null; lastName?: string | null }) {
  return <Suspense fallback={<span>—</span>}><Name {...props} /></Suspense>;
}
export function CustomerFirstSeenCell(props: { createdAt?: string | Date | null }) {
  return <Suspense fallback={<span>—</span>}><FirstSeen {...props} /></Suspense>;
}
