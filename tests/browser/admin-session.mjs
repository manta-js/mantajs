import assert from "node:assert/strict";

// These demonstrations use native session authentication. A route transition alone
// can happen before the failed actor lookup redirects the browser back to login.
export async function signInAdmin(page, credentials) {
  await page.getByPlaceholder("Email", { exact: true }).fill(credentials.email);
  await page
    .getByPlaceholder("Password", { exact: true })
    .fill(credentials.password);
  const origin = new URL(page.url()).origin;
  const authenticated = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.origin === origin &&
      url.pathname === "/admin/users/me" &&
      response.status() === 200
    );
  });
  await page.getByRole("button", { name: "Continue with Email" }).click();
  await authenticated;
  await page.reload();
  const status = await page.evaluate(async () => {
    const response = await fetch("/admin/users/me", {
      credentials: "include",
      cache: "no-store",
    });
    return response.status;
  });
  assert.equal(
    status,
    200,
    "The native Admin session must survive login and a full reload",
  );
}
