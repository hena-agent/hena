import type { FinishReason, LanguageModelUsage, ToolSet } from "ai";
import type { LoopEvent, LoopRunStatus } from "../events/events";
import type { LoopResult } from "./config";
import type { RunState } from "./state";
import { sumUsages } from "./usage";

/** Terminal status precedence: error outranks abort outranks completion. */
function runStatus<TOOLS extends ToolSet>(
  state: RunState<TOOLS>,
): LoopRunStatus {
  if (state.sawError || state.finishReason === "error") {
    return "error";
  }
  return state.sawAbort ? "aborted" : "completed";
}

/** The run's total usage, falling back to summed completed-step usage when
 * the stream ended without reporting a total (e.g. aborted runs). */
function finalUsage<TOOLS extends ToolSet>(
  state: RunState<TOOLS>,
): LanguageModelUsage {
  return state.totalUsage ?? sumUsages(state.steps.map((step) => step.usage));
}

/**
 * The single projection of a run's terminal outcome. Both the `run-finish`
 * event and the final `LoopResult` spread this, so they can never disagree.
 */
function runOutcome<TOOLS extends ToolSet>(
  state: RunState<TOOLS>,
): {
  status: LoopRunStatus;
  finishReason?: FinishReason;
  usage: LanguageModelUsage;
} {
  return {
    status: runStatus(state),
    ...(state.finishReason !== undefined
      ? { finishReason: state.finishReason }
      : {}),
    usage: finalUsage(state),
  };
}

/** Projects the run's terminal `run-finish` event from accumulated state. */
export function runFinishEvent<TOOLS extends ToolSet>(
  state: RunState<TOOLS>,
): Extract<LoopEvent, { type: "run-finish" }> {
  return { type: "run-finish", ...runOutcome(state) };
}

/** Projects the run's final `LoopResult` from accumulated state. */
export function toResult<TOOLS extends ToolSet>(
  state: RunState<TOOLS>,
): LoopResult<TOOLS> {
  return {
    ...runOutcome(state),
    steps: state.steps,
    messages: state.steps.flatMap((step) => step.response.messages),
  };
}
