import type { TextStreamPart, ToolSet } from "ai";

import type { LoopEvent } from "./events";
import { normalizeContentPart, normalizeToolPart } from "./normalize-parts";

/**
 * Maps an AI SDK `fullStream` part onto Hena's loop event vocabulary:
 * run/step lifecycle here, tool execution and content parts delegated.
 * Returns `undefined` for parts with no loop-level representation: the
 * terminal `finish` / `abort` parts the pump tracks in state, plus the
 * deliberately ignored kinds `file`, `reasoning-file`, `source`, `raw`,
 * `custom`, `tool-output-denied`, and tool-approval request/response parts.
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
    case "error":
      return { type: "error", error: part.error };
    default:
      return normalizeToolPart(part) ?? normalizeContentPart(part);
  }
}
