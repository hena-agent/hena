import type { AsyncIterableStream, ModelMessage, ToolSet } from "ai";
import type { LoopEvent } from "../events/events";
import { buildAgent } from "./agent";
import type { LoopConfig, LoopResult, LoopRun, LoopRunOptions } from "./config";
import { pumpStream } from "./pump";
import { createRunState, toResult } from "./state";
import { composePrepareStep } from "./steering";

function createEventChannel(): {
  events: AsyncIterableStream<LoopEvent>;
  emit: (event: LoopEvent) => void;
  end: () => void;
} {
  let controller: ReadableStreamDefaultController<LoopEvent>;
  const events = new ReadableStream<LoopEvent>({
    start(c: ReadableStreamDefaultController<LoopEvent>): void {
      controller = c;
    },
  });
  return {
    events,
    emit: (event: LoopEvent): void => {
      try {
        controller.enqueue(event);
      } catch {
        // The consumer cancelled the event stream; keep the run going.
      }
    },
    end: (): void => {
      try {
        controller.close();
      } catch {
        // The consumer cancelled the event stream; nothing left to close.
      }
    },
  };
}

async function executeRun<TOOLS extends ToolSet>(
  config: LoopConfig<TOOLS>,
  options: LoopRunOptions,
  channel: ReturnType<typeof createEventChannel>,
  steering: ModelMessage[],
): Promise<LoopResult<TOOLS>> {
  const state = createRunState<TOOLS>();
  try {
    const agent = buildAgent(
      config,
      state,
      composePrepareStep(steering, config.prepareStep),
    );
    const streamResult = await agent.stream({
      messages: [...options.messages],
      ...(options.abortSignal !== undefined
        ? { abortSignal: options.abortSignal }
        : {}),
    });
    await pumpStream(streamResult.stream, state, channel.emit);
  } catch (error) {
    channel.emit({ type: "error", error });
    state.status = "error";
  } finally {
    channel.end();
  }
  return toResult(state);
}

/**
 * Runs one agent loop: constructs a `ToolLoopAgent` from the config, streams
 * it, and exposes normalized loop events plus a final result.
 */
export function runLoop<TOOLS extends ToolSet>(
  config: LoopConfig<TOOLS>,
  options: LoopRunOptions,
): LoopRun<TOOLS> {
  const channel = createEventChannel();
  const steering: ModelMessage[] = [];
  return {
    events: channel.events,
    result: executeRun(config, options, channel, steering),
    steer: (message: ModelMessage): void => {
      steering.push(message);
    },
  };
}
