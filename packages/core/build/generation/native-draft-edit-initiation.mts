import { createHash } from 'node:crypto'

// The native hook must initiate one edit per mounted draft view, not reopen an
// edit when confirmation invalidates the preview before the drawer unmounts.
// Keep the original source snapshot intact; fail closed if its hook changes.
export function adaptNativeDraftEditInitiation(source: string) {
  const oldStart = source.indexOf('let IS_REQUEST_RUNNING = false;')
  const start = oldStart >= 0 ? oldStart : source.indexOf('var IS_REQUEST_RUNNING = false;')
  const end = source.indexOf('function convertNumber', start)
  if (start < 0 || end < start || !new Set(['355264316d6da072528959a7d33a47eae60084855b8329cc673bf2671b1a707a', 'ca3b49d9c2626206fa64053fe6042df45d6f019cb6b7e8b51d99042753f3485d']).has(createHash('sha256').update(source.slice(start, end)).digest('hex')))
    throw new Error('Native draft edit initiation changed; review the lifetime adapter')
  const hook = `const useInitiateOrderEdit = ({
  preview
}) => {
  const initiatedDraft = useRef(null);
  const spacePath = useSpacePath();
  const navigate = useNavigate();
  const { mutateAsync } = useDraftOrderBeginEdit(preview?.id);
  useEffect(() => {
    async function run() {
      if (!preview?.id || initiatedDraft.current === preview.id) return;
      initiatedDraft.current = preview.id;
      if (preview.order_change) return;
      await mutateAsync(void 0, {
        onError: (e) => {
          toast.error(e.message);
          navigate(spacePath(\`/draft-orders/\${preview.id}\`), { replace: true });
        }
      });
    }
    run();
  }, [preview, navigate, mutateAsync]);
};
`
  return source.slice(0, start) + hook + source.slice(end)
}
