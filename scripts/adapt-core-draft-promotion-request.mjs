/** Keep draft promotion edits on the Company draft validation routes. */
export function adaptCoreDraftPromotionRequest(source) {
  const nativeCall = "const { mutateAsync: requestOrderEdit } = useOrderEditRequest(preview.id);"
  if (source.split(nativeCall).length !== 2) {
    throw new Error("Native draft promotion request changed; review its draft hook")
  }
  return source.replace(nativeCall, "const { mutateAsync: requestOrderEdit } = useDraftOrderRequestEdit(preview.id);")
}
