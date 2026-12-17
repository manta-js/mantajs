/** Older starter catalogues saved the seed server's loopback address.
 * Only the bundled Manta product photos belong to the same-origin static path. */
export function catalogImage(src: string): string {
  return src.replace(
    /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?=\/static\/manta\/[a-z0-9_-]+\.webp(?:[?#]|$))/i,
    ""
  )
}
