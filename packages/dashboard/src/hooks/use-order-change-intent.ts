import { useEffect, useRef, useState } from "react"

type ChangeType = "return_request" | "claim" | "exchange" | "edit"
type Preview = {
  id: string
  order_change?: {
    change_type?: string | null
    return_id?: string | null
    claim_id?: string | null
    exchange_id?: string | null
  } | null
}
type Outcome =
  | { kind: "ready"; id?: string }
  | { kind: "conflict" }
  | { kind: "error"; error: unknown }
type Attempt = { result: Promise<Outcome>; notified: boolean }

/** A creator route owns one intent per order/flow until that route unmounts. */
export function useOrderChangeIntent({
  orderId,
  preview,
  previewReady,
  changeType,
  create,
  onActiveChange,
  onError,
}: {
  orderId?: string
  preview?: Preview | null
  previewReady: boolean
  changeType: ChangeType
  create: () => Promise<string | void>
  onActiveChange: () => void | Promise<void>
  onError: (error: unknown) => void | Promise<void>
}) {
  const key = orderId ? `${changeType}:${orderId}` : undefined
  const attempts = useRef(new Map<string, Attempt>())
  const [active, setActive] = useState<{ key: string; id?: string }>()
  const callbacks = useRef({ key, create, onActiveChange, onError })
  callbacks.current = { key, create, onActiveChange, onError }

  useEffect(() => {
    if (!key || !previewReady || !preview || preview.id !== orderId) return
    let live = true
    let attempt = attempts.current.get(key)
    if (!attempt) {
      let result: Promise<Outcome>
      const change = preview.order_change
      if (change) {
        const id = changeType === "return_request" ? change.return_id
          : changeType === "claim" ? change.claim_id : change.exchange_id
        result = Promise.resolve<Outcome>(
          change.change_type === changeType && (changeType === "edit" || id)
            ? { kind: "ready", id: id || undefined }
            : { kind: "conflict" }
        )
      } else {
        // Capture this order's request before a later render changes callbacks.
        const createIntent = callbacks.current.create
        try {
          result = createIntent().then<Outcome, Outcome>(
            id => ({ kind: "ready", id: typeof id === "string" ? id : undefined }),
            error => ({ kind: "error", error })
          )
        } catch (error) {
          result = Promise.resolve({ kind: "error", error })
        }
      }
      attempt = { result, notified: false }
      attempts.current.set(key, attempt)
    }
    const intent = attempt
    // StrictMode replays subscribe to the same attempt. Closing/confirming may
    // clear the preview before unmount; that never starts another request.
    void intent.result.then(outcome => {
      if (!live || callbacks.current.key !== key) return
      if (outcome.kind === "ready") {
        setActive(previous => previous?.key === key && previous.id === outcome.id
          ? previous : { key, id: outcome.id })
      } else if (!intent.notified) {
        intent.notified = true
        return outcome.kind === "conflict"
          ? callbacks.current.onActiveChange()
          : callbacks.current.onError(outcome.error)
      }
    }).catch(() => {
      // A closing notification/navigation failure must not retry a persisted
      // creation or leave an unhandled asynchronous rejection behind it.
    })
    return () => { live = false }
  }, [key, orderId, preview, previewReady, changeType])

  return active && active.key === key ? active.id : undefined
}
