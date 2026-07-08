import type { LanguageModelUsage } from "ai";

function addCounts(
  a: number | undefined,
  b: number | undefined,
): number | undefined {
  if (a === undefined && b === undefined) {
    return undefined;
  }
  return (a ?? 0) + (b ?? 0);
}

/** Creates an all-`undefined` usage object. */
function emptyUsage(): LanguageModelUsage {
  return {
    inputTokens: undefined,
    inputTokenDetails: {
      noCacheTokens: undefined,
      cacheReadTokens: undefined,
      cacheWriteTokens: undefined,
    },
    outputTokens: undefined,
    outputTokenDetails: {
      textTokens: undefined,
      reasoningTokens: undefined,
    },
    totalTokens: undefined,
  };
}

/** Adds two usage reports field by field; `undefined` means "not reported". */
export function addUsage(
  a: LanguageModelUsage,
  b: LanguageModelUsage,
): LanguageModelUsage {
  return {
    inputTokens: addCounts(a.inputTokens, b.inputTokens),
    inputTokenDetails: {
      noCacheTokens: addCounts(
        a.inputTokenDetails.noCacheTokens,
        b.inputTokenDetails.noCacheTokens,
      ),
      cacheReadTokens: addCounts(
        a.inputTokenDetails.cacheReadTokens,
        b.inputTokenDetails.cacheReadTokens,
      ),
      cacheWriteTokens: addCounts(
        a.inputTokenDetails.cacheWriteTokens,
        b.inputTokenDetails.cacheWriteTokens,
      ),
    },
    outputTokens: addCounts(a.outputTokens, b.outputTokens),
    outputTokenDetails: {
      textTokens: addCounts(
        a.outputTokenDetails.textTokens,
        b.outputTokenDetails.textTokens,
      ),
      reasoningTokens: addCounts(
        a.outputTokenDetails.reasoningTokens,
        b.outputTokenDetails.reasoningTokens,
      ),
    },
    totalTokens: addCounts(a.totalTokens, b.totalTokens),
  };
}

/** Sums a list of usage reports, starting from an all-`undefined` usage. */
export function sumUsages(
  usages: ReadonlyArray<LanguageModelUsage>,
): LanguageModelUsage {
  return usages.reduce(addUsage, emptyUsage());
}
