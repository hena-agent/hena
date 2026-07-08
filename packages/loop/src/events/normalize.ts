import type { TextStreamPart, ToolSet } from "ai";

import type { LoopEvent } from "./events";
import { normalizeToolPart } from "./normalize-parts";

/**
 * Maps an AI SDK `fullStream` part onto Hena's loop event vocabulary.
 * Returns `undefined` for parts that have no loop-level representation.
 * Stateful parts (`abort`) are handled by the pump, not here.
 */
export function normalizePart<TOOLS extends ToolSet>(
  part: TextStreamPart<TOOLS>,
  stepIndex: number,
): LoopEvent | undefined {
  switch (part.type) {
    case "start":
      return { type: "run-start" };
    case "start-step":
      return { type: "step-start", stepIndex };
    case "finish-step":
      return {
        type: "step-finish",
        stepIndex,
        finishReason: part.finishReason,
        usage: part.usage,
      };
    case "finish":
      return {
        type: "run-finish",
        status: part.finishReason === "error" ? "error" : "completed",
        finishReason: part.finishReason,
        usage: part.totalUsage,
      };
    case "error":
      return { type: "error", error: part.error };
    default:
      return normalizeToolPart(part);
  }
}
