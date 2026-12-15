import { Navigate, useLocation } from "react-router-dom";

export function legacyRouteTarget(pathname: string, search: string, hash: string, from: string, to: string) {
  return `${to}${pathname.slice(from.length)}${search}${hash}`;
}

export function LegacyRoute({ from, to }: { from: string; to: string }) {
  const { pathname, search, hash } = useLocation();
  return <Navigate replace to={legacyRouteTarget(pathname, search, hash, from, to)} />;
}
