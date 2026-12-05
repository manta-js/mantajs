import Medusa from "@medusajs/js-sdk";
declare const __BACKEND_URL__: string | undefined;
declare const __AUTH_TYPE__: "session" | "jwt" | undefined;
declare const __JWT_TOKEN_STORAGE_KEY__: string | undefined;

export function createAdminSdk() {
  return new Medusa({
    baseUrl: typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__ : "/",
    auth: {
      type: typeof __AUTH_TYPE__ === "string" ? __AUTH_TYPE__ : "session",
      jwtTokenStorageKey:
        typeof __JWT_TOKEN_STORAGE_KEY__ === "string"
          ? __JWT_TOKEN_STORAGE_KEY__
          : undefined,
    },
  });
}

/** Transfer errors include recovery state; preserve that body instead of SDK's error projection. */
export async function fetchAdminResponse(path: string, init: RequestInit = {}) {
  const base = typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__ : "/";
  const authType =
    typeof __AUTH_TYPE__ === "string" ? __AUTH_TYPE__ : "session";
  const headers = new Headers(init.headers);
  if (authType === "jwt") {
    const token = await createAdminSdk().client.getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }
  return fetch(
    base === "/" || !base
      ? path
      : `${base.replace(/\/$/, "")}/${path.replace(/^\//, "")}`,
    {
      ...init,
      headers: Object.fromEntries(headers.entries()),
      credentials: authType === "session" ? "include" : "omit",
    },
  );
}
