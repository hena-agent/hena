import type { TextStreamPart, ToolSet } from "ai";

import type { LoopEvent } from "../events/events";
import { normalizePart } from "../events/normalize";
import type { RunState } from "./state";

/** Records the facts a part contributes to the run's terminal outcome. */
function trackPart<TOOLS extends ToolSet>(
  part: TextStreamPart<TOOLS>,
  state: RunState<TOOLS>,
): void {
  if (part.type === "start-step") {
    state.stepIndex += 1;
  } else if (part.type === "abort") {
    state.sawAbort = true;
  } else if (part.type === "error") {
    state.sawError = true;
  } else if (part.type === "finish") {
    state.finishReason = part.finishReason;
    state.totalUsage = part.totalUsage;
  }
}

/**
 * Consumes the SDK stream, updates run state, and emits normalized events.
 * Terminal parts (`finish`, `abort`) only update state; the caller emits the
 * single `run-finish` event once the run ends on any path.
 */
export async function pumpStream<TOOLS extends ToolSet>(
  stream: AsyncIterable<TextStreamPart<TOOLS>>,
  state: RunState<TOOLS>,
  emit: (event: LoopEvent) => void,
): Promise<void> {
  for await (const part of stream) {
    trackPart(part, state);
    const event = normalizePart(part, state.stepIndex);
    if (event !== undefined) {
      emit(event);
    }
  }
}
