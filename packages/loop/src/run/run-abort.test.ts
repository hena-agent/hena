import type { LanguageModelV3StreamPart } from "@ai-sdk/provider";
import { jsonSchema, tool } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV3 } from "ai/test";
import { assert, it } from "vitest";

import type { LoopEvent } from "../events/events";
import {
  finishChunk,
  streamStartChunk,
  toolCallChunk,
  v3Usage,
} from "../test-support/parts";
import { createPushableStream } from "../test-support/streams";
import { runLoop } from "./run";

const userMessages = [{ role: "user", content: "hi" } as const];

it("ends cleanly when aborted before any step completes", async () => {
  const pushable = createPushableStream<LanguageModelV3StreamPart>();
  const model = new MockLanguageModelV3({
    doStream: { stream: pushable.stream },
  });
  const controller = new AbortController();
  // Mimics a real transport: a pending read rejects when the signal fires.
  controller.signal.addEventListener("abort", () => {
    pushable.error(controller.signal.reason);
  });

  const run = runLoop(
    { model },
    { messages: userMessages, abortSignal: controller.signal },
  );
  pushable.push(streamStartChunk());
  pushable.push({ type: "text-start", id: "t1" });
  pushable.push({ type: "text-delta", id: "t1", delta: "partial" });

  const events: LoopEvent[] = [];
  for await (const event of run.events) {
    events.push(event);
    if (event.type === "part-delta") {
      controller.abort();
    }
  }

  const last = events.at(-1);
  assert.ok(last?.type === "run-finish");
  assert.strictEqual(last.status, "aborted");
  assert.strictEqual(last.usage.inputTokens, undefined);

  const result = await run.result;
  assert.strictEqual(result.status, "aborted");
  assert.strictEqual(result.finishReason, undefined);
  assert.strictEqual(result.steps.length, 0);
  assert.deepStrictEqual(result.messages, []);
});

it("keeps completed steps when aborted mid-run", async () => {
  const pushable = createPushableStream<LanguageModelV3StreamPart>();
  const model = new MockLanguageModelV3({
    doStream: [
      {
        stream: convertArrayToReadableStream([
          streamStartChunk(),
          toolCallChunk("call-1", "echo", { value: "hi" }),
          finishChunk("tool-calls", v3Usage(5, 2)),
        ]),
      },
      { stream: pushable.stream },
    ],
  });
  const tools = {
    echo: tool({
      inputSchema: jsonSchema<{ value: string }>({
        type: "object",
        properties: { value: { type: "string" } },
        required: ["value"],
      }),
      execute: ({ value }) => ({ echoed: value }),
    }),
  };
  const controller = new AbortController();
  controller.signal.addEventListener("abort", () => {
    pushable.error(controller.signal.reason);
  });

  const run = runLoop(
    { model, tools },
    { messages: userMessages, abortSignal: controller.signal },
  );
  pushable.push(streamStartChunk());
  pushable.push({ type: "text-start", id: "t1" });
  pushable.push({ type: "text-delta", id: "t1", delta: "step 1 partial" });

  const events: LoopEvent[] = [];
  for await (const event of run.events) {
    events.push(event);
    if (event.type === "part-delta" && event.text === "step 1 partial") {
      controller.abort();
    }
  }

  const last = events.at(-1);
  assert.ok(last?.type === "run-finish");
  assert.strictEqual(last.status, "aborted");
  assert.strictEqual(last.usage.inputTokens, 5);
  assert.strictEqual(last.usage.outputTokens, 2);

  const result = await run.result;
  assert.strictEqual(result.status, "aborted");
  assert.strictEqual(result.steps.length, 1);
  assert.deepStrictEqual(
    result.messages.map((message) => message.role),
    ["assistant", "tool"],
  );
  assert.strictEqual(result.usage.inputTokens, 5);
});
