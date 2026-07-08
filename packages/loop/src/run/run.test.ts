import type { LanguageModelV3StreamPart } from "@ai-sdk/provider";
import { MockLanguageModelV3 } from "ai/test";
import { assert, it } from "vitest";

import type { LoopEvent } from "../events/events";
import { scriptedModel } from "../test-support/mock-model";
import {
  finishChunk,
  streamStartChunk,
  textChunks,
  v3Usage,
} from "../test-support/parts";
import { createPushableStream } from "../test-support/streams";
import { runLoop } from "./run";

async function collect(events: AsyncIterable<LoopEvent>): Promise<LoopEvent[]> {
  const all: LoopEvent[] = [];
  for await (const event of events) {
    all.push(event);
  }
  return all;
}

it("streams a single-step text run as normalized loop events", async () => {
  const model = scriptedModel([
    [
      streamStartChunk(),
      ...textChunks("t1", ["Hello", " world"]),
      // Parts without a loop-level representation are dropped from the stream.
      {
        type: "source",
        sourceType: "url",
        id: "s1",
        url: "https://example.com",
        title: "src",
      },
      finishChunk("stop", v3Usage(3, 7)),
    ],
  ]);

  const run = runLoop(
    { model },
    { messages: [{ role: "user", content: "hi" }] },
  );
  const events = await collect(run.events);

  assert.deepStrictEqual(
    events.map((event) => event.type),
    [
      "run-start",
      "step-start",
      "part-start",
      "part-delta",
      "part-delta",
      "part-end",
      "step-finish",
      "run-finish",
    ],
  );
  assert.deepStrictEqual(events[1], { type: "step-start", stepIndex: 0 });
  assert.deepStrictEqual(events[2], {
    type: "part-start",
    kind: "text",
    id: "t1",
  });
  assert.deepStrictEqual(events[3], {
    type: "part-delta",
    kind: "text",
    id: "t1",
    text: "Hello",
  });
  assert.deepStrictEqual(events[4], {
    type: "part-delta",
    kind: "text",
    id: "t1",
    text: " world",
  });
  assert.deepStrictEqual(events[5], {
    type: "part-end",
    kind: "text",
    id: "t1",
  });

  const stepFinish = events[6];
  assert.ok(stepFinish?.type === "step-finish");
  assert.strictEqual(stepFinish.stepIndex, 0);
  assert.strictEqual(stepFinish.finishReason, "stop");
  assert.strictEqual(stepFinish.usage.inputTokens, 3);
  assert.strictEqual(stepFinish.usage.outputTokens, 7);

  const runFinish = events[7];
  assert.ok(runFinish?.type === "run-finish");
  assert.strictEqual(runFinish.status, "completed");
  assert.strictEqual(runFinish.finishReason, "stop");
  assert.strictEqual(runFinish.usage.inputTokens, 3);
});

it("resolves the run result for a completed text run", async () => {
  const model = scriptedModel([
    [
      streamStartChunk(),
      ...textChunks("t1", ["Hello"]),
      finishChunk("stop", v3Usage(3, 7)),
    ],
  ]);

  const run = runLoop(
    { model },
    { messages: [{ role: "user", content: "hi" }] },
  );
  const result = await run.result;

  assert.strictEqual(result.status, "completed");
  assert.strictEqual(result.finishReason, "stop");
  assert.strictEqual(result.usage.inputTokens, 3);
  assert.strictEqual(result.usage.outputTokens, 7);
  assert.strictEqual(result.steps.length, 1);
  assert.strictEqual(result.messages.length, 1);
  assert.strictEqual(result.messages[0]?.role, "assistant");
});

it("keeps the run alive when the events consumer stops early", async () => {
  const pushable = createPushableStream<LanguageModelV3StreamPart>();
  const model = new MockLanguageModelV3({
    doStream: { stream: pushable.stream },
  });

  const run = runLoop(
    { model },
    { messages: [{ role: "user", content: "hi" }] },
  );
  pushable.push(streamStartChunk());
  pushable.push({ type: "text-start", id: "t1" });
  pushable.push({ type: "text-delta", id: "t1", delta: "Hel" });

  for await (const event of run.events) {
    if (event.type === "part-delta") {
      break; // cancels the event stream while the run is still going
    }
  }

  pushable.push({ type: "text-delta", id: "t1", delta: "lo" });
  pushable.push({ type: "text-end", id: "t1" });
  pushable.push(finishChunk("stop", v3Usage(3, 7)));
  pushable.close();

  const result = await run.result;
  assert.strictEqual(result.status, "completed");
  assert.strictEqual(result.finishReason, "stop");
  assert.strictEqual(result.usage.inputTokens, 3);
});
