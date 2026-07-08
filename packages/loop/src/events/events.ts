import type { FinishReason, LanguageModelUsage } from "ai";

/** Kinds of streamed message parts. */
export type LoopPartKind = "text" | "reasoning" | "tool-input";

/** Terminal status of a loop run. */
export type LoopRunStatus = "completed" | "aborted" | "error";

/**
 * Hena's normalized event vocabulary for a loop run: message/part deltas,
 * tool execution boundaries, step boundaries, and usage.
 */
export type LoopEvent =
  | { type: "run-start" }
  | { type: "step-start"; stepIndex: number }
  | { type: "part-start"; kind: LoopPartKind; id: string; toolName?: string }
  | { type: "part-delta"; kind: LoopPartKind; id: string; text: string }
  | { type: "part-end"; kind: LoopPartKind; id: string }
  | { type: "tool-start"; toolCallId: string; toolName: string; input: unknown }
  | {
      type: "tool-update";
      toolCallId: string;
      toolName: string;
      output: unknown;
    }
  | {
      type: "tool-end";
      toolCallId: string;
      toolName: string;
      result: { output: unknown } | { error: unknown };
    }
  | {
      type: "step-finish";
      stepIndex: number;
      finishReason: FinishReason;
      usage: LanguageModelUsage;
    }
  | {
      type: "run-finish";
      status: LoopRunStatus;
      finishReason?: FinishReason;
      usage: LanguageModelUsage;
    }
  | { type: "error"; error: unknown };
