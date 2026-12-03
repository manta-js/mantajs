import { useMemo, useState } from "react"
import { HeartBroken } from "@medusajs/icons"
import type { FieldValues, Control } from "react-hook-form"
import { useTranslation } from "react-i18next"

import { AdminOrderLinePreview } from "@medusajs/types"
import { Button, Input, Popover, toast } from "@medusajs/ui"

import { Form } from "../../../../../components/common/form"

// Simpler type of `UseFormReturn` as it causes type check slowness
export type DismissedQuantityForm = {
  control: Control<FieldValues>
  getValues: (name: `items.${number}.dismissed_quantity`) => number | null | undefined
  setValue: (
    name: `items.${number}.dismissed_quantity`,
    value: number | null | undefined,
    options?: {
      shouldTouch?: boolean
      shouldDirty?: boolean
    }
  ) => void
}

type DismissedQuantityProps = {
  maxQuantity: number
  disabled: boolean
  onQuantityChange: (value: number | null) => void
  onEdit: () => void
  index: number
  item: AdminOrderLinePreview
  form: DismissedQuantityForm
}

function DismissedQuantity({
  form,
  item,
  index,
  maxQuantity,
  disabled,
  onQuantityChange,
  onEdit,
}: DismissedQuantityProps) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)

  // quantities only for this return
  const [dismissedQuantity] = useMemo(() => {
    const dismissedAction = item.actions?.find(
      (a) => a.action === "RECEIVE_DAMAGED_RETURN_ITEM"
    )

    return [dismissedAction?.details?.quantity as number]
  }, [item])

  const onDismissedQuantityChanged = (value: number | null) => {
    // TODO: if out of bounds prevent sending and notify user

    const action = item.actions?.find(
      (a) => a.action === "RECEIVE_DAMAGED_RETURN_ITEM"
    )

    if (typeof value === "number" && value < 0) {
      form.setValue(`items.${index}.dismissed_quantity`, dismissedQuantity, {
        shouldTouch: true,
        shouldDirty: true,
      })

      toast.error(t("orders.returns.receive.toast.errorNegativeValue"))

      return
    }

    if (
      typeof value === "number" &&
      value > maxQuantity
    ) {
      form.setValue(`items.${index}.dismissed_quantity`, dismissedQuantity, {
        shouldTouch: true,
        shouldDirty: true,
      })

      toast.error(t("orders.returns.receive.toast.errorLargeDamagedValue"))

      return
    }

    onQuantityChange(value)
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <Popover.Trigger asChild>
        <Button className="flex gap-2 px-2" variant="secondary" type="button" disabled={disabled}>
          <div>
            <HeartBroken />
          </div>
          {!!dismissedQuantity && <span>{dismissedQuantity}</span>}
        </Button>
      </Popover.Trigger>
      <Popover.Content align="center">
        <div className="flex flex-col p-2">
          <span className="txt-small mb-2 font-medium text-ui-fg-subtle">
            {t("orders.returns.receive.writeOffInputLabel")}
          </span>
          <Form.Field
            control={form.control}
            name={`items.${index}.dismissed_quantity`}
            render={({ field: { onChange, value, ...field } }) => {
              return (
                <Form.Item className="w-full">
                  <Form.Control>
                    <Input
                      min={0}
                      max={maxQuantity}
                      disabled={disabled}
                      type="number"
                      value={value}
                      className="bg-ui-bg-field-component text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      onChange={(e) => {
                        const value =
                          e.target.value === ""
                            ? null
                            : parseFloat(e.target.value)

                        onEdit()
                        onChange(value)
                      }}
                      {...field}
                      onBlur={() => {
                        field.onBlur()
                        onDismissedQuantityChanged(form.getValues(`items.${index}.dismissed_quantity`) ?? null)
                      }}
                    />
                  </Form.Control>
                </Form.Item>
              )
            }}
          />
        </div>
      </Popover.Content>
    </Popover>
  )
}

export default DismissedQuantity
