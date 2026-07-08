import type { LanguageModelUsage } from "ai";
import { assert, it } from "vitest";

import { addUsage, sumUsages } from "./usage";

function usage(inputTokens: number, outputTokens: number): LanguageModelUsage {
  return {
    inputTokens,
    inputTokenDetails: {
      noCacheTokens: inputTokens,
      cacheReadTokens: undefined,
      cacheWriteTokens: undefined,
    },
    outputTokens,
    outputTokenDetails: {
      textTokens: outputTokens,
      reasoningTokens: undefined,
    },
    totalTokens: inputTokens + outputTokens,
  };
}

it("adds defined token counts field by field", () => {
  const sum = addUsage(usage(3, 7), usage(5, 11));
  assert.strictEqual(sum.inputTokens, 8);
  assert.strictEqual(sum.outputTokens, 18);
  assert.strictEqual(sum.totalTokens, 26);
  assert.strictEqual(sum.inputTokenDetails.noCacheTokens, 8);
  assert.strictEqual(sum.outputTokenDetails.textTokens, 18);
});

it("keeps fields undefined only when both sides are undefined", () => {
  const sum = addUsage(usage(3, 7), usage(5, 11));
  assert.strictEqual(sum.inputTokenDetails.cacheReadTokens, undefined);
  assert.strictEqual(sum.outputTokenDetails.reasoningTokens, undefined);

  const mixed = addUsage(usage(3, 7), {
    ...usage(0, 0),
    inputTokens: undefined,
    totalTokens: undefined,
  });
  assert.strictEqual(mixed.inputTokens, 3);
  assert.strictEqual(mixed.totalTokens, 10);
});

it("sums an empty usage list to an all-undefined usage", () => {
  const sum = sumUsages([]);
  assert.strictEqual(sum.inputTokens, undefined);
  assert.strictEqual(sum.outputTokens, undefined);
  assert.strictEqual(sum.totalTokens, undefined);
});

it("sums a usage list", () => {
  const sum = sumUsages([usage(1, 2), usage(3, 4)]);
  assert.strictEqual(sum.inputTokens, 4);
  assert.strictEqual(sum.outputTokens, 6);
});
