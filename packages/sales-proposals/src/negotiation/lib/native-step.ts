import { MedusaError } from "@medusajs/framework/utils";
import type { ReturnWorkflow } from "@medusajs/framework/workflows-sdk";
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

/** Runs a native workflow from a step and cancels it later from its snapshot, as Core's
 * persistedNativeStep does (same restoration, duplicated because Core exports only the
 * unconditional step). The caller decides whether the cancel runs. No SDK registry is
 * modified. */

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

/** Runs the native workflow under a transaction ID derived from the parent step and returns
 * its result with a JSON snapshot (text keeps the key order native Link.dismiss needs). */
export async function runNative<TInput, TOutput>(
  workflow: ReturnWorkflow<TInput, TOutput, any>,
  input: TInput,
  stepContext: any,
) {
  const transactionId = `${stepContext.stepName}-${stepContext.transactionId}${
    stepContext.attempt > 1 ? `-attempt-${stepContext.attempt}` : ""
  }`;
  const { result, transaction, errors } = await workflow(stepContext.container).run({
    throwOnError: false,
    input,
    context: {
      ...stepContext.context,
      transactionId,
      parentStepIdempotencyKey: stepContext.idempotencyKey,
      preventReleaseEvents: true,
      runId: stepContext.runId,
    },
  });
  if (!(transaction instanceof DistributedTransaction)) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Native compensation requires a local Medusa transaction",
    );
  }
  const native: DistributedTransactionType = transaction;
  const snapshot: NativeSnapshot = {
    flow: native.getFlow(),
    context: native.getContext(),
    errors: native.getErrors(),
  };
  return {
    result,
    errors,
    transaction_state: native.getState(),
    transaction_id: transactionId,
    snapshot: JSON.stringify(snapshot),
  };
}

/** Real native cancel of a transaction run by runNative: its own compensations (stock
 * reservations, tax lines, draft flag) run as Medusa defines them. */
export async function cancelNative(
  workflow: ReturnWorkflow<any, any, any>,
  serialized: string,
  stepContext: any,
) {
  const transaction = restore(
    JSON.parse(serialized),
    stepContext.container,
    stepContext.context,
  );
  const runner = workflow(stepContext.container);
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
}
