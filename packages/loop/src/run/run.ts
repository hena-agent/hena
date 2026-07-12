import type { AsyncIterableStream, PrepareStepFunction, ToolSet } from "ai";
import type { LoopEvent } from "../events/events";
import { buildAgent } from "./agent";
import type { LoopConfig, LoopResult, LoopRun, LoopRunOptions } from "./config";
import { pumpStream } from "./pump";
import { runFinishEvent, toResult } from "./result";
import { createRunState } from "./state";
import { createSteering } from "./steering";

interface EventChannel {
  readonly events: AsyncIterableStream<LoopEvent>;
  readonly emit: (event: LoopEvent) => void;
  readonly end: () => void;
}

/** An event stream that keeps accepting (and dropping) events after the
 * consumer cancels, so the run itself is never disturbed. */
function createEventChannel(): EventChannel {
  let controller: ReadableStreamDefaultController<LoopEvent>;
  let open = true;
  const events = new ReadableStream<LoopEvent>({
    start(c: ReadableStreamDefaultController<LoopEvent>): void {
      controller = c;
    },
    cancel(): void {
      open = false;
    },
  });
  return {
    events,
    emit: (event: LoopEvent): void => {
      if (open) {
        controller.enqueue(event);
      }
    },
    end: (): void => {
      if (open) {
        open = false;
        controller.close();
      }
    },
  };
}

async function executeRun<TOOLS extends ToolSet>(
  config: LoopConfig<TOOLS>,
  options: LoopRunOptions,
  channel: EventChannel,
  prepareStep: PrepareStepFunction<TOOLS>,
): Promise<LoopResult<TOOLS>> {
  const state = createRunState<TOOLS>();
  try {
    const agent = buildAgent(config, prepareStep, (step) => {
      state.steps.push(step);
    });
    const streamResult = await agent.stream({
      messages: [...options.messages],
      ...(options.abortSignal !== undefined
        ? { abortSignal: options.abortSignal }
        : {}),
    });
    await pumpStream(streamResult.stream, state, channel.emit);
  } catch (error) {
    if (options.abortSignal?.aborted === true) {
      // Any failure after the signal fired is treated as part of the abort;
      // the error itself is intentionally not surfaced.
      state.sawAbort = true;
    } else {
      channel.emit({ type: "error", error });
      state.sawError = true;
    }
  } finally {
    channel.emit(runFinishEvent(state));
    channel.end();
  }
  return toResult(state);
}

/**
 * Runs one agent loop: constructs a `ToolLoopAgent` from the config, streams
 * it, and exposes normalized loop events plus a final result. Every run emits
 * exactly one terminal `run-finish` event, on success, abort, and failure.
 */
export function runLoop<TOOLS extends ToolSet>(
  config: LoopConfig<TOOLS>,
  options: LoopRunOptions,
): LoopRun<TOOLS> {
  const channel = createEventChannel();
  const steering = createSteering(config.prepareStep);
  return {
    events: channel.events,
    result: executeRun(config, options, channel, steering.prepareStep),
    steer: steering.steer,
  };
}
