import { Button, Container, Heading, RadioGroup, Text, toast } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { Skeleton } from "../../../components/common/skeleton"
import {
  useCommerceSettings,
  useUpdateCommerceSettings,
} from "../../../hooks/api/b2b"
import { CommerceMode } from "../../../lib/commerce-space/space"

/**
 * The commerce mode of the store, kept by the Manta Core plugin on the server:
 * B2B only closes native personal commerce; mixed also permits personal shopping.
 * Company authorization remains enforced by Core. The menus follow the mode.
 */
export const CommerceSettings = () => {
  const { t } = useTranslation()

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading>{t("b2b.settings.domain")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t("b2b.settings.description")}
        </Text>
      </div>
      <CommerceModeForm />
    </Container>
  )
}

const CommerceModeForm = () => {
  const { t } = useTranslation()
  const { commerce, isPending, isError, error } = useCommerceSettings()
  const { mutateAsync, isPending: isSaving } = useUpdateCommerceSettings()
  const [mode, setMode] = useState<CommerceMode | undefined>(commerce?.mode)

  useEffect(() => {
    setMode(commerce?.mode)
  }, [commerce?.mode])

  if (isPending) {
    return (
      <div className="flex flex-col gap-y-3 px-6 py-4">
        <Skeleton className="h-[72px] w-full" />
        <Skeleton className="h-[72px] w-full" />
      </div>
    )
  }

  if (isError) {
    if (error.status === 403 || error.status === 404) {
      return (
        <Text size="small" className="px-6 py-4 text-ui-fg-subtle">
          {error.status === 403
            ? t("b2b.settings.forbidden")
            : t("b2b.settings.unavailable")}
        </Text>
      )
    }
    throw error
  }

  const handleSave = async () => {
    if (!mode) {
      return
    }
    await mutateAsync(
      { mode },
      {
        onSuccess: () => {
          toast.success(t("b2b.settings.saved"))
        },
        onError: (e) => {
          toast.error(e.message)
        },
      }
    )
  }

  return (
    <>
      <div className="px-6 py-4">
        <RadioGroup
          value={mode}
          onValueChange={(value) => setMode(value as CommerceMode)}
          className="grid grid-cols-1 gap-3 md:grid-cols-2"
        >
          <RadioGroup.ChoiceBox
            value="b2b_only"
            label={t("b2b.settings.b2bOnly.label")}
            description={t("b2b.settings.b2bOnly.description")}
          />
          <RadioGroup.ChoiceBox
            value="mixed"
            label={t("b2b.settings.mixed.label")}
            description={t("b2b.settings.mixed.description")}
          />
        </RadioGroup>
      </div>
      <div className="flex justify-end px-6 py-4">
        <Button
          size="small"
          onClick={handleSave}
          isLoading={isSaving}
          disabled={!mode || mode === commerce?.mode}
        >
          {t("actions.save")}
        </Button>
      </div>
    </>
  )
}
