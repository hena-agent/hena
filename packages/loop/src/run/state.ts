import type { FinishReason, LanguageModelUsage, StepResult, ToolSet } from "ai";

/**
 * Facts recorded while pumping a run's stream. State only records what
 * happened; `result.ts` derives the terminal status and usage from it.
 */
export interface RunState<TOOLS extends ToolSet> {
  stepIndex: number;
  sawError: boolean;
  sawAbort: boolean;
  finishReason: FinishReason | undefined;
  totalUsage: LanguageModelUsage | undefined;
  readonly steps: Array<StepResult<TOOLS>>;
}

export function createRunState<TOOLS extends ToolSet>(): RunState<TOOLS> {
  return {
    stepIndex: -1,
    sawError: false,
    sawAbort: false,
    finishReason: undefined,
    totalUsage: undefined,
    steps: [],
  };
}
