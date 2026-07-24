import type {
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from "@ai-sdk/provider";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

const fixedUsage: LanguageModelV4Usage = {
  inputTokens: {
    total: 3,
    noCache: 3,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 10, text: 10, reasoning: undefined },
};

export function finishChunk(
  unified: "stop" | "tool-calls",
): LanguageModelV4StreamPart {
  return {
    type: "finish",
    finishReason: { unified, raw: undefined },
    usage: fixedUsage,
  };
}

export function mockStreamModel(
  chunksPerCall: LanguageModelV4StreamPart[][],
): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doStream: chunksPerCall.map((chunks) => ({
      stream: simulateReadableStream({ chunks }),
    })),
  });
}
