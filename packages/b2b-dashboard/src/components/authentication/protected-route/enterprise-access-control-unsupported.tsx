import { ExclamationCircle } from "@medusajs/icons"
import { Button, Heading, Text } from "@medusajs/ui"
import { useLogout } from "../../../hooks/api/auth"
import { queryClient } from "../../../lib/query-client"

/**
 * Shown when the Medusa server has the role-based access control module
 * installed. That module and its admin screens are Medusa Enterprise
 * materials; this community dashboard neither ships nor imitates them.
 */
export const EnterpriseAccessControlUnsupported = () => {
  const { mutateAsync: logout, isPending } = useLogout()

  const handleLogout = async () => {
    await logout(undefined, {
      onSuccess: () => {
        queryClient.clear()
        window.location.assign("/login")
      },
    })
  }

  return (
    <div className="flex min-h-dvh w-dvw items-center justify-center bg-ui-bg-subtle">
      <div className="m-4 flex w-full max-w-[420px] flex-col items-center gap-y-4 text-center">
        <ExclamationCircle className="text-ui-fg-subtle" />
        <Heading>This dashboard does not support this server</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          The server uses role-based access control, a Medusa Enterprise
          feature. This community dashboard does not support it. Use the
          Medusa dashboard provided under your Medusa Enterprise agreement.
        </Text>
        <Button
          variant="secondary"
          size="small"
          isLoading={isPending}
          onClick={handleLogout}
        >
          Log out
        </Button>
      </div>
    </div>
  )
}
