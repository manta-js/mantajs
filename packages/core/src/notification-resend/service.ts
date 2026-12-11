import { AbstractNotificationProviderService, MedusaError } from "@medusajs/framework/utils";
import type { ProviderSendNotificationDTO, ProviderSendNotificationResultsDTO } from "@medusajs/framework/types";

export type ResendOptions = { api_key: string; from: string; timeout_ms?: number };
/** Optional provider. Native Notification 2.23.1 passes its persisted row ID to send. */
export class ResendNotificationProvider extends AbstractNotificationProviderService {
  static identifier = "manta-resend";
  private readonly options: Required<ResendOptions>;
  constructor(_container: Record<string, unknown>, options: ResendOptions) {
    super();
    if (!options?.api_key?.trim() || !options?.from?.trim() || /[\r\n]/.test(options.from)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Resend provider requires api_key and from");
    const timeout = options.timeout_ms ?? 10_000;
    if (!Number.isInteger(timeout) || timeout < 100 || timeout > 30_000) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Resend timeout must be between 100 and 30000 ms");
    this.options = { ...options, timeout_ms: timeout };
  }
  async send(notification: ProviderSendNotificationDTO): Promise<ProviderSendNotificationResultsDTO> {
    const id = (notification as ProviderSendNotificationDTO & { id?: string }).id;
    const content = notification.content;
    if (notification.channel !== "email" || !id || !/^[A-Za-z0-9_-]{1,200}$/.test(id) || !content?.subject || !content.html || /[\r\n]/.test(content.subject)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Resend requires an email notification ID and rendered content");
    if (notification.attachments?.length) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Resend attachments are not supported by this provider");
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST", signal: AbortSignal.timeout(this.options.timeout_ms), redirect: "error",
        headers: { Authorization: `Bearer ${this.options.api_key}`, "Content-Type": "application/json", "Idempotency-Key": id },
        body: JSON.stringify({ from: this.options.from, to: [notification.to], subject: content.subject, html: content.html, ...(content.text ? { text: content.text } : {}) }),
      });
      if (!response.ok) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Resend delivery failed");
      const result = await response.json() as { id?: unknown };
      if (typeof result.id !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(result.id)) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Resend delivery failed");
      return { id: result.id };
    } catch { throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Resend delivery failed; review provider configuration and retry the native notification"); }
  }
}
