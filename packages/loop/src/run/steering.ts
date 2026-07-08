import type {
  ModelMessage,
  PrepareStepFunction,
  PrepareStepResult,
  ToolSet,
} from "ai";

/**
 * Wraps the user's `prepareStep` so queued steering messages are injected at
 * the next step boundary. A user-supplied `messages` override wins over the
 * injection; otherwise the user transform sees and keeps the merged messages.
 */
export function composePrepareStep<TOOLS extends ToolSet>(
  queued: ModelMessage[],
  userPrepareStep: PrepareStepFunction<TOOLS> | undefined,
): PrepareStepFunction<TOOLS> {
  return async (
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
    const result = await Promise.resolve(
      userPrepareStep({ ...options, messages }),
    );
    if (injected.length === 0 || result?.messages !== undefined) {
      return result;
    }
    return { ...result, messages };
  };
}
