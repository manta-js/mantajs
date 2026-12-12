/** Expose the genuine native presentation without replacing its Order data hook. */
export function adaptNativeCartActivity(source: string) {
  for (const name of ["OrderActivityItem", "OrderActivityCollapsible"]) {
    const marker = `const ${name} = (`;
    if (source.split(marker).length !== 2) throw Error(`Native activity component changed: ${name}`);
    source = source.replace(marker, `export ${marker}`);
  }
  return source;
}
