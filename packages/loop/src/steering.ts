import type {
  ModelMessage,
  PrepareStepFunction,
  PrepareStepResult,
  ToolSet,
} from "ai";

/**
 * A queue of messages to inject into a running tool loop.
 *
 * Queued messages are delivered on the next step boundary: they are
 * appended to that step's `messages` and made visible to the loop's
 * `prepareStep` (if any) before it runs, then the queue is drained.
 *
 * If your `prepareStep` overrides `messages` with a value that isn't
 * derived from the `messages` it was given, the queued messages for that
 * step are not re-added on top of the override — read from the provided
 * `messages` (or don't override `messages`) to keep steered content.
 */
export type SteeringQueue = {
  push: (message: ModelMessage | string) => void;
  drain: () => ModelMessage[];
  readonly size: number;
};

function toModelMessage(message: ModelMessage | string): ModelMessage {
  return typeof message === "string"
    ? { role: "user", content: message }
    : message;
}

export function createSteeringQueue(): SteeringQueue {
  const queue: ModelMessage[] = [];

  const push = (message: ModelMessage | string): void => {
    queue.push(toModelMessage(message));
  };

  const drain = (): ModelMessage[] => queue.splice(0, queue.length);

  return {
    push,
    drain,
    get size(): number {
      return queue.length;
    },
  };
}

export function composeSteeredPrepareStep<TOOLS extends ToolSet>(
  steering?: SteeringQueue,
  userPrepareStep?: PrepareStepFunction<TOOLS>,
): PrepareStepFunction<TOOLS> {
  return async (
    step: Parameters<PrepareStepFunction<TOOLS>>[0],
  ): Promise<PrepareStepResult<TOOLS>> => {
    const queuedMessages = steering === undefined ? [] : steering.drain();
    const messagesWithSteering =
      queuedMessages.length > 0
        ? [...step.messages, ...queuedMessages]
        : step.messages;
    const userStepOverrides = await Promise.resolve(
      userPrepareStep?.({ ...step, messages: messagesWithSteering }),
    );
    const userOverrodeMessages = userStepOverrides?.messages !== undefined;

    // `userStepOverrides` already saw the steered messages above. If it
    // sets its own `messages`, that's an authoritative decision — we don't
    // force the drained queue back in behind the caller's back.
    if (userOverrodeMessages || queuedMessages.length === 0) {
      return userStepOverrides;
    }
    return { ...userStepOverrides, messages: messagesWithSteering };
  };
}
