import type {
  ModelMessage,
  PrepareStepFunction,
  PrepareStepResult,
  ToolSet,
} from "ai";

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

    if (userOverrodeMessages || queuedMessages.length === 0) {
      return userStepOverrides;
    }
    return { ...userStepOverrides, messages: messagesWithSteering };
  };
}
