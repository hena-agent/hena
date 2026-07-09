import type { TextStreamPart, ToolSet } from "ai";

import type { LoopEvent } from "../events/events";
import { normalizePart } from "../events/normalize";
import type { RunState } from "./state";
import { runFinishEvent } from "./state";

function trackPart<TOOLS extends ToolSet>(
  part: TextStreamPart<TOOLS>,
  state: RunState<TOOLS>,
): void {
  if (part.type === "start-step") {
    state.stepIndex += 1;
  } else if (part.type === "abort") {
    state.status = "aborted";
  } else if (part.type === "error") {
    state.status = "error";
  } else if (part.type === "finish") {
    state.status = part.finishReason === "error" ? "error" : "completed";
    state.finishReason = part.finishReason;
    state.totalUsage = part.totalUsage;
  }
}

/**
 * Consumes the SDK stream, updates run state, and emits normalized events.
 * Terminal parts (`finish`, `abort`) emit `run-finish` projected from state.
 */
export async function pumpStream<TOOLS extends ToolSet>(
  stream: AsyncIterable<TextStreamPart<TOOLS>>,
  state: RunState<TOOLS>,
  emit: (event: LoopEvent) => void,
): Promise<void> {
  for await (const part of stream) {
    trackPart(part, state);
    if (part.type === "finish" || part.type === "abort") {
      emit(runFinishEvent(state));
      continue;
    }
    const event = normalizePart(part, state.stepIndex);
    if (event !== undefined) {
      emit(event);
    }
  }
}
