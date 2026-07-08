import type { LanguageModelV3StreamPart } from "@ai-sdk/provider";
import { convertArrayToReadableStream, MockLanguageModelV3 } from "ai/test";

/**
 * Creates a mock language model that replays one scripted stream per loop step.
 * Recorded calls are available via `model.doStreamCalls` for assertions.
 */
export function scriptedModel(
  steps: ReadonlyArray<readonly LanguageModelV3StreamPart[]>,
): MockLanguageModelV3 {
  return new MockLanguageModelV3({
    doStream: steps.map((parts) => ({
      stream: convertArrayToReadableStream([...parts]),
    })),
  });
}
