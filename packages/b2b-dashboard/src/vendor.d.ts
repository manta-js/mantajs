// Types of the untyped runtime dependencies, limited to what the dashboard
// calls. @medusajs/dashboard 2.22.5 builds with @types/qrcode and without
// declarations for lodash.debounce.

declare module "lodash.debounce" {
  type DebouncedFunc<T extends (...args: any[]) => any> = {
    (...args: Parameters<T>): ReturnType<T> | undefined
    cancel(): void
    flush(): ReturnType<T> | undefined
  }

  function debounce<T extends (...args: any[]) => any>(
    func: T,
    wait?: number,
    options?: { leading?: boolean; maxWait?: number; trailing?: boolean }
  ): DebouncedFunc<T>

  export default debounce
}

declare module "qrcode" {
  type QRCodeRenderOptions = {
    margin?: number
    width?: number
    scale?: number
    errorCorrectionLevel?: "L" | "M" | "Q" | "H"
    color?: { dark?: string; light?: string }
  }

  function toCanvas(
    canvas: HTMLCanvasElement,
    text: string,
    options?: QRCodeRenderOptions
  ): Promise<void>

  const QRCode: { toCanvas: typeof toCanvas }
  export default QRCode
}
