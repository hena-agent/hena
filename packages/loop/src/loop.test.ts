import type { ModelMessage } from "ai";
import { jsonSchema, tool } from "ai";
import { assert, it } from "vitest";

import { createSteeringQueue, runLoop } from "./index";
import { finishChunk, mockStreamModel } from "./test-support/mock-model";

function weatherTool(onExecute?: () => void) {
  return tool({
    description: "Get the weather for a city",
    inputSchema: jsonSchema<{ city: string }>({
      type: "object",
      properties: { city: { type: "string" } },
      required: ["city"],
    }),
    execute: ({ city }) => {
      onExecute?.();
      return `Sunny in ${city}`;
    },
  });
}

const toolCallChunk = {
  type: "tool-call" as const,
  toolCallId: "call_1",
  toolName: "weather",
  input: JSON.stringify({ city: "NYC" }),
};

it("streams text from a single-step run", async () => {
  const model = mockStreamModel([
    [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "Hello, " },
      { type: "text-delta", id: "t1", delta: "world!" },
      { type: "text-end", id: "t1" },
      finishChunk("stop"),
    ],
  ]);

  const result = await runLoop(
    { model },
    { messages: [{ role: "user", content: "Hi" }] },
  );

  assert.strictEqual(await result.text, "Hello, world!");
});

it("runs a multi-step tool loop", async () => {
  const model = mockStreamModel([
    [toolCallChunk, finishChunk("tool-calls")],
    [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "Sunny in NYC" },
      { type: "text-end", id: "t1" },
      finishChunk("stop"),
    ],
  ]);

  const result = await runLoop(
    { model, tools: { weather: weatherTool() } },
    { messages: [{ role: "user", content: "Weather in NYC?" }] },
  );

  assert.strictEqual(await result.text, "Sunny in NYC");
  assert.strictEqual((await result.steps).length, 2);
});

it("drains a message queued before the run into step 0", async () => {
  const queue = createSteeringQueue();
  queue.push("extra context");
  const seenMessages: ModelMessage[][] = [];

  const model = mockStreamModel([
    [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "ok" },
      { type: "text-end", id: "t1" },
      finishChunk("stop"),
    ],
  ]);

  const result = await runLoop(
    {
      model,
      prepareStep: ({ messages }) => {
        seenMessages.push(messages);
        return undefined;
      },
    },
    { messages: [{ role: "user", content: "Hi" }], steering: queue },
  );
  await result.text;

  assert.deepStrictEqual(seenMessages[0], [
    { role: "user", content: "Hi" },
    { role: "user", content: "extra context" },
  ]);
  assert.strictEqual(queue.size, 0);
});

it("injects a mid-run steer message at the next step boundary, not the current one", async () => {
  const queue = createSteeringQueue();
  const seenMessages: ModelMessage[][] = [];

  const model = mockStreamModel([
    [toolCallChunk, finishChunk("tool-calls")],
    [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "done" },
      { type: "text-end", id: "t1" },
      finishChunk("stop"),
    ],
  ]);

  const result = await runLoop(
    {
      model,
      tools: {
        weather: weatherTool(() => {
          queue.push("steered mid-run");
        }),
      },
      prepareStep: ({ messages }) => {
        seenMessages.push(messages);
        return undefined;
      },
    },
    {
      messages: [{ role: "user", content: "Weather in NYC?" }],
      steering: queue,
    },
  );
  await result.text;

  assert.strictEqual(seenMessages.length, 2);
  assert.deepStrictEqual(seenMessages[0], [
    { role: "user", content: "Weather in NYC?" },
  ]);
  assert.deepStrictEqual(seenMessages[1]?.at(-1), {
    role: "user",
    content: "steered mid-run",
  });
});

it("lets the caller's prepareStep messages override propagate to the next step", async () => {
  const overrideMessages: ModelMessage[] = [
    { role: "user", content: "override" },
  ];
  const seenMessages: ModelMessage[][] = [];

  const model = mockStreamModel([
    [toolCallChunk, finishChunk("tool-calls")],
    [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "done" },
      { type: "text-end", id: "t1" },
      finishChunk("stop"),
    ],
  ]);

  const result = await runLoop(
    {
      model,
      tools: { weather: weatherTool() },
      prepareStep: ({ stepNumber, messages }) => {
        seenMessages.push(messages);
        return stepNumber === 0 ? { messages: overrideMessages } : undefined;
      },
    },
    { messages: [{ role: "user", content: "Weather in NYC?" }] },
  );
  await result.text;

  assert.deepStrictEqual(
    seenMessages[1]?.slice(0, overrideMessages.length),
    overrideMessages,
  );
});

it("delivers queued steering to prepareStep, but an override that ignores it does not get it back", async () => {
  const queue = createSteeringQueue();
  queue.push("extra context");
  const overrideMessages: ModelMessage[] = [
    { role: "user", content: "override" },
  ];
  const seenMessages: ModelMessage[][] = [];

  const model = mockStreamModel([
    [toolCallChunk, finishChunk("tool-calls")],
    [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "done" },
      { type: "text-end", id: "t1" },
      finishChunk("stop"),
    ],
  ]);

  const result = await runLoop(
    {
      model,
      tools: { weather: weatherTool() },
      prepareStep: ({ stepNumber, messages }) => {
        seenMessages.push(messages);
        return stepNumber === 0 ? { messages: overrideMessages } : undefined;
      },
    },
    {
      messages: [{ role: "user", content: "Weather in NYC?" }],
      steering: queue,
    },
  );
  await result.text;

  // The override is visible to prepareStep before it decides...
  assert.deepStrictEqual(seenMessages[0], [
    { role: "user", content: "Weather in NYC?" },
    { role: "user", content: "extra context" },
  ]);
  // ...but since the override didn't derive from that input, it wins
  // outright and the queued steering is not force-added afterward (not
  // even tacked on after the override, where a prefix check alone
  // wouldn't notice it).
  assert.deepStrictEqual(
    seenMessages[1]?.slice(0, overrideMessages.length),
    overrideMessages,
  );
  assert.strictEqual(
    seenMessages[1]?.some(
      (message) =>
        message.role === "user" && message.content === "extra context",
    ),
    false,
  );
  assert.strictEqual(queue.size, 0);
});

it("passes the abort signal through to the model", async () => {
  const controller = new AbortController();
  const model = mockStreamModel([
    [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "ok" },
      { type: "text-end", id: "t1" },
      finishChunk("stop"),
    ],
  ]);

  const result = await runLoop(
    { model },
    {
      messages: [{ role: "user", content: "Hi" }],
      abortSignal: controller.signal,
    },
  );
  await result.text;

  assert.strictEqual(model.doStreamCalls[0]?.abortSignal, controller.signal);
});

it("ends with an abort part when the signal is already aborted", async () => {
  const controller = new AbortController();
  controller.abort();
  const model = mockStreamModel([
    [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "ok" },
      { type: "text-end", id: "t1" },
      finishChunk("stop"),
    ],
  ]);

  const result = await runLoop(
    { model },
    {
      messages: [{ role: "user", content: "Hi" }],
      abortSignal: controller.signal,
    },
  );

  const types: string[] = [];
  for await (const part of result.stream) {
    types.push(part.type);
  }

  assert.ok(types.includes("abort"));
});
