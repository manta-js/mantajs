import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowRight } from "@medusajs/icons"
import {
  AdminOrder,
  AdminOrderLineItem,
  AdminOrderPreview,
  AdminReturn,
} from "@medusajs/types"
import { Alert, Button, Input, Switch, Text, toast } from "@medusajs/ui"
import { useEffect, useMemo, useRef, useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as zod from "zod"

import { Form } from "../../../../../components/common/form"
import { Thumbnail } from "../../../../../components/common/thumbnail"
import { RouteDrawer, useRouteModal } from "../../../../../components/modals"
import { KeyboundForm } from "../../../../../components/utilities/keybound-form"
import { useStockLocation } from "../../../../../hooks/api"
import { useOrderPreview } from "../../../../../hooks/api/orders"
import {
  useAddReceiveItems,
  useAddDismissItems,
  useUpdateDismissItem,
  useRemoveDismissItem,
  useCancelReceiveReturn,
  useConfirmReturnReceive,
  useRemoveReceiveItems,
  useUpdateReceiveItem,
} from "../../../../../hooks/api/returns"
import { useOrderPermissions } from "../../../../../hooks/use-resource-permissions"
import { getStylizedAmount } from "../../../../../lib/money-amount-helpers"
import { ReceiveReturnSchema } from "./constants"
import DismissedQuantity, { DismissedQuantityForm } from "./dismissed-quantity"
import { useSpacePath } from "../../../../../providers/commerce-space-provider"

type OrderAllocateItemsFormProps = {
  order: AdminOrder
  preview: AdminOrderPreview
  orderReturn: AdminReturn
}

export function OrderReceiveReturnForm({
  order,
  preview,
  orderReturn,
}: OrderAllocateItemsFormProps) {
  const spacePath = useSpacePath()
  const { t } = useTranslation()
  const { handleSuccess } = useRouteModal()
  const { canUpdate: canConfirm } = useOrderPermissions()
  const { refetch: refetchPreview } = useOrderPreview(order.id)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const submitting = useRef(false)
  const cancellation = useRef<Promise<unknown> | null>(null)
  const completed = useRef(false)
  const editedFields = useRef(new Set<string>())
  const [pendingWrites, setPendingWrites] = useState(0)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { mutateAsync: addDismissedItems } = useAddDismissItems(orderReturn.id, order.id)
  const { mutateAsync: updateDismissedItems } = useUpdateDismissItem(orderReturn.id, order.id)
  const { mutateAsync: removeDismissedItems } = useRemoveDismissItem(orderReturn.id, order.id)

  /**
   * Items on the preview order that are part of the return we are receiving currently.
   */
  const previewItems = useMemo(() => {
    const idsMap: Record<string, boolean> = {}

    orderReturn.items.forEach((i) => (idsMap[i.item_id] = true))

    return preview.items.filter((i) => idsMap[i.id])
  }, [preview.items, orderReturn])

  const { mutateAsync: confirmReturnReceive } = useConfirmReturnReceive(
    orderReturn.id,
    order.id
  )

  const { mutateAsync: cancelReceiveReturn } = useCancelReceiveReturn(
    orderReturn.id,
    order.id
  )

  const { mutateAsync: addReceiveItems } = useAddReceiveItems(
    orderReturn.id,
    order.id
  )
  const { mutateAsync: updateReceiveItem } = useUpdateReceiveItem(
    orderReturn.id,
    order.id
  )
  const { mutateAsync: removeReceiveItem } = useRemoveReceiveItems(
    orderReturn.id,
    order.id
  )

  const { stock_location } = useStockLocation(
    orderReturn.location_id ?? "",
    undefined,
    {
      enabled: !!orderReturn.location_id,
    }
  )

  const itemsMap = useMemo(() => {
    const ret: Record<string, AdminOrderLineItem> = {}
    order.items.forEach((i) => (ret[i.id] = i))
    return ret
  }, [order.items])

  const form = useForm<zod.infer<typeof ReceiveReturnSchema>>({
    defaultValues: {
      items: previewItems
        ?.sort((i1, i2) => i1.id.localeCompare(i2.id))
        .map((i) => ({
          item_id: i.id,
          quantity: Number(i.actions?.find(action => action.action === "RECEIVE_RETURN_ITEM")?.details?.quantity || 0),
          dismissed_quantity: Number(i.actions?.find(action => action.action === "RECEIVE_DAMAGED_RETURN_ITEM")?.details?.quantity || 0),
        })),
      send_notification: false,
    },
    resolver: zodResolver(ReceiveReturnSchema),
  })

  useEffect(() => {
    previewItems
      ?.sort((i1, i2) => i1.id.localeCompare(i2.id))
      .forEach((item, index) => {
        const receivedAction = item.actions?.find(
          (a) => a.action === "RECEIVE_RETURN_ITEM"
        )
        const dismissedAction = item.actions?.find(
          (a) => a.action === "RECEIVE_DAMAGED_RETURN_ITEM"
        )

        // A query refresh must not overwrite a value the merchant is typing,
        // including a focused value later submitted with Enter without blur.
        for (const [field, quantity] of [
          ["quantity", receivedAction?.details?.quantity],
          ["dismissed_quantity", dismissedAction?.details?.quantity],
        ] as const) {
          const name = `items.${index}.${field}` as const
          if (!editedFields.current.has(name)) {
            form.setValue(name, Number(quantity || 0))
          }
        }
      })
  }, [previewItems])

  /**
   * HANDLERS
   */

  function enqueue(operation: () => Promise<void>) {
    setPendingWrites(count => count + 1)
    const result = queue.current.catch(() => undefined).then(operation)
    queue.current = result
    void result.then(
      () => setPendingWrites(count => count - 1),
      () => setPendingWrites(count => count - 1)
    )
    return result
  }

  function requestedQuantity(itemId: string) {
    const item = orderReturn.items.find(item => item.item_id === itemId)
    return Math.max(0, Number(item?.quantity || 0) - Number(item?.received_quantity || 0))
  }

  function notifyError(error: unknown) {
    toast.error(t("general.error"), {
      description: error instanceof Error ? error.message : t("errorBoundary.defaultTitle"),
    })
  }

  async function persistQuantity(itemId: string, value: number, damaged: boolean) {
    // Query invalidation is not awaited by the native mutation hooks. Resolve
    // the actual current action IDs before choosing add/update/remove.
    const current = await refetchPreview()
    if (current.error) throw current.error
    const item = current.data?.order.items.find(item => item.id === itemId)
    if (!item) throw new Error(t("errorBoundary.defaultTitle"))
    const kind = damaged ? "RECEIVE_DAMAGED_RETURN_ITEM" : "RECEIVE_RETURN_ITEM"
    const action = item.actions?.find(action => action.action === kind)
    if (Number(action?.details?.quantity || 0) === value) return
    if (action) {
      if (value === 0) await (damaged ? removeDismissedItems(action.id) : removeReceiveItem(action.id))
      else await (damaged ? updateDismissedItems({ actionId: action.id, quantity: value }) : updateReceiveItem({ actionId: action.id, quantity: value }))
    } else if (value > 0) {
      await (damaged ? addDismissedItems({ items: [{ id: itemId, quantity: value }] }) : addReceiveItems({ items: [{ id: itemId, quantity: value }] }))
    }
    const refreshed = await refetchPreview()
    if (refreshed.error) throw refreshed.error
  }

  function validateQuantities(itemId: string, received: number, damaged: number) {
    if (!Number.isFinite(received) || !Number.isFinite(damaged) || received < 0 || damaged < 0 || received + damaged > requestedQuantity(itemId)) {
      throw new Error(t("orders.returns.receive.toast.errorLargeValue"))
    }
  }

  const handleSubmit = form.handleSubmit(async data => {
    if (submitting.current) return
    submitting.current = true
    setIsSubmitting(true)
    try {
      // Validation captures the current form values, even if Enter did not
      // blur the focused input. Queue them after any older autosave writes.
      await enqueue(async () => {
        for (const item of data.items) {
          const received = Number(item.quantity || 0)
          const damaged = Number(item.dismissed_quantity || 0)
          validateQuantities(item.item_id, received, damaged)
          // Remove reductions first so a valid received/damaged redistribution
          // cannot transiently exceed the requested ReturnItem quantity.
          const current = await refetchPreview()
          if (current.error) throw current.error
          const actions = current.data?.order.items.find(row => row.id === item.item_id)?.actions || []
          const oldReceived = Number(actions.find(action => action.action === "RECEIVE_RETURN_ITEM")?.details?.quantity || 0)
          const oldDamaged = Number(actions.find(action => action.action === "RECEIVE_DAMAGED_RETURN_ITEM")?.details?.quantity || 0)
          if (received < oldReceived) await persistQuantity(item.item_id, received, false)
          if (damaged < oldDamaged) await persistQuantity(item.item_id, damaged, true)
          await persistQuantity(item.item_id, received, false)
          await persistQuantity(item.item_id, damaged, true)
        }
        await confirmReturnReceive({ no_notification: !data.send_notification })
        completed.current = true
      })
      handleSuccess(spacePath(`/orders/${order.id}`))
      toast.success(t("general.success"), { description: t("orders.returns.receive.toast.success") })
    } catch (error) {
      notifyError(error)
    } finally {
      submitting.current = false
      setIsSubmitting(false)
    }
  })

  const handleQuantityChange = (itemId: string, value: number | null, index: number, damaged = false) => {
    // Submit owns its validated snapshot; disabling its focused input may blur
    // it. Never append that blur (or a late close blur) after confirm/cancel.
    if (submitting.current || cancellation.current) return
    const received = Number(damaged ? form.getValues(`items.${index}.quantity`) || 0 : value || 0)
    const dismissed = Number(damaged ? value || 0 : form.getValues(`items.${index}.dismissed_quantity`) || 0)
    try {
      validateQuantities(itemId, received, dismissed)
    } catch (error) {
      const kind = damaged ? "RECEIVE_DAMAGED_RETURN_ITEM" : "RECEIVE_RETURN_ITEM"
      const action = previewItems.find(item => item.id === itemId)?.actions?.find(action => action.action === kind)
      form.setValue(`items.${index}.${damaged ? "dismissed_quantity" : "quantity"}`, Number(action?.details?.quantity || 0), { shouldDirty: true })
      notifyError(error)
      return
    }
    void enqueue(() => persistQuantity(itemId, Number(value || 0), damaged)).catch(notifyError)
  }

  const closeOperations = useRef({ cancelReceiveReturn, notifyError })
  closeOperations.current = { cancelReceiveReturn, notifyError }

  useEffect(() => {
    const openedPath = window.location.pathname
    return () => {
      // Native onClose fires before its discard prompt is decided. Cancel only
      // after accepted navigation actually unmounts this form. Same-path effect
      // replay (StrictMode) and reload preserve the pending receive for resume.
      if (window.location.pathname === openedPath || completed.current) return
      if (!cancellation.current) {
        cancellation.current = queue.current.catch(() => undefined).then(() => {
          if (!completed.current) return closeOperations.current.cancelReceiveReturn()
        })
      }
      void cancellation.current.catch(closeOperations.current.notifyError)
    }
  }, [order.id, orderReturn.id])

  return (
    <RouteDrawer.Form form={form}>
      <KeyboundForm
        onSubmit={handleSubmit}
        className="flex size-full flex-col overflow-hidden"
      >
        <RouteDrawer.Body className="flex size-full flex-col overflow-auto">
          <div className="flex justify-between">
            <div>
              {stock_location && (
                <div className="flex items-center gap-2">
                  <ArrowRight className="text-ui-fg-subtle" />{" "}
                  <span className="txt-small font-medium text-ui-fg-base">
                    {stock_location.name}
                  </span>
                </div>
              )}
            </div>
            <span className="txt-small text-right text-ui-fg-muted">
              {t("orders.returns.receive.itemsLabel")}
            </span>
          </div>
          {previewItems.map((item, ind) => {
            const originalItem = itemsMap[item.id]

            return (
              <div
                key={item.id}
                className="mt-2 rounded-xl bg-ui-bg-subtle shadow-elevation-card-rest"
              >
                <div className="flex flex-col items-center gap-x-2 gap-y-2 p-3 text-sm md:flex-row">
                  <div className="flex flex-1 items-center gap-x-3">
                    <Text size="small" className="text-ui-fg-subtle">
                      {item.quantity}x
                    </Text>

                    <Thumbnail src={item.thumbnail} />
                    <div className="flex flex-col">
                      <div>
                        <Text className="txt-small" as="span" weight="plus">
                          {item.title}{" "}
                        </Text>
                        {originalItem.variant_sku && (
                          <span>({originalItem.variant_sku})</span>
                        )}
                      </div>
                      <Text as="div" className="txt-small text-ui-fg-subtle">
                        {originalItem.product_title}
                      </Text>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-row items-center gap-2">
                    <DismissedQuantity
                      form={form as unknown as DismissedQuantityForm}
                      item={item}
                      index={ind}
                      maxQuantity={Math.max(0, requestedQuantity(item.id) - Number(form.watch(`items.${ind}.quantity`) || 0))}
                      disabled={isSubmitting}
                      onQuantityChange={value => handleQuantityChange(item.id, value, ind, true)}
                      onEdit={() => editedFields.current.add(`items.${ind}.dismissed_quantity`)}
                    />
                    <Form.Field
                      control={form.control}
                      name={`items.${ind}.quantity`}
                      render={({ field: { onChange, value, ...field } }) => {
                        return (
                          <Form.Item className="w-full">
                            <Form.Control>
                              <Input
                                min={0}
                                max={Math.max(0, requestedQuantity(item.id) - Number(form.watch(`items.${ind}.dismissed_quantity`) || 0))}
                                disabled={isSubmitting}
                                type="number"
                                value={value ?? 0}
                                className="bg-ui-bg-field-component text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                onChange={(e) => {
                                  const value =
                                    e.target.value === ""
                                      ? null
                                      : parseFloat(e.target.value)

                                  editedFields.current.add(`items.${ind}.quantity`)
                                  onChange(value)
                                }}
                                {...field}
                                onBlur={() => {
                                  field.onBlur()
                                  handleQuantityChange(
                                    item.id,
                                    form.getValues(`items.${ind}.quantity`) ?? null,
                                    ind
                                  )
                                }}
                              />
                            </Form.Control>
                          </Form.Item>
                        )
                      }}
                    />
                  </div>
                </div>
              </div>
            )
          })}

          {/* TOTALS*/}

          <div className="my-6 border-b border-t border-dashed py-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="txt-small text-ui-fg-subtle">
                {t("fields.total")}
              </span>
              <span className="txt-small text-ui-fg-subtle">
                {getStylizedAmount(preview.total, order.currency_code)}
              </span>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-dotted pt-4">
              <span className="txt-small font-medium">
                {t("orders.returns.outstandingAmount")}
              </span>
              <span className="txt-small font-medium">
                {getStylizedAmount(
                  preview.summary.pending_difference || 0,
                  order.currency_code
                )}
              </span>
            </div>
          </div>

          <Alert className="rounded-xl" variant="warning">
            {t("orders.returns.receive.inventoryWarning")}
          </Alert>

          <div className="my-2 rounded-xl bg-ui-bg-subtle p-3 shadow-elevation-card-rest">
            <Form.Field
              control={form.control}
              name="send_notification"
              render={({ field: { onChange, value, ...field } }) => {
                return (
                  <Form.Item>
                    <div className="flex items-center gap-3">
                      <Form.Control>
                        <Switch
                          dir="ltr"
                          className="mt-1 self-start rtl:rotate-180"
                          checked={!!value}
                          onCheckedChange={onChange}
                          {...field}
                        />
                      </Form.Control>
                      <div className="flex flex-col">
                        <Form.Label>
                          {t("orders.returns.sendNotification")}
                        </Form.Label>
                        <Form.Hint className="mt-1!">
                          {t("orders.returns.receive.sendNotificationHint")}
                        </Form.Hint>
                      </div>
                    </div>
                    <Form.ErrorMessage />
                  </Form.Item>
                )
              }}
            />
          </div>
        </RouteDrawer.Body>
        <RouteDrawer.Footer className="overflow-hidden">
          <div className="flex items-center gap-x-2">
            <RouteDrawer.Close asChild>
              <Button size="small" variant="secondary" disabled={isSubmitting}>
                {t("actions.cancel")}
              </Button>
            </RouteDrawer.Close>
            {/* Blur may enqueue a write between pointer-down and click. Keep Save
                clickable; its submit already waits for that queue before confirm. */}
            {canConfirm && (
              <Button size="small" type="submit" isLoading={isSubmitting} disabled={isSubmitting} aria-busy={pendingWrites > 0 || isSubmitting}>
                {t("actions.save")}
              </Button>
            )}
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  )
}
