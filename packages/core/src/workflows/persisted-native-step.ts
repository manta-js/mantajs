import { MedusaError } from "@medusajs/framework/utils";
import {
  createStep,
  StepResponse,
  type ReturnWorkflow,
} from "@medusajs/framework/workflows-sdk";
import {
  DistributedTransaction,
  LocalWorkflow,
  TransactionOrchestrator,
  WorkflowManager,
  type TransactionContext,
  type DistributedTransactionType,
  type TransactionFlow,
  type TransactionStepError,
  type WorkflowDefinition,
} from "@medusajs/framework/orchestration";
import type { Context, MedusaContainer } from "@medusajs/framework/types";

// The restored handlers need the same contextual service proxy as native cancel.
class CompensationWorkflow extends LocalWorkflow {
  constructor(id: string, container: MedusaContainer, context: Context) {
    super(id, container);
    this.medusaContext = context;
  }
}

type NativeSnapshot = {
  flow: TransactionFlow;
  context: TransactionContext;
  errors: TransactionStepError[];
};

function isSnapshot(value: unknown): value is NativeSnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<NativeSnapshot>;
  return !!(
    candidate.flow?.modelId &&
    candidate.flow.transactionId &&
    candidate.flow.definition &&
    candidate.flow.steps &&
    candidate.context
  );
}

/** Restore native transaction/step prototypes, including nested runAsStep results.
 * The SDK's loader does the same buildSteps reconstruction, but cannot load
 * native children defined without store:true. Their state travels with the parent.
 */
function restore(
  snapshot: NativeSnapshot,
  container: MedusaContainer,
  context: Context,
): DistributedTransactionType {
  const flow = { ...snapshot.flow };
  [flow.steps] = TransactionOrchestrator.buildSteps(
    flow.definition,
    flow.steps,
  );
  const definition: WorkflowDefinition = WorkflowManager.getWorkflow(
    flow.modelId,
  );
  if (!definition)
    throw Error(`Native workflow ${flow.modelId} is unavailable`);
  const executionContext = {
    ...context,
    transactionId: flow.transactionId,
    eventGroupId: flow.metadata?.eventGroupId,
    parentStepIdempotencyKey: flow.metadata?.parentStepIdempotencyKey,
    preventReleaseEvents: true,
    cancelingFromParentStep: true,
    isCancelling: true,
  };
  const restoredContext = {
    ...snapshot.context,
    invoke: { ...snapshot.context.invoke },
  };
  // Only native runAsStep compensation slots contain child transactions.
  // Never traverse business payloads or metadata looking for transaction shapes.
  for (const [action, response] of Object.entries(restoredContext.invoke)) {
    const stepResponse = response as {
      output?: { compensateInput?: { transaction?: NativeSnapshot } };
    };
    const child = stepResponse?.output?.compensateInput?.transaction;
    const parentKey = `${flow.modelId}:${flow.transactionId}:${action}:invoke`;
    if (
      !isSnapshot(child) ||
      child.flow.metadata?.parentStepIdempotencyKey !== parentKey
    )
      continue;
    restoredContext.invoke[action] = {
      ...stepResponse,
      output: {
        ...stepResponse.output,
        compensateInput: {
          ...stepResponse.output!.compensateInput,
          transaction: restore(child, container, executionContext),
        },
      },
    };
  }
  const native = new CompensationWorkflow(
    flow.modelId,
    container,
    executionContext,
  );
  return new DistributedTransaction(
    flow,
    definition.handler(native.container, executionContext),
    undefined,
    snapshot.errors,
    restoredContext,
  );
}

/** Native orchestration with a serializable compensation snapshot for native Medusa transactions.
 * Parent step checkpoints own this state; no native registry or retention is changed.
 */
export function persistedNativeStep<
  TInput,
  TOutput,
  THooks extends any[],
  TEnvelope = TInput,
>(
  workflow: ReturnWorkflow<TInput, TOutput, THooks>,
  adapter?: {
    input: (envelope: TEnvelope) => TInput;
    invoke: <T>(
      envelope: TEnvelope,
      container: MedusaContainer,
      run: () => Promise<T>,
    ) => Promise<T>;
  },
) {
  return createStep(
    `${workflow.getName()}-as-step`,
    async (input: TEnvelope, stepContext) => {
      const transactionId = `${stepContext.stepName}-${stepContext.transactionId}${
        stepContext.attempt > 1 ? `-attempt-${stepContext.attempt}` : ""
      }`;
      const run = () =>
        workflow(stepContext.container).run({
          input: adapter ? adapter.input(input) : (input as unknown as TInput),
          context: {
            ...stepContext.context,
            transactionId,
            parentStepIdempotencyKey: stepContext.idempotencyKey,
            preventReleaseEvents: true,
            runId: stepContext.runId,
          },
        });
      const { result, transaction } = adapter
        ? await adapter.invoke(input, stepContext.container, run)
        : await run();
      // The public SDK also describes remote engines. Only a native transaction
      // carries the full step definition needed to restore compensation.
      if (!(transaction instanceof DistributedTransaction)) {
        throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Native compensation requires a local Medusa transaction");
      }
      const native: DistributedTransactionType = transaction;
      const snapshot: NativeSnapshot = {
        flow: native.getFlow(),
        context: native.getContext(),
        errors: native.getErrors(),
      };
      // JSON text preserves insertion order needed by native Link.dismiss;
      // PostgreSQL jsonb would otherwise reorder object keys in compensation data.
      return new StepResponse(result, JSON.stringify(snapshot));
    },
    async (serialized: string | undefined, stepContext) => {
      if (!serialized) return;
      const snapshot: NativeSnapshot = JSON.parse(serialized);
      const transaction = restore(
        snapshot,
        stepContext.container,
        stepContext.context,
      );
      const runner = workflow(stepContext.container);
      // The SDK narrows invoke values to step envelopes. Keep the actual native
      // instance, including its prototype and nested compensations, for cancel.
      type CancelInput = NonNullable<Parameters<typeof runner.cancel>[0]>;
      await runner.cancel({
        transaction: transaction as DistributedTransactionType & CancelInput["transaction"],
        context: {
          ...stepContext.context,
          transactionId: transaction.transactionId,
          preventReleaseEvents: true,
          cancelingFromParentStep: true,
        },
      });
    },
  );
}
