import type { TextStreamPart, ToolSet } from "ai";

import type { LoopEvent } from "./events";

/**
 * Maps text / reasoning / streamed tool-input parts onto part events.
 * Deliberately ignored kinds (no loop-level representation yet): `file`,
 * `reasoning-file`, `source`, `raw`, `custom`, `tool-output-denied`, and
 * tool-approval request/response parts.
 */
function normalizeContentPart<TOOLS extends ToolSet>(
  part: TextStreamPart<TOOLS>,
): LoopEvent | undefined {
  switch (part.type) {
    case "text-start":
      return { type: "part-start", kind: "text", id: part.id };
    case "text-delta":
      return { type: "part-delta", kind: "text", id: part.id, text: part.text };
    case "text-end":
      return { type: "part-end", kind: "text", id: part.id };
    case "reasoning-start":
      return { type: "part-start", kind: "reasoning", id: part.id };
    case "reasoning-delta":
      return {
        type: "part-delta",
        kind: "reasoning",
        id: part.id,
        text: part.text,
      };
    case "reasoning-end":
      return { type: "part-end", kind: "reasoning", id: part.id };
    case "tool-input-start":
      return {
        type: "part-start",
        kind: "tool-input",
        id: part.id,
        toolName: part.toolName,
      };
    case "tool-input-delta":
      return {
        type: "part-delta",
        kind: "tool-input",
        id: part.id,
        text: part.delta,
      };
    case "tool-input-end":
      return { type: "part-end", kind: "tool-input", id: part.id };
    default:
      return undefined;
  }
}

/** Maps tool execution parts onto tool-start / tool-update / tool-end events. */
export function normalizeToolPart<TOOLS extends ToolSet>(
  part: TextStreamPart<TOOLS>,
): LoopEvent | undefined {
  switch (part.type) {
    case "tool-call":
      return {
        type: "tool-start",
        toolCallId: part.toolCallId,
        toolName: part.toolName,
        input: part.input,
      };
    case "tool-result":
      return part.preliminary === true
        ? {
            type: "tool-update",
            toolCallId: part.toolCallId,
            toolName: part.toolName,
            output: part.output,
          }
        : {
            type: "tool-end",
            toolCallId: part.toolCallId,
            toolName: part.toolName,
            result: { output: part.output },
          };
    case "tool-error":
      return {
        type: "tool-end",
        toolCallId: part.toolCallId,
        toolName: part.toolName,
        result: { error: part.error },
      };
    default:
      return normalizeContentPart(part);
  }
}
