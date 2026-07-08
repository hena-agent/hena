import type {
  FinishReason,
  LanguageModelUsage,
  ModelMessage,
  StepResult,
  ToolSet,
} from "ai";
import type { LoopRunStatus } from "../events/events";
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
export function completedStepUsage<TOOLS extends ToolSet>(
  state: RunState<TOOLS>,
): LanguageModelUsage {
  return sumUsages(state.steps.map((step) => step.usage));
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
    usage: state.totalUsage ?? completedStepUsage(state),
    steps: state.steps,
    messages: responseMessages(state.steps),
  };
}
