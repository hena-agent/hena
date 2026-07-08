import type {
  LanguageModel,
  LanguageModelMiddleware,
  PrepareStepFunction,
  StepResult,
  ToolLoopAgentSettings,
  ToolSet,
} from "ai";
import { ToolLoopAgent, wrapLanguageModel } from "ai";

import type { LoopConfig } from "./config";
import type { RunState } from "./state";

function applyMiddleware(
  model: LanguageModel,
  middleware: LanguageModelMiddleware | LanguageModelMiddleware[] | undefined,
): LanguageModel {
  if (middleware === undefined) {
    return model;
  }
  if (typeof model === "string") {
    throw new TypeError(
      "Loop middleware requires a resolved model instance, not a model id string.",
    );
  }
  return wrapLanguageModel({ model, middleware });
}

/**
 * Constructs the AI SDK `ToolLoopAgent` for a run. All config settings pass
 * through unchanged except the seams the loop owns: the model (middleware),
 * `prepareStep` (steering composition), and `onStepEnd` (step collection).
 */
export function buildAgent<TOOLS extends ToolSet>(
  config: LoopConfig<TOOLS>,
  state: RunState<TOOLS>,
  prepareStep: PrepareStepFunction<TOOLS>,
): ToolLoopAgent<never, TOOLS> {
  const { middleware, onStepEnd, ...settings } = config;
  const agentSettings = {
    ...settings,
    model: applyMiddleware(config.model, middleware),
    prepareStep,
    onStepEnd: async (step: StepResult<TOOLS>): Promise<void> => {
      state.steps.push(step);
      await Promise.resolve(onStepEnd?.(step));
    },
  };
  // `ToolsContextParameter<TOOLS>` is a conditional type that cannot resolve
  // for a generic TOOLS; this cast is the single SDK-boundary escape hatch.
  return new ToolLoopAgent<never, TOOLS>(
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    agentSettings as unknown as ToolLoopAgentSettings<never, TOOLS>,
  );
}
