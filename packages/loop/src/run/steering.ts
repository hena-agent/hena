import type {
  ModelMessage,
  PrepareStepFunction,
  PrepareStepResult,
  ToolSet,
} from "ai";

/** A live steering queue plus the `prepareStep` that drains it. */
export interface Steering<TOOLS extends ToolSet> {
  /** Queues a message for injection at the next step boundary. */
  readonly steer: (message: ModelMessage) => void;
  /** Wraps the user's `prepareStep`; injects queued messages per step. */
  readonly prepareStep: PrepareStepFunction<TOOLS>;
}

/**
 * Creates the steering seam for a run: `steer` queues messages, and the
 * returned `prepareStep` injects them at the next step boundary. A
 * user-supplied `messages` override wins over the injection; otherwise the
 * user transform sees and keeps the merged messages.
 */
export function createSteering<TOOLS extends ToolSet>(
  userPrepareStep: PrepareStepFunction<TOOLS> | undefined,
): Steering<TOOLS> {
  const queued: ModelMessage[] = [];
  const prepareStep = async (
    options: Parameters<PrepareStepFunction<TOOLS>>[0],
  ): Promise<PrepareStepResult<TOOLS>> => {
    const injected = queued.splice(0);
    const messages =
      injected.length > 0
        ? [...options.messages, ...injected]
        : options.messages;
    if (userPrepareStep === undefined) {
      return injected.length > 0 ? { messages } : undefined;
    }
    // `Promise.resolve` wrapper: biome's `useAwaitThenable` cannot see the
    // async side of `PrepareStepFunction`'s sync/async union.
    const result = await Promise.resolve(
      userPrepareStep({ ...options, messages }),
    );
    if (injected.length === 0 || result?.messages !== undefined) {
      return result;
    }
    return { ...result, messages };
  };
  return {
    steer: (message: ModelMessage): void => {
      queued.push(message);
    },
    prepareStep,
  };
}
