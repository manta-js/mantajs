import { once } from "node:events";
import { finished } from "node:stream/promises";
import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules, MedusaError } from "@medusajs/framework/utils";

/** Appends one chunk; resolves when the provider can take more. */
export type ExportWrite = (chunk: string) => Promise<void>;

/**
 * Streams an export file through the File Module. `produce` writes the pages;
 * `checkpoint` lets it fail fast between database pages when the provider has
 * already failed. On any failure the stream is closed and the file deleted.
 */
export async function streamExportFile(
  container: MedusaContainer,
  file: { filename: string; mimeType: string },
  produce: (write: ExportWrite, checkpoint: () => void) => Promise<void>,
) {
  const fileModule = container.resolve(Modules.FILE);
  const { writeStream, promise, fileKey } = await fileModule.getUploadStream(file);
  const cancellation = new AbortController();
  let uploadError: Error | undefined;
  const recordFailure = (reason: unknown) => {
    if (uploadError) return;
    uploadError =
      reason instanceof Error
        ? reason
        : new MedusaError(MedusaError.Types.UNEXPECTED_STATE, String(reason));
    cancellation.abort(uploadError);
  };
  const streamFinished = finished(writeStream, {
    readable: false,
    cleanup: true,
  });
  // Providers expose two independent failure channels. Observe both even while
  // querying the next page; a successful upload does not release backpressure.
  void streamFinished.catch(recordFailure);
  void promise.catch(recordFailure);
  // A provider may fail while the next database page is in flight.
  // Do not wait for a drain event that an already failed stream cannot emit.
  const checkpoint = () => {
    if (uploadError) throw uploadError;
  };
  const write: ExportWrite = async (chunk) => {
    checkpoint();
    if (writeStream.write(chunk)) return;
    try {
      await once(writeStream, "drain", { signal: cancellation.signal });
    } catch (error) {
      throw uploadError ?? error;
    }
  };
  try {
    await produce(write, checkpoint);
    writeStream.end();
    await Promise.all([streamFinished, promise]);
  } catch (error) {
    // Closing the local stream must not depend on a provider promise that may
    // never settle after a premature close. Its rejection is already observed.
    writeStream.destroy();
    await fileModule.deleteFiles(fileKey);
    throw error;
  }
  return fileKey;
}
