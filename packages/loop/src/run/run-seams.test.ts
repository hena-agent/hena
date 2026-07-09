import type { LanguageModelMiddleware, StepResult, ToolSet } from "ai";
import { isStepCount } from "ai";
import { assert, it } from "vitest";
import { toolLoopFixture, userMessages } from "../test-support/fixtures";
import { scriptedModel } from "../test-support/mock-model";
import {
  finishChunk,
  streamStartChunk,
  textChunks,
  v3Usage,
} from "../test-support/parts";
import { runLoop } from "./run";

function temperatureMiddleware(temperature: number): LanguageModelMiddleware {
  return {
    transformParams: async ({ params }) => {
      await Promise.resolve();
      return { ...params, temperature };
    },
  };
}

it("stops the loop when a stopWhen condition is met", async () => {
  const { model, tools } = toolLoopFixture();

  const run = runLoop(
    { model, tools, stopWhen: isStepCount(1) },
    { messages: userMessages },
  );
  const result = await run.result;

  assert.strictEqual(result.status, "completed");
  assert.strictEqual(result.finishReason, "tool-calls");
  assert.strictEqual(result.steps.length, 1);
  assert.strictEqual(model.doStreamCalls.length, 1);
});

it("accepts an array of stop conditions", async () => {
  const { model, tools } = toolLoopFixture();

  const run = runLoop(
    { model, tools, stopWhen: [isStepCount(1)] },
    { messages: userMessages },
  );
  const result = await run.result;

  assert.strictEqual(result.steps.length, 1);
});

it("invokes the config onStepEnd seam for every step", async () => {
  const { model, tools } = toolLoopFixture();
  const seen: number[] = [];

  const run = runLoop(
    {
      model,
      tools,
      onStepEnd: (step: StepResult<ToolSet>) => {
        seen.push(step.stepNumber);
      },
    },
    { messages: userMessages },
  );
  await run.result;

  assert.deepStrictEqual(seen, [0, 1]);
});

it("applies the config prepareStep seam per step", async () => {
  const { model, tools } = toolLoopFixture();

  const run = runLoop(
    {
      model,
      tools,
      prepareStep: ({ stepNumber }) => ({ system: `step ${stepNumber}` }),
    },
    { messages: userMessages },
  );
  await run.result;

  assert.deepStrictEqual(model.doStreamCalls[0]?.prompt[0], {
    role: "system",
    content: "step 0",
  });
  assert.deepStrictEqual(model.doStreamCalls[1]?.prompt[0], {
    role: "system",
    content: "step 1",
  });
});

it("applies language model middleware via wrapLanguageModel", async () => {
  const model = scriptedModel([
    [
      streamStartChunk(),
      ...textChunks("t1", ["hi"]),
      finishChunk("stop", v3Usage(1, 1)),
    ],
  ]);
  const middleware = temperatureMiddleware(0.7);

  const run = runLoop({ model, middleware }, { messages: userMessages });
  await run.result;

  assert.strictEqual(model.doStreamCalls[0]?.temperature, 0.7);
});

it("applies an array of middlewares in order", async () => {
  const model = scriptedModel([
    [
      streamStartChunk(),
      ...textChunks("t1", ["hi"]),
      finishChunk("stop", v3Usage(1, 1)),
    ],
  ]);
  const run = runLoop(
    {
      model,
      middleware: [temperatureMiddleware(0.2), temperatureMiddleware(0.9)],
    },
    { messages: userMessages },
  );
  await run.result;

  assert.strictEqual(model.doStreamCalls[0]?.temperature, 0.9);
});
