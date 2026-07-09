import type { LanguageModelV3StreamPart } from "@ai-sdk/provider";
import type { ToolSet } from "ai";
import { jsonSchema, tool } from "ai";
import type { MockLanguageModelV3 } from "ai/test";

import { scriptedModel } from "./mock-model";
import {
  finishChunk,
  streamStartChunk,
  textChunks,
  toolCallChunk,
  v3Usage,
} from "./parts";

/** A minimal single-user-message prompt shared by loop-run tests. */
export const userMessages = [{ role: "user", content: "hi" } as const];

export const echoInputSchema = jsonSchema<{ value: string }>({
  type: "object",
  properties: { value: { type: "string" } },
  required: ["value"],
});

/** An `echo` tool set that returns its input; `onCall` observes executions. */
export function echoTools(onCall?: () => void): ToolSet {
  return {
    echo: tool({
      inputSchema: echoInputSchema,
      execute: ({ value }: { value: string }): { echoed: string } => {
        onCall?.();
        return { echoed: value };
      },
    }),
  };
}

/** Model script: one `echo` tool-call step followed by a "done" text step. */
export function twoStepToolScript(): ReadonlyArray<
  readonly LanguageModelV3StreamPart[]
> {
  return [
    [
      streamStartChunk(),
      toolCallChunk("call-1", "echo", { value: "hi" }),
      finishChunk("tool-calls", v3Usage(5, 2)),
    ],
    [
      streamStartChunk(),
      ...textChunks("t1", ["done"]),
      finishChunk("stop", v3Usage(9, 4)),
    ],
  ];
}

/** A scripted two-step tool loop: model plus a single `echo` tool. */
export function toolLoopFixture(onToolCall?: () => void): {
  model: MockLanguageModelV3;
  tools: ToolSet;
} {
  return {
    model: scriptedModel(twoStepToolScript()),
    tools: echoTools(onToolCall),
  };
}
