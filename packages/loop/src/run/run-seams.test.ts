import type { LanguageModelMiddleware, StepResult, ToolSet } from "ai";
import { isStepCount, jsonSchema, tool } from "ai";
import { assert, it } from "vitest";
import { scriptedModel } from "../test-support/mock-model";
import {
  finishChunk,
  streamStartChunk,
  textChunks,
  toolCallChunk,
  v3Usage,
} from "../test-support/parts";
import { runLoop } from "./run";

const userMessages = [{ role: "user", content: "hi" } as const];

function toolLoopFixture(): {
  model: ReturnType<typeof scriptedModel>;
  tools: ToolSet;
} {
  const model = scriptedModel([
    [
      streamStartChunk(),
      toolCallChunk("call-1", "echo", { value: "hi" }),
      finishChunk("tool-calls", v3Usage(5, 2)),
    ],
    [
      streamStartChunk(),
      ...textChunks("t1", ["done"]),
      finishChunk("stop", v3Usage(9, 4)),
    ],
  ]);
  const tools: ToolSet = {
    echo: tool({
      inputSchema: jsonSchema<{ value: string }>({
        type: "object",
        properties: { value: { type: "string" } },
        required: ["value"],
      }),
      execute: ({ value }) => ({ echoed: value }),
    }),
  };
  return { model, tools };
}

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

it("rejects middleware combined with an unresolved model id string", async () => {
  const middleware = temperatureMiddleware(0.5);

  const run = runLoop(
    { model: "provider/some-model", middleware },
    { messages: userMessages },
  );

  await run.result.then(
    () => assert.fail("expected the run result to reject"),
    (error: unknown) => {
      assert.ok(error instanceof TypeError);
      assert.match(error.message, /resolved model instance/);
    },
  );
});
