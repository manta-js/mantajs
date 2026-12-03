import assert from "node:assert/strict";
import test from "node:test";
import { isRecordedHttpConsoleError } from "./integration/qa-error-classification.mjs";
const url = "http://127.0.0.1:10193/admin/b2b/promotions/promo_synthetic?fields=id";
const consoleRow = { message: "Failed to load resource: the server responded with a status of 404 (Not Found)", location: { url } };
test("HTTP console deduplication requires the same recorded URL and numeric status", () => {
  assert.ok(isRecordedHttpConsoleError(consoleRow, [{ url, status: 404 }]));
  assert.equal(isRecordedHttpConsoleError(consoleRow, []), false);
  assert.equal(isRecordedHttpConsoleError(consoleRow, [{ url: `${url}&other=1`, status: 404 }]), false);
  assert.equal(isRecordedHttpConsoleError(consoleRow, [{ url, status: 400 }]), false);
});
test("orphan resource console errors stay blocking", () => {
  assert.equal(isRecordedHttpConsoleError({ ...consoleRow, location: {} }, [{ url, status: 404 }]), false);
  assert.equal(isRecordedHttpConsoleError({ message: consoleRow.message }, [{ url, status: 404 }]), false);
  assert.equal(isRecordedHttpConsoleError({ ...consoleRow, message: "Failed to load resource: the server responded with a status of 4040" }, [{ url, status: 404 }]), false);
});
test("HTTP correlation never classifies JavaScript exceptions, aborts, or CDN DNS failures", () => {
  for (const message of ["TypeError: Cannot read properties of undefined", "Failed to fetch", "Failed to load resource: net::ERR_FAILED", "Failed to load resource: net::ERR_NAME_NOT_RESOLVED"])
    assert.equal(isRecordedHttpConsoleError({ ...consoleRow, message }, [{ url, status: 404 }]), false);
});
