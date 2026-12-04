/** Deduplicate only a browser HTTP console row backed by a recorded response.
 * Response qualification remains separate and can still fail the run. */
export function isRecordedHttpConsoleError(error, httpErrors) {
  const match = /^Failed to load resource: the server responded with a status of (\d{3})\b/.exec(error.message ?? "");
  const url = error.location?.url;
  return !!match && typeof url === "string" && url.length > 0 &&
    httpErrors.some((response) => response.url === url && response.status === Number(match[1]));
}
