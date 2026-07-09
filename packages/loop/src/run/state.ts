import type {
  FinishReason,
  LanguageModelUsage,
  ModelMessage,
  StepResult,
  ToolSet,
} from "ai";
import type { LoopEvent, LoopRunStatus } from "../events/events";
import type { LoopResult } from "./config";
import { sumUsages } from "./usage";

/** Mutable state accumulated while pumping a run's stream. */
export interface RunState<TOOLS extends ToolSet> {
  stepIndex: number;
  status: LoopRunStatus;
  finishReason: FinishReason | undefined;
  totalUsage: LanguageModelUsage | undefined;
  readonly steps: Array<StepResult<TOOLS>>;
}

export function createRunState<TOOLS extends ToolSet>(): RunState<TOOLS> {
  return {
    stepIndex: -1,
    status: "completed",
    finishReason: undefined,
    totalUsage: undefined,
    steps: [],
  };
}

/** Usage summed over the steps that completed before the run ended. */
function completedStepUsage<TOOLS extends ToolSet>(
  state: RunState<TOOLS>,
): LanguageModelUsage {
  return sumUsages(state.steps.map((step) => step.usage));
}

/** The run's total usage, falling back to completed-step usage when the
 * stream ended without reporting a total (e.g. aborted runs). */
function finalUsage<TOOLS extends ToolSet>(
  state: RunState<TOOLS>,
): LanguageModelUsage {
  return state.totalUsage ?? completedStepUsage(state);
}

/** Projects the run's terminal `run-finish` event from accumulated state. */
export function runFinishEvent<TOOLS extends ToolSet>(
  state: RunState<TOOLS>,
): LoopEvent {
  return {
    type: "run-finish",
    status: state.status,
    ...(state.finishReason !== undefined
      ? { finishReason: state.finishReason }
      : {}),
    usage: finalUsage(state),
  };
}

function responseMessages<TOOLS extends ToolSet>(
  steps: ReadonlyArray<StepResult<TOOLS>>,
): ModelMessage[] {
  return steps.flatMap((step) => step.response.messages);
}

export function toResult<TOOLS extends ToolSet>(
  state: RunState<TOOLS>,
): LoopResult<TOOLS> {
  return {
    status: state.status,
    ...(state.finishReason !== undefined
      ? { finishReason: state.finishReason }
      : {}),
    usage: finalUsage(state),
    steps: state.steps,
    messages: responseMessages(state.steps),
  };
}
