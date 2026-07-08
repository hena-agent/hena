import type {
  LanguageModelV3FinishReason,
  LanguageModelV3StreamPart,
  LanguageModelV3Usage,
} from "@ai-sdk/provider";

export function v3Usage(
  inputTokens: number,
  outputTokens: number,
): LanguageModelV3Usage {
  return {
    inputTokens: {
      total: inputTokens,
      noCache: inputTokens,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: {
      total: outputTokens,
      text: outputTokens,
      reasoning: undefined,
    },
  };
}

export function streamStartChunk(): LanguageModelV3StreamPart {
  return { type: "stream-start", warnings: [] };
}

export function textChunks(
  id: string,
  deltas: readonly string[],
): LanguageModelV3StreamPart[] {
  return [
    { type: "text-start", id },
    ...deltas.map(
      (delta): LanguageModelV3StreamPart => ({ type: "text-delta", id, delta }),
    ),
    { type: "text-end", id },
  ];
}

export function toolCallChunk(
  toolCallId: string,
  toolName: string,
  input: unknown,
): LanguageModelV3StreamPart {
  return {
    type: "tool-call",
    toolCallId,
    toolName,
    input: JSON.stringify(input),
  };
}

export function finishChunk(
  reason: LanguageModelV3FinishReason["unified"],
  usage: LanguageModelV3Usage,
): LanguageModelV3StreamPart {
  return {
    type: "finish",
    finishReason: { unified: reason, raw: reason },
    usage,
  };
}
