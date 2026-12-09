/** Native mutateAsync still rejects after onError displayed its toast. Consume
 * only that reported rejection; unexpected callback failures keep surfacing. */
export function adaptReportedDraftMutationErrors(source: string) {
  for (const token of ['await convertDraftOrder(void 0, {', 'await mutateAsync({ metadata: parsedData }, {']) {
    if (source.split(token).length !== 2) throw new Error(`Native reported mutation changed: ${token}`);
    const begin = source.indexOf(token);
    const end = source.indexOf('\n\t\t});', begin);
    if (end < 0) throw new Error(`Native reported mutation closing changed: ${token}`);
    const call = source.slice(begin, end + '\n\t\t});'.length);
    const toast = '\t\t\t\ttoast.error(error.message);';
    if (call.split(toast).length !== 2 || !call.includes('onError: (error) => {'))
      throw new Error(`Native reported mutation error callback changed: ${token}`);
    const handled = call.replace(toast, `${toast}\n\t\t\t\tmutationErrorReported = true;`)
      .replace(/\}\);$/, '}).catch((error) => { if (!mutationErrorReported) throw error; });');
    source = source.slice(0, begin) + 'let mutationErrorReported = false;\n\t\t' + handled + source.slice(end + '\n\t\t});'.length);
  }
  return source;
}
