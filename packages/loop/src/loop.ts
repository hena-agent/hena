import {
  type ModelMessage,
  type StreamTextResult,
  ToolLoopAgent,
  type ToolLoopAgentSettings,
  type ToolSet,
} from "ai";
import { composeSteeredPrepareStep, type SteeringQueue } from "./steering";

export type RunLoopOptions = {
  messages: ModelMessage[];
  abortSignal?: AbortSignal;
  steering?: SteeringQueue;
};

export async function runLoop<TOOLS extends ToolSet = ToolSet>(
  settings: ToolLoopAgentSettings<never, TOOLS>,
  { messages, abortSignal, steering }: RunLoopOptions,
): Promise<StreamTextResult<TOOLS, Record<string, unknown>, never>> {
  const agent = new ToolLoopAgent<never, TOOLS>({
    ...settings,
    prepareStep: composeSteeredPrepareStep(steering, settings.prepareStep),
  });

  const streamResult = await agent.stream({
    messages,
    ...(abortSignal && { abortSignal }),
  });
  return streamResult;
}
