import type { LanguageModelMiddleware } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { assert, it } from "vitest";

import { userMessages } from "../test-support/fixtures";
import { scriptedModel } from "../test-support/mock-model";
import { finishChunk, streamStartChunk, v3Usage } from "../test-support/parts";
import { collect } from "../test-support/streams";
import { runLoop } from "./run";

it("surfaces model-reported stream errors and resolves with error status", async () => {
  const model = scriptedModel([
    [
      streamStartChunk(),
      { type: "error", error: "model overloaded" },
      finishChunk("error", v3Usage(1, 0)),
    ],
  ]);

  const run = runLoop({ model }, { messages: userMessages });
  const events = await collect(run.events);

  const errorEvent = events.find((event) => event.type === "error");
  assert.deepStrictEqual(errorEvent, {
    type: "error",
    error: "model overloaded",
  });

  const last = events.at(-1);
  assert.ok(last?.type === "run-finish");
  assert.strictEqual(last.status, "error");
  assert.strictEqual(last.finishReason, "error");

  const result = await run.result;
  assert.strictEqual(result.status, "error");
  assert.strictEqual(result.finishReason, "error");
});

it("keeps error status even when the stream later finishes normally", async () => {
  const model = scriptedModel([
    [
      streamStartChunk(),
      { type: "error", error: "flaky provider" },
      finishChunk("stop", v3Usage(1, 0)),
    ],
  ]);

  const run = runLoop({ model }, { messages: userMessages });
  const [events, result] = await Promise.all([collect(run.events), run.result]);

  assert.strictEqual(result.status, "error");
  const last = events.at(-1);
  assert.ok(last?.type === "run-finish");
  assert.strictEqual(last.status, "error");
});

it("reports error status when the stream finishes with an error reason but no error part", async () => {
  const model = scriptedModel([
    [streamStartChunk(), finishChunk("error", v3Usage(1, 0))],
  ]);

  const run = runLoop({ model }, { messages: userMessages });
  const [events, result] = await Promise.all([collect(run.events), run.result]);

  assert.strictEqual(result.status, "error");
  assert.strictEqual(result.finishReason, "error");
  assert.strictEqual(
    events.find((event) => event.type === "error"),
    undefined,
  );
  const last = events.at(-1);
  assert.ok(last?.type === "run-finish");
  assert.strictEqual(last.status, "error");
  assert.strictEqual(last.finishReason, "error");
});

it("surfaces outright stream failures as error events with an error status", async () => {
  const model = new MockLanguageModelV3({
    doStream: () => {
      throw new Error("connection lost");
    },
  });

  const run = runLoop({ model }, { messages: userMessages });
  // The SDK contains transport failures as `error` stream parts; the run
  // result resolves with an error status instead of rejecting.
  const [events, result] = await Promise.all([collect(run.events), run.result]);

  assert.strictEqual(result.status, "error");
  assert.strictEqual(result.finishReason, undefined);
  const errorEvent = events.find((event) => event.type === "error");
  assert.ok(errorEvent !== undefined);
  assert.ok(errorEvent.error instanceof Error);
  assert.strictEqual(errorEvent.error.message, "connection lost");
  const last = events.at(-1);
  assert.ok(last?.type === "run-finish");
  assert.strictEqual(last.status, "error");
});

it("resolves with error status when agent construction fails", async () => {
  const middleware: LanguageModelMiddleware = {
    transformParams: async ({ params }) => {
      await Promise.resolve();
      return params;
    },
  };

  // Middleware requires a resolved model instance; a model id string is a
  // config error surfaced as an error event, never a rejection.
  const run = runLoop(
    { model: "provider/some-model", middleware },
    { messages: userMessages },
  );
  const [events, result] = await Promise.all([collect(run.events), run.result]);

  assert.strictEqual(result.status, "error");
  assert.strictEqual(result.finishReason, undefined);
  assert.deepStrictEqual(result.steps, []);
  const errorEvent = events.find((event) => event.type === "error");
  assert.ok(errorEvent !== undefined);
  assert.ok(errorEvent.error instanceof TypeError);
  assert.match(errorEvent.error.message, /resolved model instance/);
  const last = events.at(-1);
  assert.ok(last?.type === "run-finish");
  assert.strictEqual(last.status, "error");
});
