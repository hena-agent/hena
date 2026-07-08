import { assert, it } from "vitest";

import { hasToolCall, isLoopFinished, isStepCount, runLoop } from "./index";

it("exposes the loop entrypoint and stop-condition helpers", () => {
  assert.strictEqual(typeof runLoop, "function");
  assert.strictEqual(typeof isStepCount, "function");
  assert.strictEqual(typeof hasToolCall, "function");
  assert.strictEqual(typeof isLoopFinished, "function");
});
