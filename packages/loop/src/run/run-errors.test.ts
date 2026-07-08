import type { LanguageModelMiddleware } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { assert, it } from "vitest";

import type { LoopEvent } from "../events/events";
import { scriptedModel } from "../test-support/mock-model";
import { finishChunk, streamStartChunk, v3Usage } from "../test-support/parts";
import { runLoop } from "./run";

const userMessages = [{ role: "user", content: "hi" } as const];

async function collect(events: AsyncIterable<LoopEvent>): Promise<LoopEvent[]> {
  const all: LoopEvent[] = [];
  for await (const event of events) {
    all.push(event);
  }
  return all;
}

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
  const last = events.at(-1);
  assert.ok(last?.type === "error");
  assert.ok(last.error instanceof Error);
  assert.strictEqual(last.error.message, "connection lost");
});

it("ends the event stream when agent construction fails", async () => {
  const middleware: LanguageModelMiddleware = {
    transformParams: async ({ params }) => {
      await Promise.resolve();
      return params;
    },
  };

  const run = runLoop(
    { model: "provider/some-model", middleware },
    { messages: userMessages },
  );
  const [events, settled] = await Promise.all([
    collect(run.events),
    run.result.then(
      () => "resolved" as const,
      (error: unknown) => error,
    ),
  ]);

  assert.ok(settled instanceof TypeError);
  const last = events.at(-1);
  assert.ok(last?.type === "error");
});
